import { describe, expect, it } from "vitest";
import { runTurn } from "../src/claude";
import { toCart } from "../src/storekit";
import { hmac, shopClock, toBase64, toHex, utf8, validSvix, waIdFromPhone } from "../src/util";
import { parseMetaWebhook, validMetaSignature } from "../src/whatsapp";

describe("Meta webhook", () => {
  it("accepts a correct X-Hub-Signature-256 and rejects others", async () => {
    const body = '{"hello":"world"}';
    const sig = "sha256=" + toHex(await hmac(utf8("app-secret"), body));
    expect(await validMetaSignature(body, sig, "app-secret")).toBe(true);
    expect(await validMetaSignature(body + " ", sig, "app-secret")).toBe(false);
    expect(await validMetaSignature(body, sig, "other")).toBe(false);
    expect(await validMetaSignature(body, null, "app-secret")).toBe(false);
  });

  it("reads customer messages and family echoes, and ignores other numbers and statuses", () => {
    const body = {
      entry: [{
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "111" },
              contacts: [{ wa_id: "27820000000", profile: { name: "Sam" } }],
              messages: [
                { from: "27820000000", id: "m1", timestamp: "1765800000", type: "text", text: { body: " Hi! " } },
                { from: "27820000000", id: "m2", timestamp: "1765800001", type: "image", image: {} },
                { from: "27820000000", id: "m3", timestamp: "1765800002", type: "interactive", interactive: { button_reply: { title: "Yes" } } },
              ],
              statuses: [{ id: "s1", status: "read" }],
            },
          },
          { field: "messages", value: { metadata: { phone_number_id: "999" }, messages: [{ from: "1", id: "x", type: "text", text: { body: "not ours" } }] } },
          { field: "smb_message_echoes", value: { metadata: { phone_number_id: "111" }, message_echoes: [{ from: "27768408971", to: "27820000000", id: "e1", type: "text", text: { body: "Hi Sam, Mom here" } }] } },
        ],
      }],
    };
    const ev = parseMetaWebhook(body, "111");
    expect(ev).toEqual([
      { kind: "message", waId: "27820000000", name: "Sam", id: "m1", at: 1765800000000, type: "text", text: "Hi!" },
      { kind: "message", waId: "27820000000", name: "Sam", id: "m2", at: 1765800001000, type: "image", text: "" },
      { kind: "message", waId: "27820000000", name: "Sam", id: "m3", at: 1765800002000, type: "interactive", text: "Yes" },
      { kind: "echo", waId: "27820000000", id: "e1", text: "Hi Sam, Mom here" },
    ]);
  });
});

describe("Storekit webhook signature (Svix)", () => {
  const secretBytes = utf8("0123456789abcdef0123456789abcdef");
  const secret = "whsec_" + toBase64(secretBytes);

  it("accepts a valid v1 signature and rejects tampered, stale or unsigned ones", async () => {
    const now = 1_765_800_000_000;
    const ts = String(Math.floor(now / 1000));
    const body = '{"event":"order.created.v2","data":{}}';
    const sig = toBase64(await hmac(secretBytes, `msg_1.${ts}.${body}`));
    const h = { id: "msg_1", timestamp: ts, signature: `v1,bogus v1,${sig}` };
    expect(await validSvix(secret, h, body, now)).toBe(true);
    expect(await validSvix(secret, h, body + "x", now)).toBe(false);
    expect(await validSvix(secret, h, body, now + 10 * 60_000)).toBe(false);
    expect(await validSvix(undefined, h, body, now)).toBe(false);
    expect(await validSvix(secret, { ...h, signature: null }, body, now)).toBe(false);
  });
});

