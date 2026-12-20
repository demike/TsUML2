import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { execSync, spawnSync } from "node:child_process";

const repoRoot = process.cwd();

function run(command: string, args: string[], cwd: string) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(
      [
        `Command failed: ${command} ${args.join(" ")}`,
        result.error ? String(result.error) : "",
        result.stdout,
        result.stderr,
      ].join("\n"),
    );
  }
  return result;
}

describe("integration: CLI end-to-end", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it(
    "builds and generates SVG + DSL outputs from demo sources",
    () => {
    try {
      execSync("npm run build", { cwd: repoRoot, stdio: "pipe" });
    } catch (err: any) {
      const stdout = err?.stdout?.toString?.() ?? "";
      const stderr = err?.stderr?.toString?.() ?? "";
      throw new Error(["npm run build failed", stdout, stderr].join("\n"));
    }

    const outSvg = path.join(tmpDir, "out.svg");
    const outNomnomlDsl = path.join(tmpDir, "out.nomnoml.dsl");
    const outMermaidDsl = path.join(tmpDir, "out.mermaid.dsl");

    const cli = path.join(repoRoot, "dist", "bin", "index.js");

    run(
      process.execPath,
      [
        cli,
        "--glob",
        "./src/demo/**/*.ts",
        "-m",
        "-o",
        outSvg,
        "--outDsl",
        outNomnomlDsl,
        "--outMermaidDsl",
        outMermaidDsl,
      ],
      repoRoot,
    );

    expect(fs.existsSync(outSvg)).toBe(true);
    expect(fs.statSync(outSvg).size).toBeGreaterThan(50);

    const mermaid = fs.readFileSync(outMermaidDsl, "utf8");
    expect(mermaid).toContain("classDiagram");
    expect(mermaid).toContain("class Katana");

    const nomnoml = fs.readFileSync(outNomnomlDsl, "utf8");
    expect(nomnoml).toContain("[Katana|");
    },
    30_000,
  );

  it(
    "generates DSL-only outputs when --outFile is empty (no SVG written)",
    () => {
      const subDir = fs.mkdtempSync(path.join(tmpDir, "dsl-only-"));
      const outNomnomlDsl = path.join(subDir, "out.nomnoml.dsl");
      const outMermaidDsl = path.join(subDir, "out.mermaid.dsl");
      const cli = path.join(repoRoot, "dist", "bin", "index.js");

      run(
        process.execPath,
        [
          cli,
          "--glob",
          "./src/demo/**/*.ts",
          "--outFile",
          "",
          "--outDsl",
          outNomnomlDsl,
          "--outMermaidDsl",
          outMermaidDsl,
        ],
        repoRoot,
      );

      expect(fs.readFileSync(outNomnomlDsl, "utf8")).toContain("[Katana|");
      expect(fs.readFileSync(outMermaidDsl, "utf8")).toContain("class Katana");
      expect(fs.readdirSync(subDir).filter((f) => f.endsWith(".svg"))).toHaveLength(0);
    },
    30_000,
  );

  it(
    "exits non-zero when the tsconfig cannot be read",
    () => {
      const cli = path.join(repoRoot, "dist", "bin", "index.js");

      const result = spawnSync(
        process.execPath,
        [
          cli,
          "--glob",
          "./src/demo/**/*.ts",
          "--tsconfig",
          path.join(tmpDir, "does-not-exist.json"),
          "--outFile",
          path.join(tmpDir, "should-not-be-written.svg"),
        ],
        { cwd: repoRoot, encoding: "utf8", env: process.env },
      );

      expect(result.status).toBe(1);
      expect(fs.existsSync(path.join(tmpDir, "should-not-be-written.svg"))).toBe(false);
    },
    30_000,
  );

  it(
    "exits non-zero when --glob is empty",
    () => {
      const cli = path.join(repoRoot, "dist", "bin", "index.js");

      const result = spawnSync(process.execPath, [cli, "--glob", ""], {
        cwd: repoRoot,
        encoding: "utf8",
        env: process.env,
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Missing --glob");
    },
    30_000,
  );
});

/** Raw spawn that never throws, for asserting exit codes and channel separation. */
function spawnCli(args: string[]) {
  return spawnSync(process.execPath, [path.join(repoRoot, "dist", "bin", "index.js"), ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: process.env,
  });
}

const DEMO = ["--glob", "./src/demo/**/*.ts"];

describe("integration: agent-facing CLI contract", () => {
  it(
    "writes the declaration model JSON to stdout, diagnostics to stderr",
    () => {
      const r = spawnCli([...DEMO, "--focus", "Ninja", "--depth", "1", "--outFile", "", "--outJson", "-"]);
      expect(r.status).toBe(0);
      // stdout is pure JSON (no logs interleaved)
      expect(r.stdout.trimStart().startsWith("{")).toBe(true);
      const model = JSON.parse(r.stdout);
      expect(model.schemaVersion).toBe(1);
      expect(model.types.map((t: any) => t.name).sort()).toEqual(["Blockade", "Gender", "Ninja", "Weapon"]);
      // every type carries a source location for map->territory drill-in
      for (const t of model.types) {
        expect(t.file).toContain("src/demo");
        expect(t.line).toBeGreaterThanOrEqual(1);
      }
      // diagnostics live on stderr, not stdout
      expect(r.stderr).toContain("parsing source files");
      expect(r.stdout).not.toContain("parsing source files");
    },
    30_000,
  );

  it(
    "writes mermaid DSL to stdout via --outMermaidDsl -",
    () => {
      const r = spawnCli([...DEMO, "--focus", "Ninja", "--outFile", "", "--outMermaidDsl", "-"]);
      expect(r.status).toBe(0);
      expect(r.stdout).toContain("classDiagram");
      expect(r.stdout).toContain("class Ninja");
      expect(r.stdout).not.toContain("parsing source files");
    },
    30_000,
  );

  it(
    "writes SVG to stdout via -o -",
    () => {
      const r = spawnCli([...DEMO, "--focus", "Ninja", "-o", "-"]);
      expect(r.status).toBe(0);
      expect(r.stdout.trimStart().startsWith("<svg")).toBe(true);
    },
    30_000,
  );

  it(
    "focus with no match exits 0 with an empty model and a stderr warning",
    () => {
      const r = spawnCli([...DEMO, "--focus", "NoSuchType", "--outFile", "", "--outJson", "-"]);
      expect(r.status).toBe(0);
      expect(JSON.parse(r.stdout)).toEqual({ schemaVersion: 1, types: [] });
      expect(r.stderr).toContain('focus "NoSuchType" matched no types');
    },
    30_000,
  );

  it(
    "rejects more than one stdout target",
    () => {
      const r = spawnCli([...DEMO, "--outJson", "-", "--outMermaidDsl", "-"]);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("only one output may target stdout");
    },
    30_000,
  );

  it(
    "restricts output with --kinds",
    () => {
      const r = spawnCli([...DEMO, "--kinds", "interface", "--outFile", "", "--outJson", "-"]);
      expect(r.status).toBe(0);
      const model = JSON.parse(r.stdout);
      expect(model.types.length).toBeGreaterThan(0);
      expect([...new Set(model.types.map((t: any) => t.kind))]).toEqual(["interface"]);
    },
    30_000,
  );

  it(
    "drops files with --exclude",
    () => {
      const r = spawnCli([...DEMO, "--exclude", "./src/demo/ninja.ts", "--outFile", "", "--outJson", "-"]);
      expect(r.status).toBe(0);
      const model = JSON.parse(r.stdout);
      expect(model.types.some((t: any) => t.name === "Ninja")).toBe(false);
    },
    30_000,
  );

  it(
    "auto-enables associations for --outJson so relations carry target files",
    () => {
      const r = spawnCli([...DEMO, "--focus", "Ninja", "--depth", "1", "--outFile", "", "--outJson", "-"]);
      const ninja = JSON.parse(r.stdout).types.find((t: any) => t.name === "Ninja");
      const assoc = ninja.relations.filter((rel: any) => rel.kind === "association");
      expect(assoc.length).toBeGreaterThan(0);
      expect(assoc.every((rel: any) => typeof rel.targetFile === "string")).toBe(true);
    },
    30_000,
  );

  it(
    "does not write a default out.svg as a side effect of stdout mode",
    () => {
      const sub = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-stdout-"));
      const cli = path.join(repoRoot, "dist", "bin", "index.js");
      const r = spawnSync(
        process.execPath,
        [cli, "--glob", path.join(repoRoot, "src/demo/**/*.ts"), "--focus", "Ninja", "--outJson", "-"],
        { cwd: sub, encoding: "utf8", env: process.env },
      );
      expect(r.status).toBe(0);
      expect(JSON.parse(r.stdout).types.length).toBeGreaterThan(0);
      expect(fs.existsSync(path.join(sub, "out.svg"))).toBe(false);
    },
    30_000,
  );

  it(
    "writes the declaration sketch to stdout via --outDts -",
    () => {
      const r = spawnCli([...DEMO, "--focus", "Ninja", "--depth", "1", "--outDts", "-"]);
      expect(r.status).toBe(0);
      expect(r.stdout).toContain("// src/demo/ninja.ts:8");
      expect(r.stdout).toContain("declare class Ninja {");
      expect(r.stdout).toContain("private _weapon: Weapon;");
      expect(r.stdout).not.toContain("parsing source files");
      expect(r.stdout).not.toContain("constructor");
    },
    30_000,
  );

  it(
    "rejects --outDts - combined with another stdout target",
    () => {
      const r = spawnCli([...DEMO, "--outDts", "-", "--outJson", "-"]);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("only one output may target stdout");
    },
    30_000,
  );

  it(
    "renders mermaid SVG with --renderer mermaid and writes the rendered DSL to --outDsl",
    () => {
      // same drive as the demo sources: across drives (Windows CI: repo D:,
      // os.tmpdir() C:) path.relative yields D:/... which mermaid refuses as an
      // unknown URL scheme, dropping every type link
      const sub = fs.mkdtempSync(path.join(repoRoot, "tsuml2-mermaid-renderer-"));
      const outSvg = path.join(sub, "out.svg");
      const outDsl = path.join(sub, "out.dsl");
      const r = spawnCli([...DEMO, "--renderer", "mermaid", "-o", outSvg, "--outDsl", outDsl]);
      expect(r.status).toBe(0);

      const svg = fs.readFileSync(outSvg, "utf8");
      expect(svg).toContain("<svg");
      expect(svg).toContain('data-id="Katana"');
      expect(svg).toContain("<a href=");

      const dsl = fs.readFileSync(outDsl, "utf8");
      expect(dsl).toContain("classDiagram");
      expect(dsl).toContain("click Katana href");

      fs.rmSync(sub, { recursive: true, force: true });
    },
    30_000,
  );

  it(
    "rejects an unknown --renderer value",
    () => {
      const r = spawnCli([...DEMO, "--renderer", "plantuml"]);
      expect(r.status).not.toBe(0);
    },
    30_000,
  );
});
