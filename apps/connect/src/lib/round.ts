/** A circle `size` points across. Its corner follows its size, so it is not one of the theme's corners. */
export function round(size: number) {
  return { borderRadius: size / 2, height: size, width: size } as const;
}
