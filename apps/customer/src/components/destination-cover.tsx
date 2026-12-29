import type { DestinationPhoto } from '@citius/backend/customer';
import { Image } from 'expo-image';
import { useAppTheme, useReducedMotion } from '@citius/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PixelRatio, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { verticalGradient } from '@/components/gradient';
import { Sky } from '@/components/sky';
import {
  coverTransitions,
  type CoverTransitions,
  coverUri,
  coverWidth,
  headerFrame,
  originalCoverUri,
  photoPosition,
  PREVIEW_WIDTH,
  photoWidth,
  type Size,
  slowLinkFailure,
  slowLinkRetryMs,
  waterColours,
  waterStrip,
} from '@/features/trips/cover';
import { useOnline } from '@/lib/network';

type LayerTransition = CoverTransitions['preview'];

/**
 * The cover's first layer: the photo's BlurHash at once, then its ~3 KB preview. With no photo, a
 * bundled `fallback` photo or else the drawn sky.
 */
function BaseLayer({
  fallback,
  onShown,
  photo,
  position,
  priority,
  transition,
}: {
  fallback?: number;
  onShown?: () => void;
  photo: DestinationPhoto | null;
  position: ReturnType<typeof photoPosition> | undefined;
  priority: 'low' | 'normal' | 'high';
  transition: LayerTransition;
}) {
  if (fallback && !photo) return <Image contentFit="cover" onDisplay={onShown} priority={priority} source={fallback} style={StyleSheet.absoluteFill} transition={0} />;
  if (!photo) return <Sky onShown={onShown} />;
  return (
    <Image
      cachePolicy="disk"
      contentFit="cover"
      contentPosition={position}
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
 * The darkening that lets white type read on any photo. bottom: type low on a card. top: the
 * poster hero, with a button at the top and its type on the foot.
 */
export function CoverScrim({ kind }: { kind: 'bottom' | 'top' }) {
  const theme = useAppTheme();
  const { scrimClear: clear, scrimFoot: foot, scrimSoft: soft, scrimTitle: title, scrimTop: top } = theme.color;
  // Direction A: a light edge for the chips and buttons at the top, clear through the middle,
  // and the foot dark enough under the type that white reads at 4.5:1 over a white picture. The
  // poster's foot carries more type, so its darkening starts higher.
  const stops = {
    bottom: { colours: [soft, clear, clear, foot], at: [0, 0.22, 0.45, 1] },
    top: { colours: [top, clear, clear, title, foot], at: [0, 0.18, 0.36, 0.56, 0.8] },
  }[kind];
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, verticalGradient(stops.colours, stops.at)]} />;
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

/** The photo's layers, each over the last: its blur and preview, the held copy, then the photo at its full size. */
function CoverLayers({
  attempt,
  fallback,
  hold,
  onError,
  onLoad,
  onShown,
  photo,
  position,
  priority,
  same,
  source,
  transitions,
}: {
  attempt: number;
  fallback?: number;
  hold: string | null;
  onError?: (event?: { error?: string }) => void;
  onLoad?: () => void;
  onShown?: () => void;
  photo: DestinationPhoto | null;
  position: ReturnType<typeof photoPosition> | undefined;
  priority: 'low' | 'normal' | 'high';
  /** The address of a file that is on the screen already: it has nothing to come in over. */
  same: string | null;
  source: string | null;
  transitions: CoverTransitions;
}) {
  return (
    <>
      <BaseLayer fallback={fallback} onShown={onShown} photo={photo} position={position} priority={priority} transition={transitions.preview} />
      {hold ? (
        <Image
          cachePolicy="memory-disk"
          contentFit="cover"
          contentPosition={position}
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
          contentPosition={position}
          // A new attempt is a new view, so the same address is asked for again.
          key={`${source}#${attempt}`}
          // A picture says it is on screen as it begins to come in, still clear (Android): with a copy
          // under it that is there whole, the copy says it.
          onDisplay={hold ? undefined : onShown}
          onError={onError}
          onLoad={onLoad}
          priority={priority}
          recyclingKey={source}
          source={{ uri: source }}
          style={StyleSheet.absoluteFill}
          transition={source === same ? 0 : transitions.sharp}
        />
      ) : null}
    </>
  );
}

/** What a cover asks for: the sharp file's width, the held copy's address (`same` when that is the sharp file itself), and where the photo sits in every layer. */
function coverFiles(photo: DestinationPhoto | null, frame: Size | null, pixelWidth: number | undefined, holdPixelWidth: number | undefined) {
  if (!photo) return { hold: null, position: undefined, same: null, width: pixelWidth ? photoWidth(pixelWidth) : null };
  const width = pixelWidth ? photoWidth(pixelWidth) : frame?.width ? coverWidth(photo, frame, PixelRatio.get()) : null;
  const held = holdPixelWidth ? coverUri(photo.path, photoWidth(holdPixelWidth)) : null;
  // Most photos have no more to give than their window asked for: then it is one file, drawn once.
  const same = holdPixelWidth && photoWidth(holdPixelWidth) === width ? held : null;
  return { hold: same ? null : held, position: photoPosition(photo, frame), same, width };
}

/**
 * A photo drawn shorter than its header, its water carrying on below: the plain strip at the
 * photo's foot turned over (`waterStrip`), so the two meet in the same row, a point over each other
 * so no line shows between them, both going into the water's colour, which fills the rest.
 */
function LowPhoto({ colour, frame, photo, strip, water }: { colour: string; frame: Size & { top: number }; photo: ReactNode; strip: number; water: ReactNode }) {
  const foot = frame.top + frame.height;
  return (
    <>
      <View style={[styles.part, { height: frame.height, top: frame.top }]}>{photo}</View>
      <View style={[styles.part, styles.clip, { height: strip, top: foot - 1 }]} testID="cover-water">
        <View style={[styles.part, styles.turned, { height: frame.height, top: 0 }]}>{water}</View>
      </View>
      <View style={[styles.part, { height: strip * 2, top: foot - strip }, verticalGradient([`${colour}00`, colour])]} />
    </>
  );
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
  header,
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
  /** A photo bundled with the app, drawn when there is no destination photo, in place of the drawn sky. */
  fallback?: number;
  /**
   * The size of the trip's header this cover fills, whose photo takes its frame from `headerFrame`:
   * one with a low focus is drawn shorter, over its own water. Given, it is placed from the first frame.
   */
  header?: Size;
  /**
   * The pixel width of a sharp copy already on the phone (the Journeys card this cover grew out
   * of). It is drawn under the sharp layer, so the photo stays sharp while this size loads; when this
   * size is that very file, it is drawn at once.
   */
  holdPixelWidth?: number;
  /** Called when the full-quality photo has loaded. */
  onSharp?: () => void;
  /** Called when a sharp photo is first drawn: the held copy, or the photo at this size; with no photo, the picture in its place. */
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
  const [laidOut, setLaidOut] = useState<Size | null>(null);
  const placed = header ? headerFrame(photo, header) : null;
  const frame = placed ?? laidOut;
  const { hold, position, same, width } = coverFiles(photo, frame, pixelWidth, holdPixelWidth);
  // The photo sits in the same place in every layer, so it never shifts as it sharpens.
  const { attempt, failed, source } = useSharpSource(photo, width);
  const short = placed && header && placed.height < header.height ? placed : null;
  const ground = short ? waterColours(theme.color, photo).lake : theme.color.navy;
  const layers = { attempt, fallback, hold, photo, position, priority, same, source, transitions };
  const drawn = <CoverLayers {...layers} onError={failed} onLoad={onSharp} onShown={onShown} />;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      onLayout={({ nativeEvent: { layout } }) => setLaidOut({ height: layout.height, width: layout.width })}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: ground }, short ? styles.clip : null, style]}
    >
      {short && photo ? <LowPhoto colour={ground} frame={short} photo={drawn} strip={waterStrip(photo, short)} water={<CoverLayers {...layers} />} /> : drawn}
      {scrim === 'none' ? null : <CoverScrim kind={scrim} />}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  part: { left: 0, position: 'absolute', right: 0 },
  turned: { transform: [{ scaleY: -1 }] },
});
