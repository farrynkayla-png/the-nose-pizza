import { DurableObject } from "cloudflare:workers";
import Anthropic from "@anthropic-ai/sdk";
import { Alerts } from "./alerts";
import { runTurn, type CreateMessage } from "./claude";
import type { Env } from "./env";
import { Storekit, type Cart, type CartLine } from "./storekit";
import { niceDay, rand, shopClock } from "./util";
import { WhatsApp, type Echo, type Inbound } from "./whatsapp";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DEBOUNCE_MS = 3 * SECOND; // wait for a burst of messages to finish…
const MAX_WAIT_MS = 10 * SECOND; //       …but never longer than this
export const PAUSE_MS = 12 * HOUR; //     bot stays quiet after a hand-off or a family reply
export const REALERT_MS = 10 * MINUTE; // remind the shop phone at most this often while paused
export const FORGET_MS = 7 * DAY; //      POPIA: forget a quiet chat after a week
const WINDOW_MS = 24 * HOUR; //           WhatsApp's free reply window
const KEEP_MESSAGES = 20;
const MAX_PIZZAS = 10;

const SORRY = "Sorry, I'm having a little technical hiccup 🙈 Someone from the family will reply here shortly.";
const HANDED_OVER = "Let me get someone from the family to help you with that – they'll reply here shortly 🙂";

interface Pending { id: string; text: string; type: string }

interface SavedCart {
  id: string;
  day: string;
  time: string;
  payment: "on_collection" | "yoco_link";
  note: string;
  summary: string;
  totalCents: number;
  url: string;
}

/** Shared across chats in the same worker instance so the menu is fetched once every 10 minutes, not per customer. */
let sharedStorekit: Storekit | null = null;

/**
 * One Durable Object per customer phone number. It keeps that chat's short history,
 * basket and pause state, and answers a burst of messages together.
 */
export class Chat extends DurableObject<Env> {
  private busy = false;

  // ---------- helpers ----------
  private get<T>(key: string): Promise<T | undefined> { return this.ctx.storage.get<T>(key); }
  private put(entries: Record<string, unknown>): Promise<void> { return this.ctx.storage.put(entries); }

  protected now(): number { return Date.now(); }

  protected storekit(): Storekit {
    sharedStorekit ??= new Storekit(this.env.STOREKIT_MCP_URL);
    return sharedStorekit;
  }

  protected whatsapp(): WhatsApp {
    return new WhatsApp(this.env.META_ACCESS_TOKEN, this.env.PHONE_NUMBER_ID, this.env.GRAPH_VERSION || "v23.0");
  }

  protected alerts(): Alerts {
    return new Alerts(this.env.NTFY_TOPIC, this.env.NTFY_SERVER || "https://ntfy.sh");
  }

  protected claude(): CreateMessage {
    const client = new Anthropic({ apiKey: this.env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 });
    return (p) => client.messages.create(p);
  }

  private async seen(id: string): Promise<boolean> {
    const ids = (await this.get<string[]>("seen")) ?? [];
    if (ids.includes(id)) return true;
    ids.push(id);
    await this.put({ seen: ids.slice(-100) });
    return false;
  }

  private async who(): Promise<{ waId: string; label: string }> {
    const waId = (await this.get<string>("waId")) ?? "";
    const name = (await this.get<string>("name")) ?? "";
    return { waId, label: `${name || "Customer"} (+${waId})` };
  }

  private async remember(role: "user" | "assistant", text: string): Promise<void> {
    let h = (await this.get<Anthropic.MessageParam[]>("history")) ?? [];
    h.push({ role, content: text });
    h = h.slice(-KEEP_MESSAGES);
    while (h.length && h[0].role !== "user") h.shift(); // the API wants a user message first
    await this.put({ history: h });
  }

  private async schedule(): Promise<void> {
    const pending = (await this.get<Pending[]>("pending")) ?? [];
    const now = this.now();
    if (pending.length) {
      const first = (await this.get<number>("pendingSince")) ?? now;
      await this.ctx.storage.setAlarm(Math.min(now + DEBOUNCE_MS, first + MAX_WAIT_MS));
    } else {
      const last = (await this.get<number>("lastActivity")) ?? now;
      await this.ctx.storage.setAlarm(last + FORGET_MS);
    }
  }

  private async paused(): Promise<boolean> {
    return ((await this.get<number>("pausedUntil")) ?? 0) > this.now();
  }

