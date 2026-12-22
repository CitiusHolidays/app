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
 * font's own box in the line, but iOS sets a line shorter than that box from its descent up. Two
 * texts of different sizes laid out bottom to bottom share a baseline when the smaller is raised by
 * the difference.
 */
export function baselineDrop(face: MeasuredFace, fontSize: number, lineHeight: number, os: string = Platform.OS) {
  const { ascent, descent } = heightsOf(face);
  const spare = lineHeight - (ascent + descent) * fontSize;
  return descent * fontSize + (os === "ios" && spare < 0 ? 0 : spare / 2);
}

/** How far below the top of a title's line its capitals start. */
export function capTop(fontSize: number, lineHeight: number, os: string = Platform.OS) {
  return lineHeight - baselineDrop("display", fontSize, lineHeight, os) - heightsOf("display").cap * fontSize;
}

/**
 * How much room a title needs beyond its line box on iOS, where the text view cuts off whatever
 * draws outside it: above, for tall letters ("Bali" lost the tops of its B and l at 46 on 50), and
 * below, for the marks under a Hindi syllable. Scaled with the text, up to the role's cap. Android
 * draws a title outside its box, so it needs none.
 */
export function displayRoom(fontSize: number, lineHeight: number, scale: number) {
  const { ascent, descent, inkBottom = descent, inkTop = ascent } = heightsOf("display");
  const drop = baselineDrop("display", fontSize, lineHeight, "ios");
  const room = (over: number) => Math.max(0, Math.ceil(over * scale));
  return { bottom: room(inkBottom * fontSize - drop), top: room(drop + inkTop * fontSize - lineHeight) };
}
