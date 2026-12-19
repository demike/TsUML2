import * as fs from "fs/promises";
import { TsUML2Settings } from "./tsuml2-settings";
import type { FileDeclaration } from "./model";
import {
  createParseEngine,
  getMermaidDSL,
  getNomnomlDSL,
  parseProject,
  renderMermaidSvgFromDeclarations,
  renderNomnomlSvgFromDeclarations,
} from "./diagram-engine";
import { createConsoleDiagnosticsCollector, logger, provideDiagnostics } from "./diagnostics";
import type { DiagnosticsCollector } from "./diagnostics";
import { resolvePackageTitle } from "./package-info";
import { getDeclarationModel } from "./projection";
import { getDeclarationSketch } from "./sketch";
import { filterByExclude, filterByKinds, getNeighborhood } from "./scope";

export type CreateDiagramOptions = {
  diagnostics?: DiagnosticsCollector;
};

export async function createDiagram(settings: TsUML2Settings, options: CreateDiagramOptions = {}) {
  const diagnostics = options.diagnostics ?? createConsoleDiagnosticsCollector();
  const previous = provideDiagnostics(diagnostics);

  try {
    assertSingleStdout(settings);
    assertRenderer(settings);
    const declarations = parseAndScope(settings);

    if (declarations.length === 0) {
      // focus-no-match already warned inside getNeighborhood; avoid a duplicate
      if (!settings.focus.length) {
        logger().warn(`no declarations found! tsconfig: ${settings.tsconfig} glob: ${settings.glob}`);
      }
      await writeJsonIfRequested([], settings);
      await writeDtsIfRequested([], settings);
      return;
    }

    const effectiveSettings = withResolvedTitle(settings);
    // DSL/SVG draw associations only when the user asked (-m); the JSON projection
    // always carries the full computed structure.
    const renderDeclarations = settings.memberAssociations ? declarations : stripAssociations(declarations);
    return await Promise.all([
      writeMermaidDslIfRequested(renderDeclarations, effectiveSettings),
      writeSvgOutputsIfRequested(renderDeclarations, effectiveSettings),
      writeJsonIfRequested(declarations, effectiveSettings),
      writeDtsIfRequested(declarations, effectiveSettings),
    ]);
  } finally {
    provideDiagnostics(previous);
  }
}

/**
 * Parse, then apply the scoping primitives (exclude -> kinds -> neighborhood).
 * Structural filtering and machine output need the resolved id graph, so member
 * associations are computed automatically whenever any of them is active even if
 * -m was not passed (drawing them stays gated by -m).
 */
function parseAndScope(settings: TsUML2Settings): FileDeclaration[] {
  const needsAssociations =
    settings.memberAssociations ||
    settings.outJson !== "" ||
    settings.focus.length > 0 ||
    settings.kinds.length > 0 ||
    settings.exclude.length > 0;
  const parseSettings =
    needsAssociations && !settings.memberAssociations ? { ...settings, memberAssociations: true } : settings;

  let declarations = parseProject(parseSettings);
  declarations = filterByExclude(declarations, settings.exclude);
  declarations = filterByKinds(declarations, settings.kinds);
  declarations = getNeighborhood(declarations, settings.focus, settings.depth);
  return declarations;
}

/** Drop computed associations from the render view without mutating the source. */
function stripAssociations(declarations: FileDeclaration[]): FileDeclaration[] {
  return declarations.map((d) => (d.memberAssociations ? { ...d, memberAssociations: undefined } : d));
}

/** At most one output may target stdout, so results never interleave. */
function assertSingleStdout(settings: TsUML2Settings): void {
  const dashes = [settings.outFile, settings.outDsl, settings.outMermaidDsl, settings.outJson, settings.outDts].filter(
    (o) => o === "-",
  ).length;
  if (dashes > 1) {
    throw new Error("only one output may target stdout ('-') at a time");
  }
}

/** Guards library callers and config files, which bypass the CLI's choices validation. */
function assertRenderer(settings: TsUML2Settings): void {
  if (settings.renderer !== "nomnoml" && settings.renderer !== "mermaid") {
    throw new Error(`unknown renderer "${settings.renderer}"; expected "nomnoml" or "mermaid"`);
  }
}

/**
 * Resolves titleFromPackageInfo to `name@version` from package.json; an explicit
 * title takes precedence. Returns a copy so the caller's settings object is never
 * mutated; the pure DSL getters only ever see literal title text (or undefined).
 */
