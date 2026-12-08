import { ModifierFlags } from "typescript/ast";
import {
    Clazz,
    Enum,
    FileDeclaration,
    HeritageClauseType,
    Interface,
    MethodDetails,
    PropertyDetails,
    TypeAlias,
} from "./model";

/**
 * Agent-facing projection of the declaration model (see docs/adr/0002-agent-facing-artifacts.md).
 *
 * This is a stable, token-lean public contract, decoupled from the internal IR:
 * it carries names, kinds, source locations, members and relationships, but no
 * internal ids or numeric modifier flags. It evolves additively only; bump
 * {@link DECLARATION_MODEL_SCHEMA_VERSION} on a breaking change.
 */
export const DECLARATION_MODEL_SCHEMA_VERSION = 1;

export type ProjectedKind = "class" | "interface" | "enum" | "type";
export type ProjectedVisibility = "public" | "protected" | "private";

export interface ProjectedParameter {
    name: string;
    type?: string;
    optional: boolean;
    rest: boolean;
}

export interface ProjectedMember {
    name: string;
    kind: "property" | "method";
    /** property type, or method return type (absent when --propertyTypes is off) */
    type?: string;
    /** present only when true */
    optional?: boolean;
    visibility: ProjectedVisibility;
    /** present only when true */
    static?: boolean;
    /** present only when true */
    abstract?: boolean;
    /** present only when --methodParameters is on */
    parameters?: ProjectedParameter[];
}

export interface ProjectedRelation {
    kind: "extends" | "implements" | "association";
    /** name of the related type (as resolved by the checker) */
    target: string;
    /** source file of the target, when it is part of the parsed project */
    targetFile?: string;
    /** association end multiplicity, when known */
    multiplicity?: "0..*";
}

export interface ProjectedType {
    name: string;
    kind: ProjectedKind;
    /** source file defining the type (absolute path) */
    file: string;
    /** 1-based line of the declaration's first token */
    line?: number;
    /** 1-based column of the declaration's first token */
    column?: number;
    /** properties then methods (absent for enums) */
    members?: ProjectedMember[];
    /** enum member names (present only for enums) */
    items?: string[];
    /** heritage first, then member associations */
    relations?: ProjectedRelation[];
}

export interface DeclarationModel {
    schemaVersion: number;
    types: ProjectedType[];
}

/**
 * Pure: projects parsed declarations into the stable agent-facing schema.
 * Member associations appear only when they were computed during parsing
 * (the CLI enables them automatically for --outJson / --focus).
 */
export function getDeclarationModel(declarations: FileDeclaration[]): DeclarationModel {
    const fileById = new Map<string, string>();
    const projectedById = new Map<string, ProjectedType>();
    const types: ProjectedType[] = [];

    // complete the id->file index first: heritage targets may live in later files
    for (const decl of declarations) {
        for (const t of [...decl.classes, ...decl.interfaces, ...decl.enums, ...decl.types]) {
            fileById.set(t.id, t.sourceFilePath ?? decl.fileName);
        }
    }

    const push = (id: string, projected: ProjectedType) => {
        types.push(projected);
        projectedById.set(id, projected);
    };

    for (const decl of declarations) {
        for (const c of decl.classes) push(c.id, projectStructured(c, "class", decl.fileName, fileById));
        for (const i of decl.interfaces) push(i.id, projectStructured(i, "interface", decl.fileName, fileById));
        for (const e of decl.enums) push(e.id, projectEnum(e, decl.fileName));
        for (const t of decl.types) push(t.id, projectStructured(t, "type", decl.fileName, fileById));
    }

    attachAssociations(declarations, projectedById, fileById);

    return { schemaVersion: DECLARATION_MODEL_SCHEMA_VERSION, types };
}

function projectStructured(
    t: Clazz | Interface | TypeAlias,
    kind: ProjectedKind,
    fileName: string,
    fileById: Map<string, string>,
): ProjectedType {
    const members: ProjectedMember[] = [
        ...t.properties.map(projectProperty),
        ...t.methods.map(projectMethod),
    ];
    const relations: ProjectedRelation[] = t.heritageClauses.map((clause) => {
        const targetFile = clause.clauseTypeId ? fileById.get(clause.clauseTypeId) : undefined;
        return {
            kind: clause.type === HeritageClauseType.Extends ? "extends" : "implements",
            target: clause.clause,
            ...(targetFile ? { targetFile } : {}),
        };
    });
    return {
        name: t.name,
        kind,
        file: t.sourceFilePath ?? fileName,
        ...(t.line !== undefined ? { line: t.line } : {}),
        ...(t.column !== undefined ? { column: t.column } : {}),
        ...(members.length ? { members } : {}),
        ...(relations.length ? { relations } : {}),
    };
}

function projectEnum(e: Enum, fileName: string): ProjectedType {
    return {
        name: e.name,
        kind: "enum",
        file: e.sourceFilePath ?? fileName,
        ...(e.line !== undefined ? { line: e.line } : {}),
        ...(e.column !== undefined ? { column: e.column } : {}),
        ...(e.items.length ? { items: e.items } : {}),
    };
}

function projectProperty(p: PropertyDetails): ProjectedMember {
    return {
        name: p.name,
        kind: "property",
        ...(p.type !== undefined ? { type: p.type } : {}),
        ...(p.optional ? { optional: true } : {}),
        visibility: visibilityOf(p.modifierFlags),
        ...(p.modifierFlags & ModifierFlags.Static ? { static: true } : {}),
        ...(p.modifierFlags & ModifierFlags.Abstract ? { abstract: true } : {}),
    };
}

function projectMethod(m: MethodDetails): ProjectedMember {
    return {
        name: m.name,
        kind: "method",
        ...(m.returnType !== undefined ? { type: m.returnType } : {}),
        visibility: visibilityOf(m.modifierFlags),
        ...(m.modifierFlags & ModifierFlags.Static ? { static: true } : {}),
        ...(m.modifierFlags & ModifierFlags.Abstract ? { abstract: true } : {}),
        ...(m.parameters ? {
            parameters: m.parameters.map((p) => ({
                name: p.name,
                ...(p.type !== undefined ? { type: p.type } : {}),
                optional: p.optional,
                rest: p.rest,
            })),
        } : {}),
    };
}

function visibilityOf(flags: ModifierFlags): ProjectedVisibility {
    if (flags & ModifierFlags.Private) return "private";
    if (flags & ModifierFlags.Protected) return "protected";
    return "public";
}

/**
 * Associations are stored per file with both endpoint ids; attach each to the
 * projected type that owns the a-end. Match by source file + name + kind so the
 * association lands on the right type even when names collide across files.
 */
function attachAssociations(
    declarations: FileDeclaration[],
    projectedById: Map<string, ProjectedType>,
    fileById: Map<string, string>,
): void {
    for (const decl of declarations) {
        for (const assoc of decl.memberAssociations ?? []) {
            const owner = projectedById.get(assoc.a.typeId);
            if (!owner) continue;
            const targetFile = fileById.get(assoc.b.typeId);
            const relation: ProjectedRelation = {
                kind: "association",
                target: assoc.b.name,
                ...(targetFile ? { targetFile } : {}),
                ...(assoc.b.multiplicity ? { multiplicity: assoc.b.multiplicity } : {}),
            };
            owner.relations = [...(owner.relations ?? []), relation];
        }
    }
}
