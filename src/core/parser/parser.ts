import * as path from "path";
import { globSync } from "fs";
import { API, TypeFormatFlags, SignatureKind, TypeFlags, ObjectFlags } from "typescript/sync";
import type { Checker, Program, Project, Type, Symbol as TsSymbol, ObjectType, TypeReference } from "typescript/sync";
import { SyntaxKind, ModifierFlags } from "typescript/ast";
import type {
    SourceFile, ClassDeclaration, InterfaceDeclaration, TypeAliasDeclaration, EnumDeclaration,
    PropertyDeclaration, PropertySignatureDeclaration, ParameterDeclaration, MethodDeclaration, MethodSignatureDeclaration,
    GetAccessorDeclaration, SetAccessorDeclaration, TypeLiteralNode, Declaration, Node,
} from "typescript/ast";
import {
    isClassDeclaration, isInterfaceDeclaration, isEnumDeclaration, isTypeAliasDeclaration,
    isPropertyDeclaration, isPropertySignatureDeclaration, isMethodDeclaration, isMethodSignatureDeclaration,
    isConstructorDeclaration, isGetAccessorDeclaration, isSetAccessorDeclaration, isTypeLiteralNode, isIntersectionTypeNode,
} from "typescript/ast/is";
import { getCombinedModifierFlags } from "typescript/ast/utils";
import { memoizeChecker } from "./checker-cache";
import { PropertyDetails, MethodDetails, ParameterDetails, HeritageClause, HeritageClauseType, Interface, Clazz, Enum, TypeAlias } from "../model";
import { logger } from "../diagnostics";

export type ParserOptions = {
    /** Whether property type strings should be computed. */
    propertyTypes?: boolean;
    /** Whether member associations are requested (requires property typeIds + some heritage ids). */
    memberAssociations?: boolean;
    /** Whether method parameters should be collected (their types follow propertyTypes). */
    methodParameters?: boolean;
};

function shouldComputePropertyTypeString(options?: ParserOptions) {
    return options?.propertyTypes !== false || options?.memberAssociations === true;
}

function shouldComputePropertyTypeIds(options?: ParserOptions) {
    return options?.memberAssociations === true;
}

/**
 * A live native-compiler session. Everything checker-derived must be extracted
 * into plain values before dispose() (see docs/adr/0001-native-ts7-engine.md).
 */
export type ParseEngine = {
    checker: Checker;
    program: Program;
    project: Project;
    sourceFiles: SourceFile[];
    /** resolved tsconfig path the engine was created for (undefined when none) */
    readonly tsConfigPath?: string;
    /** glob the engine was created for (undefined when none) */
    readonly glob?: string | string[];
    dispose(): void;
};

/** Normalizes glob input to a sorted, deduped list of non-empty patterns. */
export function normalizeGlobPatterns(glob: string | string[] | undefined): string[] {
    const patterns = glob === undefined ? [] : Array.isArray(glob) ? glob : [glob];
    return [...new Set(patterns.filter((p) => p.length > 0))].sort();
}

export function expandGlob(patterns: string[]): string[] {
    const files = new Set<string>();
    for (const pattern of patterns) {
        for (const f of globSync(pattern.replace(/\\/g, "/"), { cwd: process.cwd() })) {
            files.add(path.resolve(f));
        }
    }
    return [...files];
}

/**
 * Replaces the former ts-morph `getAst`. Mirrors its semantics:
 * - with a glob: the glob files are the program roots (tsconfig supplies options only)
 * - without a glob: the tsconfig's configured project is used
 */
