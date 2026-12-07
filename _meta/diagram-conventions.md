# Diagram conventions

We follow the **arc_engine** spec we developed during research (see `_meta/causal-diagram-research/arc_engine.jsx`). All causal diagrams in this book are **data-first**: each diagram is a JSON graph object that gets rendered by `arc_engine`'s `DiagramSVG` component. Mermaid + .pen + PNG are all *outputs* of that single source of truth.

## Source of truth: the graph object

Each diagram is a `.json` file under `chapters/chNN/diagrams/graph/NN-slug.json` shaped like:

```jsonc
{
  "id": "01-facebook-three-body",
  "title": "Facebook three-body system",
  "summary": "Algorithmic curation, human emotion, and social network dynamics coordinate to produce emergent collective behavior.",
  "fmt": "cld",                          // "cld" | "dag" | "both"
  "nodes": [
    {
      "id": "n1",
      "label": "Human Behavior",         // 2–4 words, Title Case
      "description": "Emotion, attention, posting",
      "category": "driver",              // driver | outcome | mediator | feedback | latent
      "is_latent": false
    }
  ],
  "edges": [
    {
      "from": "n1",
      "to": "n2",
      "polarity": "positive",            // positive | negative
      "description": "More emotion → more engagement signal",
      "has_delay": false,
      "is_confounding": false
    }
  ],
  "loops": [
    {
      "type": "reinforcing",             // reinforcing (R) | balancing (B)
      "label": "R1 — Engagement spiral",
      "nodes": ["n1","n2","n3"],
      "minus_count": 0                   // even = R, odd = B
    }
  ],
  "identifiability": "not_identifiable",
  "identifiability_note": "Confounded by social network dynamics (latent)."
}
```

## Visual rules (render-figures.mjs)

The book is printed in greyscale, so **nothing relies on colour**: the print figure carries every distinction in shape, fill and line style. The screen (site) version adds colour on top of the same shapes.

| Element | Print (greyscale) | Screen (site) |
|---|---|---|
| **Driver node** | Open circle | Blue ring |
| **Mediator node** | Double ring | Purple ring |
| **Outcome node** | Solid dark circle, white label | Orange ring |
| **Feedback node** | Grey-filled circle | Green ring |
| **Latent node** | Dashed ellipse, small LATENT tag | Same, grey |
| **Positive link** | Solid line, open `+` badge | Green |
| **Negative link** | Solid line, solid `−` badge | Red |
| **Hidden influence** (confounding) | Dashed grey line from a latent node | Same |
| **Delay** | Two short ticks across the line | Same |
| **Reinforcing loop** | Open `R1` pill inside the loop | Green |
| **Balancing loop** | Solid `B1` pill inside the loop | Red |

Geometry (all in a 520-unit-wide design box, 1 unit = 1 CSS px in the site's figure column; the box widens only when a layout needs it):

- Nodes sit on a circle, ordered to minimise crossing links. Node radius is uniform within a figure (30 to 46), sized so the longest label fits.
- Labels: Barlow Condensed Bold, uppercase, 10.5–11.5 px, wrapped to at most three lines; **outlined to paths** so they render identically everywhere.
- Links are quadratic curves trimmed to the node edge, with a polygon arrowhead. The polarity badge sits in a gap in the line, so it is truly transparent. A link bends to the other side, or deeper, to stay clear of nodes it does not join.
- Latent nodes are placed in the clearest gap near the nodes they touch. Loop pills sit at the loop's centre, nudged clear of nodes and badges.
- No decorative frame, tab bar, outer ring or identifiability badge. Identifiability stays in the JSON for the text, not the drawing.

A key strip (`svg-key/`) shows exactly the symbols a figure uses; the Reading Legend in the preface explains them all once.

## Semantic rules

- **Each variable is one node**, not one node per value. Labels are nouns, not verbs ("Police Per Capita" ✓, "More Police" ✗).
- **One arrow per causal pair**. Reverse causality → use a bidirected confounding arc instead, never two opposite arrows.
- **Loops require a closed path** of ≥2 nodes. Compute polarity by counting negative edges:
  - Even negatives → **Reinforcing (R)** — vicious/virtuous cycle
  - Odd negatives → **Balancing (B)** — equilibrium-seeking
- **`has_delay`** only when an effect doesn't manifest immediately.
- **Identifiability** is required for `fmt: "dag"` or `"both"` (Pearl-style causal inference).

## File layout per diagram

```
chapters/chNN/diagrams/
├── graph/     <slug>.json   ← source of truth (arc_engine data shape)
├── svg/       <name>.svg    ← the book figure (greyscale, generated)
├── svg-key/   <name>.svg    ← the same with a key strip of the symbols it uses (generated)
├── png/       <name>.png    ← the svg at 3x for layout programs (generated)
└── model/     <slug>.json   ← precomputed geometry the website draws colour and interactive versions from (generated)
```

## Pipeline

```
graph/*.json ──► node _meta/tools/render-figures.mjs ──┬─► svg/  svg-key/  png/   (book)
                                                        └─► model/*.json ──► website (static SVG, light/dark, interactive player)
```

Run `node _meta/tools/render-figures.mjs` after editing any graph (setup once: `cd _meta/tools/figures && npm install`).
`--check` fails if any committed output is stale; `_meta/tools/validate-graphs.py` checks the graphs themselves.
The old `mermaid/` and `pen/` folders are legacy and no longer part of the pipeline.

## Reference files
- `_meta/causal-diagram-research/arc_engine.jsx` — canonical renderer
- `_meta/causal-diagram-research/causation-diagram-serif.jsx` — alt serif style
- `_meta/causal-diagram-research/Causal graph - Wikipedia.md`
- `_meta/causal-diagram-research/Chapter 6 - Causal Diagrams  The Effect.md`
- `_meta/causal-diagram-research/DAGitty - drawing and analyzing causal diagrams (DAGs).md`
