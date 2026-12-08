import { describe, expect, it } from "vitest";
import {
  Clazz,
  FileDeclaration,
  HeritageClauseType,
  Interface,
  MemberAssociation,
} from "../../src/core/model";
import { filterByKinds, getNeighborhood, restrictDeclarations } from "../../src/core/scope";
import { createArrayDiagnosticsCollector, provideDiagnostics } from "../../src/core/diagnostics";

/**
 * Graph:  A --extends--> B --implements--> I
 *         A --association--> C
 *         Viking<WT> (isolated, for base-name matching)
 */
function fixture(): FileDeclaration[] {
  const heritage = (className: string, classTypeId: string, clause: string, clauseTypeId: string, type: HeritageClauseType) =>
    ({ clause, clauseTypeId, className, classTypeId, type });
  return [
    {
      fileName: "/p/f.ts",
      classes: [
        new Clazz({
          name: "A", id: "/p/f.A", sourceFilePath: "/p/f.ts", properties: [], methods: [],
          heritageClauses: [heritage("A", "/p/f.A", "B", "/p/f.B", HeritageClauseType.Extends)],
        }),
        new Clazz({
          name: "B", id: "/p/f.B", sourceFilePath: "/p/f.ts", properties: [], methods: [],
          heritageClauses: [heritage("B", "/p/f.B", "I", "/p/f.I", HeritageClauseType.Implements)],
        }),
        new Clazz({ name: "C", id: "/p/f.C", sourceFilePath: "/p/f.ts", properties: [], methods: [] }),
        new Clazz({ name: "Viking<WT>", id: "/p/f.Viking", sourceFilePath: "/p/f.ts", properties: [], methods: [] }),
      ],
      interfaces: [new Interface({ name: "I", id: "/p/f.I", sourceFilePath: "/p/f.ts", properties: [], methods: [] })],
      enums: [],
      types: [],
      heritageClauses: [],
      memberAssociations: [new MemberAssociation({ typeId: "/p/f.A", name: "A" }, { typeId: "/p/f.C", name: "C" })],
    },
  ];
}

const names = (decls: FileDeclaration[]) =>
  decls.flatMap((d) => [...d.classes, ...d.interfaces, ...d.enums, ...d.types].map((t) => t.name)).sort();

describe("getNeighborhood", () => {
  it("depth 0 returns only the focus type", () => {
    expect(names(getNeighborhood(fixture(), ["A"], 0))).toEqual(["A"]);
  });

  it("depth 1 spans heritage and associations in both directions", () => {
    expect(names(getNeighborhood(fixture(), ["A"], 1))).toEqual(["A", "B", "C"]);
  });

  it("depth 2 reaches the next hop", () => {
    expect(names(getNeighborhood(fixture(), ["A"], 2))).toEqual(["A", "B", "C", "I"]);
  });

  it("matches generics by base name", () => {
    expect(names(getNeighborhood(fixture(), ["Viking"], 1))).toEqual(["Viking<WT>"]);
  });

  it("unions multiple foci", () => {
    expect(names(getNeighborhood(fixture(), ["A", "C"], 0))).toEqual(["A", "C"]);
  });

  it("returns [] and warns when nothing matches", () => {
    const { diagnostics, collector } = createArrayDiagnosticsCollector();
    const prev = provideDiagnostics(collector);
    const result = getNeighborhood(fixture(), ["DoesNotExist"], 1);
    provideDiagnostics(prev);
    expect(result).toEqual([]);
    expect(diagnostics.some((d) => d.level === "warn" && /matched no types/.test(d.message))).toBe(true);
  });

  it("prunes edges to types outside the neighborhood (induced subgraph)", () => {
    const result = getNeighborhood(fixture(), ["A"], 0);
    const a = result[0].classes.find((c) => c.name === "A")!;
    expect(a.heritageClauses).toEqual([]); // B excluded
    expect(result[0].memberAssociations).toEqual([]); // C excluded
  });

  it("preserves prototypes so SVG type links keep working", () => {
    const a = getNeighborhood(fixture(), ["A"], 1)[0].classes.find((c) => c.name === "A")!;
    expect(typeof a.getRelativeFilePath).toBe("function");
  });
});

describe("filterByKinds", () => {
  it("keeps only the requested kinds and prunes cross-kind edges", () => {
    const result = filterByKinds(fixture(), ["class"]);
    expect(names(result)).toEqual(["A", "B", "C", "Viking<WT>"]);
    const b = result[0].classes.find((c) => c.name === "B")!;
    expect(b.heritageClauses).toEqual([]); // I is an interface, pruned
  });

  it("empty kinds is a no-op", () => {
    expect(names(filterByKinds(fixture(), []))).toEqual(names(fixture()));
  });
});

describe("restrictDeclarations", () => {
  it("drops files that become empty", () => {
    expect(restrictDeclarations(fixture(), new Set(["/p/f.I"]))).toHaveLength(1);
    expect(restrictDeclarations(fixture(), new Set())).toEqual([]);
  });
});
