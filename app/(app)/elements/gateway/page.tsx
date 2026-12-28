import { ElementPage } from "@/components/ElementPage";
import { requireOffice } from "@/lib/auth";

export const metadata = { title: "Gateway reception" };
export const dynamic = "force-dynamic";

export default async function GatewayPage() {
  const user = await requireOffice();
  return <ElementPage module="gateway" user={user} />;
}
