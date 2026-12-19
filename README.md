<img src="./assets/logo.png" width="150" align="right" />

# TsUML2 [![npm version](https://badge.fury.io/js/tsuml2.svg)](https://badge.fury.io/js/tsuml2) [![Known Vulnerabilities](https://snyk.io/test/npm/tsuml2/badge.svg)](https://snyk.io/test/npm/tsuml2)

Generate UML diagram for your TypeScript applications powered by nomnoml, with an opt-in headless mermaid renderer.

TsUML2 works offline, so no third party servers are involved.
It supports
- classes
- interfaces
- enums
- type literals



## Installation

```sh
npm install -g tsuml2
```

## Usage

```
tsuml2 --glob "./src/**/*.ts" 
```
By default tsuml2 assumes that the required `tsconfig.json` file resides in the current directoy
if this is not the case use the tsconfig parameter: 
```sh
--tsconfig "./somewhere/tsconfig.alt.json"
```


To avoid getting unwanted interfaces / classes you might want to exclude d.ts and spec.ts files:
```sh
tsuml2 --glob './src/**/!(*.d|*.spec).ts'
```
> **_NOTE:_** Use **single quotes** around the glob. In bash, `!` inside double quotes triggers
> history expansion (`bash: !: event not found`). Single quotes (or escaping `\!`) avoid this.

To include files from several folders, repeat `--glob` (the diagram covers the union of all matches):
```sh
tsuml2 --glob './src/**/*.ts' --glob './examples/**/*.ts'
```

### Options
```
      --help                Show help                                  [boolean]
      --version             Show version number                        [boolean]
  -g, --glob                pattern(s) to match the source files (i.e.:
                            ./src/**/*.ts); repeat --glob to include
                            multiple patterns                 [array] [required]
      --tsconfig            the path to tsconfig.json file
  -o, --outFile             the path to the output file     [default: "out.svg"]
      --renderer            SVG rendering engine for --outFile: nomnoml
                            (default) or mermaid (headless mermaid v13)
                                          [choices: "nomnoml", "mermaid"] [default: "nomnoml"]
      --propertyTypes       show property types and method parameter/return types
                                                       [boolean] [default: true]
      --modifiers           show modifiers like public,protected,private,static
                                                       [boolean] [default: true]
      --typeLinks           add links for classes, interface, enums that point
                            to the source files        [boolean] [default: true]
      --nomnoml             nomnoml layouting and styling options (an array of
                            strings, each representing a nomnoml line), i.e.:
                            --nomnoml "#arrowSize: 1" "#.interface: fill=#8f8
                            dashed"                                      [array]
      --outDsl              the path to the output DSL file (of the selected
                            --renderer)                                 [string]
      --mermaid             mermaid layouting and styling options (an array of
                            strings, each representing a mermaid line), i.e.:
                            --mermaid "direction LR"                     [array]
      --outMermaidDsl       the path to the output mermaid DSL file     [string]
      --outJson             the path to the declaration model JSON output;
                            '-' writes to stdout                        [string]
      --outDts              the path to the declaration sketch output
                            (TypeScript syntax, file:line comments);
                            '-' writes to stdout                        [string]
      --focus               focus type name(s) for neighborhood scoping;
                            repeat to union several neighborhoods        [array]
      --depth               relationship hops around each focus type
                            (0 = focus only)              [number] [default: 1]
      --kinds               restrict output to kinds: class, interface,
                            enum, type                                   [array]
      --exclude             glob pattern(s) of files to exclude from the
                            output                                       [array]
  -m, --memberAssociations  show associations between classes, interfaces, types
                            and their member types    [boolean] [default: false]
      --methodParameters    show method parameters (their types follow
                            --propertyTypes)         [boolean] [default: false]
      --exportedTypesOnly   show only exported types, classes, interfaces, enums
                                                      [boolean] [default: false]
      --title               diagram title (takes precedence over
                            --titleFromPackageInfo)                   [string]
      --titleFromPackageInfo  use the package name@version from package.json
                            near the tsconfig (or cwd) as the diagram title
                                                       [boolean] [default: false]
      --config              path to a json config file (command line options can
                            be provided as keys in it)                  [string]
```

an example config.json could look like:
```json
{
  "glob": "./src/**/!(*.d|*.spec).ts",
  "modifiers": false,
  "nomnoml": ["#arrowSize: 1.5","#.interface: fill=#8f8 dashed"]
}
```
`glob` also accepts an array of patterns: `"glob": ["./src/**/*.ts", "./examples/**/*.ts"]`