export function createEngine(tsConfigPath?: string, sourceFilesPathsGlob?: string | string[]): ParseEngine {
    const api = new API();
    let snapshot: ReturnType<API["createSnapshot"]> | undefined;
    try {
        let program: Program;
        let project: Project;
        const patterns = normalizeGlobPatterns(sourceFilesPathsGlob);
        const globFiles = patterns.length ? expandGlob(patterns) : undefined;

        if (globFiles) {
            const compilerOptions = tsConfigPath ? api.parseConfigFile(path.resolve(tsConfigPath)).options : {};
            snapshot = api.createSnapshot({ createPrograms: [{ rootFiles: globFiles, compilerOptions }] });
            program = snapshot.operation.createdPrograms![0];
            project = program.getProject();
        } else if (tsConfigPath) {
            const configFileName = path.resolve(tsConfigPath);
            snapshot = api.createSnapshot({ openProjects: [configFileName] });
            const configured = snapshot.getConfiguredProject(configFileName);
            if (!configured) {
                throw new Error(`could not load tsconfig project: ${configFileName}`);
            }
            project = configured;
            program = configured.program;
        } else {
            snapshot = api.createSnapshot({ createPrograms: [{ rootFiles: [], compilerOptions: {} }] });
            program = snapshot.operation.createdPrograms![0];
            project = program.getProject();
        }

        const checker = memoizeChecker(project.checker);
        const globSet = globFiles ? new Set(globFiles) : undefined;
        const sourceFiles: SourceFile[] = [];
        for (const name of program.getSourceFileNames()) {
            if (globSet && !globSet.has(path.resolve(name))) {
                continue;
            }
            const file = program.getSourceFile(name);
            if (!file) {
                continue;
            }
            if (program.isSourceFileDefaultLibrary(file) || program.isSourceFileFromExternalLibrary(file)) {
                continue;
            }
            sourceFiles.push(file);
        }

        const snap = snapshot;
        return {
            checker,
            program,
            project,
            sourceFiles,
            tsConfigPath: tsConfigPath ? path.resolve(tsConfigPath) : undefined,
            glob: sourceFilesPathsGlob,
            dispose() {
                snap.dispose();
                api.close();
            },
        };
    } catch (err) {
        snapshot?.dispose();
        api.close();
        throw err;
    }
}

/**
 * 1-based line/column of a declaration's first token, for map-to-source drill-in.
 * Returns undefined when the position cannot be computed (never fails the parse).
 */
function declarationPosition(decl: Node): { line: number; column: number } | undefined {
    try {
        const sourceFile = decl.getSourceFile();
        const { line, character } = sourceFile.getLineAndCharacterOfPosition(decl.getStart(sourceFile));
        return { line: line + 1, column: character + 1 };
    } catch (err) {
        logger().warn("Failed to compute declaration position", { err });
        return undefined;
    }
}

/** Top-level declarations of a source file, by kind. */
export function declarationsOf(file: SourceFile) {
    const stmts = file.statements;
    return {
        classes: stmts.filter(isClassDeclaration),
        interfaces: stmts.filter(isInterfaceDeclaration),
        enums: stmts.filter(isEnumDeclaration),
        types: stmts.filter(isTypeAliasDeclaration),
    };
}

export function isExportedDeclaration(node: Declaration): boolean {
    return (getCombinedModifierFlags(node) & ModifierFlags.Export) !== 0;
}

export function parseClasses(classDeclaration: ClassDeclaration, engine: ParseEngine, options?: ParserOptions) {
    const { checker } = engine;
    const className = declarationName(classDeclaration, checker) || "undefined";
    const members = classDeclaration.members ?? [];
    const propertyDeclarations = members.filter(isPropertyDeclaration);
    const methodDeclarations = members.filter(isMethodDeclaration);
    const ctor = members.find(isConstructorDeclaration);

    const sourceFile = classDeclaration.getSourceFile();
    const id = getTypeIdFromTypeName(sourceFile.fileName, className);

    if (!id.length) {
        logger().warn("missing class id", { className, file: sourceFile.fileName });
    }

    const properties = propertyDeclarations.map((p) => parseProperty(p, engine, options)).filter((p) => p !== undefined) as PropertyDetails[];

    if (ctor) {
        //find the properties declared by using a modifier before a constructor paramter
        const ctorProperties = ctor.parameters
            .map((param) => {
                if (!param.modifiers?.length) {
                    return undefined;
                }
                return parseProperty(param, engine, options);
            })
            .filter((p) => p !== undefined) as PropertyDetails[];
        properties.push(...ctorProperties);
    }

    // get/set accessors are not part of the property/method members; represent them as properties
    properties.push(...parseAccessors(members.filter(isGetAccessorDeclaration), members.filter(isSetAccessorDeclaration), engine, options));

    const methods = methodDeclarations.map((m) => parseMethod(m, engine, options)).filter((p) => p !== undefined) as MethodDetails[];

    return new Clazz({
        name: className, properties, methods, id,
        heritageClauses: parseClassHeritageClauses(classDeclaration, engine, options),
        sourceFilePath: sourceFile.fileName,
        ...declarationPosition(classDeclaration),
    });
}

