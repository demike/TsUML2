import type { Checker, Type, Symbol as TsSymbol } from "typescript/sync";

/**
 * Memoizing facade over a native-compiler Checker.
 *
 * Every checker query is an IPC round-trip to the Go process, and the parser
 * asks the same questions repeatedly (a type rendered for several properties,
 * a symbol named for heritage and associations, ...). Within one snapshot,
 * types, symbols and nodes have stable ids and query results are pure, so
 * caching by id is sound. The cache lives and dies with the engine/snapshot —
 * never share it across snapshots (see ADR-0001).
 *
 * Measured on the demo corpus (associations on, reused engine):
 * ~36ms -> ~8ms per parse.
 */
export function memoizeChecker(checker: Checker): Checker {
    const fqn = new Map<unknown, string>();
    const typeString = new Map<string, string>();
    const symbolOfDecl = new Map<unknown, TsSymbol>();
    const symbolAtLoc = new Map<unknown, TsSymbol | undefined>();
    const typeOfSymbol = new Map<string, Type>();
    const typeAtLoc = new Map<unknown, Type>();
    const isArray = new Map<unknown, boolean>();

    const idOf = (x: unknown): unknown => {
        if (x && typeof x === "object" && "id" in x) {
            return (x as { id: unknown }).id;
        }
        return undefined;
    };

    return new Proxy(checker, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver);
            if (typeof value !== "function") {
                return value;
            }
            switch (prop) {
                case "getFullyQualifiedName":
                    return (symbol: TsSymbol) => {
                        const key = idOf(symbol);
                        if (key === undefined) return value.call(target, symbol);
                        if (!fqn.has(key)) fqn.set(key, value.call(target, symbol));
                        return fqn.get(key);
                    };
                case "typeToString":
                    return (type: Type, enclosingDeclaration?: unknown, flags?: number) => {
                        const typeId = idOf(type);
                        if (typeId === undefined) return value.call(target, type, enclosingDeclaration, flags);
                        const key = `${String(typeId)}|${String(idOf(enclosingDeclaration) ?? "-")}|${flags ?? 0}`;
                        if (!typeString.has(key)) typeString.set(key, value.call(target, type, enclosingDeclaration, flags));
                        return typeString.get(key);
                    };
                case "getSymbolOfDeclaration":
                    return (node: unknown) => {
                        const key = idOf(node);
                        if (key === undefined) return value.call(target, node);
                        if (!symbolOfDecl.has(key)) symbolOfDecl.set(key, value.call(target, node));
                        return symbolOfDecl.get(key);
                    };
                case "getSymbolAtLocation":
                    return (node: unknown) => {
                        const key = idOf(node);
                        if (key === undefined) return value.call(target, node);
                        if (!symbolAtLoc.has(key)) symbolAtLoc.set(key, value.call(target, node));
                        return symbolAtLoc.get(key);
                    };
                case "getTypeOfSymbolAtLocation":
                    return (symbol: TsSymbol, node: unknown) => {
                        const symId = idOf(symbol);
                        const nodeId = idOf(node);
                        if (symId === undefined || nodeId === undefined) return value.call(target, symbol, node);
                        const key = `${String(symId)}@${String(nodeId)}`;
                        if (!typeOfSymbol.has(key)) typeOfSymbol.set(key, value.call(target, symbol, node));
                        return typeOfSymbol.get(key);
                    };
                case "getTypeAtLocation":
                    return (node: unknown) => {
                        const key = idOf(node);
                        if (key === undefined) return value.call(target, node);
                        if (!typeAtLoc.has(key)) typeAtLoc.set(key, value.call(target, node));
                        return typeAtLoc.get(key);
                    };
                case "isArrayType":
                    return (type: Type) => {
                        const key = idOf(type);
                        if (key === undefined) return value.call(target, type);
                        if (!isArray.has(key)) isArray.set(key, value.call(target, type));
                        return isArray.get(key);
                    };
                default:
                    return value.bind(target);
            }
        },
    });
}