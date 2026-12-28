import Anthropic from "@anthropic-ai/sdk";

import { AiError, type Ask, type Provider, type Step, type Turn } from "./types";

/** Assist answers coordinators: tool use and proposals, so a strong model. */
export const CHAT_MODEL = "claude-sonnet-5-6";
/** Scheduled routines only read and report, so a fast, cheap model. */
export const ROUTINE_MODEL = "claude-haiku-5-5";

/** The part of the SDK Assist uses. Tests pass a stand-in. */
export type AnthropicClient = Pick<Anthropic, "beta">;

let shared: Anthropic | null = null;

export const anthropicWith = (client?: AnthropicClient): Provider => ({
  id: "anthropic",
  company: "Anthropic",
  available: () =>
    !!client ||
    !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
  model: (job) => (job === "chat" ? CHAT_MODEL : ROUTINE_MODEL),
  start(ask: Ask): Turn {
    const api = client ?? (shared ??= new Anthropic());
    const messages: Anthropic.Beta.BetaMessageParam[] = ask.messages.map(
      (m) => ({ role: m.role, content: m.content }),
    );
    // Goes after the cached instructions, so the cache stays warm.
    messages.push({
      role: "system",
      content: ask.context,
    } as unknown as Anthropic.Beta.BetaMessageParam);
    // Haiku has no server-side refusal fallback; Sonnet routes a refusal by its category.
    const fallback =
      ask.model === CHAT_MODEL
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
        : {};
    return {
      async next(results): Promise<Step> {
        if (results?.length)
          messages.push({
            role: "user",
            content: results.map((r) => ({
              type: "tool_result" as const,
              tool_use_id: r.call.id,
              content: r.content,
              ...(r.isError ? { is_error: true } : {}),
            })),
          });
        let response: Anthropic.Beta.BetaMessage;
        try {
          response = await api.beta.messages
            .stream({
              model: ask.model,
              max_tokens: ask.maxTokens,
              output_config: { effort: "medium" },
              ...fallback,
              // Caches the conversation so far, so each step of a tool loop re-reads it cheaply.
              cache_control: { type: "ephemeral" },
              system: [
                {
                  type: "text",
                  text: ask.system,
                  cache_control: { type: "ephemeral" },
                },
              ],
              tools: ask.tools.map((t, i) => ({
                name: t.name,
                description: t.description,
                input_schema: t.schema,
                strict: true,
                eager_input_streaming: true,
                ...(i === ask.tools.length - 1
                  ? { cache_control: { type: "ephemeral" } }
                  : {}),
              })) as unknown as Anthropic.Beta.BetaTool[],
              messages,
            } as Anthropic.Beta.MessageCreateParamsStreaming)
            .finalMessage();
        } catch (error) {
          if (error instanceof Anthropic.APIError)
            throw new AiError("Anthropic", error.status ?? 0, error.message);
          throw error;
        }
        // The tool input never matched its schema: run nothing from it and ask again.
        if ((response.stop_reason as string) === "schema_enforcement_failed")
          return { text: "", calls: [], stop: "retry" };
        if (response.stop_reason === "refusal")
          return { text: "", calls: [], stop: "refused" };
        const text = response.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n")
          .trim();
        if (response.stop_reason !== "tool_use")
          return {
            text,
            calls: [],
            stop: response.stop_reason === "max_tokens" ? "cut" : "done",
          };
        // Keep every block (thinking included) unchanged for the next call.
        messages.push({
          role: "assistant",
          content: response.content as Anthropic.Beta.BetaContentBlockParam[],
        });
        return {
          text,
          calls: response.content.flatMap((b) =>
            b.type === "tool_use"
              ? [{ id: b.id, name: b.name, input: b.input }]
              : [],
          ),
          stop: "done",
        };
      },
    };
  },
});

export const anthropic = anthropicWith();
