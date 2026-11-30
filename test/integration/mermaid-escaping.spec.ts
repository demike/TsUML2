import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getMermaidDSL, getNomnomlDSL, parseProject } from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function toGlob(p: string) {
  return p.replace(/\\/g, "/");
}

describe("integration: mermaid escaping of member types (#174)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-mermaid-escape-"));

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
    return { mermaid, nomnoml };
  }

  it("escapes all braces and preserves arrow types in the issue #174 repro", () => {
    // Verbatim scenario from https://github.com/demike/TsUML2/issues/174
    const { mermaid, nomnoml } = parse(
      [
        "export class Settings {",
        "  cfg: { seed: number; nested: { depth: number } };",
        "  onChange: (value: string) => Promise<void>;",
        "}",
      ].join("\n"),
    );

    expect(mermaid).toContain("class Settings");

    // Every brace of the nested object type must be entity-encoded; a raw
    // `{` or `}` in a member line breaks the mermaid parser.
    const cfgLine = mermaid.split("\n").find((l) => l.includes("cfg:"));
    expect(cfgLine).toBeDefined();
    expect(cfgLine).not.toMatch(/[{}]/);
    expect(cfgLine).toContain("#123; seed: number; nested: #123; depth: number;");
    expect(cfgLine).toContain("#125;");

    // The arrow of the function type survives; `=~` used to pair its stray
    // `~` with the opening `~` of Promise~void~.
    expect(mermaid).toContain("onChange: (value: string) => Promise~void~");
    expect(mermaid).not.toContain("=~");

    // Nomnoml is not affected by the mermaid escaping rules.
    expect(nomnoml).toContain("[Settings|");
    expect(nomnoml).toContain("onChange: (value: string) => Promise<void>");
  });

  it("keeps arrows intact inside nested generic arguments", () => {
    const { mermaid } = parse(
      [
        "export class Pipeline {",
        "  transform: Map<string, (n: number) => Promise<number>>;",
        "}",
      ].join("\n"),
    );

    expect(mermaid).toContain(
      "transform: Map~string, (n: number) => Promise~number~~",
    );
    expect(mermaid).not.toContain("=~");
  });
});
