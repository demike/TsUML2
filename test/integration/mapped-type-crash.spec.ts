import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getMermaidDSL, parseProject } from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function toGlob(p: string) {
  return p.replace(/\\/g, "/");
}

// Regression for #21: a mapped type intersected with a literal used to throw
// "TypeError: Cannot read properties of undefined (reading 'getName')" while
// computing class/interface names. Name computation is now guarded, so parsing
// must succeed and still emit the surrounding declarations.
describe("integration: mapped type + intersection does not crash (#21)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-mapped-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it("parses the issue repro without throwing and keeps the declarations", () => {
    const tsconfigPath = path.join(tmpDir, "tsconfig.json");
    const sourcePath = path.join(tmpDir, "test.ts");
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
    fs.writeFileSync(
      sourcePath,
      [
        "export interface ITest {",
        "  run(): void;",
        "  hide(): void;",
        "}",
        "export type ITransformedTest = {",
        "  [m in string & keyof ITest as `shouldI${Capitalize<m>}`]: boolean;",
        "} & {",
        "  shouldIFight(): boolean;",
        "}",
        "export class Should implements ITransformedTest {",
        "  shouldIRun: boolean = true;",
        "  shouldIHide: boolean = false;",
        "  shouldIFight() { return !this.shouldIRun && !this.shouldIHide; }",
        "}",
      ].join("\n"),
      "utf8",
    );

    const restoreLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const restoreErr = vi.spyOn(console, "error").mockImplementation(() => {});
    const settings = new TsUML2Settings();
    settings.tsconfig = tsconfigPath;
    settings.glob = toGlob(path.join(tmpDir, "**/*.ts"));

    let declarations: ReturnType<typeof parseProject> | undefined;
    expect(() => {
      declarations = parseProject(settings);
    }).not.toThrow();

    const mermaid = getMermaidDSL(declarations!, settings);
    restoreLog.mockRestore();
    restoreErr.mockRestore();

    const file = declarations![0];
    expect(file.classes.map((c) => c.name)).toContain("Should");
    expect(file.interfaces.map((i) => i.name)).toContain("ITest");

    const should = file.classes.find((c) => c.name === "Should")!;
    expect(should.properties.map((p) => p.name)).toEqual(
      expect.arrayContaining(["shouldIRun", "shouldIHide"]),
    );
    expect(should.methods.map((m) => m.name)).toContain("shouldIFight");

    // the implements relationship is still emitted
    expect(mermaid).toContain("ITransformedTest<|..Should");
  });
});
