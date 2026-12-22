/**
 * Writes everything made from `src/typefaces.ts`: the font lists in both apps' app.json,
 * `src/fonts.web.ts` and our copy of Halant. Run `bun run type` in `packages/ui` after changing
 * that file; `src/typefaces.test.ts` fails until you do.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { TYPE_SET } from "../src/typefaces";
import { typeFiles } from "./type-files";

for (const { contents, path } of typeFiles()) {
  writeFileSync(join(import.meta.dirname, "../../..", path), contents);
  console.log(`Wrote ${path} (type set ${TYPE_SET})`);
}