  private async alertIfDue(title: string, message: string, urgent: boolean): Promise<void> {
    const last = (await this.get<number>("lastAlert")) ?? 0;
    if (this.now() - last < REALERT_MS) return;
    await this.put({ lastAlert: this.now() });
    const { waId } = await this.who();
    await this.alerts().send({ title, message, urgent, waId });
  }

  // ---------- events from the worker ----------

  /** A customer sent us a message. */
  async receive(m: Inbound): Promise<void> {
    if (await this.seen(m.id)) return;
    const now = this.now();
    await this.put({ waId: m.waId, lastActivity: now, lastInbound: now, ...(m.name ? { name: m.name } : {}) });

    if (this.env.TEST_MODE === "true" && m.text.trim().toLowerCase() === "#reset") {
      await this.reset(m.waId);
      return;
    }

    if (await this.paused()) {
      // The family is handling this chat: keep a record, don't answer, nudge the shop phone now and then.
      if (m.text) await this.remember("user", m.text);
      const { label } = await this.who();
      await this.alertIfDue(`💬 ${label} messaged again`, m.text || `(sent a ${m.type})`, false);
      await this.schedule();
      return;
    }

    const pending = (await this.get<Pending[]>("pending")) ?? [];
    if (!pending.length) await this.put({ pendingSince: now });
    pending.push({ id: m.id, text: m.text, type: m.type });
    await this.put({ pending });
    await this.schedule();
    await this.whatsapp().readAndTyping(m.id);
  }

  /** Someone in the family replied from the WhatsApp Business app (coexistence). */
  async familyReplied(e: Echo): Promise<void> {
    if (await this.seen(e.id)) return;
    const text = e.text.trim();
    await this.put({ waId: e.waId, lastActivity: this.now() });
    if (text.toLowerCase().startsWith("#bot")) {
      // "#bot" hands the chat back to the assistant.
      await this.ctx.storage.delete(["pausedUntil", "lastAlert"]);
      const rest = text.slice(4).trim();
      if (rest) await this.remember("assistant", rest);
    } else {
      await this.put({ pausedUntil: this.now() + PAUSE_MS, pending: [] });
      if (text) await this.remember("assistant", `(Family member, from the shop phone) ${text}`);
    }
    await this.schedule();
  }

  /** Storekit says an order was placed with this customer's phone number. */
  async orderPlaced(o: any): Promise<string> {
    const cart = await this.get<SavedCart>("cart");
    if (!cart) return "not-from-whatsapp";
    if (await this.seen(`order:${o.id}`)) return "duplicate";
    const { waId, label } = await this.who();
    const first = String(o.customer?.firstName ?? "").trim();
    const code = String(o.code ?? o.id ?? "");
    const total = Number.isFinite(Number(o.total)) ? rand(Number(o.total)) : rand(cart.totalCents);

    let when = `${niceDay(cart.day)} at ${cart.time}`;
    const ready = Date.parse(o.deliveryTime ?? "");
    if (Number.isFinite(ready)) {
      const c = shopClock(ready);
      when = c.day === shopClock(this.now()).day ? `today at ${c.time}` : `${niceDay(c.day)} at ${c.time}`;
    }
    const pay = o.paid
      ? "You've paid online, so just come fetch 🙂"
      : cart.payment === "yoco_link"
        ? "We'll send your Yoco payment link shortly."
        : "You can pay when you collect – cash or card.";
    const msg = `Order confirmed ✅ Thanks${first ? " " + first : ""}! Your order number is *${code}*, total *${total}*. See you ${when} 🍕\n${pay}`;

    const lastInbound = (await this.get<number>("lastInbound")) ?? 0;
    let result = "confirmed";
    if (this.now() - lastInbound < WINDOW_MS - 5 * MINUTE) {
      try { await this.whatsapp().text(waId, msg); await this.remember("assistant", msg); }
      catch { result = "send-failed"; }
    } else result = "outside-24h-window";

    const extras: string[] = [];
    if (cart.payment === "yoco_link" && !o.paid) extras.push(`Wants a Yoco payment link for ${total}.`);
    if (cart.note && !String(o.notes ?? "").trim()) extras.push(`Kitchen note from the chat: ${cart.note}`);
    if (extras.length && this.env.STOREKIT_WEBHOOK_SECRET) {
      await this.alerts().send({ title: `🧾 Order ${code} – ${label}`, message: extras.join("\n"), urgent: false, waId });
    }
    await this.ctx.storage.delete("cart");
    return result;
  }

  // ---------- answering ----------

