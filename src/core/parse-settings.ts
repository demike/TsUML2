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

    export function parseSettingsFromArgs(settings: TsUML2Settings) {
        const parser = yargs(hideBin(process.argv));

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
            describe: "the path to the output DSL file (nomnoml)",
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
    }