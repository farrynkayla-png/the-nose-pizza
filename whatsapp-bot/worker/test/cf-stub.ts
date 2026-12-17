// Stand-in for Cloudflare's runtime module when tests run in Node.
export class DurableObject<E = unknown> {
  constructor(public ctx: any, public env: E) {}
}
