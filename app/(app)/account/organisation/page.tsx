import { ActionForm } from "@/components/ActionForm";
import { LinkMaker } from "@/components/LinkMaker";
import { Badge, Card, cn, Field, inputClass, Label, Page, PageHeader, splitClass, Table, Td } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ago } from "@/lib/format";
import { ROLE_LABELS, type AppRole } from "@/lib/permissions";

import {
  addMember,
  changeRole,
  passwordLinkFor,
  renameOrganisation,
  setActive,
  setNotifyChannels,
  setRequireTwoStep,
} from "./actions";

export const metadata = { title: "Organisation" };
export const dynamic = "force-dynamic";

export default async function OrganisationPage() {
  const me = await requireAdmin();
  const people = await prisma.user.findMany({
    where: { agencyId: me.agencyId, role: { not: "CARER" } },
    orderBy: [
      { deactivatedAt: { sort: "asc", nulls: "first" } },
      { role: "asc" },
      { name: "asc" },
    ],
  });
  const admins = people.filter(
    (p) => p.role === "ADMIN" && !p.deactivatedAt,
  ).length;
  const notLinked = people.filter(
    (p) => !p.deactivatedAt && !p.aultrumSub,
  ).length;

  return (
    <Page>
      <PageHeader
        eyebrow="ACCOUNT // ORGANISATION"
        title="Organisation"
        intro="Your organisation's name and the people who run it in Flowstate. Carers aren't here: they join through the Aultrum carer app."
      />

      <div className="space-y-6">
        <div className="space-y-6">
          <Table head={["Person", "Role", "Aultrum ID", ""]}>
            {people.map((p) => {
              const lastAdmin =
                p.role === "ADMIN" && !p.deactivatedAt && admins <= 1;
              return (
                <tr
                  key={p.id}
                  className={p.deactivatedAt ? "opacity-55" : undefined}
                >
                  <Td>
                    <span className="text-ink">{p.name}</span>
                    {p.id === me.id ? (
                      <span className="ml-2 text-caption text-faint">
                        (you)
                      </span>
                    ) : null}
                    <span className="block text-caption text-muted">
                      {p.email}
                    </span>
                    <span className="block text-caption text-faint">
                      {p.lastLoginAt
                        ? `Signed in ${ago(p.lastLoginAt)}`
                        : "Hasn't signed in yet"}
                    </span>
                  </Td>
                  <Td>
                    {p.deactivatedAt || lastAdmin ? (
                      <span>{ROLE_LABELS[p.role as AppRole]}</span>
                    ) : (
                      <form
                        action={changeRole}
                        className="flex items-center gap-2"
                      >
                        <input type="hidden" name="userId" value={p.id} />
                        <select
                          name="role"
                          defaultValue={p.role}
                          aria-label={`Role for ${p.name}`}
                          className={cn(inputClass, "w-auto min-w-36 min-h-control-sm py-1")}
                        >
                          <option value="ADMIN">Admin</option>
                          <option value="COORDINATOR">Coordinator</option>
                        </select>
                        <button className="tap text-body text-accent hover:underline">
                          Save
                        </button>
                      </form>
                    )}
                  </Td>
                  <Td>
                    {p.deactivatedAt ? (
                      <Badge>No access</Badge>
                    ) : p.aultrumSub ? (
                      <Badge tone="ok">Linked</Badge>
                    ) : p.passwordHash ? (
                      <Badge>Not linked</Badge>
                    ) : (
                      <Badge tone="warn">Password not set</Badge>
                    )}
                  </Td>
                  <Td className="text-right">
                    <div className="flex flex-col items-end gap-2">
                      {!p.deactivatedAt ? (
                        <LinkMaker
                          action={passwordLinkFor}
                          quiet
                          submit={
                            p.passwordHash ? "Reset link" : "Set-password link"
                          }
                          className="w-full max-w-[240px] text-right"
                        >
                          <input type="hidden" name="userId" value={p.id} />
                        </LinkMaker>
                      ) : null}
                      {p.id !== me.id && !lastAdmin ? (
                        <form action={setActive}>
                          <input type="hidden" name="userId" value={p.id} />
                          <input
                            type="hidden"
                            name="active"
                            value={p.deactivatedAt ? "yes" : "no"}
                          />
                          <button
                            className={`tap text-body ${p.deactivatedAt ? "text-accent" : "text-muted hover:text-bad"}`}
                          >
                            {p.deactivatedAt
                              ? "Restore access"
                              : "Remove access"}
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </Table>

          <Card>
            <p className="mb-3 text-callout font-medium">
              Signing in with Aultrum ID
            </p>
            <ol className="list-decimal space-y-2 pl-6 text-body text-muted">
              <li>
                Add the person here with the email they use for Aultrum ID.
              </li>
              <li>
                Send them the set-password link. They choose a Flowstate
                password.
              </li>
              <li>
                They choose{" "}
                <span className="text-ink">Sign in with Aultrum ID</span> and
                confirm that password once. After that, Aultrum ID signs them
                straight in.
              </li>
            </ol>
          </Card>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card>
            <Label>Add someone</Label>
            <LinkMaker action={addMember} submit="Add">
              <div className="space-y-3">
                <Field label="Name">
                  <input name="name" required className={inputClass} />
                </Field>
                <Field label="Email (the one they use for Aultrum ID)">
                  <input
                    name="email"
                    type="email"
                    required
                    className={inputClass}
                  />
                </Field>
                <Field label="Role">
                  <select
                    name="role"
                    className={inputClass}
                    defaultValue="COORDINATOR"
                  >
                    <option value="COORDINATOR">
                      Coordinator — everything except Office and Account
                    </option>
                    <option value="ADMIN">Admin — everything</option>
                  </select>
                </Field>
              </div>
            </LinkMaker>
          </Card>

          <Card>
            <p className="mb-1 text-callout font-medium">Two-step sign-in</p>
            <p className="mb-3 text-body text-muted">
              {me.agency.requireTwoStep
                ? "Required. Everyone signs in with Aultrum ID and an authenticator code; password sign-in is off."
                : "When required, everyone signs in with Aultrum ID and an authenticator code, and password sign-in is turned off."}
            </p>
            {!me.agency.requireTwoStep && notLinked ? (
              <p className="mb-3 text-caption text-warn">
                {notLinked}{" "}
                {notLinked === 1 ? "person hasn't" : "people haven't"} linked
                Aultrum ID yet; they'll need to before they can sign in.
              </p>
            ) : null}
            <ActionForm
              action={setRequireTwoStep} quiet
              submit={
                me.agency.requireTwoStep
                  ? "Stop requiring two-step"
                  : "Require two-step"
              }
            >
              <input
                type="hidden"
                name="on"
                value={me.agency.requireTwoStep ? "no" : "yes"}
              />
            </ActionForm>
            {!me.lastTwoStepAt ? (
              <p className="mt-2 text-caption text-faint">
                Turn on two-step in your Aultrum ID account and sign in with it
                once first.
              </p>
            ) : null}
          </Card>

          <Card>
            <p className="mb-1 text-callout font-medium">Alerts</p>
            <p className="mb-3 text-body text-muted">
              When a watch in Persona → Associate comes true, it always shows in
              Flowstate. Choose how else it reaches people. Texts use the
              organisation's Pushbot number and spend credits.
            </p>
            <ActionForm action={setNotifyChannels} quiet submit="Save">
              <label className="flex items-center gap-2 text-body">
                <input
                  type="checkbox"
                  name="email"
                  defaultChecked={me.agency.notifyEmail}
                />{" "}
                By email
              </label>
              <label className="flex items-center gap-2 text-body">
                <input
                  type="checkbox"
                  name="text"
                  defaultChecked={me.agency.notifyText}
                />{" "}
                By text, to people who add a mobile in Associate
              </label>
            </ActionForm>
          </Card>

          <Card>
            <Label>Organisation name</Label>
            <ActionForm action={renameOrganisation} quiet submit="Save">
              <input
                name="name"
                aria-label="Organisation name"
                defaultValue={me.agency.name}
                required
                className={inputClass}
              />
            </ActionForm>
          </Card>

          <p className="px-1 text-caption text-faint lg:col-span-2">
            Removing access signs the person out everywhere at once. There must
            always be at least one admin.
          </p>
        </div>
      </div>
    </Page>
  );
}
