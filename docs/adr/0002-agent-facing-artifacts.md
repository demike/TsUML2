---
status: accepted
---

# Agent-facing artifacts: a declaration sketch for reading, JSON for programs, mermaid/SVG for humans

TsUML2 is positioning for agent-as-reader use — a **map, not the territory**, whose unit of value is a scoped **neighborhood** that tells an agent where to read. We initially chose a slim versioned JSON projection as the primary machine artifact (rejecting SCIP/LSIF/ESTree/JetUML). Then we measured token counts on the demo corpus and the choice inverted: for the Ninja neighborhood, compact JSON cost **402 tokens — more than reading the raw source (349)** — because per-member structural keys dominate, while a stripped **declaration sketch** in TypeScript syntax cost **127 tokens (2.7x fewer than source)** and is natively fluent to LLMs (no schema to learn). We therefore revised the decision: the **declaration sketch** (TypeScript declaration syntax, stripped of bodies, with `file:line` comments) is the primary fluent agent artifact; the **JSON projection** is retained for programmatic/query consumers (stable `schemaVersion` contract, explicit queryable edges); **mermaid/SVG** remain the human visual outputs. Three outputs, three audiences. The sketch is a structural sketch, *not* a compilable `.d.ts`.

## Considered Options

- **JSON projection as the primary agent artifact** — our initial choice. Superseded after measurement: 402 tok vs 349 raw for the demo Ninja neighborhood (key overhead exceeds the source it summarizes), and it requires a learned schema. Retained only for programmatic consumers, where its queryable edges and stable contract are genuine strengths.
- **Stripped declaration sketch (chosen)** — the semantic structural subset in dense, natively-fluent TypeScript declaration syntax. 127 tok (2.7x fewer than raw source, 1.2x fewer than mermaid). This is the option the first revision missed: it is *not* ESTree (a full syntactic AST), it is the declaration-level summary.
- **Adopt SCIP / LSIF** — checker-resolved code intelligence, but navigation-centric, Protobuf or opaque-ID JSON-lines, no agent fluency, poor fit for a heritage/association class graph. Rejected.
- **Adopt ESTree** — the standard JSON AST agents know, but syntactic and verbose (bodies/tokens/loc): the opposite of compression. Rejected.
- **Adopt JetUML / UMJ / XMI** — UML interchange encoding canvas positions or XML, tool-specific and niche. Rejected.
- **Mermaid as the fluent agent artifact** — fluent and GitHub-renderable, but 149 tok vs the sketch's 127 and diagram-syntax overhead; kept as the human visual output.
- **Expose the raw declaration model IR as-is** — leaks internal `modifierFlags`/`typeIds` as a public contract and is verbose. Rejected.

## Consequences

- **Three outputs, three audiences:** declaration sketch (agents read), JSON projection (programs query), mermaid/SVG (humans view). The skill recommends the sketch for orientation.
- The sketch is **not a compilable `.d.ts`** (no imports/module context; type-alias/intersection fidelity is approximate). It is labeled a sketch, never a declaration file.
- `file:line` rides in per-type comments for map→territory drill-in (measured +16 tok, still 2.7x fewer than source).
- The JSON projection keeps `schemaVersion` and evolves additively; it is no longer the recommended agent *reading* format.
- The internal IR stays free to change behind both renderers; the golden masters lock the model and the JSON projection.
- Measurement and a reproducible example: [docs/token-efficiency.md](../token-efficiency.md). Token counts depend on the tokenizer; the demo is small, so the reported savings are a conservative lower bound that grows with neighborhood size and cross-file scatter.
