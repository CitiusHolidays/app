/** What the photo picker hands over. */
export interface PickedPhoto {
  height?: number;
  mimeType?: string;
  uri: string;
  width?: number;
}

export interface PhotoUpload {
  headers: Record<string, string>;
  signal: AbortSignal;
  url: string;
}

/**
 * How a photo is made to fit, the best first: sharp on any screen at 2048 on its long side, and
 * usually well under 1 MB, which matters on a slow link. The later ones are for the rare photo still over the limit.
 */
export const SIZES = [
  { edge: 2048, quality: 0.8 },
  { edge: 1600, quality: 0.7 },
  { edge: 1200, quality: 0.6 },
] as const;

/** The resize that brings a photo's long side down to `edge`; null when it is that small already, or its size is not known. */
export function shrunk({ height, width }: Pick<PickedPhoto, 'height' | 'width'>, edge: number) {
  if (!width || !height || Math.max(width, height) <= edge) return null;
  return width >= height ? { height: null, width: edge } : { height: edge, width: null };
}