describe("helpers", () => {
  it("turns phone numbers into WhatsApp ids", () => {
    expect(waIdFromPhone("076 840 8971")).toBe("27768408971");
    expect(waIdFromPhone("+27 76 840 8971")).toBe("27768408971");
    expect(waIdFromPhone("0027768408971")).toBe("27768408971");
    expect(waIdFromPhone(undefined)).toBe("");
  });

  it("uses the shop's time zone", () => {
    // 15 Dec 2026 16:30 UTC = 18:30 in Gqeberha
    expect(shopClock(Date.UTC(2026, 11, 15, 16, 30))).toEqual({ day: "2026-12-15", time: "18:30", label: "Tue 15 Dec 18:30" });
  });

  it("summarises a real Storekit cart, folding options into their item", () => {
    const raw = {
      id: "cart_1",
      line_items: [
        { id: "15:2(16)", item: { id: "15(16)", title: "Cannoli", price: 3500 }, quantity: 2, totals: [{ type: "subtotal", amount: 7000 }] },
        { id: "15:2(16)#0", parent_id: "15:2(16)", item: { id: "16", title: "Sicilian Option", price: 500 }, quantity: 2, totals: [{ type: "subtotal", amount: 1000 }] },
        { id: "14:1", item: { id: "14", title: "Classic Margherita", price: 11500 }, quantity: 1, totals: [{ type: "subtotal", amount: 11500 }] },
      ],
      totals: [{ type: "subtotal", amount: 19500 }, { type: "total", amount: 19500 }],
      fulfillment: { method: "Pickup", day: "2026-12-15", time: "19:50" },
      messages: [{ type: "error", content: "Something is wrong" }],
      continue_url: "https://order.storekit.com/the-nose-pizza/basket/x",
    };
    expect(toCart(raw)).toEqual({
      id: "cart_1",
      lines: [
        { name: "Cannoli", quantity: 2, cents: 8000, options: ["Sicilian Option"] },
        { name: "Classic Margherita", quantity: 1, cents: 11500, options: [] },
      ],
      totalCents: 19500,
      slotLabel: "Tue 15 Dec at 19:50",
      problems: ["Something is wrong"],
      continueUrl: "https://order.storekit.com/the-nose-pizza/basket/x",
    });
  });
});

describe("Claude tool loop", () => {
  it("runs tools, passes the assistant turn back unchanged, and returns the final text", async () => {
    const seen: any[] = [];
    const first = {
      stop_reason: "tool_use",
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "tool_use", id: "tu_1", name: "get_pickup_times", input: { day: "2026-12-15" } },
      ],
    };
    const second = { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "", signature: "s2" }, { type: "text", text: "18:00 is free 🍕" }] };
    const create = async (p: any) => {
      seen.push(structuredClone(p));
      return (seen.length === 1 ? first : second) as any;
    };
    const res = await runTurn(create, {
      model: "claude-haiku-5-5", menuText: "MENU", history: [{ role: "user", content: "hi" }, { role: "assistant", content: "Hello!" }],
      userText: "[clock]\n6pm Tuesday?", runTool: async (n, i) => `${n}:${i.day}`,
    });
    expect(res).toEqual({ reply: "18:00 is free 🍕", failed: false, calls: ["get_pickup_times"] });
    expect(seen[0].output_config).toEqual({ effort: "low" });
    expect(seen[0]).not.toHaveProperty("temperature");
    expect(seen[0].system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(seen[1].messages.at(-2)).toEqual({ role: "assistant", content: first.content });
    expect(seen[1].messages.at(-1)).toEqual({ role: "user", content: [{ type: "tool_result", tool_use_id: "tu_1", content: "get_pickup_times:2026-12-15" }] });
    expect(seen[1].messages.at(-1).role).toBe("user");
  });

  it("reports a refusal or a tool loop that never ends as failed", async () => {
    const refusal = async () => ({ stop_reason: "refusal", content: [] }) as any;
    expect((await runTurn(refusal, { model: "m", menuText: "", history: [], userText: "x", runTool: async () => "" })).failed).toBe(true);
    const loop = async () => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t", name: "note_for_team", input: {} }] }) as any;
    const r = await runTurn(loop, { model: "m", menuText: "", history: [], userText: "x", runTool: async () => "ok", maxRounds: 3 });
    expect(r).toEqual({ reply: "", failed: true, calls: ["note_for_team", "note_for_team", "note_for_team"] });
  });
});
