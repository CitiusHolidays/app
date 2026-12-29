/**
 * Lays trees of views out with Yoga, React Native's own layout engine, and prints where each one
 * lands. Yoga comes with React Doctor, from the repo's own dev tools. Run by `run-layout.ts` as a process of its own, since Yoga is an ES module and Jest is not.
 *
 * In (the file named): { fonts: { [family]: file }, trees: [{ width, fontScale, root }] }.
 * A node is { id, style, children } or, for text, { id, style, text, maxScale, lines }.
 * Out: one { [id]: [x, y, width, height] } per tree, in points from the tree's top left.
 */
import { readFileSync } from 'node:fs';
import Yoga, { Align, Direction, Display, Edge, Errata, FlexDirection, Gutter, Justify, MeasureMode, Overflow, PositionType, Wrap } from 'yoga-layout';

/** The advance of a character in ems, and how far the letters reach above and below the baseline, from the font file's own tables. */
function readFont(file) {
  const data = readFileSync(file);
  const tables = Object.fromEntries(Array.from({ length: data.readUInt16BE(4) }, (_, i) => [data.toString('latin1', 12 + i * 16, 16 + i * 16), data.readUInt32BE(20 + i * 16)]));
  const unitsPerEm = data.readUInt16BE(tables.head + 18);
  const metrics = data.readUInt16BE(tables.hhea + 34);
  const heights = { ascent: data.readInt16BE(tables.hhea + 4) / unitsPerEm, descent: -data.readInt16BE(tables.hhea + 6) / unitsPerEm };
  const { cmap } = tables;
  const formats = Array.from({ length: data.readUInt16BE(cmap + 2) }, (_, i) => cmap + data.readUInt32BE(cmap + 8 + i * 8));
  const map = formats.find((at) => data.readUInt16BE(at) === 4);
  if (map === undefined) throw new Error(`No character map this reads in ${file}`);
  const segments = data.readUInt16BE(map + 6);
  const advance = (char) => {
    const code = char.codePointAt(0);
    for (let at = map + 14; at < map + 14 + segments; at += 2) {
      if (code > data.readUInt16BE(at)) continue;
      const start = data.readUInt16BE(at + segments + 2);
      if (code < start) break;
      const offsetAt = at + segments * 3 + 2;
      const offset = data.readUInt16BE(offsetAt);
      const delta = data.readUInt16BE(at + segments * 2 + 2);
      const found = offset ? data.readUInt16BE(offsetAt + offset + (code - start) * 2) : code;
      const glyph = found && offset === 0 ? (found + delta) & 0xffff : found && (found + delta) & 0xffff;
      return data.readUInt16BE(tables.hmtx + Math.min(glyph, metrics - 1) * 4) / unitsPerEm;
    }
    throw new Error(`No "${char}" in ${file}`);
  };
  return Object.assign(advance, { heights });
}

const { fonts, trees } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const advances = Object.fromEntries(Object.entries(fonts).map(([family, file]) => [family, readFont(file)]));

function measureText({ lines: most, maxScale, style, text }, fontScale) {
  const scale = maxScale ? Math.min(fontScale, maxScale) : fontScale;
  const advance = advances[style.fontFamily];
  if (!advance) throw new Error(`No font file for ${style.fontFamily}`);
  const width = (words) => [...words].reduce((sum, char) => sum + advance(char) * style.fontSize * scale + (style.letterSpacing ?? 0) * scale, 0);
  return (room, mode) => {
    const limit = mode === MeasureMode.Undefined ? Infinity : room;
    const rows = [''];
    for (const word of text.split(' ')) {
      const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word;
      if (most === 1 || !rows.at(-1) || width(longer) <= limit) rows[rows.length - 1] = longer;
      else rows.push(word);
    }
    // Words that wrap take all the room they were given, as React Native reports them, not their longest line.
    return { height: Math.min(most || Infinity, rows.length) * style.lineHeight * scale, width: mode === MeasureMode.Exactly || rows.length > 1 ? room : Math.min(limit, width(rows[0])) };
  };
}

/**
 * Where React Native on iOS says a text's first baseline is, below the top of its box: a line shorter
 * than the font's own is set from the descent up, and the text's padding is left out.
 */
function reportedBaseline({ maxScale, style }, fontScale) {
  const { ascent, descent } = advances[style.fontFamily].heights;
  const spare = style.lineHeight - (ascent + descent) * style.fontSize;
  return (style.lineHeight - descent * style.fontSize - Math.max(0, spare / 2)) * (maxScale ? Math.min(fontScale, maxScale) : fontScale);
}

