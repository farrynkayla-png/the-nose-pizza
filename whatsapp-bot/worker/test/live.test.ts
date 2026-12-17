// Talks to the real Storekit shop. Run with: LIVE=1 npx vitest run test/live.test.ts
import { describe, expect, it } from "vitest";
import { Storekit } from "../src/storekit";

// Tests run in Node; the worker's types don't include Node globals.
declare const process: { env: Record<string, string | undefined> };

describe.runIf(process.env.LIVE === "1")("Storekit (live)", () => {
  it("reads the menu and slots, then creates, updates and cancels a basket", async () => {
    const sk = new Storekit("https://order.storekit.com/the-nose-pizza/api/mcp");
    const menu = await sk.menu(Date.now());
    expect(menu.text).toContain("Classic Margherita");
    const cannoli = menu.items.find((i) => i.name === "Cannoli")!;
    expect(JSON.stringify(await sk.itemOptions(cannoli, Date.now()))).toContain("Sicilian");
    const slots: any = await sk.pickupTimes(undefined);
    const day = slots.next_open_days[0].day;
    const times: any = await sk.pickupTimes(day);
    const cart = await sk.saveCart(undefined, [{ id: "14", quantity: 1 }], day, times.times.at(-1));
    expect(cart.problems).toEqual([]);
    expect(cart.continueUrl).toContain("/basket/");
    const updated = await sk.saveCart(cart.id, [{ id: "14", quantity: 2 }, { id: "15(16)", quantity: 1 }], day, times.times.at(-1));
    expect(updated.id).toBe(cart.id);
    expect(updated.totalCents).toBe(2 * 11500 + 3500 + 500);
    console.log(menu.text.split("\n")[0], "\n", updated.lines, updated.slotLabel);
    await sk.cancelCart(cart.id);
  }, 60_000);
});