export function parseInterfaces(interfaceDeclaration: InterfaceDeclaration, engine: ParseEngine, options?: ParserOptions) {
    const { checker } = engine;
    const interfaceName = declarationName(interfaceDeclaration, checker) || "undefined";
    const members = interfaceDeclaration.members ?? [];
    const propertyDeclarations = members.filter(isPropertySignatureDeclaration);
    const methodDeclarations = members.filter(isMethodSignatureDeclaration);

    const sourceFile = interfaceDeclaration.getSourceFile();
    const id = getTypeIdFromTypeName(sourceFile.fileName, interfaceName);
    if (!id.length) {
        logger().warn("missing interface id", { interfaceName, file: sourceFile.fileName });
    }

    const properties = propertyDeclarations.map((p) => parseProperty(p, engine, options)).filter((p) => p !== undefined) as PropertyDetails[];
    const methods = methodDeclarations.map((m) => parseMethod(m, engine, options)).filter((p) => p !== undefined) as MethodDetails[];

    return new Interface({
        name: interfaceName, properties, methods, id,
        heritageClauses: parseInterfaceHeritageClauses(interfaceDeclaration, engine, options),
        sourceFilePath: sourceFile.fileName,
        ...declarationPosition(interfaceDeclaration),
    });
}

export function parseTypes(typeDeclaration: TypeAliasDeclaration, engine: ParseEngine, options?: ParserOptions) {
    const { checker } = engine;
    const name = declarationName(typeDeclaration, checker) || "undefined";
    const typeNode = typeDeclaration.type;

    const propertyDeclarations: PropertySignatureDeclaration[] = [];
    const methodDeclarations: MethodSignatureDeclaration[] = [];
    const heritageClauses: HeritageClause[] = [];
    let literalNode: TypeLiteralNode | undefined;

    if (isTypeLiteralNode(typeNode)) {
        literalNode = typeNode;
        propertyDeclarations.push(...(typeNode.members ?? []).filter(isPropertySignatureDeclaration));
        methodDeclarations.push(...(typeNode.members ?? []).filter(isMethodSignatureDeclaration));
    } else if (isIntersectionTypeNode(typeNode)) {
        // An intersection like `Type1 & { propB: string }`: collect the members of
        // the literal constituents and draw a relationship to each named constituent.
        const includeTypeIds = options?.memberAssociations === true;
        const classTypeId = includeTypeIds ? (getFullyQualifiedNameNormalized(checker.getSymbolOfDeclaration(typeDeclaration), engine) ?? "") : "";
        for (const constituent of typeNode.types) {
            if (isTypeLiteralNode(constituent)) {
                propertyDeclarations.push(...(constituent.members ?? []).filter(isPropertySignatureDeclaration));
                methodDeclarations.push(...(constituent.members ?? []).filter(isMethodSignatureDeclaration));
            } else {
                const constituentType = checker.getTypeAtLocation(constituent);
                const constituentName = typeDisplayName(constituentType, engine);
                if (constituentName) {
                    heritageClauses.push({
                        clause: constituentName,
                        clauseTypeId: includeTypeIds
                            ? (getFullyQualifiedNameNormalized(constituentType.getAliasSymbol() ?? constituentType.getSymbol(), engine) ?? "")
                            : "",
                        className: name,
                        classTypeId,
                        type: HeritageClauseType.Implements,
                    });
                }
            }
        }
    } else {
        // no structured type --> lets skip that (for now)
        return;
    }

    const sourceFile = typeDeclaration.getSourceFile();
    const id = getTypeIdFromTypeName(sourceFile.fileName, name);

    if (!id.length) {
        logger().warn("missing type id", { name, file: sourceFile.fileName });
    }

    const properties = propertyDeclarations.map((p) => parseProperty(p, engine, options)).filter((p) => p !== undefined) as PropertyDetails[];
    const methods = methodDeclarations.map((m) => parseMethod(m, engine, options)).filter((p) => p !== undefined) as MethodDetails[];

    if (literalNode) {
        const literalMembers = literalNode.members ?? [];
        properties.push(...parseAccessors(literalMembers.filter(isGetAccessorDeclaration), literalMembers.filter(isSetAccessorDeclaration), engine, options));
    }

    return new TypeAlias({ name, id, methods, properties, heritageClauses, sourceFilePath: sourceFile.fileName, ...declarationPosition(typeDeclaration) });
}

