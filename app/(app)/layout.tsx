import { cookies } from "next/headers";

import { AppSidebar } from "@/components/AppSidebar";
import { AssistPanel } from "@/components/assist/AssistPanel";
import { DemoBar } from "@/components/DemoBar";
import { CommandPalette } from "@/components/CommandPalette";
import { requireOffice } from "@/lib/auth";
import { sectionChoices, SECTIONS_COOKIE, startsWide, WIDE_COOKIE } from "@/lib/sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireOffice();
  const jar = await cookies();
  return (
    <div className="min-h-screen lg:flex">
      <AppSidebar
        user={{ name: user.name, role: user.role, agency: user.agency.name, demo: !!user.agency.demoForId }}
        initialWide={startsWide(jar.get(WIDE_COOKIE)?.value)}
        initialSections={sectionChoices(jar.get(SECTIONS_COOKIE)?.value)}
      />
      <main className="min-w-0 flex-1">
        {user.agency.demoForId ? <DemoBar /> : null}
        {children}
      </main>
      <CommandPalette role={user.role} />
      <AssistPanel firstName={user.name.split(" ")[0] ?? user.name} />
    </div>
  );
}
