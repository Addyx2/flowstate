import { linkClass, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { CHARACTER, ETHICS, GUIDANCE, type Trait } from "@/lib/character";

export const metadata = { title: "How Persona behaves" };

function List({ title, intro, traits }: { title: string; intro: string; traits: Trait[] }) {
  return (
    <section className="mb-12">
      <h2 className="font-serif text-title2">{title}</h2>
      <p className="mb-3 text-body text-muted">{intro}</p>
      <dl className="divide-y divide-line rounded-2xl border border-line bg-card">
        {traits.map((t) => (
          <div key={t.name} className="grid gap-x-8 gap-y-1 px-6 py-4 sm:grid-cols-[11rem_1fr]">
            <dt className="font-medium">{t.name}</dt>
            <dd>
              <p>{t.rule}</p>
              {t.held ? <p className="mt-1 text-body text-muted">In Flowstate: {t.held}</p> : null}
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
      <PageHeader eyebrow="PERSONA // BEHAVIOUR" title="How Persona behaves" intro="Persona is given these words with every question. It's an AI and can still get things wrong, so check what matters." />
      <List title="Ethics" intro="What it holds to, whatever it's asked." traits={ETHICS} />
      <List title="Character" intro="How it comes across." traits={CHARACTER} />
      <p className="text-body text-muted">
        Written with the government&apos;s guidance in mind:{" "}
        <a href={GUIDANCE.url} target="_blank" rel="noreferrer" className={linkClass}>
          {GUIDANCE.title}
        </a>
        . The government hasn&apos;t checked or approved Persona.
      </p>
    </Page>
  );
}
