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
      expect(result.stdout).toContain("Missing --glob");
    },
    30_000,
  );
});
