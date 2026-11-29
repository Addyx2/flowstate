import { AppSidebar } from "@/components/AppSidebar";
import { AssistPanel } from "@/components/assist/AssistPanel";
import { CommandPalette } from "@/components/CommandPalette";
import { requireOffice } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireOffice();
  return (
    <div className="min-h-screen lg:flex">
      <AppSidebar user={{ name: user.name, role: user.role, agency: user.agency.name }} />
      <main className="min-w-0 flex-1">{children}</main>
      <CommandPalette role={user.role} />
      <AssistPanel firstName={user.name.split(" ")[0] ?? user.name} />
    </div>
  );
}
