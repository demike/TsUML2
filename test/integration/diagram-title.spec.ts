import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { execSync, spawnSync } from "node:child_process";

const repoRoot = process.cwd();
// build to a private outDir: cli-e2e.spec.ts builds dist/ in a parallel worker
const buildDir = "dist-title-e2e";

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

describe("integration: diagram title", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-title-e2e-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(path.join(repoRoot, buildDir), { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it(
    "adds the package name@version to DSL and SVG with --titleFromPackageInfo",
    () => {
      try {
        execSync(`npm run build -- --outDir ${buildDir}`, { cwd: repoRoot, stdio: "pipe" });
      } catch (err: any) {
        const stdout = err?.stdout?.toString?.() ?? "";
        const stderr = err?.stderr?.toString?.() ?? "";
        throw new Error(["npm run build failed", stdout, stderr].join("\n"));
      }

      const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
      const expectedTitle = `${pkg.name}@${pkg.version}`;

      const outSvg = path.join(tmpDir, "out.svg");
      const outNomnomlDsl = path.join(tmpDir, "out.nomnoml.dsl");
      const outMermaidDsl = path.join(tmpDir, "out.mermaid.dsl");
      const cli = path.join(repoRoot, buildDir, "bin", "index.js");

      run(
        process.execPath,
        [
          cli,
          "--glob",
          "./src/demo/**/*.ts",
          "-o",
          outSvg,
          "--outDsl",
          outNomnomlDsl,
          "--outMermaidDsl",
          outMermaidDsl,
          "--titleFromPackageInfo",
        ],
        repoRoot,
      );

      expect(fs.readFileSync(outNomnomlDsl, "utf8").startsWith(`#title: ${expectedTitle}\n`)).toBe(
        true,
      );
      expect(
        fs.readFileSync(outMermaidDsl, "utf8").startsWith(`---\ntitle: "${expectedTitle}"\n---`),
      ).toBe(true);
      expect(fs.readFileSync(outSvg, "utf8")).toContain(expectedTitle);
    },
    30_000,
  );

  it(
    "uses a custom title when --title has a value",
    () => {
      const subDir = fs.mkdtempSync(path.join(tmpDir, "custom-"));
      const outNomnomlDsl = path.join(subDir, "out.nomnoml.dsl");
      const outMermaidDsl = path.join(subDir, "out.mermaid.dsl");
      const cli = path.join(repoRoot, buildDir, "bin", "index.js");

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
          "--title",
          "Demo Architecture",
        ],
        repoRoot,
      );

      expect(fs.readFileSync(outNomnomlDsl, "utf8")).toContain("#title: Demo Architecture\n");
      expect(fs.readFileSync(outMermaidDsl, "utf8")).toContain('title: "Demo Architecture"');
    },
    30_000,
  );

  it(
    "prefers an explicit --title over --titleFromPackageInfo",
    () => {
      const subDir = fs.mkdtempSync(path.join(tmpDir, "precedence-"));
      const outNomnomlDsl = path.join(subDir, "out.nomnoml.dsl");
      const cli = path.join(repoRoot, buildDir, "bin", "index.js");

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
          "--titleFromPackageInfo",
          "--title",
          "Explicit Wins",
        ],
        repoRoot,
      );

      const nomnoml = fs.readFileSync(outNomnomlDsl, "utf8");
      expect(nomnoml.startsWith("#title: Explicit Wins\n")).toBe(true);
    },
    30_000,
  );

  it(
    "emits no title by default",
    () => {
      const subDir = fs.mkdtempSync(path.join(tmpDir, "default-"));
      const outNomnomlDsl = path.join(subDir, "out.nomnoml.dsl");
      const outMermaidDsl = path.join(subDir, "out.mermaid.dsl");
      const cli = path.join(repoRoot, buildDir, "bin", "index.js");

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

      const nomnoml = fs.readFileSync(outNomnomlDsl, "utf8");
      const mermaid = fs.readFileSync(outMermaidDsl, "utf8");
      expect(nomnoml.startsWith("#.interface: fill=lightblue\n")).toBe(true);
      expect(nomnoml).not.toContain("#title:");
      expect(mermaid.startsWith("\nclassDiagram\n")).toBe(true);
      expect(mermaid).not.toContain("---");
    },
    30_000,
  );
});
