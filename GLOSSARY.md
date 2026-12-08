# TsUML2

TsUML2 generates UML class diagrams from TypeScript projects. This glossary fixes the language used when talking about its inputs, outputs, and tests.

## Language

**Demo project**:
The committed sample TypeScript project under `src/demo` (ninjas, vikings, katanas). It is both the README showcase and an end-to-end integration fixture; regression shapes may be added to it deliberately.
_Avoid_: test project, sample app, example project

**Fixture project**:
A throwaway TypeScript project a spec writes into a temporary directory to parse one specific scenario, then deletes. Fixture projects are never committed.
_Avoid_: test project, mock project, temp project

**Scenario**:
The exact reproduction code from a GitHub issue, preserved as a regression test alongside the fix it motivated.
_Avoid_: use case, example, repro snippet

**Declaration model**:
The structured record of a project's parsed types, their members, and the relationships between them; the source from which **DSL** and other outputs are generated.
_Avoid_: IR, intermediate representation, parse result, model JSON

**DSL**:
The intermediate diagram text (Mermaid or nomnoml) generated from the **declaration model**, before any SVG rendering.
_Avoid_: diagram code, output text, markup

**Neighborhood**:
The **declaration model** restricted to types reachable from a focus type within a bounded number of relationship hops; the unit of output an agent uses to orient itself in an unfamiliar codebase.
_Avoid_: subdiagram, focus graph, local view

**Declaration sketch**:
A rendering of a **neighborhood** (or the full **declaration model**) in TypeScript declaration syntax, stripped of implementation bodies, that an agent reads fluently. It is a structural sketch, not a compilable `.d.ts` file.
_Avoid_: d.ts output, declaration file, stripped types

**Type link**:
The hyperlink wrapped around a type label in the rendered SVG, pointing to the source file that defines the type.
_Avoid_: source link, href, class link
