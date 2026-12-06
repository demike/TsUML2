import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

const originalArgv = process.argv;
let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-config-"));
});

afterEach(() => {
  process.argv = originalArgv;
  vi.restoreAllMocks();
  vi.resetModules();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// parse-settings.ts uses a singleton yargs instance; reset modules between tests
// to avoid option/state leakage. The fresh module graph gets its own diagnostics
// singleton, so the collector must be provided on the freshly imported module.
async function loadFresh() {
  const mod = await import("../../src/core/parse-settings");
  const diag = await import("../../src/core/diagnostics");
  return { parseSettingsFromArgs: mod.parseSettingsFromArgs, diag };
}

function writeConfig(content: string): string {
  const configPath = path.join(tmpDir, "config.json");
  fs.writeFileSync(configPath, content, "utf8");
  return configPath;
}

function argvWithConfig(configPath: string) {
  process.argv = ["node", "tsuml2", "--glob", "./src/**/*.ts", "--config", configPath];
}

describe("config validation", () => {
  it("applies known options without warnings", async () => {
    const { parseSettingsFromArgs, diag } = await loadFresh();
    const array = diag.createArrayDiagnosticsCollector();
    diag.provideDiagnostics(array.collector);
    const configPath = writeConfig(JSON.stringify({ modifiers: false, outFile: "x.svg" }));
    argvWithConfig(configPath);

    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.modifiers).toBe(false);
    expect(settings.outFile).toBe("x.svg");
    expect(array.diagnostics).toEqual([]);
  });

  it("warns about unknown options and does not apply them", async () => {
    const { parseSettingsFromArgs, diag } = await loadFresh();
    const array = diag.createArrayDiagnosticsCollector();
    diag.provideDiagnostics(array.collector);
    const configPath = writeConfig(JSON.stringify({ modifierz: false, modifiers: false }));
    argvWithConfig(configPath);

    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.modifiers).toBe(false);
    expect((settings as unknown as Record<string, unknown>).modifierz).toBeUndefined();
    expect(array.diagnostics).toHaveLength(1);
    expect(array.diagnostics[0].level).toBe("warn");
    expect(array.diagnostics[0].message).toContain('unknown config option "modifierz" ignored');
    expect(array.diagnostics[0].data).toEqual({ file: configPath });
  });

  it("warns once per unknown option", async () => {
    const { parseSettingsFromArgs, diag } = await loadFresh();
    const array = diag.createArrayDiagnosticsCollector();
    diag.provideDiagnostics(array.collector);
    const configPath = writeConfig(JSON.stringify({ foo: 1, bar: 2, baz: 3 }));
    argvWithConfig(configPath);

    parseSettingsFromArgs(new TsUML2Settings());

    expect(array.diagnostics.map((d) => d.message)).toEqual([
      'unknown config option "foo" ignored',
      'unknown config option "bar" ignored',
      'unknown config option "baz" ignored',
    ]);
  });

  it("does not pollute the settings prototype via __proto__", async () => {
    const { parseSettingsFromArgs, diag } = await loadFresh();
    const array = diag.createArrayDiagnosticsCollector();
    diag.provideDiagnostics(array.collector);
    const configPath = writeConfig('{"__proto__": {"polluted": true}, "modifiers": false}');
    argvWithConfig(configPath);

    const settings = new TsUML2Settings();
    parseSettingsFromArgs(settings);

    expect(settings.modifiers).toBe(false);
    expect((settings as unknown as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(settings)).toBe(TsUML2Settings.prototype);
    expect(array.diagnostics.some((d) => d.message.includes('"__proto__"'))).toBe(true);
  });

  it("throws a clear error for malformed JSON", async () => {
    const { parseSettingsFromArgs } = await loadFresh();
    const configPath = writeConfig("{ not json");
    argvWithConfig(configPath);

    expect(() => parseSettingsFromArgs(new TsUML2Settings())).toThrow(
      /invalid JSON in config file .*config\.json/,
    );
  });

  it("rejects config files that are not JSON objects", async () => {
    const { parseSettingsFromArgs } = await loadFresh();
    const configPath = writeConfig("[1, 2, 3]");
    argvWithConfig(configPath);

    expect(() => parseSettingsFromArgs(new TsUML2Settings())).toThrow(
      /must contain a JSON object/,
    );
  });

  it("throws a clear error when the config file cannot be read", async () => {
    const { parseSettingsFromArgs } = await loadFresh();
    argvWithConfig(path.join(tmpDir, "does-not-exist.json"));

    expect(() => parseSettingsFromArgs(new TsUML2Settings())).toThrow(
      /could not read config file .*does-not-exist\.json/,
    );
  });

  it("makes warnings visible on the console when no collector is provided", async () => {
    const { parseSettingsFromArgs, diag } = await loadFresh();
    // fresh module graph starts with the Null collector, like the CLI before
    // createDiagram installs its own
    expect(diag.logger()).toBe(diag.NullDiagnosticsCollector);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const configPath = writeConfig(JSON.stringify({ modifierz: false }));
    argvWithConfig(configPath);

    parseSettingsFromArgs(new TsUML2Settings());

    expect(warnSpy).toHaveBeenCalledWith('unknown config option "modifierz" ignored', {
      file: configPath,
    });
    // the temporary console collector must not leak past the config load
    expect(diag.logger()).toBe(diag.NullDiagnosticsCollector);
  });
});
