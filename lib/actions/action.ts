import { z } from "zod";

// What every action is made of (D79). An action is one change to an
// organisation's records. The screens' forms, Assist, texts and Gateway all run
// it through runAction (lib/actions/index.ts), so it follows the same rules
// and permissions and leaves the same audit line however it was asked for.

export interface Actor {
  id: string;
  agencyId: string;
  email: string;
  role: string;
}

/** How it was asked for. Only `form` is someone pressing the button for it. */
export type Via = "form" | "assist" | "text";

export interface Ctx {
  user: Actor;
  via: Via;
}

export type Outcome =
  | {
      ok: true;
      message: string;
      id?: string;
      /** Time off this change added, so undoing takes it away again. */
      requestId?: string;
      /** Set when it can be undone (D94). */
      undoId?: string;
    }
  | { ok: false; error: string };

export interface Action {
  /** For Assist: what it does and what each field means. */
  description: string;
  input: z.ZodObject<z.ZodRawShape>;
  /** The audit line's action when a form runs it, such as "shift.book". */
  audit: string;
  /** What it changes, for the audit line. */
  target?: string;
  /** The function behind it writes its own audit line. */
  logged?: boolean;
  /** Only an admin may run it. */
  admin?: boolean;
  /** The shifts it changes, so it can be undone. */
  shifts?: (input: Record<string, any>) => string[];
  /** Not offered to an AI. */
  hidden?: boolean;
  /** The line shown for approval, or null if the ids aren't this organisation's. */
  describe: (
    input: Record<string, any>,
    ctx: Ctx,
  ) => Promise<string | null>;
  run: (input: Record<string, any>, ctx: Ctx) => Promise<Outcome>;
}

export interface Lookup {
  description: string;
  input: z.ZodObject<z.ZodRawShape>;
}

export const id = z.string().min(1).max(64);
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date")
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Choose a date");
export const hhmm = (message: string) =>
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, message);

/** Runs something that throws what's wrong, in words, as an outcome. */
export async function attempt(work: () => Promise<Outcome>): Promise<Outcome> {
  try {
    return await work();
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "That didn't work. Try again.",
    };
  }
}
