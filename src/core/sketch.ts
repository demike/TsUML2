import * as path from "path";
import { ModifierFlags } from "typescript/ast";
import { Clazz, Enum, FileDeclaration, HeritageClauseType, Interface, MethodDetails, PropertyDetails, TypeAlias } from "./model";

/**
 * Renders the declaration model (or a scoped neighborhood) as a **declaration
 * sketch**: TypeScript declaration syntax stripped of implementation bodies, with
 * `file:line` comments for map-to-source drill-in. It is the primary fluent
 * artifact for agent reading (see docs/adr/0002-agent-facing-artifacts.md and
 * docs/token-efficiency.md).
 *
 * This is a structural sketch, NOT a compilable `.d.ts`: there are no imports or
 * module context, and type-alias/intersection cases are approximate.
 */
export function getDeclarationSketch(declarations: FileDeclaration[], options?: { relativeTo?: string }): string {
    const base = options?.relativeTo ?? process.cwd();
    const blocks: string[] = [];
    for (const decl of declarations) {
        for (const c of decl.classes) blocks.push(structured(c, "declare class", decl.fileName, base));
        for (const i of decl.interfaces) blocks.push(structured(i, "interface", decl.fileName, base));
        for (const e of decl.enums) blocks.push(`// ${location(e, decl.fileName, base)}\ndeclare enum ${e.name} { ${e.items.join(", ")} }`);
        for (const t of decl.types) blocks.push(typeAlias(t, decl.fileName, base));
    }
    return blocks.join("\n");
}

function location(t: { sourceFilePath?: string; line?: number }, fileName: string, base: string): string {
    const file = t.sourceFilePath ?? fileName;
    let rel = path.relative(base, file);
    if (rel.startsWith("..")) rel = file; // outside the base dir: keep it absolute
    rel = rel.split(path.sep).join("/");
    return t.line !== undefined ? `${rel}:${t.line}` : rel;
}

function heritage(t: Clazz | Interface | TypeAlias): string {
    const ext = t.heritageClauses.filter((c) => c.type === HeritageClauseType.Extends).map((c) => c.clause);
    const imp = t.heritageClauses.filter((c) => c.type === HeritageClauseType.Implements).map((c) => c.clause);
    return (ext.length ? ` extends ${ext.join(", ")}` : "") + (imp.length ? ` implements ${imp.join(", ")}` : "");
}

function structured(t: Clazz | Interface | TypeAlias, keyword: string, fileName: string, base: string): string {
    return `// ${location(t, fileName, base)}\n${keyword} ${t.name}${heritage(t)} {\n${members(t)}\n}`;
}

/** Best-effort type alias: intersection constituents are prefixed with `&`. */
function typeAlias(t: TypeAlias, fileName: string, base: string): string {
    const constituents = t.heritageClauses.map((c) => c.clause);
    const body = members(t);
    const loc = `// ${location(t, fileName, base)}`;
    if (!body.trim()) {
        // pure intersection (or empty literal): no braces needed
        const rhs = constituents.length ? constituents.join(" & ") : "{}";
        return `${loc}\ntype ${t.name} = ${rhs};`;
    }
    const prefix = constituents.length ? `${constituents.join(" & ")} & ` : "";
    return `${loc}\ntype ${t.name} = ${prefix}{\n${body}\n};`;
}

function members(t: { properties: PropertyDetails[]; methods: MethodDetails[] }): string {
    return [
        ...t.properties.map(property),
        ...t.methods.map(method),
    ].join("\n");
}

function modifiers(flags: ModifierFlags): string {
    let out = "";
    if (flags & ModifierFlags.Private) out += "private ";
    else if (flags & ModifierFlags.Protected) out += "protected ";
    if (flags & ModifierFlags.Static) out += "static ";
    if (flags & ModifierFlags.Abstract) out += "abstract ";
    if (flags & ModifierFlags.Readonly) out += "readonly ";
    return out;
}

function property(p: PropertyDetails): string {
    const type = p.type !== undefined ? `: ${p.type}` : "";
    return `  ${modifiers(p.modifierFlags)}${p.name}${p.optional ? "?" : ""}${type};`;
}

function method(m: MethodDetails): string {
    const params = (m.parameters ?? [])
        .map((p) => `${p.rest ? "..." : ""}${p.name}${p.optional ? "?" : ""}${p.type !== undefined ? `: ${p.type}` : ""}`)
        .join(", ");
    const ret = m.returnType !== undefined ? `: ${m.returnType}` : "";
    return `  ${modifiers(m.modifierFlags)}${m.name}(${params})${ret};`;
}
