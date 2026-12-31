// How to get into someone's home (key safe, door, parking). Pages say only that
// instructions exist; reading them is a deliberate step that is logged (D106).
import { recordAudit, type AuditActor } from "./audit";
import { prisma } from "./db";

/** The instructions, once the look is in the audit log. If it can't be logged, they aren't shown. */
export async function readAccess(actor: AuditActor, packageId: string): Promise<string> {
  const pkg = await prisma.package.findFirstOrThrow({
    where: { id: packageId, agencyId: actor.agencyId },
    select: { id: true, name: true, accessInstructions: true },
  });
  if (!pkg.accessInstructions) return "None recorded";
  await recordAudit(
    actor,
    { action: "package.access.view", summary: `Looked at how to get into ${pkg.name}`, targetType: "Package", targetId: pkg.id },
    { required: true },
  );
  return pkg.accessInstructions;
}
