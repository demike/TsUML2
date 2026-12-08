import { describe, expect, it } from "vitest";
import { ModifierFlags } from "typescript/ast";
import { Clazz, Enum, FileDeclaration, HeritageClauseType, Interface, TypeAlias } from "../../src/core/model";
import { getDeclarationSketch } from "../../src/core/sketch";

function fixture(): FileDeclaration[] {
  return [
    {
      fileName: "/base/src/f.ts",
      classes: [
        new Clazz({
          name: "Ninja", id: "/base/src/f.Ninja", sourceFilePath: "/base/src/f.ts", line: 8, column: 1,
          properties: [
            { modifierFlags: 0, name: "gender", type: "Gender", typeIds: [], optional: false },
            { modifierFlags: ModifierFlags.Private, name: "_weapon", type: "Weapon", typeIds: [], optional: false },
            { modifierFlags: ModifierFlags.Static, name: "IdCnt", type: "number", typeIds: [], optional: false },
            { modifierFlags: ModifierFlags.Protected, name: "secondary", type: "Weapon", typeIds: [], optional: true },
          ],
          methods: [{ modifierFlags: 0, name: "fight", returnType: "boolean" }],
          heritageClauses: [
            { clause: "Base", clauseTypeId: "/base/src/f.Base", className: "Ninja", classTypeId: "/base/src/f.Ninja", type: HeritageClauseType.Extends },
            { clause: "Weapon", clauseTypeId: "/base/src/f.Weapon", className: "Ninja", classTypeId: "/base/src/f.Ninja", type: HeritageClauseType.Implements },
          ],
        }),
      ],
      interfaces: [new Interface({ name: "Weapon", id: "/base/src/f.Weapon", sourceFilePath: "/base/src/f.ts", line: 1, properties: [], methods: [{ modifierFlags: 0, name: "tryHit", returnType: "boolean" }] })],
      enums: [new Enum({ name: "Gender", id: "/base/src/f.Gender", enumItems: ["Male", "Female"], sourceFilePath: "/base/src/f.ts", line: 37 })],
      types: [
        new TypeAlias({ name: "NamedAndAged", id: "/base/src/f.NamedAndAged", sourceFilePath: "/base/src/f.ts", line: 13, properties: [], methods: [],
          heritageClauses: [
            { clause: "Named", clauseTypeId: "", className: "NamedAndAged", classTypeId: "", type: HeritageClauseType.Implements },
            { clause: "Aged", clauseTypeId: "", className: "NamedAndAged", classTypeId: "", type: HeritageClauseType.Implements },
          ] }),
      ],
      heritageClauses: [],
    },
  ];
}

const sketch = () => getDeclarationSketch(fixture(), { relativeTo: "/base" });

describe("getDeclarationSketch", () => {
  it("renders a class with file:line comment, heritage and modifiers", () => {
    const out = sketch();
    expect(out).toContain("// src/f.ts:8\ndeclare class Ninja extends Base implements Weapon {");
    expect(out).toContain("  gender: Gender;");
    expect(out).toContain("  private _weapon: Weapon;");
    expect(out).toContain("  static IdCnt: number;");
    expect(out).toContain("  protected secondary?: Weapon;");
    expect(out).toContain("  fight(): boolean;");
  });

  it("renders interfaces, enums and pure-intersection type aliases", () => {
    const out = sketch();
    expect(out).toContain("// src/f.ts:1\ninterface Weapon {\n  tryHit(): boolean;\n}");
    expect(out).toContain("declare enum Gender { Male, Female }");
    expect(out).toContain("type NamedAndAged = Named & Aged;");
    expect(out).not.toContain("& {"); // no empty braces for a pure intersection
  });

  it("strips implementation detail (no bodies, no constructors)", () => {
    expect(sketch()).not.toContain("constructor");
    expect(sketch()).not.toContain("return ");
  });

  it("is empty-safe", () => {
    expect(getDeclarationSketch([], { relativeTo: "/base" })).toBe("");
  });
});
