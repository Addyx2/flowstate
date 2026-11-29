import Link from "next/link";

import { getSessionUser } from "@/lib/auth";
import { signupMode } from "@/lib/signup";

import { Wizard } from "./Wizard";

export const metadata = { title: "Set up your organisation" };
export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const user = await getSessionUser();
  const mode = signupMode();
  const adding = user?.role === "ADMIN";

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-14">
      <div className="w-full max-w-lg">
        <Link href="/login" className="font-serif text-[28px]">
          Flowstate
        </Link>
        <h1 className="mt-8 font-serif text-[34px] leading-tight">{adding ? "Add your carers" : "Set up your organisation"}</h1>
        <p className="mt-1 text-[14px] text-muted">{adding ? "Paste your carers list to start onboarding. You can add more later." : "Your account first, then your carers. About two minutes."}</p>
        <div className="mt-6 rounded-2xl border border-line bg-card p-7">
          {mode === "closed" && !adding ? (
            <p className="text-[14px] text-muted">Flowstate is in a pilot. To set up an organisation, ask Aultrum for an invite code.</p>
          ) : (
            <Wizard key={adding ? "carers" : "org"} startedWithSession={adding} needsCode={mode === "code"} />
          )}
        </div>
      </div>
    </main>
  );
}
