"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireAdmin, requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ELEMENTS, ElementsError, installElement, isElementModule, uninstallElement } from "@/lib/elements";
import { elementsOn } from "@/lib/elements-flag";
import { syncGatewayDirectory } from "@/lib/elements-sync";

const path = (module: string) => `/elements/${module}`;

export async function switchOn(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  if (!elementsOn()) return { error: "Elements are not available during the pilot." };
  const module = formData.get("module");
  if (!isElementModule(module)) return { error: "Unknown Element." };
  if (await prisma.elementInstall.findUnique({ where: { agencyId_module: { agencyId: user.agencyId, module } } })) return { ok: "It's already on." };
  try {
    const installationId = await installElement({ id: user.agencyId, name: user.agency.name }, module);
    await prisma.elementInstall.create({ data: { agencyId: user.agencyId, module, installationId, installedById: user.id } });
  } catch (error) {
    if (error instanceof ElementsError) return { error: error.message };
    console.error("elements: switch on failed", error);
    return { error: "It couldn't be switched on. Try again in a minute." };
  }
  await recordAudit(user, { action: "element.on", summary: `Switched on ${ELEMENTS[module].name}`, targetType: "Element", targetId: module });
  if (module === "gateway") await syncGatewayDirectory(user.agencyId);
  revalidatePath(path(module));
  return { ok: `${ELEMENTS[module].name} is on.` };
}

export async function switchOff(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const module = formData.get("module");
  if (!isElementModule(module)) return;
  const install = await prisma.elementInstall.findUnique({ where: { agencyId_module: { agencyId: user.agencyId, module } } });
  if (!install) return;
  await uninstallElement(install.installationId).catch((e) => console.error("elements: uninstall failed", e));
  await prisma.elementInstall.delete({ where: { id: install.id } });
  await recordAudit(user, { action: "element.off", summary: `Switched off ${ELEMENTS[module].name}`, targetType: "Element", targetId: module });
  revalidatePath(path(module));
}

export async function resendPeople(_prev: FormState): Promise<FormState> {
  const user = await requireAdmin();
  const n = await syncGatewayDirectory(user.agencyId);
  return { ok: `Sent ${n} ${n === 1 ? "person" : "people"} to Gateway.` };
}

export async function markDone(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await prisma.elementEvent.updateMany({ where: { id: String(formData.get("id") ?? ""), agencyId: user.agencyId, resolvedAt: null }, data: { resolvedAt: new Date(), resolvedBy: user.name } });
  revalidatePath("/elements", "layout");
  revalidatePath("/watchboard");
}
