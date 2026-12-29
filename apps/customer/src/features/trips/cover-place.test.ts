import { customerDarkTheme, customerTheme } from '@citius/ui';

import { heroHeight } from '@/components/trip/hero-size';
import { placeHeroHeight } from '@/features/destination/place-hero-size';

import { averageColour, coverWidth, headerFrame, photoPart, photoPosition, waterColours, waterStrip } from './cover';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));

/** The trip's header on a 402 x 874 phone, and a wide frame. */
const HEADER = { height: 778, width: 402 };
const WIDE = { height: 196, width: 364 };
const photo = { path: '/a.webp', placeholder: 'UPE;f,-;oLtR?w%Loet7xZofaeoLNLWBR*WB' };
const kashmir = { ...photo, focus: { x: 0.56, y: 0.77 }, height: 1440, width: 2560 };

/** The share of the photo in the middle of the part a percentage position shows. */
function middle(position: { left: string; top: string }, part: { height: number; width: number }) {
  const at = (percent: string, share: number) => (Number.parseFloat(percent) / 100) * (1 - share) + share / 2;
  return { x: at(position.left, part.width), y: at(position.top, part.height) };
}

describe('where a destination photo sits', () => {
  it('puts the focus in the middle of the part shown', () => {
    const part = photoPart(kashmir, kashmir.focus, HEADER);
    expect(part.x + part.width / 2).toBeCloseTo(0.56);
    // It fills the frame's height, so up and down has no room.
    expect(part).toMatchObject({ height: 1, y: 0 });
    expect(middle(photoPosition(kashmir, HEADER), part).x).toBeCloseTo(0.56, 3);
    expect(photoPosition(kashmir, HEADER).top).toBe('50%');
  });

  it('stops at the edge of the photo', () => {
    expect(photoPart(kashmir, { x: 0.02, y: 0.5 }, HEADER).x).toBe(0);
    expect(photoPosition({ ...kashmir, focus: { x: 0.02, y: 0.5 } }, HEADER).left).toBe('0%');
    expect(photoPosition({ ...kashmir, focus: { x: 0.98, y: 0.5 } }, HEADER).left).toBe('100%');
    // A wide frame moves up and down instead.
    const tall = { ...photo, focus: { x: 0.53, y: 0.21 }, height: 1536, width: 1024 };
    const part = photoPart(tall, tall.focus, WIDE);
    expect(part.width).toBe(1);
    expect(middle(photoPosition(tall, WIDE), part).y).toBeCloseTo(Math.max(0.21, part.height / 2), 3);
  });

  it('is the centre when the server sends no focus or no size, or before the frame is known', () => {
    const centre = { left: '50%', top: '50%' };
    expect(photoPosition(photo, HEADER)).toEqual(centre);
    expect(photoPosition({ ...kashmir, focus: undefined }, HEADER)).toEqual(centre);
    expect(photoPosition({ ...kashmir, width: undefined }, HEADER)).toEqual(centre);
    expect(photoPosition(kashmir, null)).toEqual(centre);
  });

  it('asks for a wide photo wide enough to be sharp in a tall frame, never wider than it is', () => {
    // 1920 across gave 1080 down for a header 2334 pixels tall; the original has 1440.
    expect(coverWidth(kashmir, HEADER, 3)).toBe(3840);
    expect(coverWidth(kashmir, { height: 342, width: 230 }, 3)).toBe(1920);
    expect(coverWidth({ ...photo, height: 1536, width: 1024 }, HEADER, 3)).toBe(1080);
    // Not known: the frame's own width, as before.
    expect(coverWidth(photo, HEADER, 3)).toBe(1920);
  });
});

describe('the average colour in a BlurHash', () => {
  it('reads it, and nothing from a broken one', () => {
    expect(averageColour(photo.placeholder)).toEqual([129, 169, 199]);
    expect(averageColour('')).toBeNull();
    expect(averageColour('U"""""')).toBeNull();
  });
});

