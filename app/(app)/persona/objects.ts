"use server";

import { requireOffice } from "@/lib/auth";
import { isObjectKind, listObjects, type ObjectRef } from "@/lib/objects";

/** Objects of one kind for Associate's picker (D73). */
export async function searchObjects(
  kind: string,
  q: string,
): Promise<ObjectRef[]> {
  const user = await requireOffice();
  if (!isObjectKind(kind)) return [];
  return listObjects(user.agencyId, kind, String(q ?? "").slice(0, 60));
}
