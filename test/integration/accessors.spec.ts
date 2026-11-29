import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getMermaidDSL, getNomnomlDSL, parseProject } from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function toGlob(p: string) {
  return p.replace(/\\/g, "/");
}

describe("integration: get/set accessors (#94)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-accessors-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  function parse(source: string, overrides?: Partial<TsUML2Settings>) {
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
    Object.assign(settings, overrides);
    const declarations = parseProject(settings);
    const mermaid = getMermaidDSL(declarations, settings);
    const nomnoml = getNomnomlDSL(declarations, settings);
    restoreLog.mockRestore();
    restoreErr.mockRestore();
    return { mermaid, nomnoml, declarations };
  }

  it("includes getters as properties with their return type", () => {
    const { mermaid, nomnoml } = parse(
      "export class Sample { get foo() { return 1; } }",
    );
    expect(mermaid).toContain("+foo: number");
    expect(nomnoml).toContain("+foo: number");
  });

  it("includes write-only setters as properties with the parameter type", () => {
    const { mermaid } = parse(
      "export class Sample { set bar(v: string) {} }",
    );
    expect(mermaid).toContain("+bar: string");
  });

  it("shows a getter/setter pair as a single property", () => {
    const { declarations } = parse(
      "export class Sample { private _x = 0; get baz(): number { return this._x; } set baz(v: number) { this._x = v; } }",
    );
    const sample = declarations[0].classes.find((c) => c.name === "Sample");
    const bazProps = sample!.properties.filter((p) => p.name === "baz");
    expect(bazProps).toHaveLength(1);
    expect(bazProps[0].type).toBe("number");
  });

  it("respects accessor visibility modifiers", () => {
    const { mermaid } = parse(
      "export class Sample { private get secret(): number { return 1; } }",
    );
    expect(mermaid).toContain("-secret: number");
  });

  it("includes accessors declared in type literals", () => {
    const { mermaid } = parse(
      "export type T = { get baz(): number; };",
    );
    expect(mermaid).toContain("+baz: number");
  });

  it("marks static accessors (mermaid `$`, nomnoml `static`)", () => {
    const { mermaid, nomnoml } = parse(
      "export class Sample { static get count(): number { return 0; } }",
    );
    expect(mermaid).toContain("+count: number$");
    expect(nomnoml).toContain("+static count: number");
  });

  it("respects protected accessors", () => {
    const { mermaid, nomnoml } = parse(
      'export class Sample { protected get hidden(): string { return ""; } }',
    );
    expect(mermaid).toContain("#hidden: string");
    expect(nomnoml).toContain("\\#hidden: string");
  });

  it("marks abstract accessors (mermaid `*`, nomnoml `abstract`)", () => {
    const { mermaid, nomnoml } = parse(
      "export abstract class Sample { abstract get value(): number; }",
    );
    expect(mermaid).toContain("+value: number*");
    expect(nomnoml).toContain("+abstract value: number");
  });

  it("lets the getter win when a pair has different types", () => {
    const { declarations, mermaid } = parse(
      [
        "export class Sample {",
        "  private _v = 0;",
        "  get val(): string { return String(this._v); }",
        "  set val(v: number) { this._v = v; }",
        "}",
      ].join("\n"),
    );
    const sample = declarations[0].classes.find((c) => c.name === "Sample");
    const valProps = sample!.properties.filter((p) => p.name === "val");
    expect(valProps).toHaveLength(1);
    expect(valProps[0].type).toBe("string");
    expect(mermaid).toContain("+val: string");
    expect(mermaid).not.toContain("+val: number");
  });

  it("does not crash on a setter without parameters and omits its type", () => {
    // Invalid TypeScript, but the parser must survive it (guarded by `?.`).
    const { mermaid, declarations } = parse(
      "export class Sample { set empty() {} }",
    );
    const sample = declarations[0].classes.find((c) => c.name === "Sample");
    const empty = sample!.properties.find((p) => p.name === "empty");
    expect(empty).toBeDefined();
    expect(empty!.type).toBeUndefined();
    expect(mermaid).toContain("+empty");
    expect(mermaid).not.toContain("+empty:");
  });

  it("produces member associations from getter return types", () => {
    const { mermaid } = parse(
      [
        "export class Item { id = 1; }",
        "export class Sample { get item(): Item { return new Item(); } }",
      ].join("\n"),
      { memberAssociations: true },
    );
    expect(mermaid).toMatch(/Sample\s+--\s+Item/);
  });

  it("omits accessor types when propertyTypes=false but keeps the property", () => {
    const { mermaid } = parse(
      "export class Sample { get foo(): number { return 1; } }",
      { propertyTypes: false },
    );
    expect(mermaid).toContain("+foo");
    expect(mermaid).not.toContain("+foo: number");
  });
});
