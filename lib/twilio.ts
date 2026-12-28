// Twilio's REST API, for Pushbot texts and numbers (ported from Tenurage, D81).
// Aultrum's own account: TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN. With
// TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET too, requests use that key.

export class TwilioError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const smsConfigured = () =>
  !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);

async function call<T>(url: string, form?: Record<string, string>): Promise<T> {
  const [user, pass] =
    process.env.TWILIO_API_KEY_SID && process.env.TWILIO_API_KEY_SECRET
      ? [process.env.TWILIO_API_KEY_SID, process.env.TWILIO_API_KEY_SECRET]
      : [process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN];
  const res = await fetch(url, {
    method: form ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok)
    throw new TwilioError(
      json.message ?? `Twilio answered ${res.status}`,
      res.status,
    );
  return json;
}

const account = (path: string) =>
  `${process.env.TWILIO_API_URL ?? "https://api.twilio.com"}/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}${path}`;
const rules = (path: string) =>
  `${process.env.TWILIO_API_URL ?? "https://numbers.twilio.com"}/v2/RegulatoryCompliance${path}`;

/** `from` is a number, or a name of up to 11 letters. */
export const sendSms = (from: string, to: string, body: string) =>
  call<{ sid?: string }>(account("/Messages.json"), {
    To: to,
    From: from,
    Body: body,
  });

/** Buys a UK mobile number with its incoming texts already pointed at `smsUrl`. Costs money. */
export async function buyUkMobile(opts: {
  name: string;
  smsUrl: string;
  bundleSid: string;
  addressSid?: string;
}): Promise<{ sid: string; number: string }> {
  const list = await call<{
    available_phone_numbers?: { phone_number: string }[];
  }>(
    account("/AvailablePhoneNumbers/GB/Mobile.json?SmsEnabled=true&PageSize=5"),
  );
  const number = list.available_phone_numbers?.[0]?.phone_number;
  if (!number)
    throw new TwilioError("No UK mobile numbers available to buy", 404);
  const bought = await call<{ sid: string; phone_number: string }>(
    account("/IncomingPhoneNumbers.json"),
    {
      PhoneNumber: number,
      FriendlyName: opts.name.slice(0, 64),
      SmsUrl: opts.smsUrl,
      SmsMethod: "POST",
      BundleSid: opts.bundleSid,
      ...(opts.addressSid ? { AddressSid: opts.addressSid } : {}),
    },
  );
  return { sid: bought.sid, number: bought.phone_number };
}

/**
 * The account's approved UK mobile paperwork (a "regulatory bundle") and the
 * address in it. TWILIO_BUNDLE_SID and TWILIO_ADDRESS_SID win if they're set.
 * Null when Twilio hasn't approved one yet.
 */
export async function ukMobileBundle(): Promise<{
  bundleSid: string;
  addressSid?: string;
} | null> {
  const set = process.env.TWILIO_ADDRESS_SID || undefined;
  if (process.env.TWILIO_BUNDLE_SID)
    return { bundleSid: process.env.TWILIO_BUNDLE_SID, addressSid: set };
  const list = await call<{ results?: { sid: string }[] }>(
    rules(
      "/Bundles?Status=twilio-approved&IsoCountry=GB&NumberType=mobile&PageSize=20",
    ),
  );
  const bundleSid = list.results?.[0]?.sid;
  if (!bundleSid) return null;
  if (set) return { bundleSid, addressSid: set };
  const items = await call<{ results?: { object_sid: string }[] }>(
    rules(`/Bundles/${bundleSid}/ItemAssignments?PageSize=50`),
  ).catch(() => ({ results: [] }));
  return {
    bundleSid,
    addressSid: items.results?.find((i) => i.object_sid.startsWith("AD"))
      ?.object_sid,
  };
}
