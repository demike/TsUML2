import path from "node:path";
import { describe, expect, it } from "vitest";
import { createParseEngine, getMermaidDSL, parseProject } from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

function demoSettings(overrides?: Partial<TsUML2Settings>) {
  const settings = new TsUML2Settings();
  settings.tsconfig = path.resolve(process.cwd(), "tsconfig.json");
  settings.glob = "./src/demo/**/*.ts";
  Object.assign(settings, overrides);
  return settings;
}

describe("reusable parse engine", () => {
  it("produces identical declarations to per-call engines across settings variants", () => {
    const variants: Partial<TsUML2Settings>[] = [
      {},
      { memberAssociations: true },
      { memberAssociations: true, exportedTypesOnly: true },
      { propertyTypes: false, modifiers: false },
    ];
    const engine = createParseEngine(demoSettings());
    try {
      for (const overrides of variants) {
        const settings = demoSettings(overrides);
        const reused = parseProject(settings, engine);
        const fresh = parseProject(settings);
        expect(reused).toEqual(fresh);
        expect(getMermaidDSL(reused, settings)).toEqual(getMermaidDSL(fresh, settings));
      }
    } finally {
      engine.dispose();
    }
  });

  it("stays alive across repeated parses and renders", () => {
    const settings = demoSettings({ memberAssociations: true });
    const engine = createParseEngine(settings);
    try {
      const first = parseProject(settings, engine);
      for (let i = 0; i < 3; i++) {
        expect(parseProject(settings, engine)).toEqual(first);
      }
    } finally {
      engine.dispose();
    }
  });

  it("rejects an engine created for a different glob or tsconfig", () => {
    const engine = createParseEngine(demoSettings());
    try {
      expect(() => parseProject(demoSettings({ glob: "./src/core/**/*.ts" }), engine)).toThrow(/different tsconfig\/glob/);
      expect(() => parseProject(demoSettings({ tsconfig: undefined }), engine)).toThrow(/different tsconfig\/glob/);
    } finally {
      engine.dispose();
    }
  });

  it("cannot be used after dispose", () => {
    const settings = demoSettings();
    const engine = createParseEngine(settings);
    engine.dispose();
    expect(() => parseProject(settings, engine)).toThrow();
  });
});