import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { execSync, spawnSync } from "node:child_process";

const repoRoot = process.cwd();
// build to a private outDir: cli-e2e.spec.ts builds dist/ in a parallel worker
const buildDir = "dist-multi-glob-e2e";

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

describe("integration: CLI with multiple --glob patterns", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-multi-glob-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(path.join(repoRoot, buildDir), { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it(
    "includes types from every repeated --glob pattern",
    () => {
      try {
        execSync(`npm run build -- --outDir ${buildDir}`, { cwd: repoRoot, stdio: "pipe" });
      } catch (err: any) {
        const stdout = err?.stdout?.toString?.() ?? "";
        const stderr = err?.stderr?.toString?.() ?? "";
        throw new Error(["npm run build failed", stdout, stderr].join("\n"));
      }

      const outNomnomlDsl = path.join(tmpDir, "out.nomnoml.dsl");
      const cli = path.join(repoRoot, buildDir, "bin", "index.js");

      run(
        process.execPath,
        [
          cli,
          "--glob",
          "./src/demo/k*.ts",
          "--glob",
          "./src/demo/n*.ts",
          "--outFile",
          "",
          "--outDsl",
          outNomnomlDsl,
        ],
        repoRoot,
      );

      const nomnoml = fs.readFileSync(outNomnomlDsl, "utf8");
      expect(nomnoml).toContain("[Katana|");
      expect(nomnoml).toContain("[Ninja|");
      expect(nomnoml).not.toContain("[Viking");
    },
    30_000,
  );
});
