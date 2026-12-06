import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDiagram, NullDiagnosticsCollector } from "../../src/core";
import * as io from "../../src/core/io";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function silenceConsole() {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  return () => {
    log.mockRestore();
    error.mockRestore();
  };
}

function demoSettings(tmpDir: string, overrides?: Partial<TsUML2Settings>) {
  const settings = new TsUML2Settings();
  settings.tsconfig = path.resolve(process.cwd(), "tsconfig.json");
  settings.glob = "./src/demo/**/*.ts";
  settings.outFile = path.join(tmpDir, "out.svg");
  Object.assign(settings, overrides);
  return settings;
}

describe("DSL-only mode", () => {
  let restore: (() => void) | undefined;
  const tmpDirs: string[] = [];

  afterEach(() => {
    restore?.();
    vi.restoreAllMocks();
    for (const dir of tmpDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("skips SVG rendering entirely when outFile is empty", async () => {
    restore = silenceConsole();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-dsl-only-"));
    tmpDirs.push(tmpDir);
    const renderSpy = vi.spyOn(io, "renderNomnomlSVG");

    const settings = demoSettings(tmpDir, {
      outFile: "",
      outDsl: path.join(tmpDir, "out.nomnoml.dsl"),
      outMermaidDsl: path.join(tmpDir, "out.mermaid.dsl"),
    });
    await createDiagram(settings, { diagnostics: NullDiagnosticsCollector });

    expect(renderSpy).not.toHaveBeenCalled();
    expect(fs.readFileSync(settings.outDsl, "utf8")).toContain("[Katana|");
    expect(fs.readFileSync(settings.outMermaidDsl, "utf8")).toContain("class Katana");
    expect(fs.readdirSync(tmpDir).filter((f) => f.endsWith(".svg"))).toHaveLength(0);
  });

  it("still renders SVG when outFile is set", async () => {
    restore = silenceConsole();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-dsl-only-"));
    tmpDirs.push(tmpDir);
    const renderSpy = vi.spyOn(io, "renderNomnomlSVG");

    const settings = demoSettings(tmpDir, {
      outDsl: path.join(tmpDir, "out.nomnoml.dsl"),
    });
    await createDiagram(settings, { diagnostics: NullDiagnosticsCollector });

    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(settings.outFile)).toBe(true);
    expect(fs.readFileSync(settings.outDsl, "utf8")).toContain("[Katana|");
  });
});