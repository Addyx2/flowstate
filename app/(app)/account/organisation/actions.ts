"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "@/lib/audit";
import { removeMembership, reportMembership } from "@/lib/aultrum-id";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { NOT_IN_DEMO } from "@/lib/demo/is";
import { passwordLinkEmail, sendEmail } from "@/lib/email";
import { issuePasswordLink } from "@/lib/password";
import { absoluteUrl } from "@/lib/url";

export interface OrgState {
  error?: string;
  ok?: string;
  url?: string;
}

const PATH = "/account/organisation";
const roleSchema = z.enum(["ADMIN", "COORDINATOR"]);

async function activeAdmins(agencyId: string) {
  return prisma.user.count({
    where: { agencyId, role: "ADMIN", deactivatedAt: null },
  });
}

export async function renameOrganisation(
  _prev: OrgState,
  formData: FormData,
): Promise<OrgState> {
  const user = await requireAdmin();
  const name = z
    .string()
    .trim()
    .min(2, "Enter the organisation's name")
    .max(80)
    .safeParse(formData.get("name"));
  if (!name.success) return { error: name.error.issues[0]?.message };
  await prisma.agency.update({
    where: { id: user.agencyId },
    data: { name: name.data },
  });
  await recordAudit(user, {
    action: "agency.rename",
    summary: `Renamed the organisation to ${name.data}`,
    targetType: "Agency",
    targetId: user.agencyId,
  });
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

const memberSchema = z.object({
  name: z.string().trim().min(2, "Enter their name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  role: roleSchema,
});

/** Adds a coordinator or admin, and returns a one-time link for them to set a password. */
export async function addMember(
  _prev: OrgState,
  formData: FormData,
): Promise<OrgState> {
  const admin = await requireAdmin();
  if (admin.agency.demoForId) return { error: NOT_IN_DEMO };
  const parsed = memberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.email },
  });
  if (existing)
    return {
      error:
        existing.agencyId === admin.agencyId
          ? "They're already in your organisation."
          : "That email already has a Flowstate account.",
    };
  const user = await prisma.user.create({
    data: { ...parsed.data, agencyId: admin.agencyId },
  });
  const token = await issuePasswordLink(user.id);
  await recordAudit(admin, {
    action: "user.add",
    summary: `Added ${user.name} (${user.email}) as ${user.role.toLowerCase()}`,
    targetType: "User",
    targetId: user.id,
  });
  revalidatePath(PATH);
  const url = await absoluteUrl(`/login/set-password?token=${token}`);
  const { delivered } = await sendEmail({
    to: user.email,
    ...passwordLinkEmail({
      name: user.name,
      organisation: admin.agency.name,
      url,
      invitedBy: admin.name,
    }),
  });
  return {
    ok: delivered
      ? `${user.name} added and emailed. The link is here too:`
      : `${user.name} added. Send them this link to set a password:`,
    url,
  };
}

/** A fresh set-password link, e.g. if the first one expired or was lost. */
export async function passwordLinkFor(
  _prev: OrgState,
  formData: FormData,
): Promise<OrgState> {
  const admin = await requireAdmin();
  if (admin.agency.demoForId) return { error: NOT_IN_DEMO };
  const user = await prisma.user.findFirst({
    where: {
      id: String(formData.get("userId") ?? ""),
      agencyId: admin.agencyId,
      deactivatedAt: null,
    },
  });
  if (!user) return { error: "Not found" };
  const token = await issuePasswordLink(user.id);
  await recordAudit(admin, {
    action: "user.password_link",
    summary: `Made a set-password link for ${user.name}`,
    targetType: "User",
    targetId: user.id,
  });
  const url = await absoluteUrl(`/login/set-password?token=${token}`);
  const { delivered } = await sendEmail({
    to: user.email,
    ...passwordLinkEmail({
      name: user.name,
      organisation: admin.agency.name,
      url,
      invitedBy: admin.name,
    }),
  });
  return {
    ok: delivered
      ? "Emailed. Valid for 72 hours, once."
      : "Valid for 72 hours, once.",
    url,
  };
}

