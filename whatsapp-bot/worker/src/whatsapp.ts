import { clip, hmac, safeEqual, toHex, utf8 } from "./util";

/** Sends messages through the WhatsApp Cloud API. */
export class WhatsApp {
  constructor(
    private token: string,
    private phoneNumberId: string,
    private version = "v23.0",
    private fetcher: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  private async post(body: Record<string, unknown>): Promise<void> {
    const res = await this.fetcher(`https://graph.facebook.com/${this.version}/${this.phoneNumberId}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`WhatsApp send failed: HTTP ${res.status} ${clip(await res.text(), 300)}`);
  }

  text(to: string, body: string): Promise<void> {
    return this.post({ recipient_type: "individual", to, type: "text", text: { body: clip(body, 4000), preview_url: false } });
  }

  /** A message with one button that opens a link (the "Place my order" button). */
  button(to: string, body: string, label: string, url: string): Promise<void> {
    return this.post({
      recipient_type: "individual", to, type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: clip(body, 1024) },
        action: { name: "cta_url", parameters: { display_text: clip(label, 20), url } },
      },
    });
  }

  /** Blue ticks plus "typing…" while the bot works (the indicator clears itself after ~25s or on reply). */
  async readAndTyping(messageId: string): Promise<void> {
    try {
      await this.post({ status: "read", message_id: messageId, typing_indicator: { type: "text" } });
    } catch { /* cosmetic – never block a reply on it */ }
  }
}

/** Meta signs each webhook body with the app secret: header `X-Hub-Signature-256: sha256=<hex>`. */
export async function validMetaSignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const expected = "sha256=" + toHex(await hmac(utf8(appSecret), rawBody));
  return safeEqual(expected, header);
}

export interface Inbound {
  kind: "message";
  waId: string;
  name: string;
  id: string;
  at: number; // ms
  text: string; // empty when the customer sent something we can't read (photo, voice note…)
  type: string;
}

export interface Echo {
  kind: "echo";
  waId: string; // the customer the family replied to
  id: string;
  text: string;
}

/** Pull customer messages and the family's replies (coexistence echoes) out of a Meta webhook body. */
export function parseMetaWebhook(body: any, phoneNumberId: string): (Inbound | Echo)[] {
  const out: (Inbound | Echo)[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const v = change?.value ?? {};
      if (v.metadata?.phone_number_id && String(v.metadata.phone_number_id) !== String(phoneNumberId)) continue;
      if (change.field === "messages") {
        const names = new Map<string, string>((v.contacts ?? []).map((c: any) => [String(c.wa_id), String(c.profile?.name ?? "")]));
        for (const m of v.messages ?? []) {
          const waId = String(m.from ?? "");
          if (!waId || !m.id) continue;
          out.push({
            kind: "message", waId, name: names.get(waId) ?? "", id: String(m.id),
            at: Number(m.timestamp ?? 0) * 1000, type: String(m.type ?? ""), text: messageText(m),
          });
        }
      } else if (change.field === "smb_message_echoes") {
        for (const m of v.message_echoes ?? []) {
          const waId = String(m.to ?? "");
          if (!waId || !m.id) continue;
          out.push({ kind: "echo", waId, id: String(m.id), text: messageText(m) });
        }
      }
    }
  }
  return out;
}

function messageText(m: any): string {
  switch (m.type) {
    case "text": return String(m.text?.body ?? "").trim();
    case "button": return String(m.button?.text ?? "").trim();
    case "interactive":
      return String(m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "").trim();
    case "location": return "[Shared a location]";
    default: return "";
  }
}
