import { readFileSync } from "node:fs";
import { join } from "node:path";

import { type AppName, embeddedFaces, type Face, faces, families } from "../src/typefaces";
import { withLineHeights } from "./font-file";

const ROOT = join(__dirname, "../../..");
const HALANT_SOURCE = "node_modules/@expo-google-fonts/halant/400Regular/Halant_400Regular.ttf";

/** The expo-font plugin's options for a list of faces, as an app's app.json holds them. */
export function fontPluginOptions(embedded: readonly Face[]) {
  const path = (face: Face) => `../../${face.file}`;
  const familyNames = [...new Set(embedded.map((face) => face.family))];
  return {
    ios: { fonts: embedded.map(path) },
    android: {
      fonts: familyNames.map((fontFamily) => ({
        fontFamily,
        fontDefinitions: embedded.filter((face) => face.family === fontFamily).map((face) => ({ path: path(face), weight: Number(face.weight) })),
      })),
    },
  };
}

/** `appJson` with its expo-font entry set to `embedded`, everything else as it was. */
export function withFontList(appJson: string, embedded: readonly Face[]) {
  const config = JSON.parse(appJson) as { expo: { plugins: unknown[] } };
  const at = config.expo.plugins.findIndex((entry) => Array.isArray(entry) && entry[0] === "expo-font");
  if (at < 0) throw new Error("app.json has no expo-font entry");
  config.expo.plugins[at] = ["expo-font", fontPluginOptions(embedded)];
  return `${JSON.stringify(config, null, 2)}\n`;
}

/** `fonts.web.ts`: the same faces for the web preview, which has no build step for fonts. */
export function webFonts(embedded: readonly Face[]) {
  const source = (face: Face) => (face.file.startsWith("node_modules/") ? face.file.slice("node_modules/".length) : face.file.replace("packages/ui/", "../"));
  return `import { useFonts } from "expo-font";

/**
 * Written by \`bun run type\` from \`typefaces.ts\`: change it there. The web preview has no build
 * step for fonts, so it loads the embedded files at runtime, each under its PostScript name (the
 * name \`faceStyle\` uses off Android). A font error falls back to system type. Native builds never
 * load this file, so the fonts are not bundled twice; each file is required on its own, as the
 * packages' indexes would pull in every weight.
 */
const WEB_FACES = {
${embedded.map((face) => `  "${face.postScriptName}": require("${source(face)}"),`).join("\n")}
};

export function useAppFonts() {
  const [loaded, error] = useFonts(WEB_FACES);
  return loaded || Boolean(error);
}
`;
}

/** Every file made from `typefaces.ts`, by its path from the repo's root. */
export function typeFiles(): { contents: Buffer; path: string }[] {
  const appFile = (app: AppName) => {
    const path = `apps/${app}/app.json`;
    return { contents: Buffer.from(withFontList(readFileSync(join(ROOT, path), "utf8"), embeddedFaces(app))), path };
  };
  return [
    appFile("connect"),
    appFile("customer"),
    // One file for both apps: the customer app's faces hold Connect's.
    { contents: Buffer.from(webFonts(embeddedFaces("customer"))), path: "packages/ui/src/fonts.web.ts" },
    { contents: withLineHeights(readFileSync(join(ROOT, HALANT_SOURCE)), families.halant.heights), path: faces.halantRegular.file },
  ];
}
