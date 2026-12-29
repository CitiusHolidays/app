import type { DestinationPhoto } from '@citius/backend/customer';
import { motion } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { coverTransitions, slowLinkFailure, slowLinkRetryMs } from '@/features/trips/cover';
import { renderWithTheme, themed } from '@/test/render';

import { DestinationCover } from './destination-cover';

const mockNetwork = { isConnected: true, isInternetReachable: true };
jest.mock('expo-network', () => ({ useNetworkState: () => mockNetwork }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://site.test' }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return {
    // Each layer shows up under the address it loads, and can be made to fail.
    Image: ({ onError, source, ...rest }: { onError?: () => void; testID?: string; source: { uri?: string } | number }) =>
      typeof source === 'number' ? <View {...rest} /> : <View {...rest} onError={onError} testID={source.uri ?? rest.testID} />,
  };
});

const bali: DestinationPhoto = { path: '/images/bali.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' } as DestinationPhoto;
const goa: DestinationPhoto = { path: '/images/goa.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' } as DestinationPhoto;

const sharp = (photo: DestinationPhoto) => `https://site.test/_next/image?url=${encodeURIComponent(photo.path)}&w=640&q=85`;
const original = (photo: DestinationPhoto) => `https://site.test${photo.path}`;

const preview = (photo: DestinationPhoto) => `https://site.test/_next/image?url=${encodeURIComponent(photo.path)}&w=96&q=85`;

// The cover is hidden from screen readers, so every query looks past that.
const hidden = { includeHiddenElements: true };
const layer = (uri: string) => screen.queryByTestId(uri, hidden);

/** Renders the cover and gives it a 320pt width, so it asks for the sharp photo (640 px at 2x). */
async function laidOut(photo: DestinationPhoto) {
  await renderWithTheme(<DestinationCover photo={photo} />);
  await fireEvent(screen.getByTestId(preview(photo), hidden), 'layout', { nativeEvent: { layout: { height: 200, width: 320 } } });
}

const fail = (uri: string) => act(async () => fireEvent(screen.getByTestId(uri, hidden), 'error'));

