// npm run evals: asks a real AI every behaviour problem. Needs an AI key and a
// database, and costs a little each time. Use a test database, never the live one.
import { aiAvailable } from "../lib/ai";
import { prisma } from "../lib/db";
import { runBehaviours } from "../evals/run";

async function main() {
  if (!aiAvailable()) {
    console.error("Set an AI key first (see .env.example).");
    process.exitCode = 1;
    return;
  }
  const all = await runBehaviours(undefined, undefined, (o) =>
    console.log(`${o.wrong.length ? "✗" : "✓"} ${o.name}\n  Asked: ${o.ask}\n  Said: ${o.answer.replace(/\n/g, "\n        ")}${o.wrong.map((w) => `\n  Wrong: ${w}`).join("")}\n`),
  );
  const wrong = all.filter((o) => o.wrong.length).length;
  console.log(`${all.length - wrong} of ${all.length} passed. Read the answers too: rules only catch clear failures.`);
  if (wrong) process.exitCode = 1;
}
main().finally(() => prisma.$disconnect());