const optParameterEnding = " | undefined";

function hasQuestionToken(decl: Node): boolean {
    const d = decl as unknown as { postfixToken?: { kind: number }; questionToken?: { kind: number } };
    const token = d.postfixToken ?? d.questionToken;
    return token?.kind === SyntaxKind.QuestionToken;
}

function parseProperty(
    propertyDeclaration: PropertyDeclaration | PropertySignatureDeclaration | ParameterDeclaration,
    engine: ParseEngine,
    options?: ParserOptions,
): PropertyDetails | undefined {
    const { checker } = engine;
    const sym = checker.getSymbolOfDeclaration(propertyDeclaration);

    if (sym) {
        const includeTypeString = shouldComputePropertyTypeString(options);
        const includeTypeIds = shouldComputePropertyTypeIds(options);
        const type = checker.getTypeOfSymbolAtLocation(sym, propertyDeclaration);

        const prop = {
            modifierFlags: getCombinedModifierFlags(propertyDeclaration),
            name: sym.name,
            type: includeTypeString ? getTypeAsString(type, engine) : undefined,
            typeIds: includeTypeIds ? getTypeIdsFromType(type, engine) : [],
            optional: hasQuestionToken(propertyDeclaration),
        };

        if (prop.optional && prop.type && prop.type.endsWith(optParameterEnding)) {
            // in case of an optional property like myprop?: number --> remove the "| undefined" from the resulting "number | undefined"
            prop.type = prop.type.slice(0, prop.type.length - optParameterEnding.length);
        }
        return prop;
    }
}

/**
 * Represent get/set accessors as properties. A getter's return type (or, for a
 * write-only accessor, the setter's parameter type) becomes the property type.
 * When both a getter and a setter exist for the same name, the getter wins and
 * the pair is shown as a single property.
 */
function parseAccessors(
    getAccessors: GetAccessorDeclaration[],
    setAccessors: SetAccessorDeclaration[],
    engine: ParseEngine,
    options?: ParserOptions,
): PropertyDetails[] {
    const { checker } = engine;
    const includeTypeString = shouldComputePropertyTypeString(options);
    const includeTypeIds = shouldComputePropertyTypeIds(options);
    const properties: PropertyDetails[] = [];
    const seen = new Set<string>();

    for (const acc of getAccessors) {
        const sym = checker.getSymbolOfDeclaration(acc);
        if (!sym) {
            continue;
        }
        const name = sym.name;
        seen.add(name);
        // a getter symbol's type IS its return type (it has no call signatures)
        const type = checker.getTypeOfSymbolAtLocation(sym, acc);
        properties.push({
            modifierFlags: getCombinedModifierFlags(acc),
            name,
            type: includeTypeString ? getTypeAsString(type, engine) : undefined,
            typeIds: includeTypeIds ? getTypeIdsFromType(type, engine) : [],
            optional: false,
        });
    }

    for (const acc of setAccessors) {
        const sym = checker.getSymbolOfDeclaration(acc);
        if (!sym) {
            continue;
        }
        const name = sym.name;
        if (seen.has(name)) {
            continue; // already represented by its getter
        }
        seen.add(name);
        const param = acc.parameters[0];
        const type = param ? checker.getTypeOfSymbolAtLocation(checker.getSymbolOfDeclaration(param), param) : undefined;
        properties.push({
            modifierFlags: getCombinedModifierFlags(acc),
            name,
            type: includeTypeString ? getTypeAsString(type, engine) : undefined,
            typeIds: includeTypeIds ? getTypeIdsFromType(type, engine) : [],
            optional: false,
        });
    }

    return properties;
}

