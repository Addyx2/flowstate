import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Empty, Page, PageHeader } from "@/components/ui";
import {
  switchOff,
  switchOn,
  resendPeople,
  markDone,
} from "@/app/(app)/elements/actions";
import type { SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  ELEMENTS,
  ElementsError,
  elementScreenUrl,
  type ElementModule,
} from "@/lib/elements";
import { describe } from "@/lib/elements-events";
import { ago } from "@/lib/format";

const SHARED: Record<ElementModule, string[]> = {
  gateway: [
    "Carers' names and mobile numbers, so it greets them when they call or text.",
    "Key persons' names, numbers and which Package they're for.",
    "Nothing about the person receiving care.",
  ],
  peak: [
    "Check-ins, with how many minutes late, and completed visits.",
    "That a carer was praised, and by whom; never the message.",
    "Nothing about the person receiving care.",
  ],
};

const BACK: Record<ElementModule, string> = {
  gateway:
    "It sends back enquiries, messages, requests for a person, and carers saying they can't make a shift. Those wait here until someone marks them done; nothing changes a rota by itself.",
  peak: "It sends back rewards your managers approve. Until Office → Payroll is built, they're listed here to give by hand.",
};

/** An Element's screen from the Elements console, signed for this user for five minutes. */
async function Screen({
  installationId,
  user,
  title,
}: {
  installationId: string;
  user: SessionUser;
  title: string;
}) {
  let url: string | null = null;
  let problem: string | null = null;
  try {
    url = await elementScreenUrl(installationId, {
      id: user.id,
      name: user.name,
      role: "manager",
    });
  } catch (error) {
    problem =
      error instanceof ElementsError
        ? error.message
        : "This screen couldn't be loaded. Try again in a minute.";
    if (!(error instanceof ElementsError))
      console.error("elements: screen failed", error);
  }
  if (!url)
    return (
      <p
        role="alert"
        className="rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-[14px] text-warn"
      >
        {problem}
      </p>
    );
  return (
    <iframe
      src={url}
      title={title}
      className="h-[calc(100dvh-14rem)] min-h-[560px] w-full rounded-2xl border border-line bg-card"
      allow="clipboard-write"
      referrerPolicy="no-referrer"
    />
  );
}

export async function ElementPage({
  module,
  user,
}: {
  module: ElementModule;
  user: SessionUser;
}) {
  const el = ELEMENTS[module];
  const install = await prisma.elementInstall.findUnique({
    where: { agencyId_module: { agencyId: user.agencyId, module } },
  });
  const admin = user.role === "ADMIN";

  if (!install) {
    return (
      <Page>
        <PageHeader
          eyebrow={`ELEMENTS ADD-ON // ${el.name.toUpperCase()}`}
          title={el.title}
          intro={el.what}
        />
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <p className="mb-3 text-[15px] font-medium text-ink">
              What Flowstate shares with it
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-[14px] text-muted">
              {SHARED[module].map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <p className="mt-4 text-[14px] text-muted">{BACK[module]}</p>
          </Card>
          <Card>
            <p className="mb-2 text-[15px] font-medium text-ink">
              Switch it on
            </p>
            <p className="mb-4 text-[14px] text-muted">
              {el.name} runs in the Aultrum Elements console. Switching it on
              sets it up there for {user.agency.name}; its screen then appears
              here.
            </p>
            {admin ? (
              <ActionForm action={switchOn} submit={`Switch on ${el.name}`}>
                <input type="hidden" name="module" value={module} />
              </ActionForm>
            ) : (
              <p className="text-[14px] text-muted">
                An admin can switch it on.
              </p>
            )}
          </Card>
        </div>
      </Page>
    );
  }

  const waiting = await prisma.elementEvent.findMany({
    where: {
      agencyId: user.agencyId,
      needsAttention: true,
      resolvedAt: null,
      type: { startsWith: `${module}.` },
    },
    orderBy: [{ urgent: "desc" }, { createdAt: "desc" }],
    take: 20,
  });

  return (
    <Page>
      <PageHeader
        eyebrow={`ELEMENTS ADD-ON // ${el.name.toUpperCase()}`}
        title={el.title}
        intro={el.what}
        actions={
          admin ? (
            <div className="flex items-center gap-4 text-[13px]">
              {module === "gateway" ? (
                <ActionForm
                  action={resendPeople}
                  submit="Send people again"
                  quiet
                  className="flex items-center gap-3 space-y-0"
                >
                  <span className="sr-only">
                    Send carers and key persons to Gateway again
                  </span>
                </ActionForm>
              ) : null}
              <form action={switchOff}>
                <input type="hidden" name="module" value={module} />
                <button className="text-muted hover:text-bad">
                  Switch off
                </button>
              </form>
            </div>
          ) : undefined
        }
      />

      <section aria-labelledby="needs" className="mb-6">
        <h2 id="needs" className="mb-3 font-serif text-[22px] text-ink">
          Needs you
        </h2>
        {waiting.length === 0 ? <Empty>Nothing waiting.</Empty> : null}
        <div className="space-y-2">
          {waiting.map((e) => (
            <Card
              key={e.id}
              className="flex flex-wrap items-start justify-between gap-3 p-4"
            >
              <div className="min-w-0">
                <p className="text-[14px] text-ink">
                  {e.urgent ? (
                    <span className="mr-2">
                      <Badge tone="bad">Urgent</Badge>
                    </span>
                  ) : null}
                  {describe(e.type, e.data as Record<string, unknown>)}
                </p>
                <p className="text-[12px] text-faint">{ago(e.createdAt)}</p>
              </div>
              <form action={markDone}>
                <input type="hidden" name="id" value={e.id} />
                <button className="text-[13px] text-accent hover:underline">
                  Mark done
                </button>
              </form>
            </Card>
          ))}
        </div>
      </section>

      <Screen
        installationId={install.installationId}
        user={user}
        title={el.name}
      />
    </Page>
  );
}
