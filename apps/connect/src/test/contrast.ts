/** WCAG contrast of two opaque colours, each [red, green, blue]. */
export function contrast(a: number[], b: number[]) {
  const light = (rgb: number[]) => {
    const [r, g, b] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  };
  return Math.max(light(a), light(b)) / Math.min(light(a), light(b));
}

/** `colour` (#rrggbb or rgba()) drawn at `opacity` over an opaque ground. */
export function laidOver(colour: string, opacity: number, ground: number[]) {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(colour);
  const [r, g, b, a] = hex ? [...hex.slice(1).map((pair) => Number.parseInt(pair, 16)), 1] : (colour.match(/[\d.]+/g) ?? []).map(Number);
  if (a === undefined) throw new Error(`Not a colour this test reads: ${colour}`);
  return [r!, g!, b!].map((value, index) => Math.round(value * a * opacity + ground[index]! * (1 - a * opacity)));
}

export const hex = (rgb: number[]) => `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
