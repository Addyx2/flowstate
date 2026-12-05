"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { requireOffice } from "@/lib/auth";
import { addMember, addMemberContact, contactSchema, endMember, MemberError, memberSchema, removeMember, updateMember } from "@/lib/package-members";

function refresh() {
  revalidatePath("/packages", "layout");
  revalidatePath("/workforce/directory");
}

async function run(work: () => Promise<string>): Promise<FormState> {
  try {
    const ok = await work();
    refresh();
    return { ok };
  } catch (error) {
    if (error instanceof MemberError) return { error: error.message };
    throw error;
  }
}

export async function addMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = memberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  return run(async () => `${(await addMember(user, String(formData.get("packageId") ?? ""), parsed.data)).name} added.`);
}

export async function updateMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = memberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  return run(async () => `${(await updateMember(user, String(formData.get("memberId") ?? ""), parsed.data)).name} saved.`);
}

const endSchema = z.object({ memberId: z.string().min(1), on: z.string().optional() });

export async function endMemberAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const parsed = endSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const on = parsed.data.on === "back" ? null : new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  await run(async () => (await endMember(user, parsed.data.memberId, on)).name);
}

export async function removeMemberAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await run(async () => {
    await removeMember(user, String(formData.get("memberId") ?? ""));
    return "Removed";
  });
}

export async function addMemberContactAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = contactSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  return run(async () => `${(await addMemberContact(user, String(formData.get("memberId") ?? ""), parsed.data)).name} added.`);
}
