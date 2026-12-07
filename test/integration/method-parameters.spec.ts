import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseProject } from "../../src/core";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";

// globs are happier with forward slashes
function toGlob(p: string) {
  return p.replace(/\\/g, "/");
}

const fixture = `
export interface Handler {
    handle(event: string, payload?: number): boolean;
}

export class Service implements Handler {
    handle(event: string, payload?: number): boolean { return true; }
    greet(name: string, greeting: string = "hi"): void {}
    sum(...values: number[]): number { return 0; }
    transform(cb: (x: number) => string): void {}
    noArgs(): void {}
}

export type Config = {
    load(path: string, strict?: boolean): void;
};
`;

describe("method parameters parsing", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsuml2-params-"));
    fs.writeFileSync(path.join(tmpDir, "service.ts"), fixture, "utf8");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function settingsWith(overrides?: Partial<TsUML2Settings>): TsUML2Settings {
    const settings = new TsUML2Settings();
    settings.glob = toGlob(path.join(tmpDir, "**/*.ts"));
    Object.assign(settings, overrides);
    return settings;
  }

  it("collects names, types, optionality and rest markers", () => {
    const declarations = parseProject(settingsWith({ methodParameters: true }));
    const service = declarations.flatMap((d) => d.classes).find((c) => c.name === "Service")!;

    expect(service.methods.find((m) => m.name === "handle")!.parameters).toEqual([
      { name: "event", type: "string", optional: false, rest: false },
      { name: "payload", type: "number", optional: true, rest: false },
    ]);
    // a default value makes the parameter effectively optional
    expect(service.methods.find((m) => m.name === "greet")!.parameters).toEqual([
      { name: "name", type: "string", optional: false, rest: false },
      { name: "greeting", type: "string", optional: true, rest: false },
    ]);
    expect(service.methods.find((m) => m.name === "sum")!.parameters).toEqual([
      { name: "values", type: "number[]", optional: false, rest: true },
    ]);
    expect(service.methods.find((m) => m.name === "transform")!.parameters).toEqual([
      { name: "cb", type: "(x: number) => string", optional: false, rest: false },
    ]);
    expect(service.methods.find((m) => m.name === "noArgs")!.parameters).toEqual([]);
  });

  it("covers interface method signatures and type-literal methods", () => {
    const declarations = parseProject(settingsWith({ methodParameters: true }));

    const handler = declarations.flatMap((d) => d.interfaces).find((i) => i.name === "Handler")!;
    expect(handler.methods[0].parameters).toEqual([
      { name: "event", type: "string", optional: false, rest: false },
      { name: "payload", type: "number", optional: true, rest: false },
    ]);

    const config = declarations.flatMap((d) => d.types).find((t) => t.name === "Config")!;
    expect(config.methods[0].parameters).toEqual([
      { name: "path", type: "string", optional: false, rest: false },
      { name: "strict", type: "boolean", optional: true, rest: false },
    ]);
  });

  it("omits parameters entirely by default", () => {
    const declarations = parseProject(settingsWith());
    const service = declarations.flatMap((d) => d.classes).find((c) => c.name === "Service")!;

    for (const m of service.methods) {
      expect(m.parameters).toBeUndefined();
    }
  });

  it("collects names without types when propertyTypes is off", () => {
    const declarations = parseProject(
      settingsWith({ methodParameters: true, propertyTypes: false }),
    );
    const service = declarations.flatMap((d) => d.classes).find((c) => c.name === "Service")!;

    expect(service.methods.find((m) => m.name === "handle")!.parameters).toEqual([
      { name: "event", type: undefined, optional: false, rest: false },
      { name: "payload", type: undefined, optional: true, rest: false },
    ]);
  });
});
