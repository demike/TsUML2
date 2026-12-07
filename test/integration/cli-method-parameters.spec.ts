import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { execSync, spawnSync } from "node:child_process";

const repoRoot = process.cwd();
// build to a private outDir: cli-e2e.spec.ts builds dist/ in a parallel worker
const buildDir = "dist-method-params-e2e";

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

describe("integration: CLI --methodParameters", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-params-e2e-"));

  afterAll(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(path.join(repoRoot, buildDir), { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it(
    "shows typed parameters with --methodParameters and stays compact without it",
    () => {
      try {
        execSync(`npm run build -- --outDir ${buildDir}`, { cwd: repoRoot, stdio: "pipe" });
      } catch (err: any) {
        const stdout = err?.stdout?.toString?.() ?? "";
        const stderr = err?.stderr?.toString?.() ?? "";
        throw new Error(["npm run build failed", stdout, stderr].join("\n"));
      }

      const fixtureDir = path.join(tmpDir, "fixture");
      fs.mkdirSync(fixtureDir, { recursive: true });
      fs.writeFileSync(
        path.join(fixtureDir, "service.ts"),
        "export class Service { handle(event: string, payload?: number): boolean { return true; } }\n",
        "utf8",
      );

      const cli = path.join(repoRoot, buildDir, "bin", "index.js");
      const glob = path.join(fixtureDir, "**/*.ts").replace(/\\/g, "/");
      const baseArgs = [cli, "--glob", glob, "--outFile", ""];

      const withParams = path.join(tmpDir, "with.nomnoml.dsl");
      run(process.execPath, [...baseArgs, "--outDsl", withParams, "--methodParameters"], repoRoot);
      expect(fs.readFileSync(withParams, "utf8")).toContain(
        "+handle(event: string, payload?: number): boolean",
      );

      const namesOnly = path.join(tmpDir, "names.nomnoml.dsl");
      run(
        process.execPath,
        [...baseArgs, "--outDsl", namesOnly, "--methodParameters", "--propertyTypes", "false"],
        repoRoot,
      );
      expect(fs.readFileSync(namesOnly, "utf8")).toContain("+handle(event, payload?)");

      const without = path.join(tmpDir, "without.nomnoml.dsl");
      run(process.execPath, [...baseArgs, "--outDsl", without], repoRoot);
      expect(fs.readFileSync(without, "utf8")).toContain("+handle(): boolean");
    },
    30_000,
  );
});
