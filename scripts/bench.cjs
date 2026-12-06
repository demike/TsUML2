// Benchmark diagram building against the built dist.
// Usage: npm run build && node scripts/bench.cjs <label> [glob] [per-call|reuse]
// Output: JSON with per-stage medians (10 runs after warmup), cold first call, sanity counts.
// See docs/performance.md for methodology and reference numbers.
const path = require("path");
const { performance } = require("perf_hooks");
const root = path.resolve(__dirname, "..");
const lib = require(path.join(root, "dist/lib/index.js"));
const { TsUML2Settings } = require(path.join(root, "dist/core/tsuml2-settings.js"));

const N = 10;
const variants = [
  { name: "default", overrides: {} },
  { name: "associations", overrides: { memberAssociations: true } },
];

function settingsFor(glob, overrides) {
  const s = new TsUML2Settings();
  s.tsconfig = path.join(root, "tsconfig.json");
  s.glob = glob;
  Object.assign(s, overrides);
  return s;
}

function once(settings, engine) {
  const t0 = performance.now();
  const decls = lib.parseProject(settings, engine);
  const t1 = performance.now();
  const nomnoml = lib.getNomnomlDSL(decls, settings);
  const t2 = performance.now();
  const mermaid = lib.getMermaidDSL(decls, settings);
  const t3 = performance.now();
  const svg = lib.renderNomnomlSVG(nomnoml);
  const t4 = performance.now();
  const count = (k) => decls.reduce((n, d) => n + d[k].length, 0);
  return {
    parse: t1 - t0, nomnomlDsl: t2 - t1, mermaidDsl: t3 - t2, svgRender: t4 - t3, total: t4 - t0,
    sanity: {
      files: decls.length, classes: count("classes"), interfaces: count("interfaces"),
      types: count("types"), enums: count("enums"),
      nomnomlBytes: nomnoml.length, mermaidBytes: mermaid.length, svgBytes: svg.length,
    },
  };
}

function stats(runs, key) {
  const vals = runs.map((r) => r[key]).sort((a, b) => a - b);
  const med = vals[Math.floor(vals.length / 2)];
  return { median: +med.toFixed(1), min: +vals[0].toFixed(1), max: +vals[vals.length - 1].toFixed(1) };
}

const glob = process.argv[3] || "./src/demo/**/*.ts";
const reuse = process.argv[4] === "reuse";
if (reuse && typeof lib.createParseEngine !== "function") {
  console.error("reuse mode requires a build with createParseEngine (>= #185)");
  process.exit(1);
}
const out = { engine: process.argv[2] || "unknown", node: process.version, glob, mode: reuse ? "reuse" : "per-call", variants: {} };
for (const v of variants) {
  const settings = settingsFor(glob, v.overrides);
  const shared = reuse ? lib.createParseEngine(settings) : undefined;
  const cold = once(settings, shared); // first call: includes engine/process startup
  const runs = [];
  for (let i = 0; i < N; i++) runs.push(once(settings, shared));
  if (shared) shared.dispose();
  out.variants[v.name] = {
    coldTotal: +cold.total.toFixed(1),
    coldParse: +cold.parse.toFixed(1),
    stages: Object.fromEntries(["parse", "nomnomlDsl", "mermaidDsl", "svgRender", "total"].map((k) => [k, stats(runs, k)])),
    sanity: runs[0].sanity,
  };
}
console.log(JSON.stringify(out, null, 2));