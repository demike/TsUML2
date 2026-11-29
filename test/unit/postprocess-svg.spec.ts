import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseProject } from "../../src/core";
import { postProcessSvg } from "../../src/core/emitter";
import { NamedType } from "../../src/core/model";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function silenceConsole() {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  return () => {
    log.mockRestore();
    error.mockRestore();
  };
}

/** Write a throwaway fixture project, parse it, and clean it up again. */
function parseFixture(
  files: Record<string, string>,
  globPattern: string,
  compilerOptions: Record<string, unknown> = {},
) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-source-link-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { target: "es2020", module: "commonjs", ...compilerOptions },
      }),
      "utf8",
    );
    for (const [rel, content] of Object.entries(files)) {
      const filePath = path.join(tmpDir, rel);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content, "utf8");
    }
    const settings = new TsUML2Settings();
    settings.tsconfig = path.join(tmpDir, "tsconfig.json");
    settings.glob = path.join(tmpDir, globPattern).replace(/\\/g, "/");
    return { declarations: parseProject(settings), tmpDir };
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

describe("postProcessSvg", () => {
  let restore: (() => void) | undefined;

  beforeEach(() => {
    restore = silenceConsole();
  });

  afterEach(() => {
    restore?.();
  });

  it("wraps known type labels with links", () => {
    const settings = new TsUML2Settings();
    settings.tsconfig = path.resolve(process.cwd(), "tsconfig.json");
    settings.glob = "./src/demo/katana.ts";

    const declarations = parseProject(settings);

    const svg = [
      "<svg>",
      "  <text>Katana</text>",
      "  <text>DoesNotExist</text>",
      "</svg>",
    ].join("\n");

    const out = postProcessSvg(svg, path.resolve(process.cwd(), "out.svg"), declarations);

    expect(out).toContain("<a id=");
    expect(out).toMatch(/xlink:href=\".*katana\.ts\"/i);
    expect(out).toContain(".Katana\"");

    // Unknown text nodes should not be wrapped.
    expect(out).toContain("<text>DoesNotExist</text>");
  });

  it("uses diagramPath to compute relative link targets", () => {
    const settings = new TsUML2Settings();
    settings.tsconfig = path.resolve(process.cwd(), "tsconfig.json");
    settings.glob = "./src/demo/katana.ts";

    const declarations = parseProject(settings);

    const svg = ["<svg>", "  <text>Katana</text>", "</svg>"].join("\n");

    // Put the diagram in a nested folder to force relative path computation.
    const diagramPath = path.resolve(process.cwd(), "assets", "out.svg");
    const out = postProcessSvg(svg, diagramPath, declarations);

    // Should link to the source file of Katana (path separators may vary by OS)
    expect(out).toMatch(/xlink:href=\".*[\\/]src[\\/]demo[\\/]katana\.ts\"/i);
  });

  it("handles <text> nodes with attributes and extra whitespace", () => {
    const settings = new TsUML2Settings();
    settings.tsconfig = path.resolve(process.cwd(), "tsconfig.json");
    settings.glob = "./src/demo/katana.ts";

    const declarations = parseProject(settings);

    const svg = [
      "<svg>",
      "   <text x=\"1\" y=\"2\">Katana</text>   ",
      "</svg>",
    ].join("\n");

    const out = postProcessSvg(svg, path.resolve(process.cwd(), "out.svg"), declarations);
    expect(out).toMatch(/<a id=\".*\.Katana\" xlink:href=\".*katana\.ts\">\s*<text x=\"1\" y=\"2\">Katana<\/text>\s*<\/a>/i);
  });

  it("links to the real source extension for .tsx files (#17)", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-tsx-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "tsconfig.json"),
        JSON.stringify({ compilerOptions: { target: "es2020", module: "commonjs", jsx: "preserve" } }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "comp.tsx"),
        'export class Widget { render(): string { return "x"; } }',
        "utf8",
      );

      const settings = new TsUML2Settings();
      settings.tsconfig = path.join(tmpDir, "tsconfig.json");
      settings.glob = path.join(tmpDir, "**/*.tsx").replace(/\\/g, "/");
      const declarations = parseProject(settings);

      const svg = ["<svg>", "  <text>Widget</text>", "</svg>"].join("\n");
      const out = postProcessSvg(svg, path.join(tmpDir, "out.svg"), declarations);

      expect(out).toMatch(/xlink:href=\"comp\.tsx\"/);
      expect(out).not.toMatch(/xlink:href=\"comp\.ts\"/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("links to the parsed source file even when it is not named after the type (#17)", () => {
    const { declarations, tmpDir } = parseFixture(
      {
        "helpers.ts": [
          "export class Widget { render(): string { return \"x\"; } }",
          "export enum Color { Red, Green }",
        ].join("\n"),
      },
      "**/*.ts",
    );
    try {
      const svg = ["<svg>", "  <text>Widget</text>", "  <text>Color</text>", "</svg>"].join("\n");
      const out = postProcessSvg(svg, path.join(tmpDir, "out.svg"), declarations);

      expect(out).toMatch(/xlink:href=\"helpers\.ts\"/);
      expect(out).not.toMatch(/xlink:href=\"Widget\.ts\"/);
      expect(out).not.toMatch(/xlink:href=\"Color\.ts\"/);
      // both the class and the enum link to the same real source file
      expect(out.match(/xlink:href=\"helpers\.ts\"/g)).toHaveLength(2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps the real extension for .mts files (#17)", () => {
    const { declarations, tmpDir } = parseFixture(
      { "util.mts": "export class Timer { tick(): void {} }" },
      "**/*.mts",
    );
    try {
      const svg = ["<svg>", "  <text>Timer</text>", "</svg>"].join("\n");
      const out = postProcessSvg(svg, path.join(tmpDir, "out.svg"), declarations);

      expect(out).toMatch(/xlink:href=\"util\.mts\"/);
      expect(out).not.toMatch(/xlink:href=\"util\.ts\"/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps the real extension for .cts files (#17)", () => {
    const { declarations, tmpDir } = parseFixture(
      { "legacy.cts": "export class Ledger { balance(): number { return 0; } }" },
      "**/*.cts",
    );
    try {
      const svg = ["<svg>", "  <text>Ledger</text>", "</svg>"].join("\n");
      const out = postProcessSvg(svg, path.join(tmpDir, "out.svg"), declarations);

      expect(out).toMatch(/xlink:href=\"legacy\.cts\"/);
      expect(out).not.toMatch(/xlink:href=\"legacy\.ts\"/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps the full .d.ts extension for declaration files (#17)", () => {
    const { declarations, tmpDir } = parseFixture(
      { "types.d.ts": "export declare class Ghost { haunt(): void; }" },
      "**/*.d.ts",
    );
    try {
      const svg = ["<svg>", "  <text>Ghost</text>", "</svg>"].join("\n");
      const out = postProcessSvg(svg, path.join(tmpDir, "out.svg"), declarations);

      expect(out).toMatch(/xlink:href=\"types\.d\.ts\"/);
      expect(out).not.toMatch(/xlink:href=\"types\.ts\"/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("computes relative links across directories (#17)", () => {
    const { declarations, tmpDir } = parseFixture(
      { "src/models/widget.ts": "export class Widget { render(): string { return \"x\"; } }" },
      "**/*.ts",
    );
    try {
      const svg = ["<svg>", "  <text>Widget</text>", "</svg>"].join("\n");
      // diagram lives in a sibling folder of src/
      const out = postProcessSvg(svg, path.join(tmpDir, "out", "diagram.svg"), declarations);

      expect(out).toMatch(/xlink:href=\"\.\.[\\/]src[\\/]models[\\/]widget\.ts\"/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("NamedType.getRelativeFilePath", () => {
  let restore: (() => void) | undefined;

  beforeEach(() => {
    restore = silenceConsole();
  });

  afterEach(() => {
    restore?.();
  });

  it("prefers the real source file path over the id", () => {
    const type = new NamedType({
      name: "Widget",
      id: '"/proj/src/helpers".Widget',
      sourceFilePath: "/proj/src/helpers.tsx",
    });
    expect(type.getRelativeFilePath("/proj/out.svg")).toBe("src/helpers.tsx");
    // no fromFile -> absolute path of the real source file
    expect(type.getRelativeFilePath()).toBe(path.resolve("/proj/src/helpers.tsx"));
  });

  it("falls back to the id-based .ts path when no source file path is known", () => {
    const type = new NamedType({ name: "Legacy", id: '"/proj/src/legacy".Legacy' });
    expect(type.getRelativeFilePath("/proj/out.svg")).toBe(path.join("src", "legacy.ts"));
    expect(type.getRelativeFilePath()).toBe(path.resolve("/proj/src/legacy.ts"));
  });

  it("returns an empty string for an id it cannot parse", () => {
    const type = new NamedType({ name: "Broken", id: "no-quotes-here" });
    expect(type.getRelativeFilePath("/proj/out.svg")).toBe("");
  });
});