function withResolvedTitle(settings: TsUML2Settings): TsUML2Settings {
  if (settings.title !== undefined || !settings.titleFromPackageInfo) {
    return settings;
  }
  return { ...settings, title: resolvePackageTitle(settings) };
}

// Re-export pure APIs for library usage.
export {
  createParseEngine,
  parseProject,
  getNomnomlDSL,
  getMermaidDSL,
  renderNomnomlSvgFromDeclarations,
  renderMermaidSvgFromDeclarations,
};
export type { ParseEngine } from "./parser/parser";

export { getDeclarationModel, DECLARATION_MODEL_SCHEMA_VERSION } from "./projection";
export { getDeclarationSketch } from "./sketch";
export type {
  DeclarationModel,
  ProjectedType,
  ProjectedMember,
  ProjectedRelation,
  ProjectedParameter,
  ProjectedKind,
  ProjectedVisibility,
} from "./projection";
export { getNeighborhood, filterByKinds, filterByExclude, restrictDeclarations } from "./scope";

export type { Diagnostic, DiagnosticLevel, DiagnosticsCollector } from "./diagnostics";
export {
  NullDiagnosticsCollector,
  createArrayDiagnosticsCollector,
  createConsoleDiagnosticsCollector,
  provideDiagnostics,
  logger,
} from "./diagnostics";

/** Write to a file, or to stdout when the target is "-". Info goes to stderr. */
async function writeOutput(target: string, content: string, label: string): Promise<void> {
  if (target === "-") {
    const text = content.endsWith("\n") ? content : content + "\n";
    // await the flush so the process never exits before a piped stdout drains
    await new Promise<void>((resolve, reject) => {
      process.stdout.write(text, (err) => (err ? reject(err) : resolve()));
    });
    return;
  }
  logger().info(`writing ${label}`);
  await fs.writeFile(target, content);
}

async function writeSvgOutputsIfRequested(declarations: FileDeclaration[], settings: TsUML2Settings) {
  const outDsl = settings.outDsl;
  const outFile = settings.outFile;

  if (outDsl === "" && outFile === "") {
    return;
  }

  let dsl: string;
  let svg: string | undefined;

  if (outFile !== "") {
    const rendered =
      settings.renderer === "mermaid"
        ? await renderMermaidSvgFromDeclarations(declarations, settings, outFile)
        : renderNomnomlSvgFromDeclarations(declarations, settings, outFile);
    dsl = rendered.dsl;
    svg = rendered.svg;
    try {
      await writeOutput(outFile, svg, "SVG");
    } catch (err) {
      logger().error("Error writing file: " + err);
    }
  } else {
    // DSL-only mode: skip the SVG render entirely
    dsl = settings.renderer === "mermaid" ? getMermaidDSL(declarations, settings) : getNomnomlDSL(declarations, settings);
  }

  if (outDsl !== "") {
    try {
      await writeOutput(outDsl, dsl, `${settings.renderer} DSL`);
    } catch (err) {
      logger().error("Error writing file: " + err);
    }
  }

  return svg;
}

async function writeMermaidDslIfRequested(declarations: FileDeclaration[], settings: TsUML2Settings) {
  if (!settings.outMermaidDsl) {
    return;
  }

  const dsl = getMermaidDSL(declarations, settings);
  try {
    await writeOutput(settings.outMermaidDsl, dsl, "mermaid DSL");
  } catch (err) {
    logger().error(`Error writing mermaid DSL file: ${err}`);
  }

  return dsl;
}

async function writeJsonIfRequested(declarations: FileDeclaration[], settings: TsUML2Settings) {
  if (settings.outJson === "") {
    return;
  }
  const model = getDeclarationModel(declarations);
  // compact JSON: token-lean for agent consumption
  const json = JSON.stringify(model);
  try {
    await writeOutput(settings.outJson, json, "declaration model JSON");
  } catch (err) {
    logger().error(`Error writing JSON file: ${err}`);
  }
  return model;
}

async function writeDtsIfRequested(declarations: FileDeclaration[], settings: TsUML2Settings) {
  if (settings.outDts === "") {
    return;
  }
  const sketch = getDeclarationSketch(declarations);
  try {
    await writeOutput(settings.outDts, sketch, "declaration sketch");
  } catch (err) {
    logger().error(`Error writing declaration sketch: ${err}`);
  }
  return sketch;
}
