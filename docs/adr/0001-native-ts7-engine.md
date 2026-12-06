---
status: accepted
---

# Replace ts-morph with the TypeScript 7.1 native compiler API

ts-morph 22 wraps a bundled, pinned TypeScript 5.4.2 JS compiler, which cannot parse TS 7-era syntax and has no path to the native engine (its tsgo port is stalled indefinitely). We decided to replace ts-morph with a direct `typescript@~7.1.1-rc` dependency (the 7.1 RC line; 7.1.0 stable was skipped) and rewrite the parser against the new `typescript/sync` API, because TsUML2's parse-once-emit-once pattern fits the native API's batch model, every checker operation the parser uses has a verified 7.1 equivalent, and no ts-morph types leak through the public API. One `typescript` dependency serves as both the build compiler and the parsing engine.

## Considered Options

- **Bump ts-morph to 28** — bundles TS 6.0.2 (JS bridge compiler), a dead end that still can't ride the native engine. Rejected.
- **Wait for ts-morph's tsgo port** — branch stalled since Sep 2026, PR unmerged, maintainer explicitly waiting for API stabilization; no timeline. Rejected.
- **Stage via the TS 6 JS API first, swap to 7.1 later** — two migrations for a contained blast radius (~400 parser lines). Rejected as wasted intermediate work.
- **Syntax-only parsing (drop the checker)** — loses resolved property types, member associations, and cross-file inheritance: the product's differentiators. Rejected.
- **`typescript` as peerDependency** — breaks global-CLI ergonomics and forces TS7-native on consumers still on TS5/6. Rejected; direct `~7.1.0` (patch-only while the API stabilizes).
- **Async `parseProject` via dynamic import / dual ESM-CJS publish** — the 7.1 API is ESM-only; we keep CJS output and load it via `require(esm)` (Node ≥ 22.12, new `engines` floor) to keep the public API synchronous. Dual publish is the fallback only if a spike shows `require(esm)` fails on the API graph.

## Consequences

- Parity is **structural** (classes, members, modifiers, associations, heritage, type IDs — with set-like collections order-normalized); cosmetic type-string drift from the newer checker is reviewed and accepted, not emulated.
- Implemented on `refactor/native-ts7-engine` against `7.1.1-rc`: all 73 behavior tests plus the 8-case golden gate pass; demo-corpus DSL is byte-identical to the ts-morph baseline, fixture drift was limited to reviewed union-constituent ordering (masters regenerated in the same change). Suite runtime dropped ~60s → ~8s.
- RC API shapes that differ from the beta documentation and cost debugging time: optionality is `postfixToken` (not `questionToken`) on remote AST nodes; heritage expressions are `TypeReference` nodes (not `ExpressionWithTypeArguments`); interface symbols have no `valueDeclaration` — use `declarations[0]` (a `NodeHandle` needing `.resolve(project)`); a getter symbol's type IS its return type (no call signatures); `checker.getTypeArguments` throws on non-reference types; enums live in `typescript/sync`, not `typescript/ast`; `API` disposal is `close()`, snapshots use `dispose()`.
- The parser must batch checker calls deliberately (`.gen()` generator forms): naive per-node IPC is the known perf hazard (ts-morph #1685 measured a naive port *slower* than JS despite the 10x compiler). Current per-call usage is acceptable at corpus scale (~8s suite); revisit batching if large-project profiling demands it. Checker queries are memoized per engine snapshot (`parser/checker-cache.ts`): within a snapshot, results are pure functions of stable type/symbol/node ids, so repeated queries (the bulk of parser IPC) are served from cache — reused-engine parses dropped ~36ms → ~4ms (demo) and ~420ms → ~9ms (26-file corpus).
- Lifetime discipline: `API`/`Snapshot`/`Program`/`Checker` are Disposable; extract plain values before disposal, no mixing across snapshots. Declaration refs from symbols are `NodeHandle`s requiring `.resolve(project)`.
- Small API gaps vs ts-morph: no `Type.isEnum()`/`isAnonymous()` (use `TypeFlags.Enum` / `ObjectFlags.Anonymous`), no plural `getSourceFiles()`, union/intersection constituents via `getTypes()`.
- `typescript@7.1` ships per-platform native binaries; no WASM build yet, so browser use is out of scope.