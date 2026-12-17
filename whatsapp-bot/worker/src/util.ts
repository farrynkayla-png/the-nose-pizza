const TZ = "Africa/Johannesburg";
const enc = new TextEncoder();

/** The shop's local date (YYYY-MM-DD) and time (HH:mm) for a moment in ms. */
export function shopClock(ms: number): { day: string; time: string; label: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = `${g("year")}-${g("month")}-${g("day")}`;
  const time = `${g("hour")}:${g("minute")}`;
  return { day, time, label: `${niceDay(day)} ${time}` };
}

/** "2026-12-15" → "Tue 15 Dec". */
export function niceDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-ZA", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  }).replace(",", "");
}

/** Local HH:mm in the shop's time zone for an ISO timestamp. */
export function shopTime(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? shopClock(ms).time : "";
}

/** Minor units (cents) → "R115" or "R115.50". */
export function rand(cents: number): string {
  const r = cents / 100;
  return "R" + (Number.isInteger(r) ? String(r) : r.toFixed(2));
}

/** "ZAR 115.00" → 11500 cents. */
export function centsFromPrice(price: string): number {
  const n = Number(String(price).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/**
 * Any phone format → WhatsApp id (digits, country code first).
 * South African numbers written with a leading 0 get 27 in front.
 */
export function waIdFromPhone(phone: string | undefined | null): string {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("0")) d = "27" + d.slice(1);
  return d;
}

export async function hmac(keyBytes: Uint8Array, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export function toHex(b: Uint8Array): string {
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function toBase64(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}

export function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function utf8(s: string): Uint8Array {
  return enc.encode(s);
}

/** Cut text to a length, ending with an ellipsis if it was longer. */
export function clip(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}

/**
 * Storekit signs webhooks with Svix: HMAC-SHA256 over `${id}.${timestamp}.${body}`,
 * keyed with the base64 part of the `whsec_…` secret. Rejects anything older than 5 minutes.
 */
export async function validSvix(
  secret: string | undefined,
  h: { id: string | null; timestamp: string | null; signature: string | null },
  rawBody: string,
  nowMs: number,
): Promise<boolean> {
  if (!secret || !h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  let key: Uint8Array;
  try { key = fromBase64(secret.startsWith("whsec_") ? secret.slice(6) : secret); } catch { return false; }
  const expected = toBase64(await hmac(key, `${h.id}.${h.timestamp}.${rawBody}`));
  return h.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    return version === "v1" && !!sig && safeEqual(sig, expected);
  });
}
