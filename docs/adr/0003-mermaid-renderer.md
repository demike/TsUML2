---
status: accepted
---

# Mermaid v13 as an opt-in SVG renderer, nomnoml stays the default (for now)

TsUML2 has always rendered SVG through nomnoml: small (2 packages), synchronous,
headless, plain SVG. Mermaid was the more widely known DSL — GitHub, IDEs and docs
render it natively — but until v13 it needed a browser DOM (or jsdom/puppeteer) to
produce SVG, which was a hard no for an offline CLI. Mermaid **13.0.0** (Dec 2026)
is a full rewrite that removes that blocker: it renders in Node/Deno/workers
without a DOM, its output is deterministic byte-for-byte, labels are plain SVG
text (no `foreignObject`), errors are structured (`code`/`line`/`column`), and the
core has no third-party runtime dependencies.

We already ship a tested mermaid DSL template (`MermaidTemplate`, escaping,
generics, modifiers, associations, frontmatter title). Every feature today costs
double — two templates, two test suites — and unifying on one renderer removes
that tax. We therefore add mermaid as an **opt-in** SVG engine (`--renderer
mermaid`, config key `renderer`), keep nomnoml the default, and plan to flip the
default once mermaid 13 has matured and layout parity has been reviewed on real
projects; nomnoml is then deprecated and removed in a later major.

## Verified on this repo (mermaid 13.0.0, Node 26)

- The 192-line demo classDiagram renders headlessly in ~140 ms cold, zero
  warnings, byte-identical across runs with `deterministic: true`.
- ESM interop: dynamic `import()` from our CommonJS build works on every supported
  Node (`engines >= 22.12`); mermaid is lazy-loaded so the nomnoml path pays no
  mermaid load cost.
- Class nodes carry stable `data-id="<ClassName>"`; `click Name href "…"` emits
  `<a href>` around the node **headlessly**, and `classDef` + `cssClass "…"`
  applies stereotype fills — both work with generic names (`Viking~WT~`).
  Per-class `style` directives do **not** parse generic names; use `cssClass`.
- Link parity with nomnoml's SVG post-processing: 30 links on the demo corpus in
  both engines.

## Design

- **Dependencies:** `@mermaid-js/mermaid-base` + `@mermaid-js/diagram-class`,
  pinned exact (`13.0.0`) — 4 packages, ~5.5 MB. The full `mermaid` package pulls
  all 38 diagram packages; we only render class diagrams. 13.0.0 is days old at
  the time of writing, so an exact pin is deliberate.
- **Links and styling are DSL directives, not SVG post-processing.**
  `renderMermaidSvgFromDeclarations` appends `classDef`/`cssClass` (the nomnoml
  header fills: interface lightblue, enumeration lightgreen, type lightgray) and
  `click … href` lines (type links, relative to the SVG path) to the DSL before
  rendering. The returned `dsl` is exactly what was rendered, mirroring the
  nomnoml API contract.
- **`getMermaidDSL` stays render-free.** `--outMermaidDsl` keeps emitting the
  plain DSL (golden masters unchanged); render-only directives live in
  `getMermaidRenderExtras`. `--outDsl` writes the DSL of the selected renderer.
- **Library surface:** `renderMermaidSvgFromDeclarations` (async) and
  `renderMermaidSVG` are exported alongside their nomnoml counterparts;
  `createDiagram` validates `renderer` for library/config callers that bypass the
  CLI's `choices` check.

## Considered Options

- **Direct swap now** — replace nomnoml outright. Rejected for now: a two-day-old
  rewrite is a risk for the default path, the SVG's look changes for every user,
  and `--nomnoml` options plus the exported nomnoml APIs need a deprecation cycle.
  The staged path keeps every existing behavior intact.
- **Keep nomnoml only** — rejected: the dual-template maintenance tax is real,
  and mermaid is where the ecosystem renders diagrams.
- **mermaid-cli / puppeteer or jsdom** — the pre-v13 workarounds. Rejected: a
  browser (or a DOM shim) is exactly the dependency weight v13 removes.
- **Full `mermaid` package** — rejected: 38 packages for one diagram type;
  `mermaid-base` + the class plugin is the same engine at an eighth of the install.

## Consequences

- Users can opt in today: `--renderer mermaid` (or `"renderer": "mermaid"` in
  config). Default output is unchanged; golden masters are untouched.
- Deterministic output makes golden SVG tests cheap to add later.
- Migration follow-ups before flipping the default: review class-diagram layout
  quality on large real projects, verify the Node 22.12 floor end-to-end, then
  deprecate `--nomnoml`/`renderNomnomlSVG*` and remove nomnoml in a later major.
- The mermaid pin is exact; upgrades are deliberate, reviewed events while v13
  matures.
- **Cross-drive limitation (Windows):** type links are relative URLs. When the
  SVG is written to a different drive than the sources, no relative path exists
  (`path.relative` returns an absolute `D:/...` path); mermaid's URL policy
  refuses the drive letter as an unknown scheme and drops the links (with a
  `URL_REFUSED` warning). nomnoml writes such hrefs, but browsers cannot resolve
  them either — this never worked. Keep the SVG output on the sources' drive for
  working type links.
