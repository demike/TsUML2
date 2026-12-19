---
name: tsuml2
description: Generate a structural map of a TypeScript codebase — classes, interfaces, enums, type aliases and their relationships — as a declaration sketch, JSON, mermaid, or SVG. Use to orient in an unfamiliar TS project or explore the neighborhood of a type before reading source. Not for reading a single file's implementation, and not for behavioral/call-graph questions (it is silent on those).
---

# TsUML2 — a map, not the territory

TsUML2 parses a TypeScript project with the type checker and emits its **static
type structure**: types, members, and the extends / implements / member-association
relationships between them. It is a cheap orientation layer — a map that tells you
**where to read**, not a replacement for reading source.

## When to use it

- You are dropped into an unfamiliar TS repo and need the shape of it fast.
- You need to know what a type relates to (parents, subclasses, member types)
  across files, resolved by the checker (not grep — aliases, re-exports and
  generics are handled).

## When NOT to use it

- **One class / one file:** just read the file. You get bodies, comments and exact
  lines; the map has none of those.
- **Behavioral questions** ("what calls what at runtime", data flow, module
  dependency graphs): TsUML2 only models static type structure. It is silent here.
- **Non-TypeScript** projects.

## The core workflow

1. Get a **neighborhood** as a **declaration sketch** — the types within a few
   relationship hops of a focus, in TypeScript syntax with source locations:

   ```sh
   tsuml2 --glob 'src/**/*.ts' --focus OrderService --depth 1 --outDts -
   ```

2. Read the sketch on stdout. Each type is preceded by a `// file:line` comment —
   drill into exactly those files with your read tool. One CLI call + a few reads,
   not dozens of greps.

3. Widen with `--depth 2`, union foci (`--focus A --focus B`), or filter with
   `--kinds class --exclude '**/*.spec.ts'`.

> Quote globs with **single quotes**: in bash, `!` inside double quotes triggers
> history expansion.

## The declaration sketch (primary output for reading)

TypeScript declaration syntax, stripped of bodies, with `file:line` comments. It is
the most token-efficient way to orient (~2.7x fewer tokens than reading the raw
source on the demo corpus — see `docs/token-efficiency.md`) and needs no schema to
learn:

```ts
// src/demo/interfaces.ts:1
interface Weapon {
  tryHit(): boolean;
}
// src/demo/ninja.ts:8
declare class Ninja {
  gender: Gender;
  private _weapon: Weapon;
  fight(): boolean;
}
```

- `extends` / `implements` are native syntax; member dependencies are implicit in
  property types (`_weapon: Weapon`).
- It is a **structural sketch, not a compilable `.d.ts`** (no imports/module
  context; type-alias/intersection cases are approximate). Orient with it, then read
  the real source at the `file:line` it gives you.

## Output contract (built for agents)

- **stdout = the result, stderr = diagnostics.** Pipe stdout safely.
- `-` as an output target writes to stdout: `--outDts -`, `--outJson -`,
  `--outMermaidDsl -`, `--outDsl -`, `-o -` (SVG). **Only one** output may be `-` at
  a time. In stdout mode the default `out.svg` is not written.
- Exit `0` on success (including a focus that matches nothing → empty result +
  stderr warning); exit `1` on a real error (bad tsconfig, missing glob, two `-`).
- `--focus`, `--kinds`, `--exclude` and `--outJson` automatically compute member
  associations. Drawing associations in DSL/SVG still requires `-m`.

## Other outputs

- **JSON projection** (`--outJson -`) — for *programmatic* consumers: a stable
  `schemaVersion: 1` contract with explicit, queryable relation edges and
  `targetFile` per relation. More verbose than the sketch; prefer the sketch for
  reading. Schema: `{ schemaVersion, types: [{ name, kind, file, line, column,
  members?, items?, relations? }] }`; `kind` is `class|interface|enum|type`,
  `visibility` is `public|protected|private`, relations are
  `extends|implements|association`.
- **Mermaid** (`--outMermaidDsl -`) — fluent, renders on GitHub; for humans.
- **SVG for humans** (`-o diagram.svg`, add `-m` to draw member associations).
  Default engine is nomnoml; `--renderer mermaid` renders via headless mermaid v13
  (deterministic, plain SVG, same type links and stereotype fills).
- **Renderer DSL** (`--outDsl -`) — nomnoml DSL by default, mermaid DSL with
  `--renderer mermaid`.

## Install

```sh
npm install -g tsuml2   # or: npx tsuml2 ...
```

Requires Node >= 22.12. Works offline; no third-party servers.
