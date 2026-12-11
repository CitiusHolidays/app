import type { DestinationPhoto } from '@citius/backend/customer';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme, useReducedMotion } from '@citius/ui';
import { useEffect, useRef, useState } from 'react';
import { PixelRatio, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { verticalGradient } from '@/components/gradient';
import { coverTransitions, type CoverTransitions, coverUri, originalCoverUri, PREVIEW_WIDTH, photoWidth, slowLinkFailure, slowLinkRetryMs } from '@/features/trips/cover';
import { useOnline } from '@/lib/network';

const planes = require('@/assets/images/splash-icon.png');

/** Night with a low orange glow: the cover for a destination Citius has no sharp photo of yet. */
function Poster() {
  const theme = useAppTheme();
  return (
    <View style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[theme.color.posterSky, theme.color.photoBase]} end={{ x: 0.2, y: 1 }} start={{ x: 0.9, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={[theme.color.posterGlowClear, theme.color.posterGlow]}
        end={{ x: 0.5, y: 1 }}
        start={{ x: 0.5, y: 0.35 }}
        style={StyleSheet.absoluteFill}
      />
      <Image contentFit="contain" source={planes} style={{ height: 210, opacity: 0.85, position: 'absolute', right: -40, top: 6, width: 300 }} />
    </View>
  );
}

type LayerTransition = CoverTransitions['preview'];

/**
 * The cover's first layer: the photo's BlurHash at once, then its ~3 KB preview. With no photo, a
 * bundled `fallback` photo or else the drawn poster.
 */
function BaseLayer({
  fallback,
  photo,
  priority,
  transition,
}: {
  fallback?: number;
  photo: DestinationPhoto | null;
  priority: 'low' | 'normal' | 'high';
  transition: LayerTransition;
}) {
  if (fallback && !photo) return <Image contentFit="cover" priority={priority} source={fallback} style={StyleSheet.absoluteFill} transition={0} />;
  if (!photo) return <Poster />;
  return (
    <Image
      cachePolicy="disk"
      contentFit="cover"
      placeholder={{ blurhash: photo.placeholder }}
      placeholderContentFit="cover"
      priority={priority}
      recyclingKey={`${photo.path}:preview`}
      source={{ uri: coverUri(photo.path, PREVIEW_WIDTH) }}
      style={StyleSheet.absoluteFill}
      transition={transition}
    />
  );
}

/**
 * The darkening that lets white type read on any photo. bottom: type low on a card. top: type at
 * the top and the foot (the poster hero, the Journeys cover).
 */
export function CoverScrim({ kind }: { kind: 'bottom' | 'top' }) {
  const theme = useAppTheme();
  const { scrimClear: clear, scrimFoot: foot, scrimSoft: soft, scrimTop: top } = theme.color;
  const colours = { bottom: [soft, clear, foot], top: [top, clear, foot] }[kind];
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, verticalGradient(colours, kind === 'top' ? [0, 0.42, 1] : [0, 0.38, 1])]} />;
}

/**
 * A sharp photo that would not load while the phone was online: which photo, and what to try
 * next (the original file, then only the preview). It belongs to that photo, so a cover that
 * moves on to another trip starts sharp again, and it is forgotten when the phone comes back
 * online. A load that fails offline is the connection, not the photo, so it steps nothing down.
 */
type CoverFailure = { level: 'original' | 'none'; path: string };

/**
 * The sharp layer's address at this pixel width (null: preview only), which attempt it is on, and
 * what to do when it fails. A load that timed out on a slow link asks again for the same photo
 * after a pause, keeping the preview up meanwhile; stepping to the original file there would ask
 * a slow link for about ten times the bytes (113 KB at 1080 px against 1 MB) and leave the cover
 * on its preview for minutes.
 */
