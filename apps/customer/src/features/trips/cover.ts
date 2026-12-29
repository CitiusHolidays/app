import type { DestinationPhoto } from '@citius/backend/customer';
import { motion } from '@citius/ui';

import { parseCalendarDay } from '@/lib/calendar-day';
import { WEBSITE_URL } from '@/lib/env';

/**
 * Widths the website's image optimizer serves (Next.js image and device sizes). The preview is
 * the smallest that still blurs well; the photo is the first width at or above the cover's real
 * pixel width, so it is never upscaled on the phone.
 */
export const PREVIEW_WIDTH = 96;
const PHOTO_WIDTHS = [640, 750, 828, 1080, 1200, 1920, 3840] as const;

export function photoWidth(pixels: number) {
  return PHOTO_WIDTHS.find((width) => width >= pixels) ?? 3840;
}

export interface Size {
  height: number;
  width: number;
}

/** The photo's own size, or null when it is not known. */
function photoSize({ height, width }: DestinationPhoto): Size | null {
  return height && width && height > 0 && width > 0 ? { height, width } : null;
}

/**
 * The part of a photo that fills `frame`, in shares of the photo from its top left: the focus in
 * its middle, stopped at the photo's edges. It is the rule the CRM draws while staff place the
 * point, so the phone shows what they saw. No focus is the photo's centre.
 */
export function photoPart(photo: Size, focus: { x: number; y: number } | null | undefined, frame: Size) {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height);
  const along = (point: number, side: number, whole: number) => {
    const share = Math.min(1, side / (whole * scale));
    return { share, start: Math.min(Math.max(point - share / 2, 0), 1 - share) };
  };
  const across = along(focus?.x ?? 0.5, frame.width, photo.width);
  const down = along(focus?.y ?? 0.5, frame.height, photo.height);
  return { height: down.share, width: across.share, x: across.start, y: down.start };
}

/**
 * Where the photo sits in a frame it covers, as expo-image takes it. Its percentages are shares of
 * the room left over, not points in the photo, so the focus itself is never passed on.
 */
export function photoPosition(photo: DestinationPhoto, frame: Size | null): { left: `${number}%`; top: `${number}%` } {
  const size = photoSize(photo);
  if (!size || !photo.focus || !frame || frame.width <= 0 || frame.height <= 0) return { left: '50%', top: '50%' };
  const part = photoPart(size, photo.focus, frame);
  const room = (start: number, share: number) => (1 - share < 0.0001 ? 50 : Math.round((start / (1 - share)) * 10_000) / 100);
  return { left: `${room(part.x, part.width)}%`, top: `${room(part.y, part.height)}%` };
}

/**
 * The width to ask for so the photo is sharp in `frame` (points, at `ratio` pixels each). A wide
 * photo in a tall frame shows only a strip of itself, so it needs far more than the frame's width;
 * never more than the photo has. A photo of unknown size asks for the frame's width.
 */
export function coverWidth(photo: DestinationPhoto, frame: Size, ratio: number) {
  const size = photoSize(photo);
  if (!size) return photoWidth(Math.ceil(frame.width * ratio));
  const scale = Math.max(frame.width / size.width, frame.height / size.height);
  return photoWidth(Math.min(size.width, Math.ceil(size.width * scale * ratio)));
}

/** From this far down, what must stay in view would stand behind the header's words. */
const LOW_FOCUS = 0.55;
/** How tall such a photo is drawn, as a share of the header (612 points of 778). */
const LOW_PHOTO = 612 / 778;
/** Where its focus stands: this far above the header's foot, clear of the words (279) and what lies around it (77). */
const ABOVE_WORDS = 356;
/** A header shorter than any trip's (About's): too short for a photo and water under it, so the photo fills it. */
const SHORT_HEADER = 440;
/** How much of what lies between the focus and the photo's foot is plain water, the nearest to the foot. */
const PLAIN_WATER = 1 / 3;

/**
 * The frame the trip's header gives its photo, and how far down the header that starts (`top`).
 * It is the whole header, but for a photo whose focus is low (a boat on a lake): that one is drawn
 * shorter and moved up until the focus is clear of the words, and its own water carries on under
 * it (`waterStrip`). Everything that draws or fetches the header's photo takes its frame from here; the crop
 * inside the frame is `photoPart` as ever.
 */
export function headerFrame(photo: DestinationPhoto | null, header: Size): Size & { top: number } {
  const size = photo ? photoSize(photo) : null;
  const focus = photo?.focus;
  if (!size || !focus || focus.y <= LOW_FOCUS || header.height < SHORT_HEADER) return { height: header.height, top: 0, width: header.width };
  const frame = { height: Math.round(header.height * LOW_PHOTO), width: header.width };
  const part = photoPart(size, focus, frame);
  const down = ((focus.y - part.y) / part.height) * frame.height;
  return { ...frame, top: Math.min(0, Math.round(header.height - ABOVE_WORDS - down)) };
}

/**
 * How tall the strip at the foot of a low photo is that may be turned over to carry its water on,
 * in points of `frame`. What must stay in view, and what lies around it, stands above the strip,
 * so nothing the photo shows is ever shown again upside down. Under the strip there is only the
 * water's colour, however much room is left.
 */
export function waterStrip(photo: DestinationPhoto, frame: Size) {
  const size = photoSize(photo);
  if (!size || !photo.focus) return 0;
  const part = photoPart(size, photo.focus, frame);
  const under = 1 - (photo.focus.y - part.y) / part.height;
  return Math.max(0, Math.floor(under * PLAIN_WATER * frame.height));
}

