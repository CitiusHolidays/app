import type { DestinationPhoto } from '@citius/backend';
import { NightPoster, posterPlanesReach, Text, typeSteps, useAppTheme, useReducedMotion } from '@citius/ui';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { PixelRatio, StyleSheet, useWindowDimensions, View } from 'react-native';

import { cardPhotoWidth, coverUri, originalCoverUri, PREVIEW_WIDTH } from '@/features/trips/cover';
import { useStaffSession } from '@/features/gate/session';
import { mayWrap } from '@/features/trips/long-name';
import { useLargeText } from '@/lib/large-text';

/** The poster's planes at Direction A's size (the mockup's `poster_planes(.5)`). */
const PLANES = 0.5;

/**
 * How far words on this cover stop short of its right edge, so they never run under the poster's
 * planes: only the night poster has them, and large text drops them for the words.
 */
export function useCoverInset(photo: DestinationPhoto | null, padding: number, planes = PLANES): number {
  const large = useLargeText();
  if (photo || large || planes === 0) return 0;
  return Math.max(0, posterPlanesReach(planes) - padding);
}

/**
 * A trip's name on its cover, in the display serif, white, clear of the night poster's planes. It is
 * never cut: a long name steps a size down and wraps onto as many lines as it needs, at every text
 * size, and the cover grows to hold it.
 */
export function CoverTitle({ padding, photo, testID, title }: { padding: number; photo: DestinationPhoto | null; testID?: string; title: string }) {
  const theme = useAppTheme();
  const inset = useCoverInset(photo, padding);
  return (
    <Text style={[{ color: theme.color.onGlass, paddingRight: inset }, mayWrap(title) ? typeSteps.longName : null]} testID={testID} variant="display">
      {title}
    </Text>
  );
}

/** The full photo's sources, tried in order: the optimized width, the original, then none. */
type CoverStep = 'optimized' | 'original' | 'none';
const NEXT: Record<CoverStep, CoverStep> = { none: 'none', optimized: 'original', original: 'none' };

/**
 * How far down the ladder one photo has fallen. Kept with the photo's path, so another trip's
 * photo starts again from the top, and a reconnect retries a photo that failed offline.
 */
function useCoverStep(path: string | null) {
  const { online } = useStaffSession('online');
  const [ladder, setLadder] = useState<{ online: boolean; path: string | null; step: CoverStep }>({ online, path, step: 'optimized' });
  let current = ladder;
  if (ladder.path !== path || ladder.online !== online) {
    // Adjusted during render: a new photo, or signal coming back, restarts from the top.
    current = { online, path, step: ladder.path !== path || online ? 'optimized' : ladder.step };
    setLadder(current);
  }
  const fail = () => setLadder((previous) => (previous.path === path ? { ...previous, step: NEXT[previous.step] } : previous));
  return { fail, step: current.step };
}

/**
 * The trip's destination as the centrepiece. It loads the way a slow connection needs without
 * giving up quality: the BlurHash at once (no network), then a ~3 KB preview, then the photo at
 * the card's real pixel width, each fading over the last. Every layer is cached on disk, so the
 * card opens sharp offline once it has been seen. The foot is darkened so white type reads on
 * any picture (`veil`: the whole of it, for words from top to foot). With no photo it is the night
 * poster, its planes at `planes` (0 for none, where a band's figures fill the right). Under reduced
 * motion the layers swap without fading.
 */
export function DestinationCover({ photo, planes = PLANES, veil = false }: { photo: DestinationPhoto | null; planes?: number; veil?: boolean }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const window = useWindowDimensions();
  const { fail, step } = useCoverStep(photo?.path ?? null);
  // The same width the offline prefetch saved, so a trip opened without signal finds it on disk.
  const width = cardPhotoWidth(window.width, PixelRatio.get());
  let source: string | null = null;
  if (photo) {
    source = step === 'optimized' ? coverUri(photo.path, width) : step === 'original' ? originalCoverUri(photo.path) : null;
  }
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.navy }]}
    >
      <BaseLayer photo={photo} planes={planes} reduced={reduced} />
      {source ? (
        <Image
          cachePolicy="disk"
          contentFit="cover"
          onError={fail}
          recyclingKey={source}
          source={{ uri: source }}
          style={StyleSheet.absoluteFill}
          transition={reduced ? 0 : 350}
        />
      ) : null}
      {/* The night poster is dark enough for white type; only a photo needs the darkening. */}
      {photo ? <CoverScrim veil={veil} /> : <PosterEdge />}
    </View>
  );
}

/** At night a navy card lies on a navy page: a thin line inside its edge keeps its shape. */
export function PosterEdge() {
  const theme = useAppTheme();
  if (theme.scheme !== 'dark') return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderColor: theme.color.line, borderRadius: theme.radius.card, borderWidth: 1 }]} testID="poster-edge" />;
}

/** The cover's first layer: the photo's BlurHash, then its ~3 KB preview; with no photo, the night poster. */
function BaseLayer({ photo, planes, reduced }: { photo: DestinationPhoto | null; planes: number; reduced: boolean }) {
  // Large text fills the band to its right edge, where the poster's planes fly: the words win.
  const large = useLargeText();
  if (!photo) return <NightPoster planes={large ? 0 : planes} />;
  return (
    <Image
      cachePolicy="disk"
      contentFit="cover"
      placeholder={{ blurhash: photo.placeholder }}
      placeholderContentFit="cover"
      recyclingKey={`${photo.path}:preview`}
      source={{ uri: coverUri(photo.path, PREVIEW_WIDTH) }}
      style={StyleSheet.absoluteFill}
      transition={reduced ? 0 : 150}
    />
  );
}

/** The darkening over a photo: at its foot, or (`veil`) evenly, for a band whose words fill it from top to foot. */
function CoverScrim({ veil }: { veil: boolean }) {
  const theme = useAppTheme();
  const colors = veil ? ([theme.color.scrimTitle, theme.color.scrimFoot] as const) : ([theme.color.scrimTop, theme.color.scrimClear, theme.color.scrimTitle, theme.color.scrimFoot] as const);
  return <LinearGradient colors={colors} locations={veil ? [0, 1] : [0, 0.26, 0.55, 1]} style={StyleSheet.absoluteFill} />;
}
