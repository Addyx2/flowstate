"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/ActionForm";
import { requireOffice } from "@/lib/auth";
import { createTask, setTaskDone } from "@/lib/rounds";

export async function addTask(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const due = String(formData.get("dueOn") ?? "");
  const res = await createTask(user, {
    title: String(formData.get("title") ?? ""),
    dueOn: due ? new Date(`${due}T00:00:00Z`) : null,
    objectKind: String(formData.get("objectKind") ?? "") || null,
    objectId: String(formData.get("objectId") ?? "") || null,
  });
  if (!res.ok) return { error: res.error };
  revalidatePath("/persona/rounds");
  revalidatePath("/persona");
  return { ok: res.message };
}

export async function toggleTask(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await setTaskDone(
    user,
    String(formData.get("id")),
    formData.get("done") === "yes",
  );
  revalidatePath("/persona/rounds");
  revalidatePath("/persona");
}
