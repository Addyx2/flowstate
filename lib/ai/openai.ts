import { args, events } from "./sse";
import { AiError, type Ask, type Call, type Provider, type Turn } from "./types";

// OpenAI's Responses API. Nothing is stored at OpenAI (store: false): its
// reasoning comes back sealed and goes with the next step.

const COMPANY = "OpenAI";
type Item = Record<string, unknown>;
interface Response {
  output?: Item[];
  status?: string;
  error?: { message?: string } | null;
  incomplete_details?: { reason?: string } | null;
}

export const openai: Provider = {
  id: "openai",
  company: COMPANY,
  available: () => !!process.env.OPENAI_API_KEY,
  model: () => process.env.OPENAI_MODEL || "gpt-6.2-sol",
  start(ask: Ask): Turn {
    const base = (
      process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
    ).replace(/\/+$/, "");
    const items: Item[] = ask.messages.map((m) => ({ ...m }));
    const tools = ask.tools.map((t) => ({
      type: "function",
      name: t.name,
      description: t.description,
      parameters: t.schema,
      strict: false,
    }));
    return {
      async next(results) {
        for (const r of results ?? [])
          items.push({
            type: "function_call_output",
            call_id: r.call.id,
            output: r.isError ? `Error: ${r.content}` : r.content,
          });
        const body = {
          model: ask.model,
          instructions: `${ask.system}\n\n${ask.context}`,
          input: items,
          tools,
          max_output_tokens: ask.maxTokens,
          reasoning: { effort: "low" },
          store: false,
          include: ["reasoning.encrypted_content"],
          stream: true,
        };
        let response: Response | undefined;
        let refused = false;
        for await (const e of events(
          COMPANY,
          `${base}/responses`,
          { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
          body,
        )) {
          if (e.type === "response.refusal.delta") refused = true;
          else if (e.type === "error")
            throw new AiError(COMPANY, 500, String(e.message));
          else if (
            e.type === "response.completed" ||
            e.type === "response.incomplete" ||
            e.type === "response.failed"
          )
            response = e.response as Response;
        }
        if (!response || response.status === "failed")
          throw new AiError(
            COMPANY,
            500,
            response?.error?.message ?? "the answer stopped part way",
          );
        const output = response.output ?? [];
        items.push(...output);
        const text = output
          .flatMap((o) => (o.type === "message" ? (o.content as Item[]) : []))
          .flatMap((c) => (c.type === "output_text" ? [String(c.text)] : []))
          .join("\n")
          .trim();
        const calls = output.flatMap((o): Call[] =>
          o.type === "function_call"
            ? [
                {
                  id: String(o.call_id),
                  name: String(o.name),
                  input: args(String(o.arguments)),
                },
              ]
            : [],
        );
        const why = response.incomplete_details?.reason;
        return {
          text,
          calls,
          stop:
            refused || why === "content_filter"
              ? "refused"
              : response.status === "incomplete"
                ? "cut"
                : "done",
        };
      },
    };
  },
};
