import { redirect } from "next/navigation";

// Qualifiers are a tab on every Object now (D66), not a page of their own.
export default function OldQualifiers() {
  redirect("/watchboard#qualifiers");
}
