import type Anthropic from "@anthropic-ai/sdk";
import { RULES } from "./prompt";

/** The tools the bot can use. Keep this list in a fixed order so the prompt cache stays valid. */
export const TOOLS: Anthropic.Tool[] = [
  {
    name: "get_pickup_times",
    description: "Free pickup times. Give a day to get that day's free 10-minute slots; leave it out to get the next days that are open.",
    input_schema: {
      type: "object",
      properties: { day: { type: "string", description: "YYYY-MM-DD (shop's local date)." } },
    },
  },
  {
    name: "get_item_options",
    description: "The choices an item needs or offers (e.g. cannoli flavour, focaccia with or without cheese), with their option ids and extra cost.",
    input_schema: {
      type: "object",
      properties: { item_id: { type: "string", description: "Item id from the MENU." } },
      required: ["item_id"],
    },
  },
  {
    name: "make_order",
    description: "Build (or replace) the customer's basket in our online shop for pickup. Always send the WHOLE order. After it works, a 'Place my order' button is sent to the customer automatically.",
    input_schema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              item_id: { type: "string", description: "Item id from the MENU." },
              quantity: { type: "integer", minimum: 1 },
              option_ids: { type: "array", items: { type: "string" }, description: "Option ids from get_item_options, if the item has choices." },
            },
            required: ["item_id", "quantity"],
          },
        },
        day: { type: "string", description: "Pickup day, YYYY-MM-DD." },
        time: { type: "string", description: "Pickup time HH:mm, one returned by get_pickup_times." },
        payment: { type: "string", enum: ["on_collection", "yoco_link"], description: "on_collection = cash or card when they collect; yoco_link = the family sends a Yoco payment link." },
        kitchen_note: { type: "string", description: "Anything the kitchen must know, e.g. 'no olives on the Greek Boy', 'lasagne cold to bake at home'." },
      },
      required: ["items", "day", "time", "payment"],
    },
  },
  {
    name: "note_for_team",
    description: "Pass a short message to the family's shop phone. You keep chatting with the customer.",
    input_schema: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
  },
  {
    name: "hand_to_team",
    description: "Ask the family to take over this chat. You stop replying until they're done.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Short reason, e.g. 'allergy question', 'complaint', 'event booking'." },
        summary: { type: "string", description: "One or two lines the family should know before replying." },
      },
      required: ["reason", "summary"],
    },
  },
];

export type CreateMessage = (p: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;

export interface TurnInput {
  model: string;
  menuText: string;
  history: Anthropic.MessageParam[];
  userText: string;
  runTool: (name: string, input: any) => Promise<string>;
  maxRounds?: number;
}

export interface TurnResult {
  reply: string;
  /** true when Claude declined, ran out of rounds or gave no text: hand the chat to the family. */
  failed: boolean;
  calls: string[];
}

/** One customer turn: ask Claude, run any tools it asks for, and return the reply to send. */
export async function runTurn(create: CreateMessage, t: TurnInput): Promise<TurnResult> {
  const messages: Anthropic.MessageParam[] = [...t.history, { role: "user", content: t.userText }];
  const calls: string[] = [];
  const rounds = t.maxRounds ?? 6;

  for (let round = 0; round < rounds; round++) {
    const res = await create({
      model: t.model,
      max_tokens: 2048,
      output_config: { effort: "low" },
      system: [
        { type: "text", text: RULES },
        { type: "text", text: t.menuText, cache_control: { type: "ephemeral" } },
      ],
      tools: TOOLS,
      messages,
    });

    if (res.stop_reason === "refusal") return { reply: "", failed: true, calls };

    if (res.stop_reason === "tool_use") {
      // Append the assistant turn exactly as returned (thinking blocks included).
      messages.push({ role: "assistant", content: res.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const block of res.content) {
        if (block.type !== "tool_use") continue;
        calls.push(block.name);
        let out: string;
        let isError = false;
        try {
          out = await t.runTool(block.name, block.input);
        } catch (e) {
          out = `Tool failed: ${(e as Error).message}. Tell the customer you'll check, and use hand_to_team if it keeps failing.`;
          isError = true;
        }
        results.push({ type: "tool_result", tool_use_id: block.id, content: out, ...(isError ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: results });
      continue;
    }

    const reply = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text).join("\n").trim();
    return { reply, failed: !reply, calls };
  }
  return { reply: "", failed: true, calls };
}
