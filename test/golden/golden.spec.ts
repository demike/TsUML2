/**
 * Golden-master parity baseline for the parsing engine (see docs/adr/0001-native-ts7-engine.md).
 *
 * Captures nomnoml DSL, mermaid DSL and the serialized declaration model for a fixed
 * corpus x settings matrix. The committed masters are the accepted output of the
 * TS 7.1 native engine (the original ts-morph baseline differed only in reviewed
 * cosmetic union ordering; see docs/adr/0001-native-ts7-engine.md). Any future
 * engine change must reproduce them:
 *
 *   - STRUCTURAL parity (names, ids, typeIds, modifiers, optional flags, heritage,
 *     associations, enum items, warnings) is a hard gate.
 *   - Cosmetic type-string drift from the newer checker is reviewed, then accepted
 *     by regenerating the masters in the same PR as the engine change.
 *
 * Regenerate masters (only after reviewing diffs!):
 *   UPDATE_GOLDEN=1 npx vitest run test/golden
 *
 * Normal run (part of `npm test`):
 *   npx vitest run test/golden
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createArrayDiagnosticsCollector,
  getDeclarationModel,
  getDeclarationSketch,
  getMermaidDSL,
  getNomnomlDSL,
  parseProject,
  provideDiagnostics,
} from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

const ROOT = process.cwd();
const MASTERS_DIR = path.join(ROOT, "test", "golden", "masters");

const corpora = [
  { name: "demo", glob: "./src/demo/**/*.ts" },
  { name: "fixtures", glob: "./test/golden/fixtures/**/*.ts" },
];

const variants: { name: string; overrides: Partial<TsUML2Settings> }[] = [
  { name: "default", overrides: {} },
  { name: "associations", overrides: { memberAssociations: true } },
  { name: "exported-only", overrides: { memberAssociations: true, exportedTypesOnly: true } },
  { name: "bare", overrides: { propertyTypes: false, modifiers: false } },
];

/** Replace machine-specific absolute paths so masters are portable.
 *  Both separator variants are replaced: cwd may be native (D:\...) while
 *  engine ids are forward-slashed (D:/...), on any platform. */
function normalize(text: string): string {
  const posixRoot = ROOT.replace(/\\/g, "/");
  const winRoot = ROOT.replace(/\//g, "\\");
  return text.split(winRoot).join("<root>").split(posixRoot).join("<root>");
}

function normalizeDeep<T>(value: T): T {
  // model strings contain backslashes only as path separators (unlike DSL escapes)
  if (typeof value === "string") return normalize(value.replace(/\\/g, "/")) as unknown as T;
  if (Array.isArray(value)) return value.map(normalizeDeep) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = normalizeDeep(v);
    return out as T;
  }
  return value;
}

/** JSON with recursively sorted keys, for stable, reviewable master files. */
function stableStringify(value: unknown): string {
  const sortKeys = (v: any): any => {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
      return out;
    }
    return v;
  };
  return JSON.stringify(sortKeys(value), null, 2) + "\n";
}

type Captured = { model: any; nomnoml: string; mermaid: string; projection: any; sketch: string };

function capture(corpus: { name: string; glob: string }, variant: { name: string; overrides: Partial<TsUML2Settings> }): Captured {
  const settings = new TsUML2Settings();
  settings.tsconfig = path.resolve(ROOT, "tsconfig.json");
  settings.glob = corpus.glob;
  Object.assign(settings, variant.overrides);

  const { diagnostics, collector } = createArrayDiagnosticsCollector();
  const previous = provideDiagnostics(collector);
  try {
    const declarations = parseProject(settings);
    // File ordering is engine-dependent; source order within a file is structural.
    declarations.sort((a, b) => normalize(a.fileName).localeCompare(normalize(b.fileName)));

    const warnings = [
      ...new Set(diagnostics.filter((d) => d.level !== "info").map((d) => `${d.level}: ${d.message}`)),
    ].sort();

    const model = normalizeDeep(JSON.parse(JSON.stringify({ declarations, warnings })));
    return {
      model,
      nomnoml: normalize(getNomnomlDSL(declarations, settings)).replace(/\r\n/g, "\n"),
      mermaid: normalize(getMermaidDSL(declarations, settings)).replace(/\r\n/g, "\n"),
      projection: normalizeDeep(JSON.parse(JSON.stringify(getDeclarationModel(declarations)))),
      sketch: normalize(getDeclarationSketch(declarations, { relativeTo: ROOT })).replace(/\r\n/g, "\n"),
    };
  } finally {
    provideDiagnostics(previous);
  }
}

/**
 * Strip the cosmetic fields (checker-rendered type strings); everything else is structural.
 * Set-like collections are order-normalized: typeIds is a set of link targets and
 * memberAssociations a set of edges — checker-internal union ordering must not fail parity.
 */