  async alarm(): Promise<void> {
    const pending = (await this.get<Pending[]>("pending")) ?? [];
    if (!pending.length) {
      const last = (await this.get<number>("lastActivity")) ?? 0;
      if (this.now() - last >= FORGET_MS) await this.forget();
      else await this.schedule();
      return;
    }
    if (this.busy) return; // the running answer reschedules when it's done
    this.busy = true;
    const done = new Set(pending.map((p) => p.id));
    try {
      await this.answer(pending);
    } finally {
      const left = ((await this.get<Pending[]>("pending")) ?? []).filter((p) => !done.has(p.id));
      await this.put({ pending: left, ...(left.length ? { pendingSince: this.now() } : {}) });
      this.busy = false;
      await this.schedule();
    }
  }

  private async answer(batch: Pending[]): Promise<void> {
    const { waId, label } = await this.who();
    const wa = this.whatsapp();
    const now = this.now();

    const lines = batch.map((p) => p.text || `[sent a ${p.type === "audio" ? "voice note" : p.type || "message"} – you can't open those here]`);
    const unreadable = batch.filter((p) => !p.text);
    if (unreadable.length) {
      await this.alerts().send({
        title: `📎 ${label} sent a ${unreadable[0].type === "audio" ? "voice note" : unreadable[0].type}`,
        message: "The assistant can only read text. Have a look in WhatsApp.",
        waId,
      });
    }

    const cart = await this.get<SavedCart>("cart");
    const name = (await this.get<string>("name")) ?? "";
    const context = `[Shop clock: ${shopClock(now).label}. Customer's WhatsApp name: ${name || "unknown"}. Basket: ${
      cart ? `${cart.summary.replace(/\n/g, "; ")} – pickup ${niceDay(cart.day)} ${cart.time}, ${cart.payment}` : "none yet"}]`;
    const userText = `${context}\n${lines.join("\n")}`;

    const turn = { button: null as null | { body: string; url: string }, handedOff: false };

    try {
      const menu = await this.storekit().menu(now);
      const history = (await this.get<Anthropic.MessageParam[]>("history")) ?? [];
      const result = await runTurn(this.claude(), {
        model: this.env.MODEL || "claude-haiku-5-5",
        menuText: menu.text,
        history,
        userText,
        runTool: (n, input) => this.runTool(n, input, turn),
      });

      if (result.failed && !turn.handedOff) {
        await this.handOff("The assistant couldn't answer", lines.join(" / "), turn);
      }
      const reply = result.reply || HANDED_OVER;
      await wa.text(waId, reply);
      if (turn.button) {
        try { await wa.button(waId, turn.button.body, "Place my order", turn.button.url); }
        catch { await wa.text(waId, `${turn.button.body}\n\nPlace your order here: ${turn.button.url}`); }
      }
      await this.remember("user", lines.join("\n"));
      await this.remember("assistant", reply);
    } catch (e) {
      console.error("answer failed", (e as Error).message);
      try { await wa.text(waId, SORRY); } catch { /* nothing more we can do */ }
      await this.put({ pausedUntil: now + PAUSE_MS, lastAlert: now });
      await this.alerts().send({
        title: `⚠️ Assistant error – ${label}`,
        message: `It couldn't reply, so the chat is waiting for you.\nCustomer said: ${lines.join(" / ")}`,
        urgent: true, waId,
      });
    }
  }

