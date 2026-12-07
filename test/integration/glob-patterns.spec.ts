import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createParseEngine, parseProject } from "../../src/core";
import { createEngine, normalizeGlobPatterns } from "../../src/core/parser/parser";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

// globs are happier with forward slashes
function toGlob(p: string) {
  return p.replace(/\\/g, "/");
}

describe("normalizeGlobPatterns", () => {
  it("wraps a single pattern, drops empties, dedupes and sorts", () => {
    expect(normalizeGlobPatterns("./src/**/*.ts")).toEqual(["./src/**/*.ts"]);
    expect(normalizeGlobPatterns(["b/*.ts", "a/*.ts", "b/*.ts", ""])).toEqual([
      "a/*.ts",
      "b/*.ts",
    ]);
    expect(normalizeGlobPatterns("")).toEqual([]);
    expect(normalizeGlobPatterns([])).toEqual([]);
    expect(normalizeGlobPatterns(undefined)).toEqual([]);
  });
});

describe("multiple glob patterns", () => {
  let tmpDir: string | undefined;

  afterEach(() => {
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = undefined;
    }
  });

  function fixtureProject() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-glob-"));
    for (const [dir, name] of [
      ["src", "Alpha"],
      ["lib", "Beta"],
      ["other", "Gamma"],
    ]) {
      fs.mkdirSync(path.join(tmpDir, dir), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, dir, `${name.toLowerCase()}.ts`),
        `export class ${name} {}\n`,
        "utf8",
      );
    }
    return tmpDir;
  }

  it("includes the union of all patterns' matches", () => {
    const dir = fixtureProject();
    const engine = createEngine(undefined, [
      toGlob(path.join(dir, "src/**/*.ts")),
      toGlob(path.join(dir, "lib/**/*.ts")),
    ]);
    try {
      const names = engine.sourceFiles.map((f) => path.basename(f.fileName)).sort();
      expect(names).toEqual(["alpha.ts", "beta.ts"]);
    } finally {
      engine.dispose();
    }
  });

  it("dedupes files matched by overlapping patterns", () => {
    const dir = fixtureProject();
    const engine = createEngine(undefined, [
      toGlob(path.join(dir, "**/*.ts")),
      toGlob(path.join(dir, "src/**/*.ts")),
    ]);
    try {
      const names = engine.sourceFiles.map((f) => path.basename(f.fileName)).sort();
      expect(names).toEqual(["alpha.ts", "beta.ts", "gamma.ts"]);
    } finally {
      engine.dispose();
    }
  });

  it("accepts a single string pattern unchanged", () => {
    const dir = fixtureProject();
    const engine = createEngine(undefined, toGlob(path.join(dir, "src/**/*.ts")));
    try {
      const names = engine.sourceFiles.map((f) => path.basename(f.fileName));
      expect(names).toEqual(["alpha.ts"]);
    } finally {
      engine.dispose();
    }
  });
});

describe("reusable engine with multiple glob patterns", () => {
  function demoSettings(glob: string | string[]) {
    const settings = new TsUML2Settings();
    settings.tsconfig = path.resolve(process.cwd(), "tsconfig.json");
    settings.glob = glob;
    return settings;
  }

  it("accepts reordered and duplicated patterns as the same scope", () => {
    const patterns = ["./src/demo/k*.ts", "./src/demo/n*.ts"];
    const engine = createParseEngine(demoSettings(patterns));
    try {
      const reordered = parseProject(demoSettings([...patterns].reverse()), engine);
      const duplicated = parseProject(demoSettings([...patterns, patterns[0]]), engine);
      expect(reordered).toEqual(duplicated);
      expect(reordered.length).toBeGreaterThan(0);
    } finally {
      engine.dispose();
    }
  });

  it("still rejects a genuinely different pattern set", () => {
    const engine = createParseEngine(demoSettings(["./src/demo/k*.ts"]));
    try {
      expect(() =>
        parseProject(demoSettings(["./src/demo/k*.ts", "./src/demo/n*.ts"]), engine),
      ).toThrow(/different tsconfig\/glob/);
    } finally {
      engine.dispose();
    }
  });
});
