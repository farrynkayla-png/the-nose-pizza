import type { Env } from "./env";
import { safeEqual, validSvix, waIdFromPhone } from "./util";
import { parseMetaWebhook, validMetaSignature } from "./whatsapp";

export { Chat } from "./chat";

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    // ---- WhatsApp (Meta) ----
    if (url.pathname === "/webhook") {
      if (req.method === "GET") {
        // Meta checks the URL once when you save it in the app dashboard.
        const ok = url.searchParams.get("hub.mode") === "subscribe"
          && !!env.META_VERIFY_TOKEN
          && safeEqual(url.searchParams.get("hub.verify_token") ?? "", env.META_VERIFY_TOKEN);
        return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("Forbidden", { status: 403 });
      }
      if (req.method === "POST") {
        const raw = await req.text();
        if (!(await validMetaSignature(raw, req.headers.get("x-hub-signature-256"), env.META_APP_SECRET))) {
          return new Response("Bad signature", { status: 401 });
        }
        let body: unknown;
        try { body = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
        for (const ev of parseMetaWebhook(body, env.PHONE_NUMBER_ID)) {
          const chat = env.CHAT.get(env.CHAT.idFromName(ev.waId));
          ctx.waitUntil(ev.kind === "message" ? chat.receive(ev) : chat.familyReplied(ev));
        }
        return new Response("ok"); // answer Meta straight away; the chat replies on its own
      }
    }

    // ---- Storekit: a new order was placed ----
    if (url.pathname === "/storekit" && req.method === "POST") {
      const raw = await req.text();
      const ok = await validSvix(env.STOREKIT_WEBHOOK_SECRET, {
        id: req.headers.get("svix-id"),
        timestamp: req.headers.get("svix-timestamp"),
        signature: req.headers.get("svix-signature"),
      }, raw, Date.now());
      if (!ok) return new Response("Bad signature", { status: 401 });
      let body: any;
      try { body = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
      const order = body?.event === "order.created.v2" ? body.data : null;
      const waId = waIdFromPhone(order?.customer?.phone);
      if (order && waId) {
        const chat = env.CHAT.get(env.CHAT.idFromName(waId));
        ctx.waitUntil(chat.orderPlaced(order));
      }
      return new Response("ok");
    }

    if (url.pathname === "/") return new Response("The Nose Pizza WhatsApp assistant is running 🍕");
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
