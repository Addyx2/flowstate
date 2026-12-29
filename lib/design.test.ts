import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Every page and component stays on the one spec (docs/design/system.md, D100).

const files = ["app", "components"].flatMap((d) =>
  (readdirSync(d, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx")).map((f) => join(d, f)),
);

/** Class-like words inside quotes, with the line they're on; variants such as "lg:" split off. */
function* classes(file: string) {
  const lines = readFileSync(file, "utf8").split("\n");
  for (const [i, line] of lines.entries()) {
    for (const word of line.split(/[\s"'`{}]+/)) {
      const parts = word.split(/:(?![^[]*\])/);
      const name = parts.pop()!.replace(/^!|!$/g, "").replace(/^-/, "");
      yield { at: `${file}:${i + 1} ${word}`, name, variants: parts };
    }
  }
}

const SPACE = new Set(["0", "px", "1", "2", "3", "4", "6", "8", "12", "16", "24", "auto"]);
const TEXT = new Set(["caption", "body", "callout", "title3", "title2", "title1"]);
const RADIUS = new Set(["", "lg", "xl", "2xl", "full", "none"]);

const rules: { rule: string; bad: (name: string, variants: string[]) => boolean }[] = [
  {
    rule: "spacing is 4, 8, 12, 16, 24, 32, 48, 64 or 96px",
    bad: (n) => {
      const m = /^(?:[pm][xytrblse]?|gap(?:-[xy])?|space-[xy])-(\[.+\]|[\w.]+)$/.exec(n);
      return !!m && !SPACE.has(m[1]!);
    },
  },
  { rule: "text is one of six sizes", bad: (n) => /^text-(\[[\d.]+(px|rem|em)\]|xs|sm|base|lg|\d?xl)$/.test(n) || (/^text-(title|body|caption|callout)/.test(n) && !TEXT.has(n.slice(5))) },
  { rule: "line height and letter spacing come with the size", bad: (n) => /^(leading-(?!none$)|tracking-)/.test(n) },
  { rule: "two weights: regular and medium", bad: (n) => /^font-(thin|extralight|light|semibold|bold|extrabold|black)$/.test(n) },
  {
    rule: "corners are 4, 8, 12, 16px or fully round",
    bad: (n) => {
      const m = /^rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?(?:-(\[.+\]|\w+))?$/.exec(n);
      return !!m && !RADIUS.has(m[1] ?? "");
    },
  },
  { rule: "three breakpoints: sm, lg and xl", bad: (_n, v) => v.some((x) => /^(max-|min-)?(md|2xl)$/.test(x) || /^(max|min)-\[/.test(x)) },
  { rule: "colours are tokens, never raw values", bad: (n) => /^(bg|text|border|ring|fill|stroke)-\[#/.test(n) },
  { rule: "the focus ring is never switched off", bad: (n, v) => n === "outline-none" && !v.length },
];

for (const { rule, bad } of rules)
  test(`design: ${rule}`, () => {
    const found = files.flatMap((f) => [...classes(f)]).filter((c) => bad(c.name, c.variants));
    assert.deepEqual(found.map((c) => c.at), []);
  });

test("design: a box with a border has round corners", () => {
  const found = files.flatMap((f) =>
    [...readFileSync(f, "utf8").matchAll(/"([^"\n]*)"/g)]
      .map((m) => m[1]!)
      .filter((s) => /(^| )border border-/.test(s) && /(^| )p[xy]?-\d/.test(s) && !/(^| )rounded/.test(s))
      .map((s) => `${f}: ${s}`),
  );
  assert.deepEqual(found, []);
});

test("design: text and field edges have enough contrast on every surface", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const hex = (name: string) => new RegExp(`--color-${name}: (#[0-9a-f]{6})`).exec(css)![1]!;
  const light = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [light(hex(a)), light(hex(b))].sort((p, q) => q - p);
    return (x! + 0.05) / (y! + 0.05);
  };
  const pairs: [string, string, number][] = [
    ...["ink", "muted", "faint", "accent", "ok", "warn", "bad"].flatMap((t) => ["canvas", "card", "subtle", "hover"].map((s): [string, string, number] => [t, s, 4.5])),
    ...["ok", "warn", "bad", "accent"].map((t): [string, string, number] => [t, `${t}-soft`, 4.5]),
    ...["note-ink", "note-muted"].map((t): [string, string, number] => [t, "note", 4.5]),
    ...["side-ink", "side-muted"].flatMap((t) => ["side", "side-hover", "side-active"].map((s): [string, string, number] => [t, s, 4.5])),
    ["edge", "card", 3],
    ["edge", "canvas", 3],
  ];
  for (const [a, b, least] of pairs) assert.ok(ratio(a, b) >= least, `${a} on ${b} is ${ratio(a, b).toFixed(2)}, needs ${least}`);
});
