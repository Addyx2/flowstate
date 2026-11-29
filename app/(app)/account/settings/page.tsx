import { redirect } from "next/navigation";

// The audit log is the first Settings tab; more tabs arrive with D18 step 2.
export default function SettingsPage() {
  redirect("/account/settings/audit");
}