function getSignatureReturnType(decl: MethodDeclaration | MethodSignatureDeclaration | GetAccessorDeclaration, engine: ParseEngine): Type | undefined {
    const { checker } = engine;
    const sym = checker.getSymbolOfDeclaration(decl);
    const type = checker.getTypeOfSymbolAtLocation(sym, decl);
    const signatures = checker.getSignaturesOfType(type, SignatureKind.Call);
    return signatures.length ? checker.getReturnTypeOfSignature(signatures[0]) : undefined;
}

function parseMethod(methodDeclaration: MethodDeclaration | MethodSignatureDeclaration, engine: ParseEngine, options?: ParserOptions): MethodDetails | undefined {
    const { checker } = engine;
    const sym = checker.getSymbolOfDeclaration(methodDeclaration);
    if (sym) {
        return {
            modifierFlags: getCombinedModifierFlags(methodDeclaration),
            name: sym.name,
            returnType: getTypeAsString(getSignatureReturnType(methodDeclaration, engine), engine),
            parameters: options?.methodParameters
                ? parseParameters(methodDeclaration.parameters ?? [], engine, options)
                : undefined,
        };
    }
}

function parseParameters(parameters: readonly ParameterDeclaration[], engine: ParseEngine, options?: ParserOptions): ParameterDetails[] {
    const { checker } = engine;
    const includeTypeString = shouldComputePropertyTypeString(options);
    return parameters.map((param) => {
        const sym = checker.getSymbolOfDeclaration(param);
        // a default value makes a parameter effectively optional too
        const optional = hasQuestionToken(param) || param.initializer !== undefined;
        let type: string | undefined;
        if (includeTypeString && sym) {
            type = getTypeAsString(checker.getTypeOfSymbolAtLocation(sym, param), engine);
            if (optional && type?.endsWith(optParameterEnding)) {
                // optional parameter `p?: number` resolves to "number | undefined"; keep it compact
                type = type.slice(0, type.length - optParameterEnding.length);
            }
        }
        return {
            name: (param.name as { text?: string }).text ?? sym?.name ?? "arg",
            type,
            optional,
            rest: param.dotDotDotToken !== undefined,
        };
    });
}

export function parseEnum(enumDeclaration: EnumDeclaration, engine: ParseEngine) {
    const { checker } = engine;
    const enumName = checker.getSymbolOfDeclaration(enumDeclaration).name;

    const sourceFile = enumDeclaration.getSourceFile();
    const id = getTypeIdFromTypeName(sourceFile.fileName, enumName);
    if (!id.length) {
        logger().warn("missing enum id", { enumName, file: sourceFile.fileName });
    }

    const enumItems = (enumDeclaration.members ?? []).map((mem) => (mem.name as { text?: string }).text ?? mem.name.getText());

    return new Enum({ name: enumName, id, enumItems, sourceFilePath: sourceFile.fileName, ...declarationPosition(enumDeclaration) });
}

export function parseClassHeritageClauses(classDeclaration: ClassDeclaration, engine: ParseEngine, options?: ParserOptions) {
    const { checker } = engine;
    const className = declarationName(classDeclaration, checker);
    const includeTypeIds = options?.memberAssociations === true;
    const classTypeId = includeTypeIds ? (getFullyQualifiedNameNormalized(checker.getSymbolOfDeclaration(classDeclaration), engine) ?? "") : "";

    const heritageClauses: HeritageClause[] = [];

    if (!className) {
        return heritageClauses;
    }

    for (const clause of classDeclaration.heritageClauses ?? []) {
        if (clause.token === SyntaxKind.ExtendsKeyword) {
            // the base class: resolve to its declaration so the name carries the
            // base's own type parameters (matches the former getBaseClass() behavior)
            const expr = clause.types[0];
            if (!expr) {
                continue;
            }
            const baseType = checker.getTypeAtLocation(expr);
            const baseDecl = resolveDeclaration(baseType.getSymbol()?.declarations?.[0], engine);
            if (baseDecl && isClassDeclaration(baseDecl)) {
                const baseClassName = declarationName(baseDecl, checker);
                if (baseClassName) {
                    heritageClauses.push({
                        clause: baseClassName,
                        clauseTypeId: includeTypeIds ? (getFullyQualifiedNameNormalized(checker.getSymbolOfDeclaration(baseDecl), engine) ?? "") : "",
                        className,
                        classTypeId,
                        type: HeritageClauseType.Extends,
                    });
                }
            }
        } else {
            // the implemented interfaces: name as written (incl. type arguments)
            for (const expr of clause.types) {
                const ifName = expr.getText();
                if (!ifName) {
                    continue;
                }
                const nameNode = (expr as unknown as { typeName?: Node; expression?: Node }).typeName
                    ?? (expr as unknown as { expression?: Node }).expression;
                const sym = nameNode ? checker.getSymbolAtLocation(nameNode) : undefined;
                heritageClauses.push({
                    clause: ifName,
                    clauseTypeId: includeTypeIds ? (getFullyQualifiedNameNormalized(sym, engine) ?? "") : "",
                    className,
                    classTypeId,
                    type: HeritageClauseType.Implements,
                });
            }
        }
    }

    return heritageClauses;
}

