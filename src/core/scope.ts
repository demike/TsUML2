import * as path from "path";
import { logger } from "./diagnostics";
import {
    FileDeclaration,
    HeritageClause,
    Interface,
} from "./model";
import { expandGlob, normalizeGlobPatterns } from "./parser/parser";

/**
 * Scoping primitives for agent-facing output (see docs/adr/0002-agent-facing-artifacts.md).
 *
 * All filters produce an *induced subgraph*: types outside the kept set are
 * removed, and heritage/association edges touching them are pruned so outputs
 * never reference phantom types. The declaration model is never mutated; new
 * objects share the original prototypes (so SVG type links keep working).
 */

const KINDS = ["classes", "interfaces", "enums", "types"] as const;
const KIND_LABEL: Record<(typeof KINDS)[number], string> = {
    classes: "class",
    interfaces: "interface",
    enums: "enum",
    types: "type",
};

/** Copy a structured type with a pruned heritage list, preserving its prototype. */
function withHeritageClauses<T extends Interface>(t: T, clauses: HeritageClause[]): T {
    return Object.assign(Object.create(Object.getPrototypeOf(t)), t, { heritageClauses: clauses });
}

/** Restrict declarations to `keepIds`, pruning edges to removed types. Empty files are dropped. */
export function restrictDeclarations(declarations: FileDeclaration[], keepIds: Set<string>): FileDeclaration[] {
    const keptNames = new Set<string>();
    for (const d of declarations) {
        for (const kind of KINDS) {
            for (const t of d[kind]) {
                if (keepIds.has(t.id)) keptNames.add(t.name);
            }
        }
    }
    // ids are present when associations were computed; fall back to names otherwise
    const targetKept = (c: HeritageClause) =>
        c.clauseTypeId ? keepIds.has(c.clauseTypeId) : keptNames.has(c.clause);

    const out: FileDeclaration[] = [];
    for (const d of declarations) {
        const classes = d.classes.filter((t) => keepIds.has(t.id)).map((t) => withHeritageClauses(t, t.heritageClauses.filter(targetKept)));
        const interfaces = d.interfaces.filter((t) => keepIds.has(t.id)).map((t) => withHeritageClauses(t, t.heritageClauses.filter(targetKept)));
        const types = d.types.filter((t) => keepIds.has(t.id)).map((t) => withHeritageClauses(t, t.heritageClauses.filter(targetKept)));
        const enums = d.enums.filter((t) => keepIds.has(t.id));

        if (!classes.length && !interfaces.length && !enums.length && !types.length) {
            continue;
        }

        const heritageClauses = [...classes, ...interfaces, ...types]
            .filter((t) => t.heritageClauses.length > 0)
            .map((t) => t.heritageClauses);
        const memberAssociations = d.memberAssociations
            ? d.memberAssociations.filter((a) => keepIds.has(a.a.typeId) && keepIds.has(a.b.typeId))
            : undefined;

        out.push({ fileName: d.fileName, classes, interfaces, enums, types, heritageClauses, memberAssociations });
    }
    return out;
}

/** Keep only the given kinds ("class" | "interface" | "enum" | "type"); unknown kinds warn and are ignored. */
export function filterByKinds(declarations: FileDeclaration[], kinds: string[]): FileDeclaration[] {
    if (!kinds.length) return declarations;
    const valid = new Set(Object.values(KIND_LABEL));
    const wanted = new Set<string>();
    for (const k of kinds) {
        if (valid.has(k)) wanted.add(k);
        else logger().warn(`unknown kind "${k}" ignored (expected class, interface, enum or type)`);
    }
    if (!wanted.size) return declarations;

    const keepIds = new Set<string>();
    for (const d of declarations) {
        for (const kind of KINDS) {
            if (wanted.has(KIND_LABEL[kind])) {
                for (const t of d[kind]) keepIds.add(t.id);
            }
        }
    }
    return restrictDeclarations(declarations, keepIds);
}

/** Drop files matching any exclude glob (same glob semantics as --glob), then prune edges to them. */
export function filterByExclude(declarations: FileDeclaration[], exclude: string[]): FileDeclaration[] {
    const patterns = normalizeGlobPatterns(exclude);
    if (!patterns.length) return declarations;
    const excluded = new Set(expandGlob(patterns));
    const remaining = declarations.filter((d) => !excluded.has(path.resolve(d.fileName)));

    const keepIds = new Set<string>();
    for (const d of remaining) {
        for (const kind of KINDS) {
            for (const t of d[kind]) keepIds.add(t.id);
        }
    }
    return restrictDeclarations(remaining, keepIds);
}

/** Strip generic parameters for base-name matching: `Viking<WT>` -> `Viking`. */
function baseName(name: string): string {
    return name.replace(/<.*>$/, "");
}

/**
 * The neighborhood of `focus` types within `depth` relationship hops (heritage
 * and member associations, both directions). depth 0 = the focus types only.
 * Returns [] (with a warning) when no focus term matches.
 */
export function getNeighborhood(declarations: FileDeclaration[], focus: string[], depth: number): FileDeclaration[] {
    if (!focus.length) return declarations;

    const allTypes: { id: string; name: string }[] = [];
    const nameToIds = new Map<string, string[]>();
    for (const d of declarations) {
        for (const kind of KINDS) {
            for (const t of d[kind]) {
                allTypes.push({ id: t.id, name: t.name });
                const ids = nameToIds.get(t.name) ?? [];
                ids.push(t.id);
                nameToIds.set(t.name, ids);
            }
        }
    }

    // undirected adjacency over heritage + associations
    const adjacency = new Map<string, Set<string>>();
    const addEdge = (a: string, b: string) => {
        if (!a || !b || a === b) return;
        let sa = adjacency.get(a);
        if (!sa) { sa = new Set(); adjacency.set(a, sa); }
        let sb = adjacency.get(b);
        if (!sb) { sb = new Set(); adjacency.set(b, sb); }
        sa.add(b);
        sb.add(a);
    };
    for (const d of declarations) {
        for (const t of [...d.classes, ...d.interfaces, ...d.types]) {
            for (const clause of t.heritageClauses) {
                const targets = clause.clauseTypeId ? [clause.clauseTypeId] : (nameToIds.get(clause.clause) ?? []);
                for (const target of targets) addEdge(t.id, target);
            }
        }
        for (const assoc of d.memberAssociations ?? []) {
            addEdge(assoc.a.typeId, assoc.b.typeId);
        }
    }

    const focusIds = new Set<string>();
    for (const term of focus) {
        const matches = allTypes.filter((t) => t.name === term || baseName(t.name) === term);
        if (matches.length === 0) {
            logger().warn(`focus "${term}" matched no types`);
        } else if (matches.length > 1) {
            logger().warn(`focus "${term}" matched ${matches.length} types; including all`);
        }
        for (const m of matches) focusIds.add(m.id);
    }
    if (focusIds.size === 0) return [];

    const hops = Math.max(0, Math.floor(depth));
    if (depth < 0) logger().warn(`negative --depth (${depth}) treated as 0`);

    const keep = new Set<string>(focusIds);
    let frontier = [...focusIds];
    for (let hop = 0; hop < hops && frontier.length; hop++) {
        const next: string[] = [];
        for (const id of frontier) {
            for (const neighbor of adjacency.get(id) ?? []) {
                if (!keep.has(neighbor)) {
                    keep.add(neighbor);
                    next.push(neighbor);
                }
            }
        }
        frontier = next;
    }

    return restrictDeclarations(declarations, keep);
}
