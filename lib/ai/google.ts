import { events } from "./sse";
import type { Ask, Call, Provider, Turn } from "./types";

// Google's Gemini API. Each part it sends is kept and sent back as it came, in
// order: it signs its reasoning on them and refuses a call whose signature is missing.

const COMPANY = "Google";
type GPart = {
  text?: string;
  thought?: boolean;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  [k: string]: unknown;
};

const REFUSED = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "MODEL_ARMOR",
]);

export const google: Provider = {
  id: "google",
  company: COMPANY,
  available: () => !!process.env.GEMINI_API_KEY,
  model: () => process.env.GEMINI_MODEL || "gemini-3.8-flash",
  start(ask: Ask): Turn {
    const base = (
      process.env.GEMINI_BASE_URL ||
      "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/+$/, "");
    const contents: { role: string; parts: GPart[] }[] = ask.messages.map(
      (m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }),
    );
    const tools = ask.tools.length
      ? [
          {
            functionDeclarations: ask.tools.map((t) => ({
              name: t.name,
              description: t.description,
              parametersJsonSchema: t.schema,
            })),
          },
        ]
      : undefined;
    let step = 0;
    return {
      async next(results) {
        step += 1;
        if (results?.length)
          contents.push({
            role: "user",
            parts: results.map((r) => ({
              functionResponse: {
                ...(r.call.id.startsWith("local-") ? {} : { id: r.call.id }),
                name: r.call.name,
                response: r.isError
                  ? { error: r.content }
                  : { result: r.content },
              },
            })),
          });
        const body = {
          systemInstruction: {
            parts: [{ text: `${ask.system}\n\n${ask.context}` }],
          },
          contents,
          tools,
          generationConfig: {
            maxOutputTokens: ask.maxTokens,
            thinkingConfig: { thinkingLevel: "LOW" },
          },
        };
        const said: GPart[] = [];
        let finish = "";
        for await (const e of events(
          COMPANY,
          `${base}/models/${encodeURIComponent(ask.model)}:streamGenerateContent?alt=sse`,
          { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
          body,
        )) {
          if (
            (e.promptFeedback as { blockReason?: string } | undefined)
              ?.blockReason
          )
            finish = "SAFETY";
          const candidate = (
            e.candidates as
              | { content?: { parts?: GPart[] }; finishReason?: string }[]
              | undefined
          )?.[0];
          said.push(...(candidate?.content?.parts ?? []));
          if (candidate?.finishReason) finish = candidate.finishReason;
        }
        if (said.length) contents.push({ role: "model", parts: said });
        const calls = said.flatMap((p, i): Call[] =>
          p.functionCall
            ? [
                {
                  id: p.functionCall.id ?? `local-${step}-${i}`,
                  name: p.functionCall.name ?? "",
                  input: p.functionCall.args ?? {},
                },
              ]
            : [],
        );
        const text = said
          .map((p) => (p.thought ? "" : (p.text ?? "")))
          .join("")
          .trim();
        return {
          text,
          calls,
          stop: REFUSED.has(finish)
            ? "refused"
            : finish === "MAX_TOKENS"
              ? "cut"
              : "done",
        };
      },
    };
  },
};
