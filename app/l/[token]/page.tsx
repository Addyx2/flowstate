import { fmtRange } from "@/lib/format";
import { openLink, postcodeArea } from "@/lib/links";
import { packageLabel, packageType } from "@/lib/package-types";

import { PraiseForm, ShiftResponseForm } from "./Forms";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Flowstate", robots: { index: false, follow: false } };

function Shell({ agency, children }: { agency?: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen px-4 py-12">
      <div className="mx-auto max-w-md">
        <p className="mb-8 text-body text-muted">{agency ? `${agency} · via ` : ""}<span className="font-serif text-callout text-ink">Flowstate</span></p>
        {children}
      </div>
    </main>
  );
}

export default async function PublicLink({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { link, live } = await openLink(token);
  if (!link || !live) {
    return (
      <Shell>
        <h1 className="font-serif text-title2 mb-2">This link has ended</h1>
        <p className="text-muted">Ask the person who sent it for a new one.</p>
      </Shell>
    );
  }

  if (link.kind === "PRAISE" && link.package) {
    const team = link.package.team.map((m) => ({ id: m.carer.id, name: `${m.carer.firstName} ${m.carer.lastName.charAt(0)}.` }));
    return (
      <Shell agency={link.agency.name}>
        <h1 className="font-serif text-title2 mb-2">Say thank you</h1>
        <p className="mb-6 text-muted">A few words go straight to the carer, and help {link.agency.name} recognise great care.</p>
        {team.length ? <PraiseForm token={token} team={team} defaultName={link.keyPerson?.name ?? ""} /> : <p>There&apos;s no one to thank yet.</p>}
      </Shell>
    );
  }

  if (link.kind === "SHIFT_REQUEST" && link.shift) {
    const s = link.shift;
    // The agency whose worker was booked sees it confirmed, not just "covered".
    const ours = s.status !== "OPEN" ? await prisma.supplyRequest.findUnique({ where: { linkId: link.id }, select: { status: true, workerName: true } }) : null;
    return (
      <Shell agency={link.agency.name}>
        <h1 className="font-serif text-title2 mb-2">Can you cover this shift?</h1>
        <dl className="mb-6 space-y-2 rounded-2xl border border-line bg-card p-4 text-body">
          <div className="flex justify-between gap-2">
            <dt className="text-muted">When</dt>
            <dd>{fmtRange(s.startAt, s.endAt)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Area</dt>
            <dd>{postcodeArea(s.package.postcode)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Setting</dt>
            <dd>{packageType(s.package.kind).homeVisit ? "Home visit" : packageLabel(s.package.kind)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Role</dt>
            <dd>{s.jobRole?.name ?? "Care worker"}</dd>
          </div>
        </dl>
        {ours?.status === "BOOKED" || ours?.status === "DONE" ? (
          <p className="text-ok">Confirmed: {ours.workerName ?? "your worker"} is booked for this shift. Thank you.</p>
        ) : s.status !== "OPEN" ? <p className="text-ok">This shift has been covered. Thank you.</p> : link.respondedAt ? <p className="text-muted">You&apos;ve answered: {link.response}</p> : <ShiftResponseForm token={token} />}
      </Shell>
    );
  }

  return (
    <Shell agency={link.agency.name}>
      <h1 className="font-serif text-title2">Nothing to do here</h1>
    </Shell>
  );
}
