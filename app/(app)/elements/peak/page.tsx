import { ElementPage } from "@/components/ElementPage";
import { requireOffice } from "@/lib/auth";

export const metadata = { title: "Peak" };
export const dynamic = "force-dynamic";

export default async function PeakPage() {
  const user = await requireOffice();
  return <ElementPage module="peak" user={user} />;
}
