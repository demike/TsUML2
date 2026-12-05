import { renderNomnomlSVG } from "./io";
import { postProcessSvg, Emitter, emit } from "./emitter";
import { TsUML2Settings } from "./tsuml2-settings";
import { FileDeclaration, TypeAlias } from "./model";
import { parseAssociations } from "./parser";
import { createEngine, declarationsOf, isExportedDeclaration, parseClasses, parseEnum, parseInterfaces, parseTypes } from "./parser/parser";
import { MermaidTemplate } from "./renderer/mermaid-template";
import { NomnomlTemplate } from "./renderer/nomnoml-template";

/**
 * Functional core: parses a TypeScript project into declarations.
 * No logging, no file IO.
 */
export function parseProject(settings: TsUML2Settings): FileDeclaration[] {
  const engine = createEngine(settings.tsconfig, settings.glob);
  try {
    const parserOptions = {
      propertyTypes: settings.propertyTypes,
      memberAssociations: settings.memberAssociations,
    };

    const declarations: FileDeclaration[] = engine.sourceFiles.map((file) => {
      let { classes, interfaces, enums, types } = declarationsOf(file);

      if (settings.exportedTypesOnly) {
        classes = classes.filter(isExportedDeclaration);
        interfaces = interfaces.filter(isExportedDeclaration);
        enums = enums.filter(isExportedDeclaration);
        types = types.filter(isExportedDeclaration);
      }

      const classDeclarations = classes.map((c) => parseClasses(c, engine, parserOptions));
      const interfaceDeclarations = interfaces.map((i) => parseInterfaces(i, engine, parserOptions));
      const typeDeclarations = types
        .map((t) => parseTypes(t, engine, parserOptions))
        .filter((t) => t !== undefined) as TypeAlias[];

      return {
        fileName: file.fileName,
        classes: classDeclarations,
        interfaces: interfaceDeclarations,
        types: typeDeclarations,
        enums: enums.map((e) => parseEnum(e, engine)),
        heritageClauses: [
          ...classDeclarations
            .filter((decl) => decl.heritageClauses.length > 0)
            .map((decl) => decl.heritageClauses),
          ...interfaceDeclarations
            .filter((decl) => decl.heritageClauses.length > 0)
            .map((decl) => decl.heritageClauses),
          ...typeDeclarations
            .filter((decl) => decl.heritageClauses.length > 0)
            .map((decl) => decl.heritageClauses),
        ],
      };
    });

    if (settings.memberAssociations) {
      parseAssociations(declarations);
    }

    return declarations;
  } finally {
    engine.dispose();
  }
}

/** Pure: returns nomnoml DSL for given declarations/settings. */
export function getNomnomlDSL(declarations: FileDeclaration[], settings: TsUML2Settings) {
  return getNomnomlDSLHeader(settings) + "\n" + emit(declarations, new Emitter(new NomnomlTemplate(settings)));
}

/** Pure: returns mermaid DSL for given declarations/settings. */
export function getMermaidDSL(declarations: FileDeclaration[], settings: TsUML2Settings) {
  return getMermaidDSLHeader(settings) + "\n" + emit(declarations, new Emitter(new MermaidTemplate(settings)));
}

/**
 * Pure(ish): renders the SVG string from declarations.
 * No file IO; link paths are computed relative to diagramPathForLinks.
 */
export function renderNomnomlSvgFromDeclarations(
  declarations: FileDeclaration[],
  settings: TsUML2Settings,
  diagramPathForLinks?: string | null,
) {
  const dsl = getNomnomlDSL(declarations, settings);
  let svg = renderNomnomlSVG(dsl);

  if (settings.typeLinks && diagramPathForLinks) {
    svg = postProcessSvg(svg, diagramPathForLinks, declarations);
  }

  return { dsl, svg };
}

function getNomnomlDSLHeader(settings: TsUML2Settings): string {
  return (
    "#.interface: fill=lightblue\n" +
    "#.enumeration: fill=lightgreen\n" +
    "#.type: fill=lightgray\n" +
    settings.nomnoml.join("\n")
  );
}

function getMermaidDSLHeader(settings: TsUML2Settings): string {
  return "\nclassDiagram\n" + settings.mermaid.join("\n") + "\n";
}