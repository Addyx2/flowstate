"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/ActionForm";
import { runAction } from "@/lib/actions";
import { requireOffice } from "@/lib/auth";
import { coverTexts } from "@/lib/cover";

export interface Approved {
  moves: { shiftId: string; to: string }[];
  awayCarerId?: string;
  from?: string;
  to?: string;
}

/** Does the whole plan as approved, then gets a text ready for each carer. */
export async function approveCover(plan: Approved): Promise<FormState> {
  const user = await requireOffice();
  const result = await runAction("cover_shifts", plan, { user, via: "form" });
  if (!result.ok) return { error: result.error };
  for (const p of ["/shifts", "/persona", "/watchboard"]) revalidatePath(p, "layout");
  return {
    ok: `${result.message}.`,
    undoId: result.undoId,
    texts: await coverTexts(user.agencyId, plan.moves.filter((m) => m.to !== "open"), plan.awayCarerId ? { carerId: plan.awayCarerId } : undefined),
  };
}
