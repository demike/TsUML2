import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

const originalArgv = process.argv;

afterEach(() => {
  process.argv = originalArgv;
  vi.restoreAllMocks();
  vi.resetModules();
});

async function loadParser() {
  // parse-settings.ts uses a singleton yargs instance; reset modules between tests
  // to avoid option/state leakage across tests.
  const mod = await import("../../src/core/parse-settings");
  return mod.parseSettingsFromArgs as (settings: TsUML2Settings) => void;
}

describe("parseSettingsFromArgs", () => {
  it("merges config.json and allows CLI args to override", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-parse-settings-"));
    const configPath = path.join(tmpDir, "config.json");

    fs.writeFileSync(
      configPath,
      JSON.stringify(
        {
          glob: "./from-config/**/*.ts",
          modifiers: false,
          propertyTypes: false,
          memberAssociations: false,
        },
        null,
        2,
      ),
      "utf8",
    );

    process.argv = [
      "node",
      "tsuml2",
      "--glob",
      "./from-cli/**/*.ts",
      "--config",
      configPath,
      "--modifiers",
      "true",
      "--propertyTypes",
      "true",
      "-m",
    ];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.glob).toEqual(["./from-cli/**/*.ts"]);
    expect(settings.modifiers).toBe(true);
    expect(settings.propertyTypes).toBe(true);
    expect(settings.memberAssociations).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("accumulates repeated --glob patterns", async () => {
    process.argv = [
      "node",
      "tsuml2",
      "--glob",
      "./src/**/*.ts",
      "--glob",
      "./examples/**/*.ts",
    ];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.glob).toEqual(["./src/**/*.ts", "./examples/**/*.ts"]);
  });

  it("drops empty --glob patterns so the missing-glob check still fires", async () => {
    process.argv = ["node", "tsuml2", "--glob", ""];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.glob).toEqual([]);
  });

  it("merges a glob array from config.json and allows CLI args to override", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-parse-settings-"));
    const configPath = path.join(tmpDir, "config.json");
    fs.writeFileSync(
      configPath,
      JSON.stringify({ glob: ["./from-config/**/*.ts", "./lib/**/*.ts"] }),
      "utf8",
    );

    process.argv = ["node", "tsuml2", "--config", configPath, "--glob", "./from-cli/**/*.ts"];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.glob).toEqual(["./from-cli/**/*.ts"]);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("accepts an empty --outFile to disable SVG output (DSL-only mode)", async () => {
    process.argv = [
      "node",
      "tsuml2",
      "--glob",
      "./src/demo/**/*.ts",
      "--outFile",
      "",
    ];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.outFile).toBe("");
  });

  it("parses --titleFromPackageInfo as a boolean flag", async () => {
    process.argv = [
      "node",
      "tsuml2",
      "--glob",
      "./src/demo/**/*.ts",
      "--titleFromPackageInfo",
    ];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.titleFromPackageInfo).toBe(true);
    expect(settings.title).toBeUndefined();
  });

  it("parses --title with a value as the literal title", async () => {
    process.argv = [
      "node",
      "tsuml2",
      "--glob",
      "./src/demo/**/*.ts",
      "--title",
      "My Architecture",
    ];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.title).toBe("My Architecture");
  });

  it("leaves title undefined when --title is not passed", async () => {
    process.argv = ["node", "tsuml2", "--glob", "./src/demo/**/*.ts"];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.title).toBeUndefined();
  });

  it("merges title options from config.json and allows CLI args to override", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-parse-settings-"));
    const configPath = path.join(tmpDir, "config.json");
    fs.writeFileSync(
      configPath,
      JSON.stringify({ title: "From Config", titleFromPackageInfo: true }),
      "utf8",
    );

    process.argv = [
      "node",
      "tsuml2",
      "--glob",
      "./src/demo/**/*.ts",
      "--config",
      configPath,
      "--title",
      "From CLI",
    ];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.title).toBe("From CLI");
    expect(settings.titleFromPackageInfo).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("parses --methodParameters as a boolean flag, defaulting to false", async () => {
    process.argv = ["node", "tsuml2", "--glob", "./src/**/*.ts"];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);
    expect(settings.methodParameters).toBe(false);

    process.argv = ["node", "tsuml2", "--glob", "./src/**/*.ts", "--methodParameters"];
    const settings2 = new TsUML2Settings();
    parseSettingsFromArgs(settings2);
    expect(settings2.methodParameters).toBe(true);
  });

  it("parses repeated nomnoml/mermaid lines as arrays", async () => {
    process.argv = [
      "node",
      "tsuml2",
      "--glob",
      "./src/demo/**/*.ts",
      "--nomnoml",
      "#arrowSize: 1",
      "--nomnoml",
      "#.interface: fill=#8f8 dashed",
      "--mermaid",
      "direction LR",
      "--mermaid",
      "%% comment",
    ];

    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.nomnoml).toEqual([
      "#arrowSize: 1",
      "#.interface: fill=#8f8 dashed",
    ]);
    expect(settings.mermaid).toEqual(["direction LR", "%% comment"]);
  });

  it("defaults renderer to nomnoml and parses --renderer mermaid", async () => {
    process.argv = ["node", "tsuml2", "--glob", "./src/**/*.ts"];
    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);
    expect(settings.renderer).toBe("nomnoml");

    process.argv = ["node", "tsuml2", "--glob", "./src/**/*.ts", "--renderer", "mermaid"];
    const settings2 = new TsUML2Settings();
    parseSettingsFromArgs(settings2);
    expect(settings2.renderer).toBe("mermaid");
  });

  it("applies renderer from config.json and lets the CLI override it", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-parse-settings-"));
    const configPath = path.join(tmpDir, "config.json");
    fs.writeFileSync(configPath, JSON.stringify({ renderer: "mermaid" }), "utf8");

    process.argv = ["node", "tsuml2", "--glob", "./src/**/*.ts", "--config", configPath];
    const parseSettingsFromArgs = await loadParser();
    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);
    expect(settings.renderer).toBe("mermaid");

    process.argv = ["node", "tsuml2", "--glob", "./src/**/*.ts", "--config", configPath, "--renderer", "nomnoml"];
    const settings2 = new TsUML2Settings();
    parseSettingsFromArgs(settings2);
    expect(settings2.renderer).toBe("nomnoml");

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