  private async runTool(name: string, input: any, turn: { button: null | { body: string; url: string }; handedOff: boolean }): Promise<string> {
    const sk = this.storekit();
    const { waId, label } = await this.who();
    switch (name) {
      case "get_pickup_times": {
        const day = typeof input?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.day) ? input.day : undefined;
        return JSON.stringify(await sk.pickupTimes(day));
      }
      case "get_item_options": {
        const menu = await sk.menu(this.now());
        const item = menu.items.find((i) => i.id === String(input?.item_id));
        if (!item) return JSON.stringify({ error: "No item with that id. Use an id from the MENU." });
        return JSON.stringify(await sk.itemOptions(item, this.now()));
      }
      case "make_order":
        return this.makeOrder(input, turn);
      case "note_for_team": {
        await this.alerts().send({ title: `📝 ${label}`, message: String(input?.message ?? ""), waId });
        return "Sent to the family's shop phone.";
      }
      case "hand_to_team": {
        await this.handOff(String(input?.reason ?? "Needs the family"), String(input?.summary ?? ""), turn);
        return "The family has been alerted and you're paused in this chat. Tell the customer someone from the family will reply here shortly. Don't promise a time.";
      }
      default:
        return JSON.stringify({ error: `Unknown tool ${name}` });
    }
  }

  private async makeOrder(input: any, turn: { button: null | { body: string; url: string } }): Promise<string> {
    const sk = this.storekit();
    const menu = await sk.menu(this.now());
    const day = String(input?.day ?? "");
    const time = String(input?.time ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) {
      return JSON.stringify({ ok: false, problems: ["day must be YYYY-MM-DD and time HH:mm from get_pickup_times"] });
    }
    const lines: CartLine[] = [];
    const problems: string[] = [];
    let pizzas = 0;
    for (const it of Array.isArray(input?.items) ? input.items : []) {
      const item = menu.items.find((i) => i.id === String(it?.item_id));
      if (!item) { problems.push(`No menu item with id ${it?.item_id}.`); continue; }
      if (!item.available) { problems.push(`${item.name} is sold out.`); continue; }
      const qty = Math.max(1, Math.floor(Number(it?.quantity) || 1));
      if (/pizza/i.test(item.category)) pizzas += qty;
      const opts = (Array.isArray(it?.option_ids) ? it.option_ids : []).map(String).filter(Boolean);
      lines.push({ id: opts.length ? `${item.id}(${opts.join(";")})` : item.id, quantity: qty });
    }
    if (!lines.length) problems.push("The order is empty.");
    if (pizzas > MAX_PIZZAS) problems.push(`That's ${pizzas} pizzas – orders over ${MAX_PIZZAS} pizzas go to the family. Use hand_to_team.`);
    if (problems.length) return JSON.stringify({ ok: false, problems });

    const old = await this.get<SavedCart>("cart");
    const cart: Cart = await sk.saveCart(old?.id, lines, day, time);
    if (cart.problems.length || !cart.continueUrl) {
      return JSON.stringify({ ok: false, problems: cart.problems.length ? cart.problems : ["The shop didn't return an order link."], hint: "Fix this with the customer, then call make_order again." });
    }

    const summary = cart.lines.map((l) => `${l.quantity}× ${l.name}${l.options.length ? ` (${l.options.join(", ")})` : ""} – ${rand(l.cents)}`).join("\n");
    const payment = input?.payment === "yoco_link" ? "yoco_link" : "on_collection";
    const note = String(input?.kitchen_note ?? "").trim();
    await this.put({ cart: { id: cart.id, day, time, payment, note, summary, totalCents: cart.totalCents, url: cart.continueUrl } satisfies SavedCart });

    turn.button = {
      body: `*Your order*\n${summary}\n*Total ${rand(cart.totalCents)}*\nPickup ${cart.slotLabel || `${niceDay(day)} at ${time}`}${note ? `\nNote: ${note}` : ""}\n\nTap below to check it and place it 👇`,
      url: cart.continueUrl,
    };

    // Without Storekit webhooks we can't tell the family later, so tell them now.
    if (!this.env.STOREKIT_WEBHOOK_SECRET && (note || payment === "yoco_link")) {
      const { waId, label } = await this.who();
      await this.alerts().send({
        title: `🧾 Order coming from ${label}`,
        message: [payment === "yoco_link" ? `Wants a Yoco link for ${rand(cart.totalCents)}.` : "", note ? `Kitchen note: ${note}` : ""].filter(Boolean).join("\n"),
        waId,
      });
    }
    return JSON.stringify({ ok: true, basket: summary, total: rand(cart.totalCents), pickup: cart.slotLabel, payment });
  }

  private async handOff(reason: string, summary: string, turn: { handedOff: boolean }): Promise<void> {
    if (turn.handedOff) return;
    turn.handedOff = true;
    const now = this.now();
    const { waId, label } = await this.who();
    await this.put({ pausedUntil: now + PAUSE_MS, lastAlert: now });
    const test = this.env.TEST_MODE === "true" ? "\n(Test mode: the tester can send #reset to restart.)" : "";
    await this.alerts().send({ title: `🙋 ${label} needs you`, message: `${reason}${summary ? ": " + summary : ""}${test}`, urgent: true, waId });
  }

  private async reset(waId: string): Promise<void> {
    const cart = await this.get<SavedCart>("cart");
    if (cart) await this.storekit().cancelCart(cart.id);
    const seen = (await this.get<string[]>("seen")) ?? [];
    await this.ctx.storage.deleteAll();
    await this.put({ waId, seen, lastActivity: this.now() });
    await this.schedule();
    await this.whatsapp().text(waId, "🔄 Chat reset (test mode). Say hi to start again!");
  }

  private async forget(): Promise<void> {
    const cart = await this.get<SavedCart>("cart");
    if (cart) await this.storekit().cancelCart(cart.id);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
