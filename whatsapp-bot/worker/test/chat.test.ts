import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import menuFixture from "./fixture-menu.json";
import venueFixture from "./fixture-venue.json";
import { Chat, DEBOUNCE_MS, FORGET_MS, PAUSE_MS, REALERT_MS } from "../src/chat";
import type { Inbound } from "../src/whatsapp";


class FakeStorage {
  data = new Map<string, unknown>();
  alarm: number | null = null;
  async get(k: string) { return structuredClone(this.data.get(k)); }
  async put(k: string | Record<string, unknown>, v?: unknown) {
    if (typeof k === "string") this.data.set(k, structuredClone(v));
    else for (const [a, b] of Object.entries(k)) this.data.set(a, structuredClone(b));
  }
  async delete(k: string | string[]) { for (const x of [k].flat()) this.data.delete(x); }
  async deleteAll() { this.data.clear(); }
  async setAlarm(t: number) { this.alarm = t; }
  async getAlarm() { return this.alarm; }
  async deleteAlarm() { this.alarm = null; }
}

class TestChat extends Chat {
  t = Date.UTC(2026, 11, 14, 14, 0); // Mon 14 Dec, 16:00 in Gqeberha
  script: any[] = [];
  requests: any[] = [];
  protected override now() { return this.t; }
  protected override claude() {
    return async (p: any) => {
      this.requests.push(structuredClone(p));
      const next = this.script.shift();
      if (!next) throw new Error("Claude unavailable");
      return next;
    };
  }
}

const env = {
  TEST_MODE: "true", NTFY_TOPIC: "secret-topic", NTFY_SERVER: "https://ntfy.test", META_ACCESS_TOKEN: "tok",
  PHONE_NUMBER_ID: "111", GRAPH_VERSION: "v23.0", STOREKIT_MCP_URL: "https://sk.test/mcp", MODEL: "claude-haiku-5-5",
  STOREKIT_WEBHOOK_SECRET: "whsec_x",
} as any;

const PRICES: Record<string, number> = { "14": 11500, "15": 3500, "16": 500 };
let wa: any[];
let alerts: any[];
let sk: { name: string; args: any }[];

function fakeFetch() {
  return vi.fn(async (input: any, init?: any) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(init.body) : {};
    const json = (x: unknown) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
    if (url.startsWith("https://graph.facebook.com/")) { wa.push(body); return json({ messages: [{ id: "wamid.out" }] }); }
    if (url.startsWith("https://ntfy.test")) { alerts.push(body); return json({}); }
    if (url === "https://sk.test/mcp") {
      const { name, arguments: args } = body.params;
      sk.push({ name, args });
      if (name === "get_menu") return json(menuFixture);
      if (name === "get_venue_info") return json(venueFixture);
      if (name === "get_available_slots") return json({ result: { structuredContent: { day: args.day, slots: [{ time: "18:00" }, { time: "18:10" }] } } });
      if (name === "cancel_cart") return json({ result: { structuredContent: { ok: true } } });
      if (name === "create_cart" || name === "update_cart") {
        const lines = args.cart.line_items.flatMap((l: any) => {
          const [, base, opts] = /^(\d+)(?:\((.*)\))?$/.exec(l.item.id)!;
          const parent = { id: `${l.item.id}:p`, item: { id: l.item.id, title: base === "14" ? "Classic Margherita" : "Cannoli" }, quantity: l.quantity, totals: [{ type: "subtotal", amount: PRICES[base] * l.quantity }] };
          const kids = (opts ? opts.split(";") : []).map((o: string) => ({ id: `${o}:k`, parent_id: parent.id, item: { id: o, title: "Sicilian Option" }, quantity: l.quantity, totals: [{ type: "subtotal", amount: PRICES[o] * l.quantity }] }));
          return [parent, ...kids];
        });
        const total = lines.reduce((a: number, l: any) => a + l.totals[0].amount, 0);
        return json({ result: { structuredContent: {
          id: args.id ?? "cart_1", line_items: lines, totals: [{ type: "total", amount: total }],
          fulfillment: args.cart.fulfillment, continue_url: "https://order.storekit.com/the-nose-pizza/basket/abc",
        } } });
      }
    }
    throw new Error("Unexpected fetch " + url);
  });
}

function msg(id: string, text: string, type = "text"): Inbound {
  return { kind: "message", waId: "27820000000", name: "Sam", id, at: 0, text, type };
}
const toolUse = (name: string, input: unknown) => ({ stop_reason: "tool_use", content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id: "tu_" + name, name, input }] });
const say = (text: string) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });

