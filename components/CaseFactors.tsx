// What Persona makes of a Case (D98): the parts of the Efficiency library that
// may have played a part, then what a person should ask. No blame, no cause.
import { Card, Details, Label } from "@/components/ui";
import { caseFactors, type Factor } from "@/lib/investigate";

const Row = ({ f }: { f: Factor }) => (
  <li className="py-2.5">
    <span className="text-[14px] font-medium">{f.name}</span>
    <p className="text-[14px] text-muted">{f.found}</p>
  </li>
);

export async function CaseFactors({ agencyId, caseId }: { agencyId: string; caseId: string }) {
  const all = await caseFactors(agencyId, caseId);
  if (!all.length) return null;
  const of = (state: Factor["state"]) => all.filter((f) => f.state === state);
  const [part, ask, fine] = [of("part"), of("ask"), of("fine")];
  return (
    <Card>
      <Label>What may have played a part</Label>
      <p className="mb-1 text-[13px] text-muted">From the records around that time. A starting point for you, not a finding about anyone.</p>
      {part.length ? (
        <ul className="divide-y divide-line">
          {part.map((f) => (
            <Row key={f.id} f={f} />
          ))}
        </ul>
      ) : (
        <p className="py-2.5 text-[14px]">Nothing stands out in the records.</p>
      )}
      <div className="mt-3 space-y-2">
        {ask.length ? (
          <Details summary={`Worth asking (${ask.length})`}>
            <ul className="divide-y divide-line">
              {ask.map((f) => (
                <Row key={f.id} f={f} />
              ))}
            </ul>
          </Details>
        ) : null}
        {fine.length ? (
          <Details summary={`Looked fine (${fine.length})`}>
            <ul className="divide-y divide-line">
              {fine.map((f) => (
                <Row key={f.id} f={f} />
              ))}
            </ul>
          </Details>
        ) : null}
      </div>
    </Card>
  );
}
