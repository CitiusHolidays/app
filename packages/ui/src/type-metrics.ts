import { Platform } from "react-native";

import { families, type FontHeights, typeSet } from "./typefaces";

/** The faces whose place in a line the layouts need: titles, the big figure, the interface. */
export type MeasuredFace = "display" | "figure" | "sans";

/** A face's heights in the set in use, in ems. */
export function heightsOf(face: MeasuredFace): FontHeights {
  return families[typeSet.latin[face === "sans" ? "regular" : face].from].heights;
}

/**
 * How far above the bottom of its line a line of text sets its baseline. Both phones centre the
 * font's own box in the line, but iOS sets a line shorter than that box from its descent up, too
 * high; `Text` moves a title back down by that much (`displayRoom`), so titles are centred on both. Two
 * texts of different sizes laid out bottom to bottom share a baseline when the smaller is raised by
 * the difference.
 */
export function baselineDrop(face: MeasuredFace, fontSize: number, lineHeight: number, os: string = Platform.OS) {
  const { ascent, descent } = heightsOf(face);
  const spare = lineHeight - (ascent + descent) * fontSize;
  return descent * fontSize + (os === "ios" && face !== "display" && spare < 0 ? 0 : spare / 2);
}

/** How far below the top of a title's line its capitals start. */
export function capTop(fontSize: number, lineHeight: number, os: string = Platform.OS) {
  return lineHeight - baselineDrop("display", fontSize, lineHeight, os) - heightsOf("display").cap * fontSize;
}

/**
 * How much room a title needs beyond its line box on iOS, which cuts off whatever a text draws
 * outside its box: above, for tall letters ("Bali" lost the tops of its B and l at 46 on 50), below,
 * for the marks under a Hindi syllable, and at the sides, for the marks that reach past a word when
 * its line fills the width. `down` is how far iOS leaves a title above the middle of its line.
 * Scaled with the text, up to the role's cap. Android needs neither: it centres every line, and its
 * titles are drawn unclipped (`Text`).
 */
export function displayRoom(fontSize: number, lineHeight: number, scale: number) {
  const { ascent, descent, inkBottom = descent, inkLeft = 0, inkRight = 0, inkTop = ascent } = heightsOf("display");
  // Where iOS itself sets the baseline: from the descent up on a line shorter than the font's box.
  const spare = lineHeight - (ascent + descent) * fontSize;
  const drop = descent * fontSize + Math.max(0, spare / 2);
  const room = (over: number) => Math.max(0, Math.ceil(over * scale));
  return {
    bottom: room(inkBottom * fontSize - drop),
    down: Math.max(0, -spare / 2) * scale,
    left: room(inkLeft * fontSize),
    right: room(inkRight * fontSize),
    top: room(drop + inkTop * fontSize - lineHeight),
  };
}
