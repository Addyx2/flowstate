// Which AI answers Assist (D78, D101). Claude unless AI_PROVIDER names another one
// that has a key; if the first can't answer, the next with a key does.
import { anthropic } from "./anthropic";
import { gateway } from "./gateway";
import { google } from "./google";
import { openai } from "./openai";
import {
  AiNotSetUp,
  type AiMessage,
  type Job,
  type Provider,
  type Result,
  type Step,
  type ToolSpec,
  type Turn,
} from "./types";

export { AiError, AiNotSetUp } from "./types";
export type { AiMessage, Job, Provider, ToolSpec } from "./types";

const PROVIDERS: Provider[] = [anthropic, gateway, openai, google];

/** Everyone with a key, the usual one first. */
export function lineUp(): Provider[] {
  const all = PROVIDERS.filter((p) => p.available());
  const usual = all.find((p) => p.id === process.env.AI_PROVIDER);
  return usual ? [usual, ...all.filter((p) => p !== usual)] : all;
}

export const aiAvailable = () => lineUp().length > 0;

export interface TurnOptions {
  job: Job;
  system: string;
  context: string;
  messages: AiMessage[];
  tools: ToolSpec[];
  /** The most times the AI is asked in one turn. */
  maxCalls: number;
  run: (
    name: string,
    input: unknown,
  ) => Promise<{ content: string; isError: boolean }>;
  /** Only these, in order. Tests pass a stand-in. */
  providers?: Provider[];
}

export type TurnEnd =
  | { end: "answered"; text: string }
  | { end: "refused" }
  | { end: "too_many_steps" };

/** Runs one tool-using turn and gives back what the AI said. */
export async function aiTurn(opts: TurnOptions): Promise<TurnEnd> {
  const providers = opts.providers ?? lineUp();
  if (!providers.length) throw new AiNotSetUp();
  let turn: Turn | null = null;
  let step: Step | null = null;
  // Another provider steps in only before any tool has run: after that,
  // starting again could propose the same change twice.
  for (const [i, p] of providers.entries()) {
    turn = p.start({
      job: opts.job,
      model: p.model(opts.job),
      system: opts.system,
      context: opts.context,
      messages: opts.messages,
      tools: opts.tools,
      maxTokens: 16_000,
    });
    try {
      step = await turn.next();
      break;
    } catch (error) {
      if (i === providers.length - 1) throw error;
      console.error(
        JSON.stringify({
          event: "ai_provider_failed",
          company: p.company,
          next: providers[i + 1]!.company,
          error: String(error).slice(0, 300),
        }),
      );
    }
  }
  for (let asked = 1; turn && step; asked++) {
    if (step.stop === "refused") return { end: "refused" };
    if (step.stop === "cut" || (step.stop === "done" && !step.calls.length))
      return { end: "answered", text: step.text };
    const results: Result[] = [];
    for (const call of step.calls)
      results.push({ call, ...(await opts.run(call.name, call.input)) });
    if (asked >= opts.maxCalls) break;
    step = await turn.next(results);
  }
  return { end: "too_many_steps" };
}

/** Some AIs send null for a field they mean to leave out. */
export const withoutNulls = (input: unknown): unknown =>
  input && typeof input === "object" && !Array.isArray(input)
    ? Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null))
    : input;
