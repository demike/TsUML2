---
status: accepted
---

# Replace ts-morph with the TypeScript 7.1 native compiler API

ts-morph 22 wraps a bundled, pinned TypeScript 5.4.2 JS compiler, which cannot parse TS 7-era syntax and has no path to the native engine (its tsgo port is stalled indefinitely). We decided to replace ts-morph with a direct `typescript@~7.1.0` dependency and rewrite the parser against the new `typescript/sync` API, because TsUML2's parse-once-emit-once pattern fits the native API's batch model, every checker operation the parser uses has a verified 7.1 equivalent, and no ts-morph types leak through the public API. One `typescript` dependency serves as both the build compiler and the parsing engine.

## Considered Options

- **Bump ts-morph to 28** — bundles TS 6.0.2 (JS bridge compiler), a dead end that still can't ride the native engine. Rejected.
- **Wait for ts-morph's tsgo port** — branch stalled since Sep 2026, PR unmerged, maintainer explicitly waiting for API stabilization; no timeline. Rejected.
- **Stage via the TS 6 JS API first, swap to 7.1 later** — two migrations for a contained blast radius (~400 parser lines). Rejected as wasted intermediate work.
- **Syntax-only parsing (drop the checker)** — loses resolved property types, member associations, and cross-file inheritance: the product's differentiators. Rejected.
- **`typescript` as peerDependency** — breaks global-CLI ergonomics and forces TS7-native on consumers still on TS5/6. Rejected; direct `~7.1.0` (patch-only while the API stabilizes).
- **Async `parseProject` via dynamic import / dual ESM-CJS publish** — the 7.1 API is ESM-only; we keep CJS output and load it via `require(esm)` (Node ≥ 22.12, new `engines` floor) to keep the public API synchronous. Dual publish is the fallback only if a spike shows `require(esm)` fails on the API graph.

## Consequences

- Implementation starts when 7.1 RC lands (targeted Dec 1, 2026); big-bang rewrite on a branch, gated on the existing vitest suite plus golden-master DSL snapshots taken before the rewrite. Parity is **structural** (classes, members, modifiers, associations, heritage, type IDs); cosmetic type-string drift from the newer checker is reviewed and accepted, not emulated.
- The parser must batch checker calls deliberately (`.gen()` generator forms): naive per-node IPC is the known perf hazard (ts-morph #1685 measured a naive port *slower* than JS despite the 10x compiler).
- Lifetime discipline: `API`/`Snapshot`/`Program`/`Checker` are Disposable; extract plain values before disposal, no mixing across snapshots. Declaration refs from symbols are `NodeHandle`s requiring `.resolve(project)`.
- Small API gaps vs ts-morph: no `Type.isEnum()`/`isAnonymous()` (use `TypeFlags.Enum` / `ObjectFlags.Anonymous`), no plural `getSourceFiles()`, union/intersection constituents via `getTypes()`.
- `typescript@7.1` ships per-platform native binaries; no WASM build yet, so browser use is out of scope.