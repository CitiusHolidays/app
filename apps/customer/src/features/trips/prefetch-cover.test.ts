import { Image } from 'expo-image';
import { PixelRatio } from 'react-native';

import { prefetchCover } from './prefetch-cover';

jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn(async () => true) } }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://site.test' }));

const kashmir = { focus: { x: 0.56, y: 0.77 }, height: 1440, path: '/kashmir.webp', placeholder: '', width: 2560 };
const asked = () => (Image.prefetch as jest.Mock).mock.calls.at(-1);

describe("fetching a trip's header photo ahead", () => {
  beforeEach(() => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
  });

  it('asks for the file the header will draw, wider than the screen for a wide photo', () => {
    prefetchCover(kashmir, { height: 874, width: 402 }, 'memory');
    expect(asked()).toEqual(['https://site.test/_next/image?url=%2Fkashmir.webp&w=3840&q=85', 'memory-disk']);
  });

  it("asks for the screen's width when that is all it is told, and nothing without a photo", () => {
    prefetchCover(kashmir, 402, 'disk');
    expect(asked()).toEqual(['https://site.test/_next/image?url=%2Fkashmir.webp&w=1920&q=85', 'disk']);
    const calls = (Image.prefetch as jest.Mock).mock.calls.length;
    prefetchCover(null, 402, 'disk');
    expect(Image.prefetch).toHaveBeenCalledTimes(calls);
  });
});
