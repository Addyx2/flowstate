import { z } from "zod";

import { verifyElementsWebhook } from "@/lib/elements";
import { runElementAction } from "@/lib/elements-actions";
import { elementsOn } from "@/lib/elements-flag";

export const dynamic = "force-dynamic";

const schema = z.object({
  id: z.string().min(1).max(100),
  action: z.string().min(1).max(100),
  installation: z.object({
    id: z.string().min(1),
    tenantId: z.string().min(1),
  }),
  input: z.record(z.unknown()).default({}),
});

/** An Element asks Flowstate to do something (D83). Signed by the console, like its events. */
export async function POST(request: Request) {
  if (!elementsOn())
    return Response.json({ error: "Not available" }, { status: 404 });
  const raw = await request.text();
  if (raw.length > 64 * 1024)
    return Response.json({ error: "Too large" }, { status: 413 });
  if (!(await verifyElementsWebhook(raw, request.headers.get("authorization"))))
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return Response.json({ error: "Unexpected action shape" }, { status: 400 });
  const result = await runElementAction(parsed.data);
  return result.ok
    ? Response.json({ message: result.message })
    : Response.json({ error: result.error }, { status: result.status });
}
