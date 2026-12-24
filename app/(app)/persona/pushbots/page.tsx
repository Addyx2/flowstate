import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import {
  Badge,
  Card,
  cn,
  Details,
  Empty,
  Field,
  inputClass,
  Label,
  linkClass,
  Page,
  PageHeader,
  Table,
  Td,
} from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ago, fmtRange, fullName } from "@/lib/format";
import {
  candidates,
  KEEP_TEXT_DAYS,
  maybeTick,
  pushbotFor,
} from "@/lib/pushbots";
import { displayPhone, smsConfigured } from "@/lib/sms";
import { absoluteUrl } from "@/lib/url";

import { saveSettings, startFilling, stopFilling } from "./actions";

export const metadata = { title: "Pushbots" };
export const dynamic = "force-dynamic";

const OFFER_TONE = {
  OFFERED: "info",
  ACCEPTED: "ok",
  DECLINED: "muted",
  GONE: "muted",
} as const;
const OFFER_LABEL = {
  OFFERED: "Waiting",
  ACCEPTED: "Took it",
  DECLINED: "Said no",
  GONE: "Gone",
} as const;
const OUTCOME = {
  filled: "Filled",
  exhausted: "Nobody left to offer",
  expired: "Not filled in time",
  cancelled: "Stopped",
} as const;
const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function PushbotsPage() {
  const user = await requireOffice();
  await maybeTick();
  const bot = await pushbotFor(user.agencyId);
  const now = new Date();
  const [running, recent, open, texts] = await Promise.all([
    prisma.pushbotCampaign.findMany({
      where: { agencyId: user.agencyId, status: "RUNNING" },
      include: {
        shift: { include: { package: true } },
        offers: { include: { carer: true }, orderBy: { offeredAt: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.pushbotCampaign.findMany({
      where: {
        agencyId: user.agencyId,
        status: "DONE",
        endedAt: { gte: new Date(now.getTime() - 30 * 86_400_000) },
      },
      include: { shift: { include: { package: true, carer: true } } },
      orderBy: { endedAt: "desc" },
      take: 10,
    }),
    prisma.shift.findMany({
      where: {
        agencyId: user.agencyId,
        status: "OPEN",
        carerId: null,
        startAt: {
          gt: new Date(now.getTime() + 30 * 60_000),
          lt: new Date(now.getTime() + 14 * 86_400_000),
        },
        campaigns: { none: { status: "RUNNING" } },
      },
      include: { package: true, jobRole: true },
      orderBy: { startAt: "asc" },
      take: 8,
    }),
    prisma.smsMessage.findMany({
      where: { agencyId: user.agencyId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);
  const previews = await Promise.all(
    open.map((s) => candidates(user.agencyId, s.id)),
  );
  const carerNames = new Map(
    (
      await prisma.carer.findMany({
        where: {
          id: {
            in: [
              ...new Set(
                texts.map((t) => t.carerId).filter((x): x is string => !!x),
              ),
            ],
          },
        },
        select: { id: true, firstName: true, lastName: true },
      })
    ).map((c) => [c.id, fullName(c)]),
  );
  const live = smsConfigured() && bot.enabled && !!bot.number;
  const webhook = await absoluteUrl(`/api/webhooks/pushbot/${bot.id}`);

  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // PUSHBOTS"
        title={bot.name}
        intro="Fills open shifts by text. It offers a shift to the best-placed carers a few at a time; the first to reply YES is booked, under the same rules as booking by hand, and everyone else is told it's gone."
      />

      {!live ? (
        <p className="mb-6 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-[14px] text-warn">
          {!bot.enabled
            ? `${bot.name} is switched off: nothing is texted.`
            : !smsConfigured()
              ? "Texting isn't set up yet, so nothing is actually sent: each text is recorded below as it would have gone out. Flowstate needs its Twilio account."
              : `${bot.name} has no number yet. An admin adds it in Settings below.`}
        </p>
      ) : null}

      <p className="mb-6 text-[13px] text-muted">
        Each text sent or received uses credits from your organisation&apos;s
        Allowance.{" "}
        {user.role === "ADMIN" ? (
          <Link className={linkClass} href="/account/credits">
            See credits and today&apos;s limits
          </Link>
        ) : (
          "An admin can see them under Account → Credits."
        )}
      </p>

      <section aria-labelledby="running" className="mb-8">
        <h2 id="running" className="mb-3 font-serif text-[22px] text-ink">
          Filling now
        </h2>
        {running.length === 0 ? (
          <Empty>Nothing is being filled by text right now.</Empty>
        ) : null}
        <div className="space-y-3">
          {running.map((c) => (
            <Card key={c.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-medium text-ink">
                    {fmtRange(c.shift.startAt, c.shift.endAt)} ·{" "}
                    {c.shift.package.name}
                  </p>
                  <p className="text-[13px] text-muted">
                    Wave {c.wave}, {c.offersSent} offered
                    {c.nextWaveAt
                      ? ` · next wave ${when.format(c.nextWaveAt)} if nobody takes it`
                      : " · waiting for answers"}
                  </p>
                </div>
                <form action={stopFilling}>
                  <input type="hidden" name="campaignId" value={c.id} />
                  <button className="text-[13px] text-muted hover:text-bad">
                    Stop
                  </button>
                </form>
              </div>
              <ul className="mt-3 divide-y divide-line">
                {c.offers.map((o) => (
                  <li
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]"
                  >
                    <span>
                      {fullName(o.carer)}{" "}
                      <span className="text-[12px] text-faint">· {o.note}</span>
                    </span>
                    <Badge
                      tone={OFFER_TONE[o.status as keyof typeof OFFER_TONE]}
                      raw
                    >
                      {OFFER_LABEL[o.status as keyof typeof OFFER_LABEL] ??
                        o.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="open" className="mb-8">
        <h2 id="open" className="mb-1 font-serif text-[22px] text-ink">
          Open shifts to fill by text
        </h2>
        <p className="mb-3 text-[14px] text-muted">
          The next two weeks. Each shows who would be texted first, from the
          same suggestions as Shifts → Open.
        </p>
        {open.length === 0 ? (
          <Empty>No open shifts in the next two weeks.</Empty>
        ) : null}
        <div className="grid gap-3 lg:grid-cols-2">
          {open.map((s, i) => {
            const p = previews[i]!;
            const first = p.ready.slice(0, bot.waveSize);
            return (
              <Card key={s.id} className="flex flex-col p-5">
                <p className="text-[15px] font-medium text-ink">
                  {fmtRange(s.startAt, s.endAt)} · {s.package.name}
                </p>
                <p className="text-[13px] text-muted">
                  {s.jobRole?.name ?? "Any role"}
                </p>
                <p className="mt-3 flex-1 text-[14px] text-ink/85">
                  {first.length ? (
                    <>
                      First wave: {first.map((c) => c.name).join(", ")}
                      {p.ready.length > first.length
                        ? ` (then ${p.ready.length - first.length} more)`
                        : ""}
                      .
                    </>
                  ) : (
                    "Nobody can be offered it by text."
                  )}
                  {p.left.length ? (
                    <span className="mt-1 block text-[12px] text-faint">
                      Left out:{" "}
                      {p.left
                        .slice(0, 3)
                        .map((l) => `${l.name} (${l.reason})`)
                        .join("; ")}
                      {p.left.length > 3
                        ? `, and ${p.left.length - 3} more`
                        : ""}
                    </span>
                  ) : null}
                </p>
                {first.length ? (
                  <ActionForm
                    action={startFilling}
                    submit="Fill by text"
                    quiet
                    className="mt-3"
                  >
                    <input type="hidden" name="shiftId" value={s.id} />
                  </ActionForm>
                ) : null}
              </Card>
            );
          })}
        </div>
      </section>

      {recent.length ? (
        <section aria-labelledby="recent" className="mb-8">
          <h2 id="recent" className="mb-3 font-serif text-[22px] text-ink">
            Last 30 days
          </h2>
          <Table head={["Shift", "Outcome", "Offered", "Ended"]}>
            {recent.map((c) => (
              <tr key={c.id}>
                <Td>
                  {fmtRange(c.shift.startAt, c.shift.endAt)} ·{" "}
                  {c.shift.package.name}
                </Td>
                <Td>
                  <Badge
                    tone={
                      c.outcome === "filled"
                        ? "ok"
                        : c.outcome === "cancelled"
                          ? "muted"
                          : "warn"
                    }
                    raw
                  >
                    {OUTCOME[c.outcome as keyof typeof OUTCOME] ?? c.outcome}
                  </Badge>
                  {c.outcome === "filled" && c.shift.carer ? (
                    <span className="ml-2 text-[13px] text-muted">
                      {fullName(c.shift.carer)}
                    </span>
                  ) : null}
                </Td>
                <Td>{c.offersSent}</Td>
                <Td className="whitespace-nowrap text-[13px] text-muted">
                  {c.endedAt ? ago(c.endedAt) : ""}
                </Td>
              </tr>
            ))}
          </Table>
        </section>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-labelledby="texts" className="min-w-0">
          <h2 id="texts" className="mb-1 font-serif text-[22px] text-ink">
            Texts
          </h2>
          <p className="mb-3 text-[14px] text-muted">
            Kept for {KEEP_TEXT_DAYS} days. Carers can text STOP at any time.
          </p>
          <Table head={["When", "", "Who", "Text"]} empty="No texts yet.">
            {texts.map((t) => (
              <tr key={t.id}>
                <Td className="whitespace-nowrap text-[13px] text-muted">
                  {when.format(t.createdAt)}
                </Td>
                <Td>
                  {t.direction === "IN" ? (
                    <Badge tone="info" raw>
                      In
                    </Badge>
                  ) : (
                    <Badge
                      tone={
                        t.status === "SENT"
                          ? "ok"
                          : t.status === "FAILED"
                            ? "bad"
                            : "muted"
                      }
                      raw
                    >
                      {t.status === "SENT"
                        ? "Sent"
                        : t.status === "FAILED"
                          ? "Failed"
                          : t.status === "NO_CREDIT"
                            ? "No credits"
                            : "Not sent"}
                    </Badge>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-[13px]">
                  {(t.carerId && carerNames.get(t.carerId)) ??
                    displayPhone(t.phone)}
                </Td>
                <Td
                  className={cn(
                    "min-w-[18rem] text-[13px]",
                    (t.status === "NOT_SENT" || t.status === "NO_CREDIT") &&
                      "text-muted",
                  )}
                >
                  {t.body}
                </Td>
              </tr>
            ))}
          </Table>
        </section>

        <aside>
          <Card className="p-5">
            <Label>Settings</Label>
            {user.role === "ADMIN" ? (
              <ActionForm action={saveSettings} submit="Save">
                <Field label="Name">
                  <input
                    name="name"
                    defaultValue={bot.name}
                    maxLength={30}
                    className={inputClass}
                  />
                </Field>
                <label className="flex items-center gap-2 text-[14px] text-ink">
                  <input
                    type="checkbox"
                    name="enabled"
                    defaultChecked={bot.enabled}
                  />{" "}
                  Switched on
                </label>
                <Field label="Its number (from Flowstate's Twilio account)">
                  <input
                    name="number"
                    defaultValue={bot.number ? displayPhone(bot.number) : ""}
                    placeholder="+44 7700 900123"
                    className={inputClass}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Carers a wave">
                    <input
                      name="waveSize"
                      type="number"
                      min={1}
                      max={20}
                      defaultValue={bot.waveSize}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Minutes between">
                    <input
                      name="waveGapMins"
                      type="number"
                      min={15}
                      max={240}
                      defaultValue={bot.waveGapMins}
                      className={inputClass}
                    />
                  </Field>
                </div>
              </ActionForm>
            ) : (
              <p className="text-[14px] text-muted">
                {bot.waveSize} carers a wave, every {bot.waveGapMins} minutes.
                An admin can change this.
              </p>
            )}
            {user.role === "ADMIN" ? (
              <Details summary="Connecting the number">
                <p className="text-[13px] text-muted">
                  In Twilio, set the number&apos;s &ldquo;A message comes
                  in&rdquo; webhook (HTTP POST) to:
                </p>
                <p className="mt-2 break-all rounded-lg bg-subtle px-3 py-2 font-mono text-[12px] text-ink">
                  {webhook}
                </p>
                <p className="mt-2 text-[12px] text-faint">
                  Waves move on every 15 minutes with the Associate scheduler,
                  and whenever a text comes in.
                </p>
              </Details>
            ) : null}
          </Card>
        </aside>
      </div>
    </Page>
  );
}