> **_NOTE:_** command line arguments override those provided in config.json

Unknown config options are reported as warnings and ignored (so typos don't vanish silently);
unreadable or malformed config files fail with a clear error naming the file.

### Diagram title

```sh
tsuml2 --glob "./src/**/*.ts" --titleFromPackageInfo
```
adds the package `name@version` as the diagram title, read from the `package.json` near the
tsconfig (or the current directory when no `--tsconfig` is given; parent directories are
searched upwards). It is emitted as a `#title:` directive in nomnoml and as frontmatter in mermaid.

For a custom title, use `--title` (it takes precedence when both are given):
```sh
tsuml2 --glob "./src/**/*.ts" --title "My Architecture"
```

### SVG rendering engine

By default the SVG is rendered with [nomnoml](https://github.com/skanaar/nomnoml).
Since mermaid v13 renders headlessly (no browser, no jsdom), you can opt into
mermaid as the SVG engine:

```sh
tsuml2 --glob "./src/**/*.ts" --renderer mermaid
```

- `--outFile` is rendered by the selected engine; `--outDsl` writes the DSL of
  the selected renderer (including its styling and type-link directives).
- `--outMermaidDsl` always writes the plain mermaid DSL, independent of `--renderer`.
- Type links (`--typeLinks`) and the interface/enum/type fills work in both engines.
  With mermaid they are emitted as `click`/`classDef` DSL directives instead of SVG
  post-processing.
- Mermaid output is deterministic (byte-identical for the same input) and plain SVG
  (no embedded HTML), so it is safe for PDF/Inkscape pipelines.
- The mermaid renderer is opt-in while it matures; nomnoml remains the default.
  See [ADR-0003](docs/adr/0003-mermaid-renderer.md).

## Direct output of nomnoml and mermaid code
You can output the diagram not only as svg but also
as _nomnoml_ and _mermaid_ code.

### Generate nomnoml DSL output

```sh
tsuml2 --glob "./src/demo/**/*.ts" --outDsl  "./assets/nomnoml_diagram.dsl"
```
results in the following nomnoml code stored in `nomnoml_diagram.dsl`:
```nomnoml
#.interface: fill=lightblue
#.enumeration: fill=lightgreen
#.type: fill=lightgray
[<interface>Weapon||+tryHit(): boolean]
[<interface>Named|+name: string|]
[<interface>Magic|+kind: string|]
[<interface>BlackMagic||+paintItBlack(): boolean]
[<interface>MagicWeapon<MT>|+magic: MT|+tryMagicHit(): boolean]
[<interface>BlackMagicWeapon||]
[<enumeration>Gender|Male;Female;Else]
[<type>MagicDurability|+fire: number;+water: number|]
[<type>Durable|+durability: number;+magicDurability: MagicDurability|+refresh(): void]
[Magic]<:--[BlackMagic]
[Weapon]<:--[MagicWeapon<MT>]
[MagicWeapon<MT>]<:--[BlackMagicWeapon]
[BaseWeapon|#damage: number;+durability: number;+magicDurability: MagicDurability;+attributes: string\[\]|+refresh(): void]
[Katana|+name: string|+tryHit(): boolean;+doIt(): void]
[MagicKatana<MT>|+magic: MT|+tryMagicHit(): boolean]
[BlackMagicKatana||+tryBlackMagicHit(): boolean]
[Durable]<:--[BaseWeapon]
[BaseWeapon]<:-[Katana]
[Weapon]<:--[Katana]
[Named]<:--[Katana]
[Katana]<:-[MagicKatana<MT>]
[MagicWeapon<MT>]<:--[MagicKatana<MT>]
[MagicKatana<MT>]<:-[BlackMagicKatana]
[MagicWeapon<MT>]<:--[BlackMagicKatana]
[Ninja|+gender: Gender;+static IdCnt: number;-_weapon: Weapon;+id: number|+fight(): boolean]
[Viking<WT>|+gender: Gender;+weapon: WT|+fight(): boolean]
[UberViking<WT>||]
[VikingWithKatana||]
[Viking<WT>]<:-[UberViking<WT>]
[Viking<WT>]<:-[VikingWithKatana]
```

### Generate mermaid DSL output

```sh
tsuml2 --glob "./src/demo/**/*.ts" --outMermaidDsl  "./assets/mermaid_diagram.dsl"
```
stores the mermaid code to `mermaid_diagram.dsl`.

> **_Note:_** You can use it directly in github markdown!

```mermaid

classDiagram
class EquipmentPart~T~{
            +id: string
+name?: string
+content?: T
            +mount() void
+unmount() void
        }
Mountable~T~<|..EquipmentPart~T~
class Weapon {
            <<interface>>
            
            +tryHit() boolean
        }
class Named {
            <<interface>>
            +name: string
            
        }
class Magic {
            <<interface>>
            +kind: string
            
        }
class BlackMagic {
            <<interface>>
            
            +paintItBlack() boolean
        }
class MagicWeapon~MT~ {
            <<interface>>
            +magic: MT
            +tryMagicHit() boolean
        }
class BlackMagicWeapon {
            <<interface>>
            
            
        }
class Attribute~T~ {
            <<interface>>
            +id: string
+value: T
+description?: string
            
        }
class Mountable~T~ {
            <<interface>>
            
            +mount() void
+unmount() void
        }
class Gender {
        <<enumeration>>
        Male
Female
Else
      }
class MagicDurability {
            <<type>>
            +fire: number
+water: number
            
        }
class Durable {
            <<type>>
            +durability: number
+magicDurability: MagicDurability
            +refresh() void
        }
Magic<|..BlackMagic
Weapon<|..MagicWeapon~MT~
MagicWeapon~MT~<|..BlackMagicWeapon
Durable  --  MagicDurability
class BaseWeapon{
            #damage: number
+durability: number
+magicDurability: MagicDurability
+attributes: Attribute~any~[]
            +refresh() void
        }
class Katana{
            +name: string
            +tryHit() boolean
+doIt() void
        }
class MagicKatana~MT~{
            +magic: MT
            +tryMagicHit() boolean
        }
class BlackMagicKatana{
            
            +tryBlackMagicHit() boolean
        }
class AttributeWithDefault~T~ {
            <<interface>>
            +default: T
            
        }
EquipmentPart~T~<|--BaseWeapon
Durable<|..BaseWeapon
BaseWeapon<|--Katana
Weapon<|..Katana
Named<|..Katana
Katana<|--MagicKatana~MT~
MagicWeapon~MT~<|..MagicKatana~MT~
MagicKatana~MT~<|--BlackMagicKatana
MagicWeapon~MT~<|..BlackMagicKatana
Attribute~T~<|..AttributeWithDefault~T~
class Ninja{
            +gender: Gender
+IdCnt: number$
-_weapon: Weapon
#secondaryWeapon?: Weapon
-blockade?: Blockade
+id: number
            +fight() boolean
        }
class Blockade {
            <<interface>>
            +magic: number
+physical: number
            
        }
Ninja  --  Gender
Ninja  --  Weapon
Ninja  --  Weapon
class Viking~WT~{
            +age: (10 | 20)[]
+gender: Gender
+weapon: WT
+secondaryWeapon?: WT
+bag: EquipmentPart~any~[]
            +fight() boolean
        }
class UberViking~WT~{
            +belt?: EquipmentPart~any~
            
        }
class VikingWithKatana{
            
            
        }
class MagicViking{
            +secondaryWeapon?: MagicKatana~BlackMagic~
            
        }
Viking~WT~<|--UberViking~WT~
Viking~WT~<|--VikingWithKatana
Viking~WT~<|--MagicViking
Viking~WT~  --  Gender
```

### Embedding in your docs

The mermaid DSL is markdown-ready: wrap it in a ` ```mermaid ` fence and GitHub (and other
mermaid-aware viewers) render it inline. To write a standalone markdown file — or to refresh
a diagram inside an existing document such as a README — compose the public API:

```js
const { createParseEngine, parseProject, getMermaidDSL, TsUML2Settings } = require('tsuml2');
const fs = require('fs');

const settings = new TsUML2Settings();
settings.glob = './src/**/*.ts';

const engine = createParseEngine(settings); // pay startup once
try {
  const dsl = getMermaidDSL(parseProject(settings, engine), settings);
  const block = '```mermaid\n' + dsl + '\n```';

  // a standalone markdown file
  fs.writeFileSync('./docs/architecture.md', '# Architecture\n\n' + block + '\n');

  // or refresh a marked block in an existing README:
  // surround the old diagram with <!-- tsuml2:start --> and <!-- tsuml2:end -->
  const readme = fs.readFileSync('./README.md', 'utf8');
  fs.writeFileSync('./README.md', readme.replace(
    /<!-- tsuml2:start -->[\s\S]*?<!-- tsuml2:end -->/,
    '<!-- tsuml2:start -->\n' + block + '\n<!-- tsuml2:end -->'
  ));
} finally {
  engine.dispose();
}
```

## Usage in Node Applications:


```js
 const {createDiagram, TsUML2Settings} = require('tsuml2')

 const settings = new TsUML2Settings();
 settings.glob = `./src/app/**/!(*.d|*.spec).ts`;
 settings.outFile = 'd:/apps/src/demo.svg'
 createDiagram(settings); 
```



## Agent usage

TsUML2 is built to be called by AI coding agents as an orientation tool — a **map,
not the territory**: it emits the static type structure of a project so an agent
knows *where to read*, then drills into the named source files.

```sh
# neighborhood of a type, as a declaration sketch on stdout (diagnostics go to stderr)
tsuml2 --glob 'src/**/*.ts' --focus OrderService --depth 1 --outDts -
```

- **stdout = result, stderr = diagnostics.** `-` writes any output to stdout
  (`--outDts -`, `--outJson -`, `--outMermaidDsl -`, `-o -`); only one `-` at a time.
- `--focus <name> --depth <n>` scopes to a relationship neighborhood (the hairball
  cure). `--kinds` and `--exclude` filter further.
- `--outDts` emits a **declaration sketch** — TypeScript syntax stripped of bodies,
  with `file:line` comments — the most token-efficient way to orient. `--outJson`
  emits a stable, queryable [declaration model](docs/adr/0002-agent-facing-artifacts.md)
  (`schemaVersion: 1`) for programmatic consumers.

A ready-to-use agent skill ships in [`skills/tsuml2/SKILL.md`](skills/tsuml2/SKILL.md)
(workflow, schema, and when *not* to use the tool).

For the measured token savings of orienting with a scoped map versus reading raw
source, see [docs/token-efficiency.md](docs/token-efficiency.md).

## Performance

TsUML2 runs on the TypeScript 7.1 native compiler (see [ADR-0001](docs/adr/0001-native-ts7-engine.md)). On the bundled demo corpus, measured against the previous ts-morph-based engine:

- **One-shot builds (CLI): ~4x faster** (790 ms → 195 ms), cold start ~13x faster
- **Repeated builds with a reused engine: ~30x faster** (790 ms → 25 ms)
- **Repeated DSL-only builds: ~200x faster** (770 ms → ~4 ms) — skip SVG rendering entirely

For repeated parses in Node applications, keep one compiler session alive:

```js
const { createParseEngine, parseProject, getNomnomlDSL } = require('tsuml2');

const engine = createParseEngine(settings); // pay startup once
try {
  const declarations = parseProject(settings, engine);
  const dsl = getNomnomlDSL(declarations, settings); // no SVG render
} finally {
  engine.dispose();
}
```

Full tables, methodology and a reproducible benchmark: [docs/performance.md](docs/performance.md).

## Examples
### Demo Diagram

```sh
tsuml2 --glob "./src/demo/**/*.ts" -o "./assets/uml_diagram.svg"
```

The diagram generated for the code under the [demo folder](https://github.com/demike/TsUML2/tree/master/src/demo) looks as follows:

![uml diagram example](/assets/uml_diagram.svg)

### A complex command line parameter example:
```
./tsuml2 --glob=./src/demo/**/*.ts --nomnoml "#arrowSize: 1.5" "#.interface: fill=#8f8 dashed" --modifiers false --propertyTypes false
```

![alternative diagram style](/assets/alt_uml_diagram.svg)

### With type links enabled: [live example](https://raw.githubusercontent.com/demike/TsUML2/master/assets/uml_diagram.svg)

![type links](/assets/type_links.gif)


### With member associations enabled:
Associations between class / interfaces / types and their members
are represented by lines without arrows.
The associations also include multiplicity ("0..*").

Use the `-m` parameter to enable output of member associations.
 
```sh
tsuml2 --glob "./src/demo/**/*.ts" -m -o "./assets/uml_diagram.svg"
```

![member associations](/assets/member_associations.png)