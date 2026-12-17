import { centsFromPrice, niceDay } from "./util";

/** Every cart call must carry an agent profile (Storekit's UCP binding). */
const AGENT = { "ucp-agent": { profile: "https://thenosepizza.co.za/.well-known/ucp-agent.json" } };

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  cents: number;
  available: boolean;
  description: string;
}

export interface CartLine {
  id: string; // item id with options, e.g. "15(16)"
  quantity: number;
}

export interface Cart {
  id: string;
  lines: { name: string; quantity: number; cents: number; options: string[] }[];
  totalCents: number;
  slotLabel: string;
  problems: string[];
  continueUrl: string;
}

export class StorekitError extends Error {}

/** Client for Storekit's public ordering MCP endpoint (JSON-RPC over HTTP, stateless). */
export class Storekit {
  private menuCache: { at: number; items: MenuItem[]; text: string } | null = null;
  private itemCache = new Map<string, { at: number; value: unknown }>();

  constructor(private url: string, private fetcher: typeof fetch = (input, init) => fetch(input, init)) {}

  async call<T = any>(name: string, args: Record<string, unknown>): Promise<T> {
    const res = await this.fetcher(this.url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      signal: AbortSignal.timeout(10_000), // a slow shop must not leave the customer hanging
    });
    if (!res.ok) throw new StorekitError(`Storekit ${name}: HTTP ${res.status}`);
    const body: any = await res.json();
    if (body.error) throw new StorekitError(`Storekit ${name}: ${body.error.message ?? "error"}`);
    const result = body.result ?? {};
    const text = result.content?.find?.((c: any) => c.type === "text")?.text ?? "";
    if (result.isError) throw new StorekitError(text || `Storekit ${name} failed`);
    if (result.structuredContent) return result.structuredContent as T;
    try { return JSON.parse(text) as T; } catch { return text as T; }
  }

  /** Live menu and opening hours as prompt text, cached for 10 minutes. */
  async menu(now: number): Promise<{ items: MenuItem[]; text: string }> {
    if (this.menuCache && now - this.menuCache.at < 10 * 60_000) return this.menuCache;
    const [menu, venue] = await Promise.all([this.call("get_menu", {}), this.call("get_venue_info", {})]);
    const items: MenuItem[] = [];
    for (const c of menu.categories ?? []) {
      for (const i of c.items ?? []) {
        items.push({
          id: String(i.id), name: String(i.name), category: String(c.name),
          cents: centsFromPrice(i.price), available: i.available !== false,
          description: String(i.description ?? "").replace(/\s+/g, " ").trim(),
        });
      }
    }
    const hours = (venue.openingHours ?? [])
      .map((h: any) => `${h.dayOfWeek} ${h.opens}–${h.closes}`).join(", ");
    const cats = [...new Set(items.map((i) => i.category))];
    const text = [
      `ONLINE ORDERING HOURS (from Storekit): ${hours || "unknown"}. Closed on days not listed. Pickup is in 10-minute slots.`,
      "",
      "MENU (id | name | price | description):",
      ...cats.map((c) => `${c}:\n` + items.filter((i) => i.category === c)
        .map((i) => `- ${i.id} | ${i.name} | R${i.cents / 100}${i.available ? "" : " | SOLD OUT"}${i.description ? " | " + i.description : ""}`)
        .join("\n")),
    ].join("\n");
    this.menuCache = { at: now, items, text };
    return this.menuCache;
  }

  /** An item's option groups (e.g. cannoli flavours), cached for an hour. */
  async itemOptions(item: MenuItem, now: number): Promise<unknown> {
    const hit = this.itemCache.get(item.id);
    if (hit && now - hit.at < 60 * 60_000) return hit.value;
    const full: any = await this.call("get_item", { itemName: item.name, category: item.category });
    const value = {
      id: item.id, name: item.name, price: `R${item.cents / 100}`,
      choices: (full.optionGroups ?? []).map((g: any) => ({
        group: g.name, required: !!g.required, choose: g.choose,
        options: (g.options ?? []).filter((o: any) => o.available !== false)
          .map((o: any) => ({ id: String(o.id), name: o.name, extra: o.extraCost })),
      })),
    };
    this.itemCache.set(item.id, { at: now, value });
    return value;
  }

  /** Free pickup times for a day, or the next days that have any. */
  async pickupTimes(day: string | undefined): Promise<unknown> {
    if (day) {
      const r: any = await this.call("get_available_slots", { fulfillmentMethod: "Pickup", day });
      const times = (r.slots ?? []).map((s: any) => s.time);
      if (times.length) return { day, label: niceDay(day), times };
    }
    const next: any = await this.call("get_available_slots", { fulfillmentMethod: "Pickup" });
    return {
      day, times: [],
      note: day ? "No free pickup times that day." : undefined,
      next_open_days: (next.nextAvailable ?? []).map((d: any) => ({
        day: d.day, label: niceDay(d.day), first_time: d.firstSlot?.time, slots: d.slotCount,
      })),
    };
  }

  /** Create the basket, or replace the existing one. Falls back to a new basket if the old one expired. */
  async saveCart(cartId: string | undefined, lines: CartLine[], day: string, time: string): Promise<Cart> {
    const cart = {
      line_items: lines.map((l) => ({ item: { id: l.id }, quantity: l.quantity })),
      fulfillment: { method: "Pickup", day, time },
    };
    let raw: any;
    if (cartId) {
      try { raw = await this.call("update_cart", { meta: AGENT, id: cartId, cart }); }
      catch { raw = undefined; }
    }
    if (!raw?.id) raw = await this.call("create_cart", { meta: AGENT, cart });
    return toCart(raw);
  }

  async cancelCart(cartId: string): Promise<void> {
    try { await this.call("cancel_cart", { meta: AGENT, id: cartId }); } catch { /* already gone */ }
  }
}

/** Storekit's UCP cart → something short for the bot and the customer. */
export function toCart(raw: any): Cart {
  const items: any[] = raw.line_items ?? [];
  const lines = items.filter((l) => !l.parent_id).map((l) => {
    const kids = items.filter((k) => k.parent_id === l.id);
    const sub = (x: any) => (x.totals ?? []).find((t: any) => t.type === "subtotal")?.amount ?? 0;
    return {
      name: String(l.item?.title ?? l.item?.id ?? "Item"),
      quantity: Number(l.quantity ?? 1),
      cents: sub(l) + kids.reduce((a, k) => a + sub(k), 0),
      options: kids.map((k) => String(k.item?.title ?? "")).filter(Boolean),
    };
  });
  const total = (raw.totals ?? []).find((t: any) => t.type === "total")?.amount
    ?? lines.reduce((a, l) => a + l.cents, 0);
  const f = raw.fulfillment ?? {};
  return {
    id: String(raw.id ?? ""),
    lines,
    totalCents: Number(total),
    slotLabel: f.day ? `${niceDay(f.day)} at ${f.time}` : "",
    problems: (raw.messages ?? []).filter((m: any) => m.type === "error" || m.type === "warning")
      .map((m: any) => String(m.content ?? m.code ?? "problem")),
    continueUrl: String(raw.continue_url ?? ""),
  };
}
