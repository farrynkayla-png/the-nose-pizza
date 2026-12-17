import { clip } from "./util";

/**
 * Push notifications to the shop phone through ntfy (free app for Android and iPhone).
 * The topic name works like a password: keep it secret.
 */
export class Alerts {
  constructor(private topic: string, private server = "https://ntfy.sh", private fetcher: typeof fetch = (input, init) => fetch(input, init)) {}

  async send(opts: { title: string; message: string; urgent?: boolean; waId?: string }): Promise<void> {
    if (!this.topic) return;
    try {
      await this.fetcher(this.server.replace(/\/$/, "") + "/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          topic: this.topic,
          title: clip(opts.title, 120),
          message: clip(opts.message, 900),
          priority: opts.urgent ? 5 : 3,
          tags: [opts.urgent ? "bell" : "pizza"],
          // Tapping the notification opens this customer's chat in WhatsApp.
          ...(opts.waId ? { click: `https://wa.me/${opts.waId}` } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      /* an alert failing must never stop the customer getting a reply */
    }
  }
}
