import { describe, expect, it } from "vitest";
import { ModifierFlags } from "typescript/ast";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";
import { NomnomlTemplate } from "../../src/core/renderer/nomnoml-template";
import { MermaidTemplate } from "../../src/core/renderer/mermaid-template";
import type { MethodDetails, ParameterDetails } from "../../src/core/model";

function param(name: string, type?: string, optional = false, rest = false): ParameterDetails {
  return { name, type, optional, rest };
}

function method(parameters?: ParameterDetails[], returnType = "boolean"): MethodDetails {
  return { modifierFlags: ModifierFlags.Public, name: "fight", returnType, parameters };
}

function settingsWith(overrides?: Partial<TsUML2Settings>): TsUML2Settings {
  const settings = new TsUML2Settings();
  Object.assign(settings, overrides);
  return settings;
}

describe("method parameters in templates", () => {
  it("renders typed parameters in nomnoml and mermaid", () => {
    const m = method([param("enemy", "Ninja"), param("count", "number", true)]);

    expect(new NomnomlTemplate(settingsWith()).class("Fighter", [], [m])).toBe(
      "[Fighter||+fight(enemy: Ninja, count?: number): boolean]",
    );
    expect(new MermaidTemplate(settingsWith()).class("Fighter", [], [m])).toContain(
      "+fight(enemy: Ninja, count?: number) boolean",
    );
  });

  it("shows names only when propertyTypes is off", () => {
    const m = method([param("enemy", "Ninja"), param("count", "number", true)]);
    const settings = settingsWith({ propertyTypes: false });

    expect(new NomnomlTemplate(settings).class("Fighter", [], [m])).toBe(
      "[Fighter||+fight(enemy, count?)]",
    );
    expect(new MermaidTemplate(settings).class("Fighter", [], [m])).toContain(
      "+fight(enemy, count?)",
    );
  });

  it("renders empty and absent parameters as ()", () => {
    for (const parameters of [undefined, []]) {
      const m = method(parameters);
      expect(new NomnomlTemplate(settingsWith()).class("Fighter", [], [m])).toBe(
        "[Fighter||+fight(): boolean]",
      );
      expect(new MermaidTemplate(settingsWith()).class("Fighter", [], [m])).toContain(
        "+fight() boolean",
      );
    }
  });

  it("renders rest parameters with leading dots", () => {
    const m = method([param("values", "number[]", false, true)], "number");

    expect(new NomnomlTemplate(settingsWith()).class("Calc", [], [m])).toContain(
      "+fight(...values: number\\[\\]): number",
    );
    expect(new MermaidTemplate(settingsWith()).class("Calc", [], [m])).toContain(
      "+fight(...values: number[]) number",
    );
  });

  it("escapes union types for nomnoml and leaves them for mermaid", () => {
    const m = method([param("fallback", "string | number")], "void");

    expect(new NomnomlTemplate(settingsWith()).class("X", [], [m])).toContain(
      "fallback: string \\| number",
    );
    expect(new MermaidTemplate(settingsWith()).class("X", [], [m])).toContain(
      "fallback: string | number",
    );
  });

  it("preserves => in function types and converts generics for mermaid", () => {
    const m = method([param("cb", "(x: number) => string"), param("items", "Map<string, number[]>")], "void");
    const mermaid = new MermaidTemplate(settingsWith()).class("X", [], [m]);

    expect(mermaid).toContain("cb: (x: number) => string");
    expect(mermaid).toContain("items: Map~string, number[]~");
  });

  it("escapes braces in object-typed parameters for mermaid", () => {
    const m = method([param("opts", "{ seed: number }")], "void");

    expect(new MermaidTemplate(settingsWith()).class("X", [], [m])).toContain(
      "opts: #123; seed: number #125;",
    );
  });
});
