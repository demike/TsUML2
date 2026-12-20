import yargs from "yargs/yargs";
import { hideBin } from "yargs/helpers";
import { TsUML2Settings } from "./tsuml2-settings";
import * as fs  from "fs";
import {
    createConsoleDiagnosticsCollector,
    logger,
    NullDiagnosticsCollector,
    provideDiagnostics,
} from "./diagnostics";


    /**
     * parses a json file and merges in the provided options.
     * Only known settings keys are applied; unknown keys are warned about and
     * ignored so typos don't vanish silently (and can't pollute the settings
     * object or its prototype).
     */
    function fromJSON(settings: TsUML2Settings, json: string, configPath: string) {
        let parsed: unknown;
        try {
            parsed = JSON.parse(json);
        } catch (err) {
            throw new Error(`invalid JSON in config file ${configPath}: ${(err as Error).message}`);
        }
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error(`config file ${configPath} must contain a JSON object`);
        }
        const knownKeys = new Set(Object.keys(new TsUML2Settings()));
        const target = settings as unknown as Record<string, unknown>;
        for (const [key, value] of Object.entries(parsed)) {
            if (!knownKeys.has(key)) {
                logger().warn(`unknown config option "${key}" ignored`, { file: configPath });
                continue;
            }
            target[key] = value;
        }
    }

    /**
     * yargs-parser turns a lone `-` value into "" (only the `--flag=-` form
     * survives). The unix stdout convention `-o -` / `--outJson -` must keep its
     * `-`, so attach a standalone `-` to the preceding flag before parsing.
     */
    function normalizeStdinArgs(args: string[]): string[] {
        const out: string[] = [];
        for (let i = 0; i < args.length; i++) {
            if (args[i] === "-" && i > 0 && args[i - 1].startsWith("-") && !args[i - 1].includes("=")) {
                out[out.length - 1] += "=-";
            } else {
                out.push(args[i]);
            }
        }
        return out;
    }

    export function parseSettingsFromArgs(settings: TsUML2Settings) {
        const parser = yargs(normalizeStdinArgs(hideBin(process.argv)));

        const argv = parser.option('glob', {
            describe: "pattern(s) to match the source files (i.e.: ./src/**/*.ts); repeat --glob to include multiple patterns",
            alias: "g",
            array: true,
            string: true,
            required: true
        }).option('tsconfig',{
            default: settings.tsconfig,
            describe: "the path to tsconfig.json file"
        }).option('outFile', {
            describe: "the path to the SVG output file; pass an empty string to skip SVG output (DSL-only mode)",
            alias: "o",
            default: settings.outFile,
        }).option('renderer', {
            describe: "SVG rendering engine for --outFile: nomnoml (default) or mermaid (headless mermaid v13); --outDsl writes the DSL of the selected renderer",
            choices: ["nomnoml", "mermaid"] as const,
            default: settings.renderer,
        }).option('propertyTypes', {
            default: settings.propertyTypes,
            describe: "show property types and method parameter/return types",
            boolean: true
        }).option('modifiers', {
            default: settings.modifiers,
            describe: "show modifiers like public,protected,private,static",
            boolean: true
        }).option('typeLinks', {
            default: settings.typeLinks,
            describe: "add links for classes, interface, enums that point to the source files",
            boolean: true
        }).option('nomnoml', {
            describe: "nomnoml layouting and styling options (an array of strings, each representing a nomnoml line), i.e.: --nomnoml \"#arrowSize: 1\" \"#.interface: fill=#8f8 dashed\" ",
            array: true,
            string: true
        }).option('outDsl', {
            describe: "the path to the output DSL file (of the selected --renderer)",
            string: true,
            required: false,
        }).option('mermaid', {
            describe: "mermaid layouting and styling options (an array of strings, each representing a mermaid line), i.e.: --mermaid \"direction LR\" ",
            array: true,
            string: true
        }).option('outMermaidDsl', {
            describe: "the path to the output mermaid DSL file",
            string: true,
            required: false,
        }).option('outJson', {
            describe: "the path to the declaration model JSON output; '-' writes to stdout",
            string: true,
            required: false,
        }).option('outDts', {
            describe: "the path to the declaration sketch output (TypeScript syntax, file:line comments); '-' writes to stdout",
            string: true,
            required: false,
        }).option('focus', {
            describe: "focus type name(s) for neighborhood scoping; repeat to union several neighborhoods",
            array: true,
            string: true,
        }).option('depth', {
            describe: "relationship hops around each focus type (0 = focus only); used with --focus",
            number: true,
            default: settings.depth,
        }).option('kinds', {
            describe: "restrict output to these kinds: class, interface, enum, type",
            array: true,
            string: true,
        }).option('exclude', {
            describe: "glob pattern(s) of files to exclude from the output (same semantics as --glob)",
            array: true,
            string: true,
        }).option('memberAssociations', {
            describe: "show associations between classes, interfaces, types and their member types",
            alias: 'm',
            boolean: true,
            required: false,
            default: settings.memberAssociations
        }).option('methodParameters', {
            describe: "show method parameters (their types follow --propertyTypes)",
            boolean: true,
            required: false,
            default: settings.methodParameters
        }).option('exportedTypesOnly', {
            describe: "show only exported types, classes, interfaces, enums",
            boolean: true,
            required: false,
            default: settings.exportedTypesOnly
        }).option('title', {
            describe: "diagram title (takes precedence over --titleFromPackageInfo)",
            string: true,
            requiresArg: true
        }).option('titleFromPackageInfo', {
            describe: "use the package name@version from package.json near the tsconfig (or cwd) as the diagram title",
            boolean: true,
            default: settings.titleFromPackageInfo
        }).option('config', {
            describe: "path to a json config file (command line options can be provided as keys in it)",
            string: true
        }).parseSync() as Partial<Omit<TsUML2Settings, "glob"> & { glob: string[], config: string}>;

        if (argv.config) {
            //parse and apply the config file. createDiagram installs its diagnostics
            //collector later, so make config warnings visible now — unless the caller
            //already provided a collector (tests/library), which we must not clobber.
            const needsConsole = logger() === NullDiagnosticsCollector;
            const previous = needsConsole ? provideDiagnostics(createConsoleDiagnosticsCollector()) : null;
            try {
                let config: string;
                try {
                    config = fs.readFileSync(argv.config).toString();
                } catch (err) {
                    throw new Error(`could not read config file ${argv.config}: ${(err as Error).message}`);
                }
                fromJSON(settings, config, argv.config);
            } finally {
                if (needsConsole) {
                    provideDiagnostics(previous!);
                }
            }
        }

        if(argv.glob) {
            // drop empty patterns so `--glob ""` still reads as "missing glob" downstream
            settings.glob = argv.glob.filter((g) => g.length > 0);
        }

        if(argv.tsconfig && !(parser.parsed as any).defaulted.tsconfig) {
            settings.tsconfig = argv.tsconfig;
        }

        if(argv.outFile != null && !(parser.parsed as any).defaulted.outFile) {
            settings.outFile = argv.outFile;
        }

        if(argv.renderer != null && !(parser.parsed as any).defaulted.renderer) {
            settings.renderer = argv.renderer;
        }

        if(argv.nomnoml) {
            settings.nomnoml = argv.nomnoml;
        }

        if(argv.modifiers != null && !(parser.parsed as any).defaulted.modifiers) {
            settings.modifiers = argv.modifiers;
        }

        if(argv.propertyTypes != null && !(parser.parsed as any).defaulted.propertyTypes) {
            settings.propertyTypes = argv.propertyTypes;
        }

        if(argv.typeLinks != null && !(parser.parsed as any).defaulted.typeLinks) {
            settings.typeLinks = argv.typeLinks;
        }

        if(argv.outDsl != null && !(parser.parsed as any).defaulted.outDsl) {
            settings.outDsl = argv.outDsl;
        }

        if(argv.mermaid) {
            settings.mermaid = argv.mermaid;
        }

        if(argv.outMermaidDsl != null && !(parser.parsed as any).defaulted.outMermaidDsl) {
            settings.outMermaidDsl = argv.outMermaidDsl;
        }

        if(argv.outJson != null && !(parser.parsed as any).defaulted.outJson) {
            settings.outJson = argv.outJson;
        }

        if(argv.outDts != null && !(parser.parsed as any).defaulted.outDts) {
            settings.outDts = argv.outDts;
        }

        if(argv.focus) {
            settings.focus = argv.focus.filter((f) => f.length > 0);
        }

        if(argv.depth != null && !(parser.parsed as any).defaulted.depth) {
            settings.depth = argv.depth;
        }

        if(argv.kinds) {
            settings.kinds = argv.kinds.filter((k) => k.length > 0);
        }

        if(argv.exclude) {
            settings.exclude = argv.exclude.filter((e) => e.length > 0);
        }

        if(argv.memberAssociations != null && !(parser.parsed as any).defaulted.memberAssociations) {
            settings.memberAssociations = argv.memberAssociations;
        }

        if(argv.methodParameters != null && !(parser.parsed as any).defaulted.methodParameters) {
            settings.methodParameters = argv.methodParameters;
        }

        if(argv.exportedTypesOnly != null && !(parser.parsed as any).defaulted.exportedTypesOnly) {
            settings.exportedTypesOnly = argv.exportedTypesOnly;
        }

        if(argv.title !== undefined) {
            settings.title = argv.title;
        }

        if(argv.titleFromPackageInfo != null && !(parser.parsed as any).defaulted.titleFromPackageInfo) {
            settings.titleFromPackageInfo = argv.titleFromPackageInfo;
        }

        // In stdout mode the result is in-band; don't also write the default
        // out.svg as a surprise side effect. An explicit -o/--outFile is honored.
        const stdoutMode = [settings.outFile, settings.outDsl, settings.outMermaidDsl, settings.outJson, settings.outDts].includes("-");
        if (stdoutMode && (parser.parsed as any).defaulted.outFile) {
            settings.outFile = "";
        }
    }