import { redirect } from "next/navigation";

// The audit log is the first Settings tab.
export default function SettingsPage() {
  redirect("/account/settings/audit");
}
