/** A colour with no alpha, for a gradient's clear end (a plain `transparent` greys the fade on Android). */
export function clearOf(colour: string) {
  return /^#[0-9a-f]{6}$/i.test(colour) ? `${colour}00` : 'transparent';
}
