/** WCAG 2 contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string) {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  };
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** An rgba() colour laid over an opaque #rrggbb one, as #rrggbb. */
export function over(top: string, base: string) {
  const match = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(top);
  if (!match) return top;
  const [r, g, b, a] = match.slice(1).map(Number) as [number, number, number, number];
  const n = Number.parseInt(base.slice(1), 16);
  const mix = (front: number, back: number) => Math.round(front * a + back * (1 - a));
  const hex = [mix(r, (n >> 16) & 255), mix(g, (n >> 8) & 255), mix(b, n & 255)].map((c) => c.toString(16).padStart(2, '0'));
  return `#${hex.join('')}`;
}