function useSharpSource(photo: DestinationPhoto | null, width: number | null) {
  const online = useOnline();
  const [failure, setFailure] = useState<CoverFailure | null>(null);
  const [retried, setRetried] = useState<{ count: number; path: string } | null>(null);
  const [wasOnline, setWasOnline] = useState(online);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (retry.current) clearTimeout(retry.current);
    },
    []
  );
  if (online !== wasOnline) {
    setWasOnline(online);
    if (online) setFailure(null);
  }
  const attempt = photo && retried?.path === photo.path ? retried.count : 0;
  const failed = (event?: { error?: string }) => {
    if (!online || !photo) return;
    const path = photo.path;
    if (slowLinkFailure(event?.error)) {
      if (retry.current) clearTimeout(retry.current);
      retry.current = setTimeout(() => setRetried({ count: attempt + 1, path }), slowLinkRetryMs(attempt));
      return;
    }
    setFailure((current) => ({ level: current?.path === path && current.level === 'original' ? 'none' : 'original', path }));
  };
  if (!photo || !width) return { attempt, failed, source: null };
  const level = failure?.path === photo.path ? failure.level : 'optimized';
  if (level === 'none') return { attempt, failed, source: null };
  return { attempt, failed, source: level === 'optimized' ? coverUri(photo.path, width) : originalCoverUri(photo.path) };
}

/**
 * The destination as the centrepiece, loaded the way a slow connection needs without giving up
 * quality: the photo's BlurHash at once (no network), then a ~3 KB preview, then the photo at the
 * cover's real pixel width and the website's full quality, each fading over the last. Everything
 * is kept on the phone, so the next time it opens sharp. Lists are virtualised, so a cover far
 * down a list is not mounted and loads nothing until it nears the screen. The foot is darkened so
 * white type reads on any picture. Under reduced motion every layer still cross-dissolves, over
 * 150 ms (see `coverTransitions`); with `fade` off they swap at once.
 */
export function DestinationCover({
  fade = true,
  fallback,
  holdPixelWidth,
  photo,
  onSharp,
  onShown,
  pixelWidth,
  priority = 'normal',
  scrim = 'bottom',
  style,
}: {
  /** Fade each layer in as it arrives. Off for a copy of a photo already on screen (a card in flight). */
  fade?: boolean;
  /** A photo bundled with the app, drawn when there is no destination photo, in place of the drawn poster. */
  fallback?: number;
  /**
   * The pixel width of a sharp copy already on the phone (the Journeys card this cover grew out
   * of). It is drawn under the sharp layer, so the photo stays sharp while this size loads.
   */
  holdPixelWidth?: number;
  /** Called when the full-quality photo has loaded. */
  onSharp?: () => void;
  /** Called when a sharp photo is first drawn: the held copy, or the photo at this size. */
  onShown?: () => void;
  photo: DestinationPhoto | null;
  /** Load this pixel width rather than the cover's own (a card growing reuses the card's file). */
  pixelWidth?: number;
  priority?: 'low' | 'normal' | 'high';
  /** bottom: text sits low. top: text at the top and the foot (the poster hero). none: no darkening. */
  scrim?: 'bottom' | 'top' | 'none';
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const transitions = coverTransitions(fade, useReducedMotion());
  const [layoutWidth, setLayoutWidth] = useState<number | null>(null);
  const width = pixelWidth ? photoWidth(pixelWidth) : layoutWidth ? photoWidth(Math.ceil(layoutWidth * PixelRatio.get())) : null;
  const { attempt, failed, source } = useSharpSource(photo, width);
  const hold = photo && holdPixelWidth && photoWidth(holdPixelWidth) !== width ? coverUri(photo.path, photoWidth(holdPixelWidth)) : null;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => setLayoutWidth(event.nativeEvent.layout.width)}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.photoBase }, style]}
    >
      <BaseLayer fallback={fallback} photo={photo} priority={priority} transition={transitions.preview} />
      {hold ? (
        <Image
          cachePolicy="memory-disk"
          contentFit="cover"
          onDisplay={onShown}
          priority={priority}
          recyclingKey={hold}
          source={{ uri: hold }}
          style={StyleSheet.absoluteFill}
          transition={0}
        />
      ) : null}
      {source ? (
        <Image
          cachePolicy="memory-disk"
          contentFit="cover"
          // A new attempt is a new view, so the same address is asked for again.
          key={`${source}#${attempt}`}
          onDisplay={onShown}
          onError={failed}
          onLoad={onSharp}
          priority={priority}
          recyclingKey={source}
          source={{ uri: source }}
          style={StyleSheet.absoluteFill}
          transition={transitions.sharp}
        />
      ) : null}
      {scrim === 'none' ? null : <CoverScrim kind={scrim} />}
    </View>
  );
}
