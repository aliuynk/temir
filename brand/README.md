# Temir Kapıg: the identity

"Temir" is the Old Turkic word for iron. In 732 it was chiselled into the Kül Tigin stele in
the Orkhon valley inside a place name, 𐱅𐰢𐰼⁚𐰴𐰯𐰍, Temir Kapıg: the Iron Gate, the mountain
pass the inscription gives as the western limit of the khaganate's reach
([Iron Gate](<https://en.wikipedia.org/wiki/Iron_Gate_(Central_Asia)>),
[Orkhon inscriptions](https://en.wikipedia.org/wiki/Orkhon_inscriptions)).

The product is the same two things: a gate that holds (the spend limit) and a record that is
cut, not written (the signed receipt). Everything in the interface is made from that
inscription, which is why it cannot be moved to another brand.

## What it is made of

| Element                 | What it is                                                                                                                                                                                                                                                                                                                  | Where it lives                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Stone, iron, heat       | Stone `#e9e5dc` is the ground. Iron `#14161a` is the ink, the gates and dark mode. Heat `#e5401a` (`#ff5a2b` on iron) is the only colour and means "this is where it stops": the full stop, a blocked call, spend running hot. Never decoration.                                                                            | `apps/web/src/styles.css`                       |
| Temir Bengü             | The typeface, drawn for Temir from chisel strokes: one stroke width, square ends, pointed joins, bowls that leave the stem like a blade, lozenges for dots. Capitals and small capitals, Turkish, tabular and proportional figures, the Orkhon letters of the name. Bengü is the steles' word for their own stone: eternal. | `brand/typeface`                                |
| The stop                | A lozenge, the mark a chisel corner leaves. It ends the wordmark (TEMIR◆) and the headline (SPEND STOPS HERE◆).                                                                                                                                                                                                             | `Lozenge` in `components/brand.tsx`             |
| The divider             | Two stacked lozenges, the steles' word divider (⁚). Temir stands where it stands: between two words, the agent and what it calls.                                                                                                                                                                                           | `Divider`                                       |
| The tamga               | The mark a clan put on what was theirs. Here it is drawn from a hash: every agent has one, every receipt is sealed with the tamga of its own hash, and an edited receipt draws a different mark.                                                                                                                            | `Tamga`, `Seal`                                 |
| The slab and the ledger | Receipts are small slabs with a heavy head rule. Content sits on ruled lines, numbered like a ledger.                                                                                                                                                                                                                       | `components/receipt-paper.tsx`, `pages/landing` |

## Rules

- Nothing is rounded. No gradients, glows, glass or blur.
- Heat is rare. If two things on a screen are in heat, one of them is wrong.
- Headings and labels are Temir Bengü capitals. Running text is Hanken Grotesk. Data is IBM
  Plex Mono.
- Motion is one of three things: a line being cut (`Carved`, `Cut`), a die being struck
  (`animate-strike`), or a gate closing. Nothing floats, fades in from blur, or bounces.

## Rebuilding the typeface

The glyphs are code: `glyphs.py` describes every letter as strokes, `core.py` turns strokes
into outlines, `build.py` spaces and kerns them and writes the fonts.

```sh
python3 -m venv .venv && .venv/bin/pip install -r brand/typeface/requirements.txt
.venv/bin/python brand/typeface/build.py
```

It writes `brand/typeface/dist/` (TTF, WOFF2, stroke data) and copies the WOFF2 files and
the Medium stroke data into `apps/web/src/assets/bengu/`. The stroke data is what lets
`Carved` draw a headline stroke by stroke. `node brand/typeface/specimen.cjs out.png "TEXT"`
renders a specimen with the built fonts.
