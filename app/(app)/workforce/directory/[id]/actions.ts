"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/ActionForm";
import { requireOffice } from "@/lib/auth";
import { addComment, caseSchema, closeCase, commentSchema, openCase, ProfileError, removeComment } from "@/lib/carer-profile";

async function run(carerId: string, work: () => Promise<string>): Promise<FormState> {
  try {
    const ok = await work();
    revalidatePath(`/workforce/directory/${carerId}`);
    return { ok };
  } catch (error) {
    if (error instanceof ProfileError) return { error: error.message };
    throw error;
  }
}

export async function openCaseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const carerId = String(formData.get("carerId") ?? "");
  const parsed = caseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  return run(carerId, async () => `Case opened: ${(await openCase(user, carerId, parsed.data)).title}`);
}

export async function closeCaseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const carerId = String(formData.get("carerId") ?? "");
  const outcome = String(formData.get("outcome") ?? "").trim() || null;
  return run(carerId, async () => ((await closeCase(user, String(formData.get("caseId") ?? ""), outcome)).status === "OPEN" ? "Case reopened." : "Case closed."));
}

export async function addCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const carerId = String(formData.get("carerId") ?? "");
  const parsed = commentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  return run(carerId, async () => {
    await addComment(user, carerId, parsed.data.body);
    return "Comment added.";
  });
}

export async function removeCommentAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await run(String(formData.get("carerId") ?? ""), async () => {
    await removeComment(user, String(formData.get("commentId") ?? ""));
    return "Removed.";
  });
}
