"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { FormState } from "@/components/ActionForm";
import { requireOffice } from "@/lib/auth";
import { createNote, deleteNote, NoteError, parseNoteForm, updateNote } from "@/lib/notes";

function refresh() {
  revalidatePath("/watchboard");
  revalidatePath("/watchboard/notepads");
}

export async function createNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = parseNoteForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  let id: string;
  try {
    id = (await createNote(user, parsed.data)).id;
  } catch (error) {
    if (error instanceof NoteError) return { error: error.message };
    throw error;
  }
  refresh();
  redirect(`/watchboard/notepads?saved=${id}`);
}

export async function updateNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = parseNoteForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const id = String(formData.get("noteId") ?? "");
  try {
    await updateNote(user, id, parsed.data);
  } catch (error) {
    if (error instanceof NoteError) return { error: error.message };
    throw error;
  }
  refresh();
  redirect(`/watchboard/notepads?saved=${id}`);
}

export async function deleteNoteAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  try {
    await deleteNote(user, String(formData.get("noteId") ?? ""));
  } catch (error) {
    if (!(error instanceof NoteError)) throw error;
  }
  refresh();
  redirect("/watchboard/notepads");
}
