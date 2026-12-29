"use client";

import { useEffect, useState, useTransition } from "react";

import type { FormState } from "@/components/ActionForm";
import { buttonClass, ghostButtonClass, inputClass } from "@/components/ui";
import type { AskWhy } from "@/lib/decision-words";
import type { DraftText } from "@/lib/shift-texts";

import { textAboutShiftAction } from "./actions";
import { Undo } from "./Undo";
import { Why } from "./Why";

const EVENT = "flowstate:shift-texts";

interface Offer {
  said: string;
  texts: DraftText[];
  why?: AskWhy;
  undoId?: string;
}

/** Hands what follows a change (texts, and why) to the card below. True when there is anything. */
export function offerTexts(result: FormState): boolean {
  if (!result.ok || !(result.texts?.length || result.why || result.undoId)) return false;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { said: result.ok, texts: result.texts ?? [], why: result.why, undoId: result.undoId } satisfies Offer }));
  return true;
}

function Draft({ text }: { text: DraftText }) {
  const [message, setMessage] = useState(text.message);
  const [result, setResult] = useState<FormState>({});
  const [pending, start] = useTransition();
  if (text.problem)
    return (
      <p className="text-[13px] text-warn">
        Ring {text.name}: {text.problem}.
      </p>
    );
  if (result.ok) return <p className="text-[13px] text-ok">{result.ok}.</p>;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setResult(await textAboutShiftAction({ carerId: text.carerId, message }).catch(() => ({ error: "We couldn't tell if that went. Check the Pushbots page before sending it again." }))));
      }}
    >
      <label className="block text-[13px]">
        <span className="mb-1 block text-muted">Text to {text.name}. It starts with your organisation&apos;s name.</span>
        <textarea required maxLength={480} rows={2} value={message} onChange={(e) => setMessage(e.target.value)} className={inputClass} />
      </label>
      {result.error ? <p className="text-[13px] text-bad">{result.error}</p> : null}
      <button disabled={pending} className={buttonClass}>
        {pending ? "Sending…" : `Text ${text.name}`}
      </button>
    </form>
  );
}

/** After a shift changes: the carers it affects, with a text ready to check and send. */
export function Texts({ demo, onUndone }: { demo: boolean; onUndone?: () => void }) {
  const [offer, setOffer] = useState<(Offer & { n: number }) | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOffer((old) => ({ ...(e as CustomEvent<Offer>).detail, n: (old?.n ?? 0) + 1 }));
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (!offer) return null;
  const can = offer.texts.some((t) => !t.problem);
  return (
    <section aria-label="Tell the carer" className="fixed inset-x-4 bottom-5 z-[47] mx-auto max-h-[80vh] max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-line bg-card p-4 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <p role="status" className="text-[14px]">
          {offer.said}
        </p>
        <div className="flex shrink-0 gap-2">
          {offer.undoId ? <Undo key={offer.undoId} id={offer.undoId} onDone={(said) => {
            setOffer({ said, texts: [], n: offer.n + 1 });
            onUndone?.();
          }} /> : null}
          <button type="button" onClick={() => setOffer(null)} className={ghostButtonClass}>
            Close
          </button>
        </div>
      </div>
      {offer.texts.map((t) => (
        <Draft key={`${offer.n}-${t.carerId}`} text={t} />
      ))}
      {can ? <p className="text-[12px] text-muted">{demo ? "This is a demo, so nothing is really sent." : "Nothing goes until you press the button. Texts use your credits."}</p> : null}
      {offer.why ? (
        <div className="border-t border-divider pt-3">
          <Why key={offer.why.id} id={offer.why.id} ask={`${offer.why.first} was suggested first. Why ${offer.why.chosen}? You can skip this.`} />
        </div>
      ) : null}
    </section>
  );
}
