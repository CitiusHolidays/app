/**
 * A trip's name longer than this is set a size down, as Direction A sets "Synthetic Pharma
 * Incentive" on two lines; at the display size the planes' room left it three lines and cut.
 */
const LONG_NAME = 18;
/** Whether a trip's name may take a second line, which reaches above the foot of the photo. */
export const mayWrap = (title: string) => title.length > LONG_NAME;
