"use client";

import { ActionForm, type FormState } from "@/components/ActionForm";

import { offerTexts } from "./Texts";

/**
 * An ActionForm for a change to a shift. The panel redraws as soon as it's
 * done, which can take this form away, so the texts are handed to the page.
 */
export function ShiftForm({ action, ...rest }: React.ComponentProps<typeof ActionForm>) {
  return (
    <ActionForm
      {...rest}
      action={async (prev: FormState, formData: FormData) => {
        const result = await action(prev, formData);
        offerTexts(result);
        return result;
      }}
    />
  );
}
