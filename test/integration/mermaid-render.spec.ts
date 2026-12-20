import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDiagram,
  NullDiagnosticsCollector,
  parseProject,
  renderMermaidSvgFromDeclarations,
} from "../../src/core";
import { getMermaidRenderExtras } from "../../src/core/diagram-engine";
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

describe("integration: mermaid SVG renderer (opt-in)", () => {
  let restore: (() => void) | undefined;
  const tmpDirs: string[] = [];

  afterEach(() => {
    restore?.();
    vi.restoreAllMocks();
    for (const dir of tmpDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function tmpDir(prefix: string) {
    // same drive as the demo sources: on Windows CI the repo is on D: while
    // os.tmpdir() is on C:, and path.relative across drives yields an absolute
    // path (D:/...) that mermaid's URL policy refuses as an unknown scheme,
    // dropping every type link. Relative links only exist within one drive.
    const dir = fs.mkdtempSync(path.join(process.cwd(), prefix));
    tmpDirs.push(dir);
    return dir;
  }

  it("renders a headless mermaid SVG with stereotype fills", async () => {
    restore = silenceConsole();
    const dir = tmpDir("tsuml2-mermaid-render-");
    const settings = demoSettings(dir, { renderer: "mermaid" });
    await createDiagram(settings, { diagnostics: NullDiagnosticsCollector });

    const svg = fs.readFileSync(settings.outFile, "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain('data-id="Katana"');
    // nomnoml header parity: interface lightblue, enumeration lightgreen, type lightgray
    expect(svg).toContain('fill="lightblue"');
    expect(svg).toContain('fill="lightgreen"');
    expect(svg).toContain('fill="lightgray"');
    // plain SVG: no embedded HTML
    expect(svg).not.toContain("foreignObject");
  });

  it("adds type links as <a href> and honors typeLinks=false", async () => {
    restore = silenceConsole();
    const dir = tmpDir("tsuml2-mermaid-links-");
    const settings = demoSettings(dir, { renderer: "mermaid", outDsl: path.join(dir, "render.dsl") });
    await createDiagram(settings, { diagnostics: NullDiagnosticsCollector });

    // link targets are relative to the SVG's directory, with forward slashes
    const rel = (file: string) =>
      path.relative(path.dirname(settings.outFile), path.resolve(process.cwd(), file)).split(path.sep).join("/");

    const svg = fs.readFileSync(settings.outFile, "utf8");
    expect(svg).toContain("<a href=");
    expect(svg).toContain(`href="${rel("src/demo/katana.ts")}"`);
    // generic classes keep their escaped name in the click directive
    const dsl = fs.readFileSync(settings.outDsl, "utf8");
    expect(dsl).toContain(`click Viking~WT~ href "${rel("src/demo/viking.ts")}"`);

    const noLinks = demoSettings(dir, { renderer: "mermaid", typeLinks: false, outFile: path.join(dir, "nolinks.svg") });
    await createDiagram(noLinks, { diagnostics: NullDiagnosticsCollector });
    expect(fs.readFileSync(noLinks.outFile, "utf8")).not.toContain("<a href=");
  });

  it("renders byte-identical SVG for the same input (deterministic mode)", async () => {
    restore = silenceConsole();
    const settings = demoSettings(tmpDir("tsuml2-mermaid-determinism-"), { renderer: "mermaid" });
    const declarations = parseProject(settings);
    const a = await renderMermaidSvgFromDeclarations(declarations, settings, settings.outFile);
    const b = await renderMermaidSvgFromDeclarations(declarations, settings, settings.outFile);
    expect(a.svg).toBe(b.svg);
    expect(a.dsl).toBe(b.dsl);
  });

  it("outDsl carries the rendered mermaid DSL; outMermaidDsl stays render-free", async () => {
    restore = silenceConsole();
    const dir = tmpDir("tsuml2-mermaid-dsl-");
    const settings = demoSettings(dir, {
      renderer: "mermaid",
      outDsl: path.join(dir, "render.dsl"),
      outMermaidDsl: path.join(dir, "pure.mermaid.dsl"),
    });
    await createDiagram(settings, { diagnostics: NullDiagnosticsCollector });

    const rendered = fs.readFileSync(settings.outDsl, "utf8");
    expect(rendered).toContain("classDiagram");
    expect(rendered).toContain("class Katana");
    expect(rendered).toContain("classDef tsumlInterface fill:lightblue");
    expect(rendered).toContain("click Katana href");

    const pure = fs.readFileSync(settings.outMermaidDsl, "utf8");
    expect(pure).toContain("class Katana");
    expect(pure).not.toContain("classDef");
    expect(pure).not.toContain("click ");
  });

  it("DSL-only mode with renderer=mermaid skips SVG rendering", async () => {
    restore = silenceConsole();
    const dir = tmpDir("tsuml2-mermaid-dsl-only-");
    const renderSpy = vi.spyOn(io, "renderMermaidSVG");
    const settings = demoSettings(dir, {
      renderer: "mermaid",
      outFile: "",
      outDsl: path.join(dir, "out.dsl"),
    });
    await createDiagram(settings, { diagnostics: NullDiagnosticsCollector });

    expect(renderSpy).not.toHaveBeenCalled();
    expect(fs.readFileSync(settings.outDsl, "utf8")).toContain("class Katana");
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".svg"))).toHaveLength(0);
  });

  it("keeps nomnoml as the default renderer", async () => {
    restore = silenceConsole();
    const dir = tmpDir("tsuml2-mermaid-default-");
    const nomnomlSpy = vi.spyOn(io, "renderNomnomlSVG");
    const mermaidSpy = vi.spyOn(io, "renderMermaidSVG");
    const settings = demoSettings(dir);
    await createDiagram(settings, { diagnostics: NullDiagnosticsCollector });

    expect(nomnomlSpy).toHaveBeenCalledTimes(1);
    expect(mermaidSpy).not.toHaveBeenCalled();
  });

  it("rejects an unknown renderer from library/config callers", async () => {
    restore = silenceConsole();
    const dir = tmpDir("tsuml2-mermaid-invalid-");
    const settings = demoSettings(dir, { renderer: "plantuml" as any });
    await expect(createDiagram(settings, { diagnostics: NullDiagnosticsCollector })).rejects.toThrow(
      /unknown renderer "plantuml"/,
    );
  });
});

describe("unit: getMermaidRenderExtras", () => {
  function settings(overrides?: Partial<TsUML2Settings>) {
    const s = new TsUML2Settings();
    s.tsconfig = path.resolve(process.cwd(), "tsconfig.json");
    s.glob = "./src/demo/**/*.ts";
    Object.assign(s, overrides);
    return s;
  }

  it("returns an empty string for empty declarations", () => {
    expect(getMermaidRenderExtras([], settings(), "/tmp/out.svg")).toBe("");
  });

  it("omits click directives without typeLinks or diagram path", () => {
    const declarations = parseProject(settings());
    const noLinks = getMermaidRenderExtras(declarations, settings({ typeLinks: false }), "/tmp/out.svg");
    expect(noLinks).not.toContain("click ");
    expect(noLinks).toContain("classDef tsumlInterface fill:lightblue");

    const noPath = getMermaidRenderExtras(declarations, settings(), undefined);
    expect(noPath).not.toContain("click ");
  });

  it("deduplicates names shared across files", () => {
    const declarations = parseProject(settings());
    // same declarations seen twice, as when two files declare the same name
    const doubled = [...declarations, ...declarations];
    const extras = getMermaidRenderExtras(doubled, settings(), "/tmp/out.svg");
    const clicks = extras.split("\n").filter((l) => l.startsWith("click Katana "));
    expect(clicks).toHaveLength(1);
    const cssClass = extras.split("\n").find((l) => l.startsWith("cssClass") && l.includes("tsumlInterface"))!;
    const names = cssClass.slice(cssClass.indexOf('"') + 1, cssClass.lastIndexOf('"')).split(",");
    expect(names.filter((n) => n === "Weapon")).toHaveLength(1);
  });
});
