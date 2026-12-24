"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { requireOffice } from "@/lib/auth";
import {
  addStep,
  addUpdate,
  openCase,
  setDetails,
  setStage,
  setStep,
} from "@/lib/cases";

const optional = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.string().max(64).optional(),
);

const newSchema = z.object({
  category: z.enum([
    "ATTENDANCE",
    "MEDICATION",
    "SAFEGUARDING",
    "ACCIDENT",
    "COMPLAINT",
    "CONDUCT",
    "ACCESS",
    "OTHER",
  ]),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
  title: z.string().trim().min(3, "Give the case a short title").max(120),
  summary: z.string().trim().max(2000).optional(),
  occurredAt: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().optional(),
  ),
  packageId: optional,
  carerId: optional,
  shiftId: optional,
  ownerId: optional,
  careRecordRef: z.string().trim().max(120).optional(),
});

const fail = (e: unknown): FormState => ({
  error: e instanceof Error ? e.message : "That didn't work. Try again.",
});

export async function reportCase(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const parsed = newSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  let id: string;
  try {
    const { occurredAt, ...rest } = parsed.data;
    const created = await openCase(user, {
      ...rest,
      occurredAt: occurredAt ? new Date(occurredAt) : undefined,
    });
    id = created.id;
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/cases");
  redirect(`/cases/${id}`);
}

const done = (id: string) => {
  revalidatePath(`/cases/${id}`);
  revalidatePath("/cases");
};

export async function moveStage(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const id = String(formData.get("id"));
  const stage = z
    .enum(["REPORTED", "INVESTIGATING", "ACTION", "RESOLVED"])
    .safeParse(formData.get("stage"));
  if (!stage.success) return { error: "Choose a stage." };
  try {
    await setStage(
      user,
      id,
      stage.data,
      (formData.get("outcome") as string | null) ?? null,
    );
  } catch (e) {
    return fail(e);
  }
  done(id);
  return { ok: "Moved." };
}

export async function toggleStep(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await setStep(
    user,
    String(formData.get("stepId")),
    formData.get("done") === "yes",
  );
  done(String(formData.get("id")));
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
  const user = await requireOffice();
  const id = String(formData.get("id"));
  try {
    await addUpdate(user, id, String(formData.get("body") ?? ""));
  } catch (e) {
    return fail(e);
  }
  done(id);
  return { ok: "Added." };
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
