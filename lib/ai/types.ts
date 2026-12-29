// What Assist says to an AI, whichever company made it. Each provider turns
// this into its own format and keeps its own record of the turn while it runs
// (reasoning and signatures that go back exactly as they came), so nothing
// outside lib/ai knows which one is answering. Ported from Tenurage (D78).

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  schema: Record<string, unknown>;
}

export interface Call {
  id: string;
  name: string;
  input: unknown;
}

export interface Result {
  call: Call;
  content: string;
  isError: boolean;
}

export interface Step {
  text: string;
  calls: Call[];
  /** refused: the AI wouldn't answer. cut: it ran out of room, so its last call may be incomplete. retry: nothing usable came back, ask again. */
  stop: "done" | "refused" | "cut" | "retry";
}

/** chat: someone is waiting and it may propose changes. routine: read and report on a schedule. */
export type Job = "chat" | "routine";

export interface Ask {
  job: Job;
  model: string;
  /** The same for everyone, so it can be cached. */
  system: string;
  /** This call's own instructions: today's date, the person's rules. */
  context: string;
  messages: AiMessage[];
  tools: ToolSpec[];
  maxTokens: number;
}

/** One turn in progress: next() asks for a step, with the results of the calls in the last one. */
export interface Turn {
  next: (results?: Result[]) => Promise<Step>;
}

export interface Provider {
  id: "anthropic" | "gateway" | "openai" | "google";
  /** Who runs it. */
  company: string;
  available: () => boolean;
  model: (job: Job) => string;
  start: (ask: Ask) => Turn;
}

export class AiError extends Error {
  constructor(
    readonly company: string,
    /** The HTTP status, or 0 when it never answered. */
    readonly status: number,
    detail: string,
  ) {
    super(`${company} ${status}: ${detail}`);
    this.name = "AiError";
  }
}

/** No provider has a key on this deployment. */
export class AiNotSetUp extends Error {
  constructor() {
    super("No AI is set up on this deployment.");
    this.name = "AiNotSetUp";
  }
}
