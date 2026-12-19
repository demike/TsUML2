export class TsUML2Settings {
    /**
     * the glob pattern(s) defining a scope for typescript files to include (i.e.: a subfolder of the project);
     * multiple patterns include the union of their matches. Empty means the tsconfig's configured project.
     * required
     */
    glob: string | string[] = "";

    /**
     * the path to the tsconfig.json file
     */
    tsconfig?: string; // = "./tsconfig.json";


    /**
     * the svg output file (with relative or absolute path)
     */
    outFile: string = "out.svg";

    /**
     * SVG rendering engine for outFile: "nomnoml" (default) or "mermaid"
     * (headless mermaid v13). outDsl writes the DSL of the selected renderer.
     */
    renderer: "nomnoml" | "mermaid" = "nomnoml";

    /**
     * show property types
     */
    propertyTypes= true;

    /**
     * show private, protected, public, static modifiers
     */
    modifiers = true;

    /**
     * add type links
     */
    typeLinks = true;

    /**
     * nomnoml layouting and styling options
     */
    nomnoml: string[] = [];


    /**
     * output file contain the DSL (nomnoml)
     */
    outDsl: string = "";

    /**
     * output file containing mermaid DSL
     */
    outMermaidDsl: string = "";

    /**
     * output file containing the agent-facing declaration model JSON; "-" writes to stdout.
     * Enables member-association computation so relations carry target files.
     */
    outJson: string = "";

    /**
     * output file containing the declaration sketch (TypeScript declaration syntax,
     * stripped of bodies, with file:line comments); "-" writes to stdout. The primary
     * fluent artifact for agent reading; not a compilable .d.ts.
     */
    outDts: string = "";

    /**
     * focus type name(s) for neighborhood scoping; repeat to union several neighborhoods.
     * Exact, case-sensitive; generics match by base name (Viking matches Viking<WT>).
     */
    focus: string[] = [];

    /**
     * relationship hops around each focus type (0 = focus only); used with focus
     */
    depth: number = 1;

    /**
     * restrict output to these kinds: class, interface, enum, type (empty = all)
     */
    kinds: string[] = [];

    /**
     * glob pattern(s) of files to exclude from the output (same semantics as glob)
     */
    exclude: string[] = [];

    /**
     * mermaid layouting and styling options
     */
    mermaid: string[] = [];

    /**
     * show associations between classes, interfaces, types and their member types
     */
    memberAssociations = false;

    /**
     * show method parameters; their types follow propertyTypes
     */
    methodParameters = false;

    /**
     * show only exported types, classes, interfaces, enums
     */
    exportedTypesOnly = false;

    /**
     * literal diagram title shown above the diagram; takes precedence over titleFromPackageInfo
     */
    title?: string;

    /**
     * auto title `name@version` read from the package.json near the tsconfig (or cwd),
     * resolved by createDiagram
     */
    titleFromPackageInfo = false;
}

/*
    function isUserSetOption(option: string,yargs: Argv<{}>) {
        function searchForOption(option:string) {
          return (process.argv.indexOf(option) > -1);
        }
    
        if (searchForOption(`-${option}`) || searchForOption(`--${option}`))
          return true;
    
        // Handle aliases for same option
        for (let aliasIndex in yargs.choices().parsed.aliases[option]) {
          let alias = yargs.choices().parsed.aliases[option][aliasIndex];
          if (searchForOption(`-${alias}`) || searchForOption(`--${alias}`))
            return true;
        }
    
        return false;
    }
*/

