import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getMermaidDSL, parseProject } from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function toGlob(p: string) {
  // ts-morph globs are happier with forward slashes
  return p.replace(/\\/g, "/");
}

describe("integration: association inheritance de-dup", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-assoc-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it("removes associations on derived types when inherited from base", () => {
    // Minimal TS project where both Base and Derived declare the same array association.
    const tsconfigPath = path.join(tmpDir, "tsconfig.json");
    const sourcePath = path.join(tmpDir, "model.ts");

    fs.writeFileSync(
      tsconfigPath,
      JSON.stringify(
        {
          compilerOptions: {
            target: "es2020",
            module: "commonjs",
            strict: true,
            esModuleInterop: true,
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    fs.writeFileSync(
      sourcePath,
      [
        "export class Item { id = 1; }",
        "export class Base { items: Item[] = []; }",
        "export class Derived extends Base { items: Item[] = []; }",
      ].join("\n"),
      "utf8",
    );

    const restoreLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const restoreErr = vi.spyOn(console, "error").mockImplementation(() => {});

    const settings = new TsUML2Settings();
    settings.tsconfig = tsconfigPath;
    settings.glob = toGlob(path.join(tmpDir, "**/*.ts"));
    settings.memberAssociations = true;

    const declarations = parseProject(settings);
    const mermaid = getMermaidDSL(declarations, settings);

    restoreLog.mockRestore();
    restoreErr.mockRestore();

    // Base -> Item array association must exist with multiplicity
    expect(mermaid).toMatch(/Base\s+--\s+\"0\.\.\*\"\s+Item/);

    // Derived should NOT have its own association line because it is inherited
    expect(mermaid).not.toMatch(/Derived\s+--\s+\"0\.\.\*\"\s+Item/);

    // Sanity: still shows inheritance
    expect(mermaid).toContain("Base<|--Derived");
  });
});

describe("integration: association inheritance de-dup regressions", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-assoc-regression-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  // Each case gets its own subdirectory so globs never pick up a sibling case.
  function writeCase(name: string, sourceLines: string[]) {
    const caseDir = path.join(tmpDir, name);
    fs.mkdirSync(caseDir, { recursive: true });

    const tsconfigPath = path.join(caseDir, "tsconfig.json");
    fs.writeFileSync(
      tsconfigPath,
      JSON.stringify(
        {
          compilerOptions: {
            target: "es2020",
            module: "commonjs",
            strict: true,
            esModuleInterop: true,
          },
        },
        null,
        2,
      ),
      "utf8",
    );
    fs.writeFileSync(path.join(caseDir, "model.ts"), sourceLines.join("\n"), "utf8");

    const settings = new TsUML2Settings();
    settings.tsconfig = tsconfigPath;
    settings.glob = toGlob(path.join(caseDir, "**/*.ts"));
    settings.memberAssociations = true;
    return settings;
  }

  function parseQuietly(settings: TsUML2Settings) {
    const restoreLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const restoreErr = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const declarations = parseProject(settings);
      const mermaid = getMermaidDSL(declarations, settings);
      return { declarations, mermaid };
    } finally {
      restoreLog.mockRestore();
      restoreErr.mockRestore();
    }
  }

  it("does not crash when an intermediate base does not declare the member itself", () => {
    // Regression: checkInheritedAssociation recursed into Base, whose own
    // association entry does not exist (only GrandBase declares items).
    // The unchecked map lookup threw:
    //   TypeError: Cannot set properties of undefined (setting 'inerhited')
    const settings = writeCase("skip-level", [
      "export class Item { id = 1; }",
      "export class GrandBase { items: Item[] = []; }",
      "export class Base extends GrandBase {}",
      "export class Derived extends Base { items: Item[] = []; }",
    ]);

    const { declarations, mermaid } = parseQuietly(settings);

    // Only the base association survives; Derived's duplicate is removed.
    const associations = declarations.flatMap(d => d.memberAssociations ?? []);
    expect(associations).toHaveLength(1);
    expect(associations[0].a.name).toBe("GrandBase");
    expect(associations[0].b.name).toBe("Item");

    expect(mermaid).toMatch(/GrandBase\s+--\s+"0\.\.\*"\s+Item/);
    expect(mermaid).not.toMatch(/\bDerived\s+--/);
    expect(mermaid).not.toMatch(/\bBase\s+--/);

    // Sanity: inheritance chain is still rendered
    expect(mermaid).toContain("GrandBase<|--Base");
    expect(mermaid).toContain("Base<|--Derived");
  });

  it("does not crash when a base association was already removed by de-dup", () => {
    // Regression: processAssociationInheritance deletes entries while iterating.
    // Base's entry is deleted first; checking Derived then recursed into Base
    // and tried to flag the already-deleted entry.
    const settings = writeCase("deleted-entry", [
      "export class Item { id = 1; }",
      "export class GrandBase { items: Item[] = []; }",
      "export class Base extends GrandBase { items: Item[] = []; }",
      "export class Derived extends Base { items: Item[] = []; }",
    ]);

    const { declarations, mermaid } = parseQuietly(settings);

    const associations = declarations.flatMap(d => d.memberAssociations ?? []);
    expect(associations).toHaveLength(1);
    expect(associations[0].a.name).toBe("GrandBase");
    expect(associations[0].b.name).toBe("Item");

    expect(mermaid).toMatch(/GrandBase\s+--\s+"0\.\.\*"\s+Item/);
    expect(mermaid).not.toMatch(/\bBase\s+--/);
    expect(mermaid).not.toMatch(/\bDerived\s+--/);
  });

  it("handles skip-level inheritance between interfaces", () => {
    const settings = writeCase("interfaces", [
      "export interface Item { id: number; }",
      "export interface GrandBase { items: Item[]; }",
      "export interface Base extends GrandBase {}",
      "export interface Derived extends Base { items: Item[]; }",
    ]);

    const { declarations, mermaid } = parseQuietly(settings);

    const associations = declarations.flatMap(d => d.memberAssociations ?? []);
    expect(associations).toHaveLength(1);
    expect(associations[0].a.name).toBe("GrandBase");
    expect(associations[0].b.name).toBe("Item");

    expect(mermaid).toMatch(/GrandBase\s+--\s+"0\.\.\*"\s+Item/);
    expect(mermaid).not.toMatch(/\bDerived\s+--/);
  });

  it("keeps derived associations to different member types", () => {
    // Guard against over-deduplication: only the association to the SAME
    // type is inherited; Derived's association to Other must survive.
    const settings = writeCase("different-target", [
      "export class Item { id = 1; }",
      "export class Other { x = 1; }",
      "export class GrandBase { items: Item[] = []; }",
      "export class Base extends GrandBase {}",
      "export class Derived extends Base { items: Item[] = []; others: Other[] = []; }",
    ]);

    const { declarations, mermaid } = parseQuietly(settings);

    const associations = declarations.flatMap(d => d.memberAssociations ?? []);
    expect(associations).toHaveLength(2);

    expect(mermaid).toMatch(/GrandBase\s+--\s+"0\.\.\*"\s+Item/);
    expect(mermaid).toMatch(/Derived\s+--\s+"0\.\.\*"\s+Other/);
    expect(mermaid).not.toMatch(/Derived\s+--\s+"0\.\.\*"\s+Item/);
  });
});
