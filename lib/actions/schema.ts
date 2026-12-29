import { z } from "zod";

/** An action's input as the JSON schema an AI is given. Texts, yes/no, choices, 0 or 1, and lists of the same. */
export function jsonSchema(
  schema: z.ZodObject<z.ZodRawShape>,
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, field] of Object.entries(schema.shape)) {
    let f = field as z.ZodTypeAny;
    if (!f.isOptional()) required.push(key);
    while (f instanceof z.ZodOptional || f instanceof z.ZodEffects)
      f = f instanceof z.ZodOptional ? f.unwrap() : f.innerType();
    properties[key] =
      f instanceof z.ZodArray
        ? { type: "array", items: jsonSchema(f.element) }
        : f instanceof z.ZodBoolean
        ? { type: "boolean" }
        : f instanceof z.ZodEnum
          ? { type: "string", enum: f.options }
          : f instanceof z.ZodUnion
            ? { type: "integer", enum: [0, 1] }
            : { type: "string" };
  }
  return { type: "object", properties, required, additionalProperties: false };
}

/** A form's fields as an action reads them: blanks left out. */
export const formInput = (form: FormData): Record<string, unknown> =>
  Object.fromEntries(
    [...form].filter(([k, v]) => v !== "" && !k.startsWith("$ACTION")),
  );
