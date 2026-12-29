import { Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { CHARACTER, ETHICS, GUIDANCE, type Trait } from "@/lib/character";

export const metadata = { title: "How Persona behaves" };

function List({ title, intro, traits }: { title: string; intro: string; traits: Trait[] }) {
  return (
    <section className="mb-10">
      <h2 className="font-serif text-[24px]">{title}</h2>
      <p className="mb-3 text-sm text-muted">{intro}</p>
      <dl className="divide-y divide-line rounded-2xl border border-line bg-card">
        {traits.map((t) => (
          <div key={t.name} className="grid gap-x-8 gap-y-1 px-5 py-4 sm:grid-cols-[11rem_1fr]">
            <dt className="font-medium">{t.name}</dt>
            <dd>
              <p>{t.rule}</p>
              {t.held ? <p className="mt-1 text-sm text-muted">In Flowstate: {t.held}</p> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Persona's Ethics and Character, in the same words it is given (D96). */
export default async function BehaviourPage() {
  await requireOffice();
  return (
    <Page>
      <PageHeader eyebrow="PERSONA // BEHAVIOUR" title="How Persona behaves" intro="These are the instructions Persona is given with every question, word for word. It's an AI and can still get things wrong, so check what matters." />
      <List title="Ethics" intro="What it holds to, whatever it's asked." traits={ETHICS} />
      <List title="Character" intro="How it comes across." traits={CHARACTER} />
      <p className="text-sm text-muted">
        Written with the government&apos;s guidance in mind:{" "}
        <a href={GUIDANCE.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
          {GUIDANCE.title}
        </a>
        . The government hasn&apos;t checked or approved Persona.
      </p>
    </Page>
  );
}
