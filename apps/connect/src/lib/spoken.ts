/**
 * Parts of a screen-reader label read as sentences: each ends with a full stop unless it already
 * ends a sentence, so a title that ends in "." is not read with "..". Empty parts are left out.
 */
export function sentences(...parts: (string | null | undefined)[]) {
  return parts
    .map((part) => part?.trim() ?? '')
    .filter(Boolean)
    .map((part) => (/[.!?…]$/.test(part) ? part : `${part}.`))
    .join(' ');
}
