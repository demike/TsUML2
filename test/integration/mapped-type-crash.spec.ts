import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getMermaidDSL, parseProject } from "../../src/core";
import { createArrayDiagnosticsCollector, provideDiagnostics } from "../../src/core/diagnostics";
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

  it("parses the issue repro without warnings: a nameless mapped-type constituent is not an error", () => {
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

    const { diagnostics, collector } = createArrayDiagnosticsCollector();
    const previous = provideDiagnostics(collector);
    const settings = new TsUML2Settings();
    settings.tsconfig = tsconfigPath;
    settings.glob = toGlob(path.join(tmpDir, "**/*.ts"));
    try {
      const declarations = parseProject(settings);
      expect(declarations[0].classes.map((c) => c.name)).toContain("Should");
    } finally {
      provideDiagnostics(previous);
    }
    // the mapped-type constituent of the intersection has no name by design;
    // skipping it must not surface as a warning with a stack trace
    expect(diagnostics.filter((d) => d.level === "warn")).toEqual([]);
  });

  function parse(source: string, overrides?: Partial<TsUML2Settings>) {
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
    fs.writeFileSync(sourcePath, source, "utf8");

    const restoreLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const restoreErr = vi.spyOn(console, "error").mockImplementation(() => {});
    const settings = new TsUML2Settings();
    settings.tsconfig = tsconfigPath;
    settings.glob = toGlob(path.join(tmpDir, "**/*.ts"));
    Object.assign(settings, overrides);
    let declarations: ReturnType<typeof parseProject> | undefined;
    expect(() => {
      declarations = parseProject(settings);
    }).not.toThrow();
    const mermaid = getMermaidDSL(declarations!, settings);
    restoreLog.mockRestore();
    restoreErr.mockRestore();
    return { declarations: declarations!, mermaid };
  }

  it("survives a standalone mapped type without intersection", () => {
    const { declarations } = parse(
      [
        "export interface ITest { run(): void; }",
        "export type Flags = { [K in keyof ITest]: boolean };",
        "export class Should { run() {} }",
      ].join("\n"),
    );
    const file = declarations[0];
    expect(file.classes.map((c) => c.name)).toContain("Should");
    expect(file.interfaces.map((i) => i.name)).toContain("ITest");
  });

  it("survives utility mapped types as aliases and property types", () => {
    const { declarations } = parse(
      [
        "export interface ITest { run(): void; hide(): void; }",
        "export type PartialTest = Partial<ITest>;",
        "export type ReadonlyTest = Readonly<ITest>;",
        "export type Lookup = Record<string, number>;",
        "export type OnlyRun = Pick<ITest, \"run\">;",
        "export type NoHide = Omit<ITest, \"hide\">;",
        "export class Holder {",
        "  partial: Partial<ITest>;",
        "  lookup: Record<string, number>;",
        "}",
      ].join("\n"),
    );
    const holder = declarations[0].classes.find((c) => c.name === "Holder");
    expect(holder!.properties.map((p) => p.name)).toEqual(
      expect.arrayContaining(["partial", "lookup"]),
    );
  });

  it("survives readonly/optional modifiers and key remapping without intersection", () => {
    const { declarations } = parse(
      [
        "export interface ITest { run(): void; }",
        "export type Getters = {",
        "  readonly [K in keyof ITest as `get${Capitalize<K>}`]?: () => void;",
        "};",
        "export class Should { run() {} }",
      ].join("\n"),
    );
    expect(declarations[0].classes.map((c) => c.name)).toContain("Should");
  });

  it("survives a class implementing a utility mapped type", () => {
    const { declarations, mermaid } = parse(
      [
        "export interface ITest { run(): void; hide(): void; }",
        "export class Runner implements Partial<ITest> { run() {} }",
      ].join("\n"),
    );
    expect(declarations[0].classes.map((c) => c.name)).toContain("Runner");
    expect(mermaid).toContain("Partial~ITest~<|..Runner");
  });

  it("survives mapped types as association targets with memberAssociations", () => {
    const { declarations } = parse(
      [
        "export interface ITest { run(): void; }",
        "export class Holder { flags: Partial<ITest>; }",
      ].join("\n"),
      { memberAssociations: true },
    );
    expect(declarations[0].classes.map((c) => c.name)).toContain("Holder");
  });
});