type Rgb = readonly [number, number, number];

const BASE83 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';

/** A photo's average colour, which its BlurHash carries whole in four characters. Null for one that cannot be read. */
export function averageColour(blurhash: string): Rgb | null {
  const digits = [...blurhash.slice(2, 6)].map((character) => BASE83.indexOf(character));
  if (digits.length < 4 || digits.includes(-1)) return null;
  const value = digits.reduce((sum, digit) => sum * 83 + digit, 0);
  return value > 0xff_ff_ff ? null : [value >> 16, (value >> 8) & 255, value & 255];
}

const mix = (from: Rgb, to: Rgb, share: number): Rgb => [0, 1, 2].map((at) => from[at]! + (to[at]! - from[at]!) * share) as unknown as Rgb;
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;
const hexOf = (colour: Rgb) => `#${colour.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

/** The lightest a photo's own colour may be before it goes into the water, as light (0 to 1). */
const DARKEST_LIGHT = 0.055;
/** How much of the photo's own colour the water takes. */
const OWN_COLOUR = 0.2;
/** How far from navy to a blue between the lake and the night's glow the water is, for a photo that is not blue: behind the first words, and at the foot. */
const DEEP_WATER = 0.64;
const DEEP_FOOT = 0.3;
/** A photo this much bluer than it is red is all water and sky, and sinks into Citius's lake as it is. */
const ALL_BLUE = 70;

/** The photo's colour, darkened to a fixed limit in linear light so its hue holds. */
function darkened(colour: Rgb): Rgb {
  const linear = colour.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
  const down = light > DARKEST_LIGHT ? DARKEST_LIGHT / light : 1;
  return linear.map((value) => {
    const scaled = value * down;
    return 255 * (scaled <= 0.0031308 ? scaled * 12.92 : 1.055 * scaled ** (1 / 2.4) - 0.055);
  }) as unknown as Rgb;
}

/**
 * The two colours a trip's header sinks into: `lake` behind the first words, `foot` under the
 * last. A blue photo runs down into the lake; any other goes to a deep navy blue, the same by day and by night, with a little of its own
 * colour, so the shade belongs to the picture. With no photo they are the drawn sky's night.
 */
export function waterColours(roles: { foot: string; lake: string; navy: string; navyGlow: string }, photo: DestinationPhoto | null) {
  const [foot, glow, lake, navy] = [rgbOf(roles.foot), rgbOf(roles.navyGlow), rgbOf(roles.lake), rgbOf(roles.navy)];
  if (!photo) {
    return { foot: hexOf(mix(navy, glow, 0.35)), lake: hexOf(mix(navy, glow, 0.5)) };
  }
  const own = averageColour(photo.placeholder);
  if (!own) return { foot: roles.foot, lake: roles.lake };
  const blue = Math.min(1, Math.max(0, (own[2] - own[0]) / ALL_BLUE));
  const deep = mix(lake, glow, 0.5);
  return {
    foot: hexOf(mix(mix(navy, deep, DEEP_FOOT), foot, blue)),
    lake: hexOf(mix(mix(mix(navy, deep, DEEP_WATER), lake, blue), darkened(own), OWN_COLOUR)),
  };
}

/** A destination photo through the website optimizer, at the site's own quality (85). */
export function coverUri(path: string, width: number) {
  return `${WEBSITE_URL}/_next/image?url=${encodeURIComponent(path)}&w=${width}&q=85`;
}

export function originalCoverUri(path: string) {
  return `${WEBSITE_URL}${path}`;
}

/**
 * Whether a load failed on its way to the phone (it timed out or the connection dropped) rather
 * than being refused: on a slow link (EDGE) the photo is fine and the connection is the problem.
 * Android (Glide/OkHttp) and iOS (SDWebImage/NSURLSession) word these differently.
 */
export function slowLinkFailure(error: string | undefined) {
  return Boolean(error) && /time[d ]?\s?out|timeout|connection (was )?(reset|lost|abort)|network connection was lost|unexpected end of stream|NSURLErrorDomain.*-100[15]/i.test(error ?? '');
}

/** How long to wait before asking again for a photo whose load timed out: 2, 4, 8, 16, then every 30 s. */
export function slowLinkRetryMs(retries: number) {
  return Math.min(30_000, 2_000 * 2 ** retries);
}

/** Nights between two calendar days, or null. */
export function tripNights(start: string | null, end: string | null) {
  const day = (value: string | null) => {
    const parsed = parseCalendarDay(value);
    return parsed ? Date.UTC(parsed.year, parsed.month, parsed.day) : null;
  };
  const from = day(start);
  const to = day(end);
  if (from === null || to === null || to <= from) return null;
  return Math.round((to - from) / 86_400_000);
}

/**
 * How each layer fades over the one under it (I19, E10): a cross-dissolve, eased out. The preview
 * over the BlurHash takes 150 ms and the sharp photo over the preview 350. Under reduced motion
 * the sharp photo takes 150 too, never 0: the dissolve is opacity, which reduced motion keeps, and
 * a blur turning sharp in one frame is a flash. Off (0) only for a copy of a photo already on
 * screen (`fade` off), which has nothing to arrive.
 */
export function coverTransitions(fade: boolean, reduced: boolean) {
  const dissolve = (ms: number) => ({ duration: fade ? ms : 0, effect: 'cross-dissolve' as const, timing: 'ease-out' as const });
  return { preview: dissolve(motion.imagePreview), sharp: dissolve(reduced ? motion.imagePreview : motion.imageReveal) };
}

export type CoverTransitions = ReturnType<typeof coverTransitions>;
