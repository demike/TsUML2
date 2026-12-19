import * as path from "path";
import { renderMermaidSVG, renderNomnomlSVG } from "./io";
import { postProcessSvg, Emitter, emit } from "./emitter";
import { TsUML2Settings } from "./tsuml2-settings";
import { FileDeclaration, TypeAlias } from "./model";
import { parseAssociations } from "./parser";
import { createEngine, declarationsOf, isExportedDeclaration, normalizeGlobPatterns, parseClasses, parseEnum, parseInterfaces, parseTypes } from "./parser/parser";
import type { ParseEngine } from "./parser/parser";
import { escapeMermaid, MermaidTemplate } from "./renderer/mermaid-template";
import { NomnomlTemplate } from "./renderer/nomnoml-template";

/**
 * Creates a reusable parsing engine for repeated `parseProject` calls.
 *
 * The engine holds a live native-compiler session (program + checker), so the
 * per-call startup cost is paid once instead of on every parse. It is a
 * point-in-time snapshot: create a new engine after the source files change.
 * The caller owns its lifetime and must call `dispose()` when done.
 *
 * The engine is bound to the settings' tsconfig/glob; passing it to
 * `parseProject` with different tsconfig/glob settings throws.
 */
export function createParseEngine(settings: TsUML2Settings): ParseEngine {
  return createEngine(settings.tsconfig, settings.glob);
}

/**
 * Functional core: parses a TypeScript project into declarations.
 * No logging, no file IO.
 *
 * Pass an engine from `createParseEngine` to reuse a compiler session across
 * calls (e.g. rendering several diagram variants of the same code state);
 * without one, an engine is created and disposed per call.
 */
export function parseProject(settings: TsUML2Settings, engine?: ParseEngine): FileDeclaration[] {
  if (engine) {
    const settingsTsConfig = settings.tsconfig ? path.resolve(settings.tsconfig) : undefined;
    const sameGlob =
      normalizeGlobPatterns(engine.glob).join("\n") === normalizeGlobPatterns(settings.glob).join("\n");
    if (engine.tsConfigPath !== settingsTsConfig || !sameGlob) {
      throw new Error("parse engine was created for a different tsconfig/glob; create a matching engine via createParseEngine(settings)");
    }
  }
  const ownEngine = engine ?? createEngine(settings.tsconfig, settings.glob);
  try {
    const parserOptions = {
      propertyTypes: settings.propertyTypes,
      memberAssociations: settings.memberAssociations,
      methodParameters: settings.methodParameters,
    };

    const declarations: FileDeclaration[] = ownEngine.sourceFiles.map((file) => {
      let { classes, interfaces, enums, types } = declarationsOf(file);

      if (settings.exportedTypesOnly) {
        classes = classes.filter(isExportedDeclaration);
        interfaces = interfaces.filter(isExportedDeclaration);
        enums = enums.filter(isExportedDeclaration);
        types = types.filter(isExportedDeclaration);
      }

      const classDeclarations = classes.map((c) => parseClasses(c, ownEngine, parserOptions));
      const interfaceDeclarations = interfaces.map((i) => parseInterfaces(i, ownEngine, parserOptions));
      const typeDeclarations = types
        .map((t) => parseTypes(t, ownEngine, parserOptions))
        .filter((t) => t !== undefined) as TypeAlias[];

      return {
        fileName: file.fileName,
        classes: classDeclarations,
        interfaces: interfaceDeclarations,
        types: typeDeclarations,
        enums: enums.map((e) => parseEnum(e, ownEngine)),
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
    if (!engine) {
      ownEngine.dispose();
    }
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

/**
 * Async: renders the SVG string from declarations via headless mermaid v13.
 * No file IO; link paths are computed relative to diagramPathForLinks.
 * Styling and type links are DSL directives, so the returned dsl is exactly
 * what was rendered.
 */
export async function renderMermaidSvgFromDeclarations(
  declarations: FileDeclaration[],
  settings: TsUML2Settings,
  diagramPathForLinks?: string | null,
) {
  const dsl = getMermaidDSL(declarations, settings) + getMermaidRenderExtras(declarations, settings, diagramPathForLinks);
  const svg = await renderMermaidSVG(dsl);
  return { dsl, svg };
}

/**
 * Pure: styling and type-link directives appended to the mermaid DSL when
 * rendering SVG. Mirrors the nomnoml header fills (interface/enumeration/type)
 * and the nomnoml SVG post-processing links, but expressed as mermaid DSL so
 * no SVG post-processing is needed. getMermaidDSL itself stays free of these
 * render-only directives.
 */
export function getMermaidRenderExtras(
  declarations: FileDeclaration[],
  settings: TsUML2Settings,
  diagramPathForLinks?: string | null,
): string {
  const lines: string[] = [];

  // stereotype fills, matching the nomnoml header colors
  const fills: { cssClass: string; fill: string; names: Set<string> }[] = [
    { cssClass: "tsumlInterface", fill: "lightblue", names: new Set() },
    { cssClass: "tsumlEnumeration", fill: "lightgreen", names: new Set() },
    { cssClass: "tsumlType", fill: "lightgray", names: new Set() },
  ];
  for (const d of declarations) {
    for (const i of d.interfaces) fills[0].names.add(escapeMermaid(i.name));
    for (const e of d.enums) fills[1].names.add(escapeMermaid(e.name));
    for (const t of d.types) fills[2].names.add(escapeMermaid(t.name));
  }
  for (const { cssClass, fill, names } of fills) {
    if (names.size === 0) continue;
    lines.push(`classDef ${cssClass} fill:${fill}`);
    lines.push(`cssClass "${[...names].join(",")}" ${cssClass}`);
  }

  // type links: mermaid wraps the class node in <a href> at render time
  if (settings.typeLinks && diagramPathForLinks) {
    const linked = new Set<string>();
    for (const d of declarations) {
      for (const t of [...d.classes, ...d.interfaces, ...d.enums, ...d.types]) {
        const name = escapeMermaid(t.name);
        if (linked.has(name)) continue;
        const relPath = t.getRelativeFilePath(diagramPathForLinks);
        if (!relPath) continue;
        linked.add(name);
        lines.push(`click ${name} href "${relPath.replace(/"/g, '\\"')}"`);
      }
    }
  }

  return lines.length ? "\n" + lines.join("\n") : "";
}

/** Title as a single line (nomnoml directives and YAML frontmatter are line-based). */
function titleText(settings: TsUML2Settings): string | undefined {
  const title = settings.title?.replace(/\s*[\r\n]+\s*/g, " ").trim();
  return title ? title : undefined;
}

function getNomnomlDSLHeader(settings: TsUML2Settings): string {
  const title = titleText(settings);
  return (
    (title ? `#title: ${title}\n` : "") +
    "#.interface: fill=lightblue\n" +
    "#.enumeration: fill=lightgreen\n" +
    "#.type: fill=lightgray\n" +
    settings.nomnoml.join("\n")
  );
}

function getMermaidDSLHeader(settings: TsUML2Settings): string {
  const title = titleText(settings);
  // frontmatter must start on the very first line; the value is always quoted
  // because scoped package names start with `@`, a reserved YAML indicator
  const frontmatter = title
    ? `---\ntitle: "${title.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"\n---`
    : "";
  return frontmatter + "\nclassDiagram\n" + settings.mermaid.join("\n") + "\n";
}