import { ModifierFlags } from "typescript/ast";
import { relative, resolve, dirname, sep } from "path";
import { logger } from "./diagnostics";

export interface MemberDetails {
    modifierFlags: ModifierFlags;
    name: string;
}

export interface ParameterDetails {
    name: string;
    type?: string;
    optional: boolean;
    /** rest parameter (...args) */
    rest: boolean;
}

export interface MethodDetails extends MemberDetails{
 
    returnType?: string;
    returnTypeIds?: string[];
    /** present only when settings.methodParameters is enabled */
    parameters?: ParameterDetails[];
}

export interface PropertyDetails extends MemberDetails {
    type?: string;
    typeIds: string[];
    optional: boolean;
}

export enum HeritageClauseType {
    Extends,
    Implements
}

export interface HeritageClause {
    clause: string;
    clauseTypeId: string
    className: string;
    classTypeId: string;
    type: HeritageClauseType;
}


export interface ClassOrIfOptions {
    name: string,
    id: string,
    properties: PropertyDetails[],
    methods: MethodDetails[],
    heritageClauses?: HeritageClause[],
    /** actual path of the source file defining this type (keeps the real extension, e.g. .tsx) */
    sourceFilePath?: string,
    /** 1-based line of the declaration's first token */
    line?: number,
    /** 1-based column of the declaration's first token */
    column?: number
}

export interface FileDeclaration {
    /**
     * file name including path
     */
    fileName: string;
    classes: Clazz[];
    interfaces: Interface[];
    enums: Enum[];
    types: TypeAlias[];
    heritageClauses: HeritageClause[][];
    memberAssociations?: MemberAssociation[];
}[]

export class NamedType {
    public name: string;
    public id: string;
    /** actual source file path (with its real extension); falls back to the id when absent */
    public sourceFilePath?: string;
    /** 1-based line of the declaration's first token in the source file */
    public line?: number;
    /** 1-based column of the declaration's first token in the source file */
    public column?: number;

    constructor(options: {name: string, id: string, sourceFilePath?: string, line?: number, column?: number}) {
        this.name = options.name;
        this.id = options.id;
        this.sourceFilePath = options.sourceFilePath;
        this.line = options.line;
        this.column = options.column;
    }

    getRelativeFilePath(fromFile?: string | null) {
        let toFile: string;
        if (this.sourceFilePath) {
            // use the real file path so non-.ts extensions (.tsx, .mts, .cts) link correctly
            toFile = resolve(this.sourceFilePath);
        } else {
            const rx = /"(.*)"/;
            const result = rx.exec(this.id);
            if(!result) {
                logger().warn("Could not compute path to class/interface definition", { id: this.id });
                return "";
            }
            toFile = resolve(result[1] + '.ts');
        }

        if(!fromFile) {
            // return the absolute path if no fromFile is given
            return toFile;
        }
        fromFile = resolve(dirname(fromFile));
        let rel = relative(fromFile,toFile);

        // link targets are URLs: use forward slashes on every platform
        return rel.split(sep).join("/");

    }
}

export class Interface extends NamedType {

    properties: PropertyDetails[];
    methods: MethodDetails[];
    heritageClauses: HeritageClause[];

    constructor(options: ClassOrIfOptions) {
        super(options)
        this.properties = options.properties;
        this.methods = options.methods;
        this.heritageClauses = options.heritageClauses || [];
    }

}

export class TypeAlias extends Interface {

}

export class Clazz extends Interface {

}

export interface EnumOptions {
    name: string,
    id: string,
    enumItems: string[],
    sourceFilePath?: string,
    /** 1-based line of the declaration's first token */
    line?: number,
    /** 1-based column of the declaration's first token */
    column?: number
}
export class Enum extends NamedType {
    items: string[] = [];

    constructor(options: EnumOptions) {
        super(options);
        this.items = options.enumItems
    }

}



export enum AssociationType {
    Association
}
export class MemberAssociation {
    constructor(
        public readonly a: AssociationEnd, 
        public readonly b: AssociationEnd, 
        public readonly associationType: AssociationType = AssociationType.Association,
        public inherited = false) {}
}

export interface AssociationEnd {
    typeId: string;
    name:string
    multiplicity?: "0..*"|undefined;
}