function structural(model: any): any {
  const clone = JSON.parse(JSON.stringify(model));
  for (const decl of clone.declarations) {
    for (const kind of ["classes", "interfaces", "types"]) {
      for (const t of decl[kind] ?? []) {
        for (const p of t.properties ?? []) {
          delete p.type;
          p.typeIds = [...(p.typeIds ?? [])].sort();
        }
        for (const m of t.methods ?? []) delete m.returnType;
      }
    }
    if (decl.memberAssociations) {
      decl.memberAssociations = [...decl.memberAssociations].sort((x: any, y: any) =>
        JSON.stringify([x.a.typeId, x.b.typeId, x.b.multiplicity, x.inherited ?? x.inerhited])
          .localeCompare(JSON.stringify([y.a.typeId, y.b.typeId, y.b.multiplicity, y.inherited ?? y.inerhited])));
    }
  }
  return clone;
}

/** Collect type/returnType string diffs between masters and actual, for review. */
function cosmeticDiffs(master: any, actual: any): string[] {
  const diffs: string[] = [];
  const decls = master.declarations;
  for (let i = 0; i < decls.length; i++) {
    const a = actual.declarations[i];
    for (const kind of ["classes", "interfaces", "types"]) {
      const types = decls[i][kind] ?? [];
      for (let j = 0; j < types.length; j++) {
        const t = types[j];
        const at = a[kind][j];
        for (let k = 0; k < (t.properties ?? []).length; k++) {
          const old = t.properties[k].type;
          const neu = at.properties[k].type;
          if (old !== neu) diffs.push(`${decls[i].fileName} ${t.name}.${t.properties[k].name}: ${old} -> ${neu}`);
        }
        for (let k = 0; k < (t.methods ?? []).length; k++) {
          const old = t.methods[k].returnType;
          const neu = at.methods[k].returnType;
          if (old !== neu) diffs.push(`${decls[i].fileName} ${t.name}.${t.methods[k].name}(): ${old} -> ${neu}`);
        }
      }
    }
  }
  return diffs;
}

/** Strip cosmetic type strings from the projection; names/kinds/locations/members/relations are structural. */
function structuralProjection(p: any): any {
  const clone = JSON.parse(JSON.stringify(p));
  for (const t of clone.types) {
    for (const m of t.members ?? []) {
      delete m.type;
      for (const param of m.parameters ?? []) delete param.type;
    }
  }
  return clone;
}

function masterPaths(corpus: string, variant: string) {
  const base = path.join(MASTERS_DIR, corpus, variant);
  return {
    dir: path.dirname(base),
    model: base + ".model.json",
    nomnoml: base + ".nomnoml.dsl",
    mermaid: base + ".mermaid.dsl",
    projection: base + ".projection.json",
    sketch: base + ".sketch.dts",
  };
}

describe("golden masters: engine parity baseline", () => {
  for (const corpus of corpora) {
    for (const variant of variants) {
      it(`${corpus.name}/${variant.name}`, () => {
        const actual = capture(corpus, variant);
        const files = masterPaths(corpus.name, variant.name);

        if (process.env.UPDATE_GOLDEN === "1") {
          fs.mkdirSync(files.dir, { recursive: true });
          fs.writeFileSync(files.model, stableStringify(actual.model));
          fs.writeFileSync(files.nomnoml, actual.nomnoml);
          fs.writeFileSync(files.mermaid, actual.mermaid);
          fs.writeFileSync(files.projection, stableStringify(actual.projection));
          fs.writeFileSync(files.sketch, actual.sketch);
          return;
        }

        expect(
          fs.existsSync(files.model),
          `missing golden masters for ${corpus.name}/${variant.name} — generate with: UPDATE_GOLDEN=1 npx vitest run test/golden`,
        ).toBe(true);

        const master: Captured = {
          model: JSON.parse(fs.readFileSync(files.model, "utf8")),
          // git may check out text files with CRLF on Windows; compare content, not EOLs
          nomnoml: fs.readFileSync(files.nomnoml, "utf8").replace(/\r\n/g, "\n"),
          mermaid: fs.readFileSync(files.mermaid, "utf8").replace(/\r\n/g, "\n"),
          projection: JSON.parse(fs.readFileSync(files.projection, "utf8")),
          sketch: fs.readFileSync(files.sketch, "utf8").replace(/\r\n/g, "\n"),
        };

        expect(
          structural(actual.model),
          "STRUCTURAL PARITY VIOLATION — declarations, ids, modifiers, heritage or associations changed. This is a bug, not cosmetic drift; do NOT regenerate masters to silence it.",
        ).toEqual(structural(master.model));

        const drift = cosmeticDiffs(master.model, actual.model);
        const hint = drift.length
          ? `Cosmetic type-string drift (${drift.length}):\n  ${drift.join("\n  ")}\nIf reviewed and accepted, regenerate masters in this PR: UPDATE_GOLDEN=1 npx vitest run test/golden`
          : "DSL rendering changed without type-string drift — investigate.";

        expect(actual.nomnoml, hint).toEqual(master.nomnoml);
        expect(actual.mermaid, hint).toEqual(master.mermaid);

        expect(
          structuralProjection(actual.projection),
          "PROJECTION PARITY VIOLATION — the agent-facing schema (names, kinds, locations, members, relations) changed.",
        ).toEqual(structuralProjection(master.projection));

        expect(actual.sketch, hint).toEqual(master.sketch);
      });
    }
  }
});