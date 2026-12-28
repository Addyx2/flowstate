"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/ActionForm";
import { runAction } from "@/lib/actions";
import { formInput } from "@/lib/actions/schema";
import { requireOffice } from "@/lib/auth";
import { setTaskDone } from "@/lib/rounds";

export async function addTask(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const res = await runAction("round_task", formInput(formData), {
    user,
    via: "form",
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
