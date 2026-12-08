import { describe, expect, it } from "vitest";
import { ModifierFlags } from "typescript/ast";
import {
  Clazz,
  Enum,
  FileDeclaration,
  HeritageClauseType,
  Interface,
  MemberAssociation,
} from "../../src/core/model";
import { DECLARATION_MODEL_SCHEMA_VERSION, getDeclarationModel } from "../../src/core/projection";

function fixture(): FileDeclaration[] {
  const assoc = new MemberAssociation(
    { typeId: "/p/f.A", name: "A" },
    { typeId: "/p/f.C", name: "C", multiplicity: "0..*" },
  );
  return [
    {
      fileName: "/p/f.ts",
      classes: [
        new Clazz({
          name: "A",
          id: "/p/f.A",
          sourceFilePath: "/p/f.ts",
          line: 10,
          column: 3,
          properties: [
            { modifierFlags: 0, name: "c", type: "C", typeIds: ["/p/f.C"], optional: false },
            { modifierFlags: ModifierFlags.Private, name: "secret", type: "number", typeIds: [], optional: true },
          ],
          methods: [{ modifierFlags: ModifierFlags.Static, name: "make", returnType: "A" }],
          heritageClauses: [
            { clause: "B", clauseTypeId: "/p/f.B", className: "A", classTypeId: "/p/f.A", type: HeritageClauseType.Extends },
          ],
        }),
        new Clazz({ name: "B", id: "/p/f.B", sourceFilePath: "/p/f.ts", line: 1, properties: [], methods: [] }),
        new Clazz({ name: "C", id: "/p/f.C", sourceFilePath: "/p/f.ts", line: 2, properties: [], methods: [] }),
      ],
      interfaces: [
        new Interface({ name: "I", id: "/p/f.I", sourceFilePath: "/p/f.ts", line: 3, properties: [], methods: [] }),
      ],
      enums: [new Enum({ name: "E", id: "/p/f.E", enumItems: ["X", "Y"], sourceFilePath: "/p/f.ts", line: 4 })],
      types: [],
      heritageClauses: [],
      memberAssociations: [assoc],
    },
  ];
}

describe("getDeclarationModel (agent-facing projection)", () => {
  it("emits schemaVersion and one entry per type with kind/file/line", () => {
    const model = getDeclarationModel(fixture());
    expect(model.schemaVersion).toBe(DECLARATION_MODEL_SCHEMA_VERSION);
    expect(model.types.map((t) => `${t.kind}:${t.name}`).sort()).toEqual([
      "class:A", "class:B", "class:C", "enum:E", "interface:I",
    ]);
    const a = model.types.find((t) => t.name === "A")!;
    expect(a.file).toBe("/p/f.ts");
    expect(a.line).toBe(10);
    expect(a.column).toBe(3);
  });

  it("maps members to visibility/static/optional without internal flags", () => {
    const a = getDeclarationModel(fixture()).types.find((t) => t.name === "A")!;
    const c = a.members!.find((m) => m.name === "c")!;
    expect(c).toMatchObject({ kind: "property", type: "C", visibility: "public" });
    const secret = a.members!.find((m) => m.name === "secret")!;
    expect(secret).toMatchObject({ visibility: "private", optional: true });
    const make = a.members!.find((m) => m.name === "make")!;
    expect(make).toMatchObject({ kind: "method", type: "A", static: true });
    expect(a.members!.every((m) => !("modifierFlags" in m))).toBe(true);
  });

  it("resolves heritage and association relations with target files", () => {
    const a = getDeclarationModel(fixture()).types.find((t) => t.name === "A")!;
    expect(a.relations).toContainEqual({ kind: "extends", target: "B", targetFile: "/p/f.ts" });
    expect(a.relations).toContainEqual({ kind: "association", target: "C", targetFile: "/p/f.ts", multiplicity: "0..*" });
  });

  it("projects enums as items, not members", () => {
    const e = getDeclarationModel(fixture()).types.find((t) => t.name === "E")!;
    expect(e.items).toEqual(["X", "Y"]);
    expect(e.members).toBeUndefined();
  });

  it("is empty-safe", () => {
    expect(getDeclarationModel([])).toEqual({ schemaVersion: DECLARATION_MODEL_SCHEMA_VERSION, types: [] });
  });
});
