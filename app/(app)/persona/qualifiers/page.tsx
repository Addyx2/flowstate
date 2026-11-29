import { redirect } from "next/navigation";

// Qualifiers live under the Watchboard now (D30).
export default function OldQualifiers() {
  redirect("/watchboard/qualifiers");
}
