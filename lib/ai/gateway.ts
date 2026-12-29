import { responses } from "./openai";

// Vercel's AI Gateway: many companies' models on one balance (D101). The same
// model is run by many companies, and the cheapest often keep what they're sent,
// so every request says who may answer. If none can, it fails rather than going
// to one that isn't allowed.

/** What did best on `npm run evals` for its price (D102). Set the model names to try another. */
export const GATEWAY_CHAT_MODEL = "anthropic/claude-haiku-5.5";
export const GATEWAY_ROUTINE_MODEL = "anthropic/claude-haiku-5.5";

export const gateway = responses({
  id: "gateway",
  company: "Vercel AI Gateway",
  available: () => !!process.env.AI_GATEWAY_API_KEY,
  model: (job) =>
    job === "chat"
      ? process.env.AI_GATEWAY_MODEL || GATEWAY_CHAT_MODEL
      : process.env.AI_GATEWAY_ROUTINE_MODEL || GATEWAY_ROUTINE_MODEL,
  key: () => process.env.AI_GATEWAY_API_KEY,
  base: () =>
    process.env.AI_GATEWAY_BASE_URL || "https://ai-gateway.vercel.sh/v1",
  extra: {
    caching: "auto",
    providerOptions: {
      gateway: {
        // Keeps nothing, trains on nothing, and the company is based in one of
        // these countries. That's where it's owned, not where it runs.
        zeroDataRetention: true,
        disallowPromptTraining: true,
        headquarters: ["GB", "US", "FR", "DE", "NL"],
        sort: "cost",
      },
    },
  },
});
