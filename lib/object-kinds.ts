/**
 * Objects (D66, D73): the things care is made of, which Associate can be
 * pointed at — like files in a codebase. No database here, so client code can use it.
 */
export const OBJECT_KINDS = {
  shift: { label: "Shifts", one: "Shift" },
  case: { label: "Cases", one: "Case" },
  carer: { label: "Workforce", one: "Carer" },
  package: { label: "Packages", one: "Package" },
  rota: { label: "Rotas", one: "Rota" },
  request: { label: "Requests", one: "Request" },
} as const;
export type ObjectKind = keyof typeof OBJECT_KINDS;
export const isObjectKind = (k: unknown): k is ObjectKind =>
  typeof k === "string" && k in OBJECT_KINDS;

export interface ObjectRef {
  kind: ObjectKind;
  id: string;
  label: string;
  hint?: string;
}

export function objectHref(kind: string, id: string): string | null {
  switch (kind) {
    case "shift":
      return `/shifts/${id}`;
    case "case":
      return `/cases/${id}`;
    case "carer":
      return `/workforce/directory/${id}`;
    case "package":
      return `/packages/${id}`;
    case "rota":
      return `/shifts/rotas`;
    case "request":
      return `/shifts/requests`;
  }
  return null;
}

/** How picked objects travel in an Associate message; the ids are hidden when shown. */
export const objectsSuffix = (objects: ObjectRef[]) =>
  objects.length
    ? `\n\nAbout: ${objects.map((o) => `${o.label} [${o.kind}:${o.id}]`).join(" · ")}`
    : "";
/** Undoes objectsSuffix, to put an unsent message back in the ask box. */
export function splitObjects(message: string): {
  text: string;
  objects: ObjectRef[];
} {
  const i = message.lastIndexOf("\n\nAbout: ");
  const objects =
    i < 0
      ? []
      : message
          .slice(i + "\n\nAbout: ".length)
          .split(/(?<=\]) · /)
          .flatMap((part) => {
            const m = part.match(
              /^([\s\S]*) \[(shift|case|carer|package|rota|request):([^\]]+)\]$/,
            );
            return m
              ? [{ kind: m[2] as ObjectKind, id: m[3]!, label: m[1]! }]
              : [];
          });
  return objects.length
    ? { text: message.slice(0, i), objects }
    : { text: message, objects: [] };
}

export const hideObjectIds = (text: string) =>
  text.replace(/ \[(?:shift|case|carer|package|rota|request):[^\]]+\]/g, "");
