import type { DestinationPhoto } from '@citius/backend/customer';
import { motion } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';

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
    Image: ({ onError, source }: { onError?: () => void; source: { uri?: string } | number }) =>
      typeof source === 'number' ? null : <View onError={onError} testID={source.uri} />,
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
});
