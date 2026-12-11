import { motion } from '@citius/ui';

import { parseCalendarDay } from '@/lib/calendar-day';
import { WEBSITE_URL } from '@/lib/env';

/**
 * Widths the website's image optimizer serves (Next.js image and device sizes). The preview is
 * the smallest that still blurs well; the photo is the first width at or above the cover's real
 * pixel width, so it is never upscaled on the phone.
 */
export const PREVIEW_WIDTH = 96;
const PHOTO_WIDTHS = [640, 750, 828, 1080, 1200, 1920] as const;

export function photoWidth(pixels: number) {
  return PHOTO_WIDTHS.find((width) => width >= pixels) ?? 1920;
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
