import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getMermaidDSL, getNomnomlDSL } from "../../src/core/diagram-engine";
import { resolvePackageTitle } from "../../src/core/package-info";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";
import {
  createArrayDiagnosticsCollector,
  provideDiagnostics,
} from "../../src/core/diagnostics";
import type { Diagnostic, DiagnosticsCollector } from "../../src/core/diagnostics";

function settingsWith(title?: string): TsUML2Settings {
  const settings = new TsUML2Settings();
  settings.title = title;
  return settings;
}

describe("diagram title in DSL headers", () => {
  it("emits a nomnoml #title directive and mermaid frontmatter", () => {
    const settings = settingsWith("tsuml2@0.17.1");

    expect(getNomnomlDSL([], settings).startsWith("#title: tsuml2@0.17.1\n")).toBe(true);
    expect(
      getMermaidDSL([], settings).startsWith('---\ntitle: "tsuml2@0.17.1"\n---\nclassDiagram'),
    ).toBe(true);
  });

  it("quotes scoped package names (leading @ is a reserved YAML indicator)", () => {
    const settings = settingsWith("@acme/widget@2.0.0");

    expect(getMermaidDSL([], settings)).toContain('title: "@acme/widget@2.0.0"');
  });

  it("escapes quotes and backslashes in the mermaid YAML value", () => {
    const settings = settingsWith('My "Architecture" \\ v2');

    expect(getMermaidDSL([], settings)).toContain('title: "My \\"Architecture\\" \\\\ v2"');
  });

  it("flattens newlines to spaces (directives and frontmatter are line-based)", () => {
    const settings = settingsWith("line one\nline two");

    expect(getNomnomlDSL([], settings)).toContain("#title: line one line two\n");
    expect(getMermaidDSL([], settings)).toContain('title: "line one line two"');
  });

  it("leaves both headers byte-identical when no title is set", () => {
    for (const title of [undefined, "", "   "]) {
      const settings = settingsWith(title);

      const nomnoml = getNomnomlDSL([], settings);
      const mermaid = getMermaidDSL([], settings);
      expect(nomnoml.startsWith("#.interface: fill=lightblue\n")).toBe(true);
      expect(nomnoml).not.toContain("#title:");
      expect(mermaid.startsWith("\nclassDiagram\n")).toBe(true);
      expect(mermaid).not.toContain("---");
    }
  });
});

describe("resolvePackageTitle", () => {
  let tmpDir: string;
  let previousCollector: DiagnosticsCollector;
  let diagnostics: Diagnostic[];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-title-"));
    const array = createArrayDiagnosticsCollector();
    diagnostics = array.diagnostics;
    previousCollector = provideDiagnostics(array.collector);
  });

  afterEach(() => {
    provideDiagnostics(previousCollector);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function settingsForTsconfig(dir: string): TsUML2Settings {
    const settings = new TsUML2Settings();
    settings.tsconfig = path.join(dir, "tsconfig.json");
    return settings;
  }

  function writePackageJson(dir: string, content: object | string) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "package.json"),
      typeof content === "string" ? content : JSON.stringify(content),
      "utf8",
    );
  }

  it("reads name@version from package.json next to the tsconfig", () => {
    writePackageJson(tmpDir, { name: "@acme/widget", version: "2.0.0" });

    expect(resolvePackageTitle(settingsForTsconfig(tmpDir))).toBe("@acme/widget@2.0.0");
  });

  it("walks up from a nested tsconfig directory", () => {
    writePackageJson(tmpDir, { name: "monorepo-root", version: "1.2.3" });
    const nested = path.join(tmpDir, "packages", "app");
    fs.mkdirSync(nested, { recursive: true });

    expect(resolvePackageTitle(settingsForTsconfig(nested))).toBe("monorepo-root@1.2.3");
  });

  it("returns the name alone when version is missing", () => {
    writePackageJson(tmpDir, { name: "no-version" });

    expect(resolvePackageTitle(settingsForTsconfig(tmpDir))).toBe("no-version");
  });

  it("warns and returns undefined when package.json has no name", () => {
    writePackageJson(tmpDir, { version: "1.0.0" });

    expect(resolvePackageTitle(settingsForTsconfig(tmpDir))).toBeUndefined();
    expect(diagnostics.some((d) => d.level === "warn" && d.message.includes("no name"))).toBe(true);
  });

  it("warns and returns undefined when package.json is malformed", () => {
    writePackageJson(tmpDir, "{ not json");

    expect(resolvePackageTitle(settingsForTsconfig(tmpDir))).toBeUndefined();
    expect(diagnostics.some((d) => d.level === "warn" && d.message.includes("could not read"))).toBe(
      true,
    );
  });

  it("warns and returns undefined when no package.json exists", () => {
    const empty = path.join(tmpDir, "empty");
    fs.mkdirSync(empty, { recursive: true });

    expect(resolvePackageTitle(settingsForTsconfig(empty))).toBeUndefined();
    expect(
      diagnostics.some((d) => d.level === "warn" && d.message.includes("no package.json found")),
    ).toBe(true);
  });
});
