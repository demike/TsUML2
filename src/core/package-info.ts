import * as fs from "fs";
import * as path from "path";
import { TsUML2Settings } from "./tsuml2-settings";
import { logger } from "./diagnostics";

/**
 * Reads the package.json near the tsconfig (cwd when no tsconfig is set),
 * walking up parent directories, and returns `name@version` for the diagram
 * title. Returns undefined (with a warning) when no package.json is found or
 * it has no name; a missing version yields the name alone.
 */
export function resolvePackageTitle(settings: TsUML2Settings): string | undefined {
    const startDir = settings.tsconfig
        ? path.dirname(path.resolve(settings.tsconfig))
        : process.cwd();

    let dir = startDir;
    for (;;) {
        const pkgPath = path.join(dir, "package.json");
        if (fs.existsSync(pkgPath)) {
            try {
                const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
                const name = typeof pkg.name === "string" && pkg.name ? pkg.name : undefined;
                if (!name) {
                    logger().warn("package.json has no name; skipping diagram title", { file: pkgPath });
                    return undefined;
                }
                const version = typeof pkg.version === "string" && pkg.version ? pkg.version : undefined;
                return version ? `${name}@${version}` : name;
            } catch (err) {
                logger().warn("could not read package.json for diagram title", { file: pkgPath, err });
                return undefined;
            }
        }
        const parent = path.dirname(dir);
        if (parent === dir) {
            break;
        }
        dir = parent;
    }

    logger().warn("no package.json found for diagram title", { startDir });
    return undefined;
}
