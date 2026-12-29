"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/ActionForm";
import { runAction } from "@/lib/actions";
import { formInput } from "@/lib/actions/schema";
import { requireOffice } from "@/lib/auth";

async function act(name: string, input: unknown): Promise<FormState> {
  const user = await requireOffice();
  const r = await runAction(name, input, { user, via: "form" });
  revalidatePath("/persona/memory");
  return r.ok ? { ok: `${r.message}.` } : { error: r.error };
}

export const rememberAction = async (_: FormState, form: FormData) => act("remember", formInput(form));
export const forgetAction = async (_: FormState, form: FormData) => act("forget", formInput(form));
export const tuneAction = async (_: FormState, form: FormData) => act("tune_suggestions", formInput(form));
