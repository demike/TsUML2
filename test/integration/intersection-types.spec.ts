import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getMermaidDSL, getNomnomlDSL, parseProject } from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function toGlob(p: string) {
  return p.replace(/\\/g, "/");
}

describe("integration: intersection type aliases (#41)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-intersection-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  function parse(source: string, memberAssociations = false) {
    const tsconfigPath = path.join(tmpDir, "tsconfig.json");
    const sourcePath = path.join(tmpDir, "model.ts");
    fs.writeFileSync(
      tsconfigPath,
      JSON.stringify({
        compilerOptions: {
          target: "es2020",
          module: "commonjs",
          strict: true,
          esModuleInterop: true,
        },
      }),
      "utf8",
    );
    fs.writeFileSync(sourcePath, source, "utf8");

    const restoreLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const restoreErr = vi.spyOn(console, "error").mockImplementation(() => {});
    const settings = new TsUML2Settings();
    settings.tsconfig = tsconfigPath;
    settings.glob = toGlob(path.join(tmpDir, "**/*.ts"));
    settings.memberAssociations = memberAssociations;
    const declarations = parseProject(settings);
    const mermaid = getMermaidDSL(declarations, settings);
    const nomnoml = getNomnomlDSL(declarations, settings);
    restoreLog.mockRestore();
    restoreErr.mockRestore();
    return { mermaid, nomnoml, declarations };
  }

  it("renders an intersection type and its relationship to the named constituent", () => {
    const { mermaid, nomnoml, declarations } = parse(
      [
        "export type Type1 = { propA: string; };",
        "export type Type2 = Type1 & { propB: string; };",
      ].join("\n"),
    );

    const typeNames = declarations[0].types.map((t) => t.name);
    expect(typeNames).toContain("Type1");
    expect(typeNames).toContain("Type2");

    const type2 = declarations[0].types.find((t) => t.name === "Type2");
    expect(type2!.properties.map((p) => p.name)).toContain("propB");

    expect(mermaid).toContain("Type1<|..Type2");
    expect(nomnoml).toContain("[Type1]<:--[Type2]");
  });

  it("collects literal members and links every named constituent", () => {
    const { mermaid, declarations } = parse(
      [
        "export type A = { a: string; };",
        "export type B = { b: number; };",
        "export type C = A & B & { c: boolean; doIt(): void; };",
      ].join("\n"),
    );

    const c = declarations[0].types.find((t) => t.name === "C");
    // C's own literal members; a/b live on A/B and are reached via the relationships
    expect(c!.properties.map((p) => p.name)).toEqual(["c"]);
    expect(c!.methods.map((m) => m.name)).toContain("doIt");
    expect(mermaid).toContain("A<|..C");
    expect(mermaid).toContain("B<|..C");
  });

  it("does not crash with member associations enabled", () => {
    const { mermaid } = parse(
      [
        "export class Item { id = 1; }",
        "export type Base = { item: Item; };",
        "export type Extended = Base & { extra: string; };",
      ].join("\n"),
      true,
    );
    expect(mermaid).toContain("Base<|..Extended");
    expect(mermaid).toMatch(/Base\s+--\s+Item/);
  });

  it("links class constituents and collects the literal members", () => {
    const { mermaid, nomnoml, declarations } = parse(
      [
        "export class Base { b = 1; }",
        "export type Derived = Base & { extra: string; };",
      ].join("\n"),
    );
    const derived = declarations[0].types.find((t) => t.name === "Derived");
    expect(derived!.properties.map((p) => p.name)).toEqual(["extra"]);
    expect(mermaid).toContain("Base<|..Derived");
    expect(nomnoml).toContain("[Base]<:--[Derived]");
  });

  it("keeps generic arguments in constituent names", () => {
    const { mermaid, declarations } = parse(
      [
        "export interface Box<T> { value: T; }",
        "export class Item { id = 1; }",
        "export type Filled = Box<Item> & { label: string; };",
        "export type Wrapped<T> = Box<T> & { label: string; };",
      ].join("\n"),
    );
    const filled = declarations[0].types.find((t) => t.name === "Filled");
    expect(filled!.properties.map((p) => p.name)).toEqual(["label"]);
    expect(mermaid).toContain("Box~Item~<|..Filled");
    expect(mermaid).toContain("Box~T~<|..Wrapped~T~");
  });

  it("survives a nested (parenthesized) intersection constituent", () => {
    const { mermaid, declarations } = parse(
      [
        "export type A = { a: string; };",
        "export type B = { b: string; };",
        "export type C = { c: string; };",
        "export type Nested = A & (B & C) & { d: string; };",
      ].join("\n"),
    );
    const nested = declarations[0].types.find((t) => t.name === "Nested");
    expect(nested).toBeDefined();
    expect(nested!.properties.map((p) => p.name)).toEqual(["d"]);
    // the outer named constituent is linked; the anonymous inner intersection
    // has no name to link to and must not crash the parser
    expect(mermaid).toContain("A<|..Nested");
  });

  it("survives a mapped-type constituent (interaction with #21)", () => {
    const { mermaid, declarations } = parse(
      [
        "export interface ITest { run(): void; }",
        "export type Flags = { [K in keyof ITest]: boolean } & { extra: string; };",
        "export class Should implements Flags { extra = \"\"; run() {} }",
      ].join("\n"),
    );
    const flags = declarations[0].types.find((t) => t.name === "Flags");
    expect(flags!.properties.map((p) => p.name)).toEqual(["extra"]);
    expect(mermaid).toContain("class Should");
    expect(mermaid).toContain("Flags<|..Should");
  });

  it("survives primitive constituents (branded types)", () => {
    const { declarations } = parse(
      'export type UserId = string & { readonly brand: unique symbol; };',
    );
    const userId = declarations[0].types.find((t) => t.name === "UserId");
    expect(userId).toBeDefined();
    expect(userId!.properties.map((p) => p.name)).toEqual(["brand"]);
  });
});
