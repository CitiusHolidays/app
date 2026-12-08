/**
 * Writes the Android dialog colours from `src/tokens.ts` to `plugin/dialog-colors.json`, which the
 * config plugin reads at prebuild. Run `bun run dialog-colors` in `packages/ui` after changing a
 * token; `src/android-dialog.test.ts` fails until you do.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { androidDialogColors } from "../src/android-dialog";

const file = join(import.meta.dirname, "dialog-colors.json");
writeFileSync(file, `${JSON.stringify(androidDialogColors(), null, 2)}\n`);
console.log(`Wrote ${file}`);