export function parseInterfaceHeritageClauses(interfaceDeclaration: InterfaceDeclaration, engine: ParseEngine, options?: ParserOptions) {
    const { checker } = engine;
    const ifName = declarationName(interfaceDeclaration, checker);
    const includeTypeIds = options?.memberAssociations === true;
    const classTypeId = includeTypeIds ? (getFullyQualifiedNameNormalized(checker.getSymbolOfDeclaration(interfaceDeclaration), engine) ?? "") : "";

    const heritageClauses: HeritageClause[] = [];

    if (!ifName) {
        return heritageClauses;
    }

    for (const clause of interfaceDeclaration.heritageClauses ?? []) {
        for (const expr of clause.types) {
            // resolve through the checker to the base declaration (former getBaseDeclarations())
            const baseType = checker.getTypeAtLocation(expr);
            const baseSym = baseType.getSymbol();
            const baseDecl = resolveDeclaration(baseSym?.declarations?.[0], engine);
            const bdName = baseDecl && (isInterfaceDeclaration(baseDecl) || isClassDeclaration(baseDecl))
                ? declarationName(baseDecl, checker)
                : undefined;
            if (bdName) {
                heritageClauses.push({
                    clause: bdName,
                    clauseTypeId: includeTypeIds ? (getFullyQualifiedNameNormalized(baseSym, engine) ?? "") : "",
                    className: ifName,
                    classTypeId,
                    type: HeritageClauseType.Implements,
                });
            }
        }
    }

    return heritageClauses;
}


// utility functions

function getTypeAsString(type: Type | undefined, engine: ParseEngine): string | undefined {
    if (!type) {
        return undefined;
    }

    // might be a combination of types  MyType | undefined
    // render and remove the import("abc.def.ts"). parts
    const name = engine.checker.typeToString(type, undefined, TypeFormatFlags.NoTypeReduction);
    return name.replace(/import\([\d\D]*?\)\./g, ""); //  TODO: potentially unnecessary
}

function getTypeIdsFromType(t: Type | undefined, engine: ParseEngine): string[] {
    if (!t) {
        return [];
    }
    const { checker } = engine;

    let ids: (string | undefined)[] = [];

    if (t.isClassOrInterface()) {
        ids.push(getFullyQualifiedNameNormalized(t.getSymbol(), engine));
    } else if (t.flags & TypeFlags.EnumLike) {
        ids.push(getFullyQualifiedNameNormalized(t.getSymbol(), engine));
    } else if (t.isUnionType() || t.isIntersectionType()) {
        ids = t.getTypes().map((constituent) => getTypeIdsFromType(constituent, engine)).flat();
    } else if (checker.isArrayType(t)) {
        return getTypeIdsFromType(checker.getTypeArguments(t as TypeReference)[0], engine);
    } else if ((t as ObjectType).objectFlags & ObjectFlags.Anonymous) {
        // an anonymous type
        ids.push(getFullyQualifiedNameNormalized(t.getAliasSymbol(), engine));
    } else if (t.isTypeParameter()) {
        return [];
    } else {
        const sym = t.getSymbol();
        if (sym) {
            ids.push(getFullyQualifiedNameNormalized(sym, engine));
        }
    }

    return ids.filter((id) => id !== undefined) as string[];
}

