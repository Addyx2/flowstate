import { leaveDemo, startAgain } from "@/app/(app)/demo/actions";
import { linkClass } from "@/components/ui";

/** Across the top of someone's own demo (D84). */
export function DemoBar() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line bg-accent-soft px-6 py-3 text-body text-ink">
      <p>
        <strong className="font-medium">This is your demo.</strong> Everyone in
        it is made up, and nothing is texted, emailed or paid for.
      </p>
      <div className="flex gap-4">
        <form action={startAgain}>
          <button className={linkClass}>Start again</button>
        </form>
        <form action={leaveDemo}>
          <button className={linkClass}>Leave demo</button>
        </form>
      </div>
    </div>
  );
}
