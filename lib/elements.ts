// Aultrum Elements (Gateway and Peak) run in the Elements console (Canvas, D13,
// D18). Flowstate switches them on per organisation, shows their screens,
// sends them events (people, check-ins, completed shifts, praise) and keeps
// the events they send back (D37). Carried over from Pleasant.
//
// Nothing secret is shared: Flowstate signs each request with the key it
// publishes at /.well-known/jwks.json, and checks the console's webhooks
// against the console's own published key. A Canvas admin connects Flowstate
// once (Systems → connect by key, with that address).
import { createHash } from "node:crypto";

import { createRemoteJWKSet, jwtVerify } from "jose";
import { after } from "next/server";

import { signedAssertion } from "./aultrum-id";
import { prisma } from "./db";
import { elementsOn } from "./elements-flag";
import { defaultOrigin } from "./url";

export type ElementModule = "gateway" | "peak";
export const ELEMENTS: Record<ElementModule, { name: string; title: string; what: string }> = {
  gateway: {
    name: "Gateway",
    title: "Gateway reception",
    what: "Your AI reception. It answers calls, texts and web chat, takes every enquiry and message, and passes them to you. It makes no arrangements itself; anyone who may be in danger is told to ring 999 and a person is alerted.",
  },
  peak: {
    name: "Peak",
    title: "Peak",
    what: "Recognition that pays: points for completed visits, on-time check-ins and praise, with streaks and rewards your managers approve. Every point is in a ledger.",
  },
};

export function isElementModule(v: unknown): v is ElementModule {
  return v === "gateway" || v === "peak";
}

const live =
  process.env.NODE_ENV === "production" && process.env.AULTRUM_LOCAL !== "1";
export const elementsUrl = () =>
  (
    process.env.ELEMENTS_URL ??
    (live ? "https://canvas.aultrum.co.uk" : "http://localhost:3200")
  ).replace(/\/+$/, "");
/** How the console knows Flowstate: the host its key is published on. */
export const elementsClientId = () =>
  new URL(process.env.APP_URL ?? defaultOrigin()).host;

export class ElementsError extends Error {}

async function call(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Record<string, unknown>> {
  const token = await signedAssertion(
    elementsClientId(),
    new URL(elementsUrl()).origin,
  );
  let res: Response;
  try {
    res = await fetch(`${elementsUrl()}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
  } catch {
    throw new ElementsError(
      "The Elements add-on can't be reached right now. Try again in a minute.",
    );
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401)
    throw new ElementsError(
      "Flowstate isn't connected to its Elements add-ons yet. In the Elements console, open Systems and connect Flowstate by its key.",
    );
  if (!res.ok)
    throw new ElementsError(
      typeof json.error === "string"
        ? json.error
        : `The Elements add-on answered ${res.status}`,
    );
  return json;
}

/** Switches an Element on for an organisation; returns the console's installation id. */
export async function installElement(
  agency: { id: string; name: string },
  module: ElementModule,
): Promise<string> {
  const json = await call("/api/v1/installations", {
    body: { module, tenantId: agency.id, tenantName: agency.name },
  });
  if (typeof json.id !== "string")
    throw new ElementsError("The Elements add-on didn't return an installation");
  return json.id;
}

export async function uninstallElement(installationId: string): Promise<void> {
  await call(`/api/v1/installations/${encodeURIComponent(installationId)}`, {
    method: "DELETE",
  });
}

/** A five-minute address for showing an Element's screen inside Flowstate. */
export async function elementScreenUrl(
  installationId: string,
  user: {
    id: string;
    name: string;
    role: "manager" | "member";
    personId?: string;
    aultrumId?: string;
  },
): Promise<string> {
  const json = await call("/api/v1/embed-tokens", {
    body: { installationId, user },
  });
  if (typeof json.url !== "string")
    throw new ElementsError("The Elements add-on didn't return a screen");
  return json.url;
}

/** The organisation's installation, or null when it's off or Elements are hidden (D54). */
export async function installationFor(
  agencyId: string,
  module: ElementModule,
): Promise<string | null> {
  if (!elementsOn()) return null;
  return (
    (
      await prisma.elementInstall.findUnique({
        where: { agencyId_module: { agencyId, module } },
      })
    )?.installationId ?? null
  );
}

/** Tells an Element something happened. Best effort: a failure is logged, never in the way. */
export async function sendElementEvent(
  agencyId: string,
  module: ElementModule,
  type: string,
  data: Record<string, unknown>,
): Promise<void> {
  try {
    const installationId = await installationFor(agencyId, module);
    if (!installationId) return;
    await call(
      `/api/v1/installations/${encodeURIComponent(installationId)}/events`,
      { body: { type, data } },
    );
  } catch (error) {
    console.error(
      "elements: event not sent",
      module,
      type,
      error instanceof Error ? error.message : error,
    );
  }
}

/** Runs after the response when there is one (so the carer isn't kept waiting), otherwise now. */
export function inBackground(work: () => Promise<unknown>): void {
  try {
    after(work);
  } catch {
    void work().catch(() => undefined);
  }
}

// ── Webhooks from the console ────────────────────────────────────────────

const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function consoleKeys() {
  const uri = `${elementsUrl()}/.well-known/jwks.json`;
  let set = keys.get(uri);
  if (!set) {
    set = createRemoteJWKSet(new URL(uri), {
      cacheMaxAge: 10 * 60_000,
      cooldownDuration: 30_000,
    });
    keys.set(uri, set);
  }
  return set;
}

/** Checks a webhook came from the Elements console and wasn't changed on the way. */
export async function verifyElementsWebhook(
  rawBody: string,
  authorization: string | null,
): Promise<boolean> {
  if (!authorization?.startsWith("Bearer ")) return false;
  try {
    const { payload } = await jwtVerify(authorization.slice(7), consoleKeys(), {
      issuer: new URL(elementsUrl()).origin,
      audience: elementsClientId(),
      maxTokenAge: "5m",
    });
    return (
      payload.body_sha256 ===
      createHash("sha256").update(rawBody).digest("base64url")
    );
  } catch {
    return false;
  }
}