const EDGES = { '': Edge.All, Bottom: Edge.Bottom, Horizontal: Edge.Horizontal, Left: Edge.Left, Right: Edge.Right, Top: Edge.Top, Vertical: Edge.Vertical };
const ALIGN = { auto: Align.Auto, baseline: Align.Baseline, center: Align.Center, 'flex-end': Align.FlexEnd, 'flex-start': Align.FlexStart, stretch: Align.Stretch };
const JUSTIFY = { center: Justify.Center, 'flex-end': Justify.FlexEnd, 'flex-start': Justify.FlexStart, 'space-between': Justify.SpaceBetween };
const SET = {
  alignItems: (node, value) => node.setAlignItems(ALIGN[value]),
  alignSelf: (node, value) => node.setAlignSelf(ALIGN[value]),
  columnGap: (node, value) => node.setGap(Gutter.Column, value),
  display: (node, value) => node.setDisplay({ contents: Display.Contents, flex: Display.Flex, none: Display.None }[value]),
  flex: (node, value) => node.setFlex(value),
  flexBasis: (node, value) => node.setFlexBasis(value),
  flexDirection: (node, value) => node.setFlexDirection({ column: FlexDirection.Column, row: FlexDirection.Row }[value]),
  flexGrow: (node, value) => node.setFlexGrow(value),
  flexShrink: (node, value) => node.setFlexShrink(value),
  flexWrap: (node, value) => node.setFlexWrap({ nowrap: Wrap.NoWrap, wrap: Wrap.Wrap }[value]),
  gap: (node, value) => node.setGap(Gutter.All, value),
  height: (node, value) => node.setHeight(value),
  justifyContent: (node, value) => node.setJustifyContent(JUSTIFY[value]),
  maxHeight: (node, value) => node.setMaxHeight(value),
  maxWidth: (node, value) => node.setMaxWidth(value),
  minHeight: (node, value) => node.setMinHeight(value),
  minWidth: (node, value) => node.setMinWidth(value),
  overflow: (node, value) => node.setOverflow({ hidden: Overflow.Hidden, scroll: Overflow.Scroll, visible: Overflow.Visible }[value]),
  position: (node, value) => node.setPositionType({ absolute: PositionType.Absolute, relative: PositionType.Relative }[value]),
  rowGap: (node, value) => node.setGap(Gutter.Row, value),
  width: (node, value) => node.setWidth(value),
};
for (const [name, edge] of Object.entries(EDGES)) {
  SET[`margin${name}`] = (node, value) => node.setMargin(edge, value);
  SET[`padding${name}`] = (node, value) => node.setPadding(edge, value);
  SET[`border${name}Width`] = (node, value) => node.setBorder(edge, value);
  if (name && !/al$/.test(name)) SET[name.toLowerCase()] = (node, value) => node.setPosition(edge, value);
}
/** Styles that move nothing. Any other style this file does not know is an error, never ignored. */
const PAINT = /^(backgroundColor|backgroundImage|border\w*(Color|Radius|Style)|boxShadow|color|font\w+|letterSpacing|lineHeight|opacity|pointerEvents|textAlign|textTransform|transform|zIndex|tintColor|resizeMode|userSelect|verticalAlign|includeFontPadding|transition\w+)$/;

const config = Yoga.Config.create();
config.setErrata(Errata.All);
config.setUseWebDefaults(false);

function build(spec, fontScale) {
  const node = Yoga.Node.create(config);
  for (const [name, value] of Object.entries(spec.style)) {
    if (value === undefined || value === null || PAINT.test(name)) continue;
    if (!SET[name]) throw new Error(`Not a style this lays out: ${name}`);
    SET[name](node, value);
  }
  const children = (spec.children ?? []).map((child) => build(child, fontScale));
  if (spec.text !== undefined) {
    // Yoga for JavaScript takes no baseline from a measured node, so the words lie in the text's box
    // after a line of no height that stands on their baseline.
    const words = Yoga.Node.create(config);
    words.setMeasureFunc(measureText(spec, fontScale));
    const line = Yoga.Node.create(config);
    const down = reportedBaseline(spec, fontScale) - (spec.style.paddingTop ?? spec.style.paddingVertical ?? spec.style.padding ?? 0);
    line.setHeight(0);
    line.setMargin(Edge.Top, down);
    line.setMargin(Edge.Bottom, -down);
    line.setIsReferenceBaseline(true);
    node.insertChild(line, 0);
    node.insertChild(words, 1);
  }
  children.forEach((child, index) => node.insertChild(child.node, index));
  return { children, id: spec.id, node };
}

const placed = trees.map(({ fontScale, root, width }) => {
  const top = build(root, fontScale);
  top.node.calculateLayout(width, undefined, Direction.LTR);
  const boxes = {};
  const place = ({ children, id, node }, x, y) => {
    const { height: tall, left, top: down, width: wide } = node.getComputedLayout();
    boxes[id] = [x + left, y + down, wide, tall];
    for (const child of children) place(child, x + left, y + down);
  };
  place(top, 0, 0);
  top.node.freeRecursive();
  return boxes;
});
process.stdout.write(JSON.stringify(placed));
