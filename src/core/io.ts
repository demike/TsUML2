//@ts-ignore
import * as nomnoml from "nomnoml";

/**
 * render an svg from nomnoml DSL
 * @param nomnomlDSL 
 * @returns a string representing the svg
 */
export function renderNomnomlSVG(nomnomlDSL: string) {
    return nomnoml.renderSvg(nomnomlDSL);
};

type MermaidApi = (typeof import("@mermaid-js/mermaid-base"))["default"];

let mermaidApi: Promise<MermaidApi> | undefined;

/**
 * Lazy-load mermaid v13 (ESM) with only the class diagram plugin registered.
 * Dynamic import keeps the nomnoml path free of any mermaid load cost, and
 * works from CommonJS on every supported Node version.
 */
function loadMermaid(): Promise<MermaidApi> {
    if (!mermaidApi) {
        mermaidApi = (async () => {
            const { default: mermaid } = await import("@mermaid-js/mermaid-base");
            const { default: classDiagram } = await import("@mermaid-js/diagram-class");
            mermaid.registerPlugins([classDiagram]);
            // font-table measurement: byte-identical SVG across environments
            mermaid.initialize({ deterministic: true });
            return mermaid;
        })();
    }
    return mermaidApi;
}

/**
 * render an svg from mermaid DSL (headless, no DOM required)
 * @param mermaidDSL
 * @returns a string representing the svg
 */
export async function renderMermaidSVG(mermaidDSL: string): Promise<string> {
    const mermaid = await loadMermaid();
    const { svg } = await mermaid.render("tsuml2", mermaidDSL);
    return svg;
};