export async function changeRole(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (admin.agency.demoForId) return;
  const role = roleSchema.safeParse(formData.get("role"));
  const user = await prisma.user.findFirst({
    where: {
      id: String(formData.get("userId") ?? ""),
      agencyId: admin.agencyId,
    },
  });
  if (!role.success || !user || user.role === role.data) return;
  // Never leave the organisation without an admin.
  if (
    user.role === "ADMIN" &&
    !user.deactivatedAt &&
    (await activeAdmins(admin.agencyId)) <= 1
  )
    return;
  await prisma.user.update({
    where: { id: user.id },
    data: { role: role.data, sessionVersion: { increment: 1 } },
  });
  if (user.aultrumSub)
    await reportMembership(
      user.aultrumSub,
      { id: admin.agencyId, name: admin.agency.name },
      role.data,
    );
  await recordAudit(admin, {
    action: "user.role",
    summary: `${user.name} is now ${role.data.toLowerCase()}`,
    targetType: "User",
    targetId: user.id,
  });
  revalidatePath(PATH);
}

export async function setActive(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (admin.agency.demoForId) return;
  const active = formData.get("active") === "yes";
  const user = await prisma.user.findFirst({
    where: {
      id: String(formData.get("userId") ?? ""),
      agencyId: admin.agencyId,
      role: { not: "CARER" },
    },
  });
  if (!user || user.id === admin.id) return;
  if (!active) {
    if (user.deactivatedAt) return;
    if (user.role === "ADMIN" && (await activeAdmins(admin.agencyId)) <= 1)
      return;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        deactivatedAt: new Date(),
        sessionVersion: { increment: 1 },
        passwordTokenHash: null,
        passwordTokenExpAt: null,
      },
    });
    if (user.aultrumSub)
      await removeMembership(user.aultrumSub, admin.agencyId);
    await recordAudit(admin, {
      action: "user.deactivate",
      summary: `Removed ${user.name}'s access`,
      targetType: "User",
      targetId: user.id,
    });
  } else {
    if (!user.deactivatedAt) return;
    await prisma.user.update({
      where: { id: user.id },
      data: { deactivatedAt: null },
    });
    if (user.aultrumSub)
      await reportMembership(
        user.aultrumSub,
        { id: admin.agencyId, name: admin.agency.name },
        user.role,
      );
    await recordAudit(admin, {
      action: "user.reactivate",
      summary: `Restored ${user.name}'s access`,
      targetType: "User",
      targetId: user.id,
    });
  }
  revalidatePath(PATH);
}

/** Require Aultrum ID with two-step for everyone (turns password sign-in off). */
export async function setRequireTwoStep(
  _prev: OrgState,
  formData: FormData,
): Promise<OrgState> {
  const admin = await requireAdmin();
  if (admin.agency.demoForId) return { error: NOT_IN_DEMO };
  const on = formData.get("on") === "yes";
  // You can only require what you've used yourself, so you can't lock yourself out.
  if (on && !admin.lastTwoStepAt)
    return {
      error:
        "First sign in with Aultrum ID using two-step yourself, then turn this on.",
    };
  await prisma.agency.update({
    where: { id: admin.agencyId },
    data: { requireTwoStep: on },
  });
  await recordAudit(admin, {
    action: "agency.two_step",
    summary: on
      ? "Required two-step for everyone"
      : "Stopped requiring two-step",
    targetType: "Agency",
    targetId: admin.agencyId,
  });
  revalidatePath(PATH);
  return {
    ok: on
      ? "Two-step is now required. Password sign-in is off."
      : "Two-step is no longer required.",
  };
}

/** How Associate watches reach people: always in Flowstate, plus email and text if chosen (D70). */
export async function setNotifyChannels(
  _prev: OrgState,
  formData: FormData,
): Promise<OrgState> {
  const admin = await requireAdmin();
  const notifyEmail = formData.get("email") === "on";
  const notifyText = formData.get("text") === "on";
  await prisma.agency.update({
    where: { id: admin.agencyId },
    data: { notifyEmail, notifyText },
  });
  const said = [
    "in Flowstate",
    notifyEmail && "by email",
    notifyText && "by text",
  ]
    .filter(Boolean)
    .join(", ");
  await recordAudit(admin, {
    action: "agency.notify",
    summary: `Alerts now reach people ${said}`,
    targetType: "Agency",
    targetId: admin.agencyId,
  });
  revalidatePath(PATH);
  return { ok: `Alerts reach people ${said}.` };
}
