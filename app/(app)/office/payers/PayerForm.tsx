import { ActionForm } from "@/components/ActionForm";
import { Field, inputClass } from "@/components/ui";
import { PAYER_KINDS, PAYMENT_METHODS, SEND_BY } from "@/lib/rates";

import { savePayerAction } from "./actions";

type Payer = {
  id: string;
  name: string;
  kind: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  sendBy: string;
  paymentMethod: string;
  reference: string | null;
  paymentDays: number;
};

/** Add or edit a payer: who they are, how invoices reach them, how they pay. */
export function PayerForm({ payer }: { payer?: Payer }) {
  return (
    <ActionForm
      action={savePayerAction}
      submit={payer ? "Save payer" : "Add payer"}
    >
      {payer ? <input type="hidden" name="id" value={payer.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={payer?.name}
            placeholder="e.g. Sheffield City Council"
            className={inputClass}
          />
        </Field>
        <Field label="Who they are">
          <select
            name="kind"
            defaultValue={payer?.kind ?? "COUNCIL"}
            className={inputClass}
          >
            {Object.entries(PAYER_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Contact (optional)">
          <input
            name="contactName"
            maxLength={120}
            defaultValue={payer?.contactName ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Phone (optional)">
          <input
            name="phone"
            maxLength={40}
            defaultValue={payer?.phone ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Invoice email">
          <input
            name="email"
            type="email"
            maxLength={200}
            defaultValue={payer?.email ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Send invoices by">
          <select
            name="sendBy"
            defaultValue={payer?.sendBy ?? "EMAIL"}
            className={inputClass}
          >
            {Object.entries(SEND_BY).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Address (needed for post)">
        <textarea
          name="address"
          rows={3}
          maxLength={400}
          defaultValue={payer?.address ?? ""}
          className={inputClass}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Payment method">
          <select
            name="paymentMethod"
            defaultValue={payer?.paymentMethod ?? "BACS"}
            className={inputClass}
          >
            {Object.entries(PAYMENT_METHODS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Your account or supplier number">
          <input
            name="reference"
            maxLength={80}
            defaultValue={payer?.reference ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Pays within (days)">
          <input
            name="paymentDays"
            type="number"
            min={0}
            max={120}
            defaultValue={payer?.paymentDays ?? 30}
            className={inputClass}
          />
        </Field>
      </div>
      <p className="text-caption text-faint">
        Contact and billing details only. Never add health or care details here.
      </p>
    </ActionForm>
  );
}