describe("the frame of the trip header's photo", () => {
  /** Where the words begin: the header's lowest 279 points at normal text. */
  const WORDS = 279;
  /** How far down the header the focus stands. */
  function focusAt(photo: typeof kashmir, header: { height: number; width: number }) {
    const frame = headerFrame(photo, header);
    const part = photoPart(photo, photo.focus, frame);
    return frame.top + ((photo.focus.y - part.y) / part.height) * frame.height;
  }

  it('is as R4 draws it for Kashmir: 612 tall, moved up 49', () => {
    expect(headerFrame(kashmir, HEADER)).toEqual({ height: 612, top: -49, width: 402 });
  });

  it('keeps a low focus clear of the words on every phone, whatever the shape of the photo', () => {
    for (const height of [544, 644, 704, 778, 860]) {
      for (const y of [0.56, 0.77, 0.95]) {
        for (const size of [{ height: 1440, width: 2560 }, { height: 1920, width: 1080 }]) {
          const header = { height, width: 390 };
          const photoAt = { ...kashmir, ...size, focus: { x: 0.5, y } };
          expect(focusAt(photoAt, header)).toBeLessThanOrEqual(height - WORDS - 70);
        }
      }
    }
  });

  it('never turns over anything the photo shows: only plain water, well under the focus, in every header', () => {
    // The trip on phones 568 to 1000 tall, About under each status bar, and shorter still.
    const heights = [300, placeHeroHeight(20), placeHeroHeight(62), 439, 440, heroHeight(568), heroHeight(640), heroHeight(740), heroHeight(874), heroHeight(1000)];
    for (const height of heights) {
      for (const width of [320, 360, 390, 402, 430]) {
        for (let y = 0.56; y <= 1; y += 0.04) {
          for (const size of [{ height: 1440, width: 2560 }, { height: 1920, width: 1080 }, { height: 1000, width: 1000 }]) {
            const low = { ...kashmir, ...size, focus: { x: 0.5, y } };
            const header = { height, width };
            const frame = headerFrame(low, header);
            // Filled: there is no water at all.
            if (frame.height === height) continue;
            const strip = waterStrip(low, frame);
            const foot = frame.top + frame.height;
            // The rows turned over are the strip nearest the foot; the focus is at least twice as far from it again.
            expect(foot - focusAt(low, header)).toBeGreaterThanOrEqual(strip * 3 - 0.5);
          }
        }
      }
    }
  });

  it("clears Kashmir's boat and its reflection, which end .9 of the way down the photo", () => {
    for (const height of [heroHeight(568), 544, 778, 860]) {
      const frame = headerFrame(kashmir, { height, width: 402 });
      expect(waterStrip(kashmir, frame) / frame.height).toBeLessThan(0.1);
      expect(waterStrip(kashmir, frame)).toBeGreaterThan(20);
    }
  });

  it("fills a header as short as About's, with no water", () => {
    for (const inset of [0, 20, 24, 47, 59, 62, 68]) {
      const header = { height: placeHeroHeight(inset), width: 402 };
      expect(headerFrame(kashmir, header)).toEqual({ ...header, top: 0 });
    }
  });

  it('is the whole header for any other photo', () => {
    const whole = { ...HEADER, top: 0 };
    expect(headerFrame(null, HEADER)).toEqual(whole);
    expect(headerFrame(photo, HEADER)).toEqual(whole);
    expect(headerFrame({ ...kashmir, width: undefined }, HEADER)).toEqual(whole);
    expect(headerFrame({ ...kashmir, focus: { x: 0.5, y: 0.5 } }, HEADER)).toEqual(whole);
  });
});

describe('the water under a photo that is not blue', () => {
  it('is the approved deep blue, by night as by day', () => {
    const santorini = { path: '/a.webp', placeholder: 'UXH_lRRjoft7_1NKbIWB~VR+V@oc?HV@aet7' };
    const [day, night] = [customerTheme, customerDarkTheme].map((theme) => waterColours(theme.color, santorini));
    expect(night).toEqual(day);
    // The approved picture (T2) has 22 52 92 behind the first words and 13 32 66 at the foot.
    const near = (hex: string, to: number[]) => to.forEach((value, at) => expect(Math.abs(Number.parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16) - value)).toBeLessThanOrEqual(5));
    near(night!.lake, [22, 52, 92]);
    near(night!.foot, [13, 32, 66]);
  });
});
