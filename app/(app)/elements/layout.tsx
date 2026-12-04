import { redirect } from "next/navigation";

import { elementsOn } from "@/lib/elements-flag";

// Gateway and Peak are hidden while the pilot runs (D54).
export default function ElementsLayout({ children }: { children: React.ReactNode }) {
  if (!elementsOn()) redirect("/watchboard");
  return children;
}