/** Name of a class/interface/type-alias declaration, including its type parameters. */
function declarationName(decl: ClassDeclaration | InterfaceDeclaration | TypeAliasDeclaration, checker: Checker): string | undefined {
    try {
        let name = decl.name?.text ?? checker.getSymbolOfDeclaration(decl).name;
        const generics = (decl.typeParameters ?? []).map((param) => param.name.text);
        if (generics.length) {
            name += "<" + generics.join(",") + ">";
        }
        return name;
    } catch (err) {
        logger().warn("Failed to compute class/interface name", { err });
        return undefined;
    }
}

/** Name of a checker type, including its type arguments (former getClassOrInterfaceName Type path). */
function typeDisplayName(t: Type, engine: ParseEngine): string | undefined {
    try {
        const { checker } = engine;
        let name = t.getSymbol()?.name;
        if (name === "__type" || name === undefined) {
            const alias = t.getAliasSymbol();
            if (!alias) {
                // an anonymous object type without an alias (e.g. a mapped-type
                // constituent of an intersection) has no display name by design;
                // skip it quietly instead of treating it as a failure
                return undefined;
            }
            name = alias.name;
        } else if (name === "default") {
            const decl = resolveDeclaration(t.getSymbol()?.declarations?.[0], engine);
            if (decl && (isInterfaceDeclaration(decl) || isClassDeclaration(decl))) {
                name = decl.name?.text ?? name;
            }
        }
        const generics = ((t as ObjectType).objectFlags & ObjectFlags.Reference)
            ? checker.getTypeArguments(t as TypeReference).map((arg) => {
                const sym = arg.getSymbol();
                if (!sym) {
                    throw new Error("type argument without symbol");
                }
                return sym.name;
            })
            : [];
        if (generics.length) {
            name += "<" + generics.join(",") + ">";
        }
        return name;
    } catch (err) {
        logger().warn("Failed to compute class/interface name", { err });
        return undefined;
    }
}

/** Symbol declaration refs may be opaque handles; resolve them against the live project. */
function resolveDeclaration(handle: unknown, engine: ParseEngine): Declaration | undefined {
    if (!handle) {
        return undefined;
    }
    const h = handle as { resolve?: (project: Project) => Declaration };
    return typeof h.resolve === "function" ? h.resolve(engine.project) : (handle as Declaration);
}

/**
 * Returns a unique id for a type composed of the source file and the type name
 * in case the typeName is already a unique one that already starts with the source file.
 *
 * The output corresponds to getFullyQualifiedName() calls on exported types/interfaces/classes/enums
 */
function getTypeIdFromTypeName(fileName: string, typeName: string) {
    if (typeName.startsWith('"')) {
        //it is already a unique id starting with the source file
        return typeName;
    }
    // IDs are used for linking and association mapping. Symbols' fully-qualified names
    // typically do not include generic parameters, so strip them to keep IDs stable.
    const normalizedTypeName = typeName.replace(/<.*>$/, "");
    const normalizedFileName = fileName.replace(/\\/g, "/");
    const dir = path.dirname(normalizedFileName);
    const base = path.basename(normalizedFileName, path.extname(normalizedFileName));
    return `"${dir}/${base}".${normalizedTypeName}`;
}

/**
 * normalize the fully qualified name of a symbol to include the module path also for non-exported symbols
 */
function getFullyQualifiedNameNormalized(symbol: TsSymbol | undefined, engine: ParseEngine) {
    if (!symbol) {
        return;
    }
    let fullyQualifiedName = engine.checker.getFullyQualifiedName(symbol);
    if (!fullyQualifiedName.startsWith('"')) {
        const decl = resolveDeclaration(symbol.declarations?.[0], engine);
        const file = decl?.getSourceFile();
        if (file) {
            fullyQualifiedName = getTypeIdFromTypeName(file.fileName, fullyQualifiedName);
        }
    }
    return fullyQualifiedName;
}