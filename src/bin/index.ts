#! /usr/bin/env node

import { enableCompileCache } from "node:module";

// Enable V8's compile cache before the heavy module graph loads: compiling
// typescript/sync's generated API costs ~120ms cold, ~65ms with a warm cache.
// Available since Node 22.1 (engines floor is 22.12); optional-call for safety.
enableCompileCache?.();

// Load the CLI via require so it happens AFTER the cache is enabled —
// static imports would be hoisted above the call and miss the cache.
require("./cli");