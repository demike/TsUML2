import chalk from "chalk";
import * as fs from "fs/promises";
import { TsUML2Settings } from "./tsuml2-settings";
import type { FileDeclaration } from "./model";
import {
  createParseEngine,
  getMermaidDSL,
  getNomnomlDSL,
  parseProject,
  renderNomnomlSvgFromDeclarations,
} from "./diagram-engine";
import { createConsoleDiagnosticsCollector, provideDiagnostics } from "./diagnostics";
import type { DiagnosticsCollector } from "./diagnostics";
import { resolvePackageTitle } from "./package-info";

export type CreateDiagramOptions = {
  diagnostics?: DiagnosticsCollector;
};

export async function createDiagram(settings: TsUML2Settings, options: CreateDiagramOptions = {}) {
  const diagnostics = options.diagnostics ?? createConsoleDiagnosticsCollector();
  const previous = provideDiagnostics(diagnostics);

  try {
    const declarations = parseProject(settings);

  if (declarations.length === 0) {
    console.log(
      chalk.red(
        "\nno declarations found! tsconfig: " + settings.tsconfig,
        " glob: " + settings.glob,
      ),
    );
    return;
  }

    const effectiveSettings = withResolvedTitle(settings);
    return await Promise.all([
      writeMermaidDslIfRequested(declarations, effectiveSettings),
      writeNomnomlOutputsIfRequested(declarations, effectiveSettings),
    ]);
  } finally {
    provideDiagnostics(previous);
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
};
export type { ParseEngine } from "./parser/parser";

export type { Diagnostic, DiagnosticLevel, DiagnosticsCollector } from "./diagnostics";
export {
  NullDiagnosticsCollector,
  createArrayDiagnosticsCollector,
  createConsoleDiagnosticsCollector,
  provideDiagnostics,
  logger,
} from "./diagnostics";

async function writeNomnomlOutputsIfRequested(
  declarations: FileDeclaration[],
  settings: TsUML2Settings,
) {
  const outDsl = settings.outDsl;
  const outFile = settings.outFile;

  if (outDsl === "" && outFile === "") {
    return;
  }

  const writes: Promise<any>[] = [];
  let dsl: string;
  let svg: string | undefined;

  if (outFile !== "") {
    const rendered = renderNomnomlSvgFromDeclarations(declarations, settings, outFile);
    dsl = rendered.dsl;
    svg = rendered.svg;
    console.log(chalk.green(`\nwriting SVG`));
    writes.push(fs.writeFile(outFile, svg));
  } else {
    // DSL-only mode: skip the SVG render entirely
    dsl = getNomnomlDSL(declarations, settings);
  }

  if (outDsl !== "") {
    console.log(chalk.green(`\nwriting nomnoml DSL`));
    writes.push(fs.writeFile(outDsl, dsl));
  }

  try {
    await Promise.all(writes);
  } catch (err) {
    console.log(chalk.redBright("Error writing file: " + err));
  }

  return svg;
}

async function writeMermaidDslIfRequested(
  declarations: FileDeclaration[],
  settings: TsUML2Settings,
) {
  if (!settings.outMermaidDsl) {
    return;
  }

  const dsl = getMermaidDSL(declarations, settings);
  console.log(chalk.green(`\nwriting mermaid DSL`));

  try {
    await fs.writeFile(settings.outMermaidDsl, dsl);
  } catch (err) {
    console.log(chalk.redBright(`Error writing mermaid DSL file: ${err}`));
  }

  return dsl;
}
