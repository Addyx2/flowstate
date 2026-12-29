// The action registry (D79): everything Assist can change, once each. The
// screens' forms, Assist's confirmed proposals and texts all come through
// runAction. To add one, write it in lib/actions; never apply a change in a
// form or a tool directly.
import { recordAudit } from "../audit";
import { isOfficeRole } from "../permissions";
import type { Action, Ctx, Outcome } from "./action";
import { caseActions } from "./cases";
import { keepUndo, snapshot } from "../undo";
import { coverActions } from "./cover";
import { decisionActions } from "./decisions";
import { personaActions } from "./persona";
import { pushbotActions } from "./pushbots";
import { roundActions } from "./rounds";
import { shiftActions } from "./shifts";

export type { Action, Actor, Ctx, Outcome, Via } from "./action";
export { LOOKUPS, runLookup } from "./lookups";

export const ACTIONS: Record<string, Action> = {
  ...shiftActions,
  ...decisionActions,
  ...coverActions,
  ...personaActions,
  ...caseActions,
  ...roundActions,
  ...pushbotActions,
};

const actionNamed = (name: string) =>
  Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined;

/** Whether someone with this role may run it. */
export const mayRun = (action: Action, role: string) =>
  isOfficeRole(role) && (!action.admin || role === "ADMIN");

/** The line someone approves, or null when it names something that isn't theirs. */
export async function describeAction(
  name: string,
  input: Record<string, unknown>,
  ctx: Ctx,
): Promise<string | null> {
  const action = actionNamed(name);
  return action && mayRun(action, ctx.user.role)
    ? action.describe(input, ctx)
    : null;
}

/** Runs one change as one person: checks they may, checks the details, does it and writes it down. */
export async function runAction(
  name: string,
  given: unknown,
  ctx: Ctx,
): Promise<Outcome> {
  const action = actionNamed(name);
  if (!action) return { ok: false, error: "Unknown action" };
  if (!mayRun(action, ctx.user.role))
    return { ok: false, error: "You don't have access to do that." };
  const parsed = action.input.safeParse(given);
  if (!parsed.success)
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the details.",
    };
  const startedAt = new Date();
  const before = action.shifts
    ? await snapshot(ctx.user.agencyId, action.shifts(parsed.data))
    : null;
  const result = await action.run(parsed.data, ctx);
  if (result.ok && before)
    result.undoId = await keepUndo(
      ctx.user,
      result.message,
      before,
      startedAt,
      result.requestId,
    );
  // The function behind some actions writes its own line; what came through Assist or a text always gets one that says so.
  if (result.ok && (ctx.via !== "form" || !action.logged))
    await recordAudit(ctx.user, {
      action: ctx.via === "form" ? action.audit : `${PREFIX[ctx.via]}.${name}`,
      summary: `${ctx.via === "assist" ? "Assist: " : ctx.via === "text" ? "By text: " : ""}${result.message}`,
      targetType: action.target,
      targetId: result.id,
    });
  return result;
}

const PREFIX = { assist: "assist", text: "pushbot" } as const;