let storage: FakeStorage;
let chat: TestChat;

beforeEach(() => {
  wa = []; alerts = []; sk = [];
  vi.stubGlobal("fetch", fakeFetch());
  storage = new FakeStorage();
  chat = new TestChat({ storage } as any, env);
});
afterEach(() => vi.unstubAllGlobals());

const texts = () => wa.filter((m) => m.type === "text").map((m) => m.text.body);

describe("Chat", () => {
  it("answers a burst of messages once, builds the basket and sends the order button", async () => {
    await chat.receive(msg("m1", "Hi! 2 margheritas and a sicilian cannoli"));
    await chat.receive(msg("m2", "for tomorrow 6pm, cash"));
    await chat.receive(msg("m2", "for tomorrow 6pm, cash")); // Meta retries: ignored
    expect(storage.alarm).toBe(chat.t + DEBOUNCE_MS);
    expect(wa.filter((m) => m.status === "read")).toHaveLength(2);

    chat.script = [
      toolUse("make_order", {
        items: [{ item_id: "14", quantity: 2 }, { item_id: "15", quantity: 1, option_ids: ["16"] }],
        day: "2026-12-15", time: "18:00", payment: "on_collection", kitchen_note: "extra crispy",
      }),
      say("Lekker! 2× *Classic Margherita* and a Sicilian cannoli, *R270*, Tue at 18:00 🍕 Tap *Place my order* below."),
    ];
    await chat.alarm();

    expect(chat.requests).toHaveLength(2);
    const userTurn = chat.requests[0].messages.at(-1).content as string;
    expect(userTurn).toContain("Shop clock: Mon 14 Dec 16:00");
    expect(userTurn).toContain("Hi! 2 margheritas and a sicilian cannoli\nfor tomorrow 6pm, cash");
    expect(chat.requests[0].system[1].text).toContain("14 | Classic Margherita | R115");
    expect(chat.requests[1].messages.at(-2).content[0].type).toBe("thinking");

    const create = sk.find((c) => c.name === "create_cart")!;
    expect(create.args.meta["ucp-agent"]).toBeTruthy();
    expect(create.args.cart.line_items).toEqual([{ item: { id: "14" }, quantity: 2 }, { item: { id: "15(16)" }, quantity: 1 }]);
    expect(create.args.cart.fulfillment).toEqual({ method: "Pickup", day: "2026-12-15", time: "18:00" });

    const sent = wa.filter((m) => m.type);
    expect(sent.map((m) => m.type)).toEqual(["text", "interactive"]);
    expect(sent[1].interactive.action.parameters).toEqual({ display_text: "Place my order", url: "https://order.storekit.com/the-nose-pizza/basket/abc" });
    expect(sent[1].interactive.body.text).toContain("*Total R270*");
    expect(alerts).toHaveLength(0); // the kitchen note waits for the Storekit order
    expect((await storage.get("history")) as any[]).toHaveLength(2);
    expect(storage.alarm).toBe(chat.t + FORGET_MS);

    // Storekit then tells us the order was placed.
    expect(await chat.orderPlaced({ id: "o1", code: "A1B2", total: 27000, paid: false, deliveryTime: "2026-12-15T16:00:00Z", customer: { firstName: "Sam" }, notes: "" })).toBe("confirmed");
    expect(texts().at(-1)).toBe("Order confirmed ✅ Thanks Sam! Your order number is *A1B2*, total *R270*. See you Tue 15 Dec at 18:00 🍕\nYou can pay when you collect – cash or card.");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toContain("extra crispy");
    expect(alerts[0].click).toBe("https://wa.me/27820000000");
    expect(await chat.orderPlaced({ id: "o1", code: "A1B2" })).toBe("not-from-whatsapp");
  });

  it("replaces the same basket when the order changes", async () => {
    await chat.receive(msg("m1", "one margherita tomorrow 18:00"));
    chat.script = [toolUse("make_order", { items: [{ item_id: "14", quantity: 1 }], day: "2026-12-15", time: "18:00", payment: "on_collection" }), say("Done!")];
    await chat.alarm();
    await chat.receive(msg("m2", "make it two"));
    chat.script = [toolUse("make_order", { items: [{ item_id: "14", quantity: 2 }], day: "2026-12-15", time: "18:00", payment: "on_collection" }), say("Updated!")];
    chat.t += 5000;
    await chat.alarm();
    expect(sk.filter((c) => c.name === "update_cart")[0].args.id).toBe("cart_1");
    expect(chat.requests.at(-2).messages.at(-1).content).toContain("Basket: 1× Classic Margherita – R115");
  });

  it("refuses unknown items and big orders without touching Storekit", async () => {
    await chat.receive(msg("m1", "20 margheritas"));
    chat.script = [toolUse("make_order", { items: [{ item_id: "14", quantity: 20 }, { item_id: "999", quantity: 1 }], day: "2026-12-15", time: "18:00", payment: "on_collection" }), say("Let me check")];
    await chat.alarm();
    const result = chat.requests[1].messages.at(-1).content[0].content as string;
    expect(result).toContain("No menu item with id 999");
    expect(result).toContain("20 pizzas");
    expect(sk.some((c) => c.name === "create_cart")).toBe(false);
  });

  it("hands over to the family, stays quiet, and re-alerts at most every 10 minutes", async () => {
    await chat.receive(msg("m1", "I have a nut allergy"));
    chat.script = [toolUse("hand_to_team", { reason: "allergy question", summary: "Nut allergy" }), say("Someone from the family will reply shortly 🙂")];
    await chat.alarm();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ priority: 5, title: "🙋 Sam (+27820000000) needs you" });
    expect(await storage.get("pausedUntil")).toBe(chat.t + PAUSE_MS);

    await chat.receive(msg("m2", "hello?"));
    expect(await storage.get("pending")).toEqual([]);
    expect(alerts).toHaveLength(1);
    chat.t += REALERT_MS + 1;
    await chat.receive(msg("m3", "anyone?"));
    expect(alerts).toHaveLength(2);
    expect(texts()).toHaveLength(1); // the bot said nothing more

    // The family hands it back with "#bot".
    await chat.familyReplied({ kind: "echo", waId: "27820000000", id: "e1", text: "#bot" });
    await chat.receive(msg("m4", "ok thanks, now a margherita please"));
    expect(((await storage.get("pending")) as any[]).map((p) => p.id)).toEqual(["m4"]);
  });

  it("pauses when someone in the family replies from the shop phone", async () => {
    await chat.familyReplied({ kind: "echo", waId: "27820000000", id: "e1", text: "Hi Sam, it's Mom!" });
    await chat.receive(msg("m1", "Hi Mom"));
    expect(await storage.get("pending")).toEqual([]);
    expect(((await storage.get("history")) as any[]).at(-1)).toEqual({ role: "user", content: "Hi Mom" });
  });

  it("hands over when Claude declines", async () => {
    await chat.receive(msg("m1", "something odd"));
    chat.script = [{ stop_reason: "refusal", content: [] }];
    await chat.alarm();
    expect(texts()).toEqual(["Let me get someone from the family to help you with that – they'll reply here shortly 🙂"]);
    expect(alerts[0].priority).toBe(5);
    expect(await storage.get("pausedUntil")).toBeGreaterThan(chat.t);
  });

  it("says sorry and alerts the shop phone when something breaks", async () => {
    await chat.receive(msg("m1", "hi"));
    chat.script = []; // Claude call throws
    await chat.alarm();
    expect(texts()[0]).toContain("technical hiccup");
    expect(alerts[0].title).toContain("Assistant error");
    expect(await storage.get("pending")).toEqual([]);
  });

  it("tells the shop phone about photos and voice notes", async () => {
    await chat.receive(msg("m1", "", "audio"));
    chat.script = [say("Sorry, I can only read text messages – could you type it for me? 🙏")];
    await chat.alarm();
    expect(alerts[0].title).toBe("📎 Sam (+27820000000) sent a voice note");
    expect(chat.requests[0].messages.at(-1).content).toContain("[sent a voice note – you can't open those here]");
  });

  it("resets on #reset in test mode", async () => {
    await chat.receive(msg("m1", "hi"));
    chat.script = [say("Hi!")];
    await chat.alarm();
    await chat.receive(msg("m2", "#reset"));
    expect(await storage.get("history")).toBeUndefined();
    expect(texts().at(-1)).toContain("Chat reset");
  });

  it("forgets a chat after 7 quiet days", async () => {
    await chat.receive(msg("m1", "hi"));
    chat.script = [say("Hi!")];
    await chat.alarm();
    chat.t += FORGET_MS;
    await chat.alarm();
    expect(storage.data.size).toBe(0);
    expect(storage.alarm).toBeNull();
  });
});
