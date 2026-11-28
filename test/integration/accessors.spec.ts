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

  function parse(source: string) {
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
});