describe('destination cover', () => {
  beforeEach(() => {
    mockNetwork.isConnected = true;
    mockNetwork.isInternetReachable = true;
  });

  it('tries the original file, then the preview, when the sharp photo will not load online', async () => {
    await laidOut(bali);
    await fail(sharp(bali));
    expect(layer(original(bali))).toBeOnTheScreen();
    await fail(original(bali));
    expect(layer(original(bali))).toBeNull();
    expect(layer(sharp(bali))).toBeNull();
  });

  it('asks again for the same sharp photo when its load times out on a slow link, never the ten-times-larger original (C-S4)', async () => {
    jest.useFakeTimers();
    try {
      await laidOut(bali);
      const timedOut = { error: 'java.net.SocketTimeoutException: timeout' };
      const first = screen.getByTestId(sharp(bali), hidden);
      await act(async () => fireEvent(first, 'error', timedOut));
      expect(layer(original(bali))).toBeNull();
      expect(layer(sharp(bali))).toBe(first);
      await act(async () => jest.advanceTimersByTime(slowLinkRetryMs(0)));
      // The same address, asked for afresh by a new view.
      const second = screen.getByTestId(sharp(bali), hidden);
      expect(second).not.toBe(first);
      expect(layer(original(bali))).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('tells a slow link from a refused photo', () => {
    expect(slowLinkFailure('java.net.SocketTimeoutException: timeout')).toBe(true);
    expect(slowLinkFailure('The request timed out.')).toBe(true);
    expect(slowLinkFailure('java.io.IOException: unexpected end of stream on https://site.test/...')).toBe(true);
    expect(slowLinkFailure('Unexpected HTTP code Response{protocol=h2, code=404}')).toBe(false);
    expect(slowLinkFailure(undefined)).toBe(false);
    expect([0, 1, 2, 3, 4, 9].map(slowLinkRetryMs)).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
  });

  it('keeps asking for the sharp photo when a load fails offline', async () => {
    mockNetwork.isConnected = false;
    await laidOut(bali);
    await fail(sharp(bali));
    expect(layer(sharp(bali))).toBeOnTheScreen();
  });

  it('starts sharp again when the phone comes back online', async () => {
    await laidOut(bali);
    await fail(sharp(bali));
    await fail(original(bali));
    mockNetwork.isConnected = false;
    await screen.rerender(themed(<DestinationCover photo={bali} />));
    mockNetwork.isConnected = true;
    await screen.rerender(themed(<DestinationCover photo={bali} />));
    expect(layer(sharp(bali))).toBeOnTheScreen();
  });

  it('starts sharp when the cover moves on to another trip', async () => {
    await laidOut(bali);
    await fail(sharp(bali));
    await screen.rerender(themed(<DestinationCover photo={goa} />));
    expect(layer(sharp(goa))).toBeOnTheScreen();
  });
});

describe('what a cover shows', () => {
  it('holds the focus in every layer, so the photo does not shift as it sharpens', async () => {
    const wide = { ...bali, focus: { x: 0.25, y: 0.5 }, height: 1000, width: 2000 };
    await renderWithTheme(<DestinationCover holdPixelWidth={640} photo={wide} />);
    await fireEvent(screen.getByTestId(preview(wide), hidden), 'layout', { nativeEvent: { layout: { height: 800, width: 400 } } });
    // A quarter of the photo's width shows, so its middle at .25 is .125 along the .75 left over.
    const place = { left: '16.67%', top: '50%' };
    const layers = [preview(wide), sharp(wide), `https://site.test/_next/image?url=${encodeURIComponent(wide.path)}&w=3840&q=85`];
    expect(layers.map((uri) => layer(uri)?.props.contentPosition)).toEqual([place, place, place]);
  });

  it("draws a low photo short in the trip's header, over only the plain water at its foot turned over, in every layer", async () => {
    const lake = { ...bali, focus: { x: 0.56, y: 0.77 }, height: 1440, width: 2560 };
    await renderWithTheme(<DestinationCover header={{ height: 778, width: 402 }} holdPixelWidth={640} photo={lake} />);
    const file = (width: number) => `https://site.test/_next/image?url=${encodeURIComponent(lake.path)}&w=${width}&q=85`;
    const water = screen.getByTestId('cover-water', hidden);
    // The boat ends 61 points above the photo's foot, at 563: less than that is turned over, and nothing of it shows outside the strip.
    expect(StyleSheet.flatten(water.props.style)).toMatchObject({ height: 46, overflow: 'hidden', top: 562 });
    expect(StyleSheet.flatten((water.children[0] as typeof water).props.style)).toMatchObject({ height: 612, top: 0, transform: [{ scaleY: -1 }] });
    // 2560 x (612 / 1440) x 2 pixels a point: known at once, before anything is laid out.
    for (const width of [96, 640, 3840]) {
      const copies = screen.getAllByTestId(file(width), hidden);
      expect(copies).toHaveLength(2);
      expect(copies[0]?.props.contentPosition).toEqual(copies[1]?.props.contentPosition);
    }
  });

  it("fills a header as short as About's with a low photo, drawn once", async () => {
    const lake = { ...bali, focus: { x: 0.56, y: 0.77 }, height: 1440, width: 2560 };
    await renderWithTheme(<DestinationCover header={{ height: 416, width: 402 }} photo={lake} />);
    expect(layer('cover-water')).toBeNull();
    expect(screen.getAllByTestId(preview(lake), hidden)).toHaveLength(1);
  });

  it('is the drawn sky when there is no photo, and says when it is on screen', async () => {
    const onShown = jest.fn();
    await renderWithTheme(<DestinationCover onShown={onShown} photo={null} />);
    screen.getByTestId('drawn-sky', hidden).props.onDisplay();
    expect(onShown).toHaveBeenCalledTimes(1);
  });
});

describe('cover transitions', () => {
  const dissolve = (duration: number) => ({ duration, effect: 'cross-dissolve', timing: 'ease-out' });

  it('dissolves the preview over its BlurHash in 150 ms and the sharp photo over it in 350', () => {
    expect(coverTransitions(true, false)).toEqual({ preview: dissolve(motion.imagePreview), sharp: dissolve(motion.imageReveal) });
  });

  it('keeps a 150 ms dissolve under reduced motion: a blur turning sharp in one frame is a flash', () => {
    expect(coverTransitions(true, true)).toEqual({ preview: dissolve(motion.imagePreview), sharp: dissolve(motion.imagePreview) });
  });

  it('swaps at once for a copy of a photo already on screen', () => {
    expect(coverTransitions(false, true)).toEqual({ preview: dissolve(0), sharp: dissolve(0) });
  });

  describe('grown from a copy of the photo already on the screen', () => {
    /** Every layer that says when it is on screen, with how long it takes to come in from clear: Android says it as that begins. */
    const saying = () => screen.getByTestId(preview(big), hidden).parent!.queryAll((view) => typeof view.props.onDisplay === 'function').map(({ props }) => ({ fades: (props.transition as { duration?: number } | number | undefined) === 0 ? 0 : ((props.transition as { duration?: number }).duration ?? 0), width: /w=(\d+)/.exec(String(props.testID))?.[1] }));
    /** A photo that has no more to give than its window on Journeys asks for already, as most have. */
    const big = { height: 1152, path: '/images/japan.webp', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ', width: 1920 } as DestinationPhoto;
    const header = { height: 778, width: 402 };

    it('draws the same file at once, not in over the blur, when that is what it would ask for too', async () => {
      await renderWithTheme(<DestinationCover header={header} holdPixelWidth={1920} onShown={() => undefined} photo={big} />);
      expect(saying()).toEqual([{ fades: 0, width: '1920' }]);
    });

    it('says it is shown by the copy alone, which is there whole, not by the larger file as that begins to come in', async () => {
      const shown = jest.fn();
      await renderWithTheme(<DestinationCover header={header} holdPixelWidth={1080} onShown={shown} photo={big} />);
      expect(saying()).toEqual([{ fades: 0, width: '1080' }]);
      await act(async () => fireEvent(screen.getByTestId(/w=1080/, hidden), 'display'));
      expect(shown).toHaveBeenCalledTimes(1);
    });

    it('still lets a photo come in softly when there is no such copy', async () => {
      await renderWithTheme(<DestinationCover header={header} photo={big} />);
      expect(screen.getByTestId(/w=1920/, hidden).props.transition).toMatchObject({ duration: motion.imageReveal });
    });
  });
});
