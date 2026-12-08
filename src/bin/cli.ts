import chalk from "chalk";
import { createDiagram } from "../core";
import { TsUML2Settings } from "../core/tsuml2-settings";
import { parseSettingsFromArgs } from "../core/parse-settings";

(async () => {
    try {

        const settings = new TsUML2Settings();
        parseSettingsFromArgs(settings);

        if (settings.glob.length === 0) {
            console.error(chalk.redBright("Missing --glob"));
            process.exitCode = 1;
        } else {
            console.error(chalk.yellow("parsing source files:"));
            // await so rejections reach the catch below (createDiagram is async)
            await createDiagram(settings);
        }

    } catch(e) {
        console.error(chalk.redBright(e),e);
        process.exitCode = 1;
    }
})();