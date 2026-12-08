# Token efficiency: the map vs the territory

TsUML2's value for an agent is **compression**: orient on a scoped structural map,
then read only the source that matters. This page measures that claim on the
committed [demo project](../src/demo) so it is reproducible, not rhetorical.

## The scenario

An agent is dropped into the demo repo and needs to answer: *"What does `Ninja`
relate to, and what are those types?"* — the classic orientation question before
editing or reviewing code.

### Baseline — an agent "just using TypeScript"

With no tool, the agent reads the source files that define `Ninja` and its
relations. `Ninja` lives in `ninja.ts`; `Weapon` and `Gender` live in
`interfaces.ts`. So it reads both files in full:

```ts
// src/demo/ninja.ts
import { Weapon, Gender } from "./interfaces";

interface Blockade {
    magic: number;
    physical: number;
}

export class Ninja {
    public gender: Gender = Gender.Else;
    public static IdCnt=0;
    position: {x: number, y: number} = {x: 0, y: 0};
    private _weapon: Weapon;
    protected secondaryWeapon?: Weapon;
    private blockade?: Blockade; // private interface test
    public id: number;
    public constructor(weapon: Weapon) {
        this.id = Ninja.IdCnt++;
        this._weapon = weapon;
    }
    public fight(fromDistance: number) {
        return this._weapon.tryHit(fromDistance);
    }
}
```

`interfaces.ts` adds ~874 more characters — and **nine types the question never
asked about** (`Named`, `Magic`, `BlackMagic`, `MagicWeapon`, `Attribute`,
`Mountable`, `MagicDurability`, `Durable`, …). The agent pays for implementation
bodies, initializers, comments, imports, and irrelevant types alike.

### With TsUML2 — one call, a scoped declaration sketch

```sh
tsuml2 --glob 'src/demo/**/*.ts' --focus Ninja --depth 1 --outDts -
```

returns just the neighborhood, in TypeScript declaration syntax, with source
locations:

```ts
// src/demo/interfaces.ts:1
interface Weapon {
  tryHit(): boolean;
}
// src/demo/interfaces.ts:37
declare enum Gender { Male, Female, Else }
// src/demo/ninja.ts:8
declare class Ninja {
  gender: Gender;
  static IdCnt: number;
  position: { x: number; y: number; };
  private _weapon: Weapon;
  protected secondaryWeapon?: Weapon;
  private blockade?: Blockade;
  id: number;
  fight(): boolean;
}
// src/demo/ninja.ts:3
interface Blockade {
  magic: number;
  physical: number;
}
```

Bodies, initializers, comments and imports are gone; the nine irrelevant types
are scoped out; the relationships are still legible (`_weapon: Weapon`,
`gender: Gender`), and every type carries `file:line` for drill-in.

## Measured token counts

Tokenized with `gpt-tokenizer` (`o200k_base`, GPT-4o; `cl100k_base` gave identical
counts for this text). Same neighborhood, same information:

| Artifact | Chars | Tokens | vs raw source |
|---|---:|---:|---|
| Raw TS source (`ninja.ts` + `interfaces.ts`) | 1,496 | **349** | 1.0x (baseline) |
| JSON projection (compact, relative paths) | 1,657 | **402** | **1.15x more** |
| Mermaid DSL | 583 | **149** | 2.3x fewer |
| **Declaration sketch** (`.d.ts`-style + `file:line`) | 482 | **127** | **2.7x fewer** |

Two findings worth sitting with:

1. **The declaration sketch is the most token-efficient** — 127 tokens, ~36% of
   reading the raw source, and even leaner than mermaid. TypeScript declaration
   syntax is token-light *and* natively fluent to LLMs, so there is no schema to
   learn.
2. **JSON is worse than reading the source** for a small neighborhood (402 > 349).
   Its per-member structural keys (`"name"`, `"kind"`, `"type"`, `"visibility"`, …)
   cost more than the code they describe. This is why JSON is retained for
   *programmatic* consumers (queryable edges, a stable contract) but is **not** the
   recommended agent reading format — see
   [ADR-0002](adr/0002-agent-facing-artifacts.md).

## Why the sketch wins

- **Strips noise:** implementation bodies, initializers, comments and imports
  carry no structural signal for orientation.
- **Pre-scopes:** the neighborhood excludes unrelated types that a whole-file read
  drags in.
- **Dense, familiar syntax:** `private _weapon: Weapon;` says in 5 tokens what
  JSON says in ~12 (`{"name":"_weapon","kind":"property","type":"Weapon","visibility":"private"}`).
- **Zero learning cost:** agents have read millions of `.d.ts` files; a custom JSON
  schema needs a worked example to establish fluency.

## Caveats (read these before quoting the number)

- **The demo is tiny.** Two short files are a *conservative* baseline. In a real
  repo the relations scatter across many files and the irrelevant-type waste is
  far larger, so the savings grow well beyond 2.7x. The sketch's advantage also
  widens with neighborhood size, because JSON's key overhead is per-member while
  the sketch stays dense.
- **Tokenizer-dependent.** Exact counts vary by model/tokenizer; the *ordering*
  (sketch < mermaid < source < JSON) is the robust claim.
- **The sketch is not a compilable `.d.ts`.** It is a structural sketch (no
  imports/module context; type-alias/intersection cases are approximate). Use it to
  orient, then read the real source at the `file:line` it gives you.

## Beyond tokens: fewer actions

The token saving compounds with an action saving. The baseline reconstructs the
neighborhood by reading whole files (and often grepping for definitions across
folders). The tool answers it in **one CLI call**, after which the agent reads only
the specific files the sketch names — the map tells it where the territory is.

## Reproducing

```sh
npm run build
tsuml2 --glob 'src/demo/**/*.ts' --focus Ninja --depth 1 --outDts -   # the sketch
tsuml2 --glob 'src/demo/**/*.ts' --focus Ninja --depth 1 --outJson -  # the JSON
```

Token counts above were produced with `gpt-tokenizer` (`o200k_base`) over the raw
demo files and the generated artifacts. The corpus is the committed demo project;
the neighborhood is `Ninja` at depth 1 with member associations enabled.
