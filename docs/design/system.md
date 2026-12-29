# Design system (D100)

One spec for every page and component. Apple's Human Interface Guidelines are
the base: legible, usable by everyone, content first. Spacing, grid, type and
responsive rules come from the values the other five systems share. The look
stays Flowstate's own (D21): warm canvas, serif headings, black main button.

Tokens are in `app/globals.css`, controls in `components/ui.tsx`, and
`lib/design.test.ts` fails when anything leaves the scales below.

## Where each rule comes from

| Rule | Source |
|---|---|
| Contrast 4.5:1, text that grows with the reader, 44pt touch controls (28pt minimum), never colour alone, one prominent action, reduced motion | Apple HIG: Accessibility, Typography, Buttons, Color, Motion |
| 4px base unit, values kept as tokens | Fluent 2, Ant Design (`sizeUnit: 4`) |
| 4, 8, 12, 16, 24, 32 | The spacing values Fluent, Ant, Atlassian and Carbon all share |
| 48 and 64 for page rhythm, 96 for page ends | Carbon (all three); Atlassian (48, 64) |
| 12, 14, 16, 24, 32 text | In Fluent, Atlassian, Carbon and Material 3 alike |
| 20 text | Fluent, Atlassian and Carbon (Material uses 22) |
| 40px controls, 32px small | Carbon `md` and `sm`; Ant's default is 32, large 40 |
| Columns that divide by 12, 24px gutter | Ant's 24 columns and Atlassian's 24px gutter, halved to 12 for a page this wide |
| Page edges 16 → 24 → 32 as the screen grows | Atlassian grid margins |

Read on 29 Dec 2026: Apple's pages directly; the other five from the values
they publish as code (`@fluentui/tokens`, `antd`, `@material/web`,
`@atlaskit/tokens` and `primitives`, `@carbon/layout` and `type`), not their
guidance sites.

## Spacing: one scale

4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 px (`1 2 3 4 6 8 12 16 24`).

| Use | Value |
|---|---|
| Icon and its word; label and its field | 4–8 |
| Buttons side by side; lines in a group | 8 |
| Fields in a form; rows in a card | 12 |
| Inside a card: phone / larger | 16 / 24 |
| Between cards and columns | 24 |
| Under a page's heading | 32 |
| Between sections | 48 |
| End of a page (clear of the Assist button) | 96 |

No 6, 10, 14, 18 or 20. If a gap looks wrong, use the next step, not a new number.

## Type: six sizes, two weights

| Token | Size / line | Use |
|---|---|---|
| `text-title1` | 32 / 40 serif | The page's title, once |
| `text-title2` | 24 / 32 serif | A big number |
| `text-title3` | 20 / 28 serif | A section |
| `text-callout` | 16 / 24 | A card's title, the line under a page title, chat |
| `text-body` | 14 / 20 | Everything else, and every button |
| `text-caption` | 12 / 16 | Times, badges, table headings. Nothing smaller |

Regular and medium only. Line height comes with the size. Sizes are in rem.
Write titles in sentence case; names keep their capitals (Aultrum, Pleasant).

## Grid and responsive

| Width | What changes |
|---|---|
| Phone, below 640 | One column, 16px edges, 44px controls, 16px fields |
| `sm` 640 | Two or three cards in a row, 24px edges |
| `lg` 1024 | The sidebar appears, 32px edges |
| `xl` 1280 | A side column: always 320px (`splitClass`) |

- Pages are 1152px at most; the rota calendar may use 1680. Reading text stops
  at 672px, a conversation at 768.
- The same things can be done at every width. Wide tables and the rota scroll
  inside their own box; the page never moves sideways.
- Touch size follows the pointer, not the width, so a tablet gets it too.

## Controls

- **One black button a screen** (D56): `buttonClass`. Other actions
  `ghostButtonClass`; repeated on rows, `smallButtonClass`; in a sentence or
  row, a word with `tap`. Removing something is never the black button.
- `chipClass` filters a list, `segmentsClass` switches view, `noticeClass` is a
  message in a box. Don't write these by hand.
- Fields have a 3:1 edge (`edge`) and a visible label or an `aria-label`.
- Corners: 4 checkbox, 8 control, 12 box inside a card, 16 card, round for
  chips and badges.
- `tap` gives a small word or icon a 44px area by touch (24px with a mouse)
  without changing its look. Where small targets sit together (the dots on
  Qualifiers) 24px is the least.

## Accessible to everyone

- Text 4.5:1 on every surface it sits on; tested for each pair of tokens.
- One focus ring, never switched off. On the dark sidebar it's light.
- Status is always a word or icon as well as a colour.
- One `h1` a page, headings in order, a name for every control that contains
  the word shown on it.
- Movement stops when someone has asked for less of it.

## Checking a change

`npx tsx --test lib/design.test.ts`, then look at the page at 390, 820 and 1440
wide, and use it with only the keyboard.
