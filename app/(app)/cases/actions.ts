"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { runAction } from "@/lib/actions";
import { formInput } from "@/lib/actions/schema";
import { requireOffice } from "@/lib/auth";
import { addStep, setDetails } from "@/lib/cases";

const fail = (e: unknown): FormState => ({
  error: e instanceof Error ? e.message : "That didn't work. Try again.",
});

export async function reportCase(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const res = await runAction("open_case", formInput(formData), {
    user,
    via: "form",
  });
  if (!res.ok) return { error: res.error };
  revalidatePath("/cases");
  redirect(`/cases/${res.id}`);
}

const done = (id: string) => {
  revalidatePath(`/cases/${id}`);
  revalidatePath("/cases");
};

/** Runs a change to one Case from the registry, as Assist's confirmed ones are (D79). */
async function act(
  formData: FormData,
  name: string,
  input: Record<string, unknown>,
  ok: string,
): Promise<FormState> {
  const user = await requireOffice();
  const res = await runAction(name, input, { user, via: "form" });
  if (!res.ok) return { error: res.error };
  done(String(formData.get("id")));
  return { ok };
}

export async function moveStage(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return act(
    formData,
    "case_stage",
    {
      caseId: formData.get("id"),
      stage: formData.get("stage"),
      outcome: String(formData.get("outcome") ?? "") || undefined,
    },
    "Moved.",
  );
}

export async function toggleStep(formData: FormData): Promise<void> {
  await act(
    formData,
    "case_step",
    { stepId: formData.get("stepId"), done: formData.get("done") === "yes" },
    "Saved.",
  );
}

export async function newStep(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const id = String(formData.get("id"));
  try {
    await addStep(user, id, String(formData.get("text") ?? ""));
  } catch (e) {
    return fail(e);
  }
  done(id);
  return { ok: "Step added." };
}

export async function postUpdate(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return act(
    formData,
    "case_update",
    { caseId: formData.get("id"), update: String(formData.get("body") ?? "") },
    "Added.",
  );
}

export async function saveDetails(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const id = String(formData.get("id"));
  const severity = z
    .enum(["LOW", "MEDIUM", "HIGH"])
    .safeParse(formData.get("severity"));
  const due = String(formData.get("dueOn") ?? "");
  try {
    await setDetails(user, id, {
      ownerId: String(formData.get("ownerId") ?? "") || null,
      severity: severity.success ? severity.data : undefined,
      careRecordRef: String(formData.get("careRecordRef") ?? ""),
      dueOn: due ? new Date(due) : null,
    });
  } catch (e) {
    return fail(e);
  }
  done(id);
  return { ok: "Saved." };
}
