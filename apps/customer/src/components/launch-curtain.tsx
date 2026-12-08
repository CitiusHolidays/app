import { citius, EASE_OUT } from '@citius/ui';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Screen, ScreenContainer } from 'react-native-screens';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { planeFrame } from './launch-planes';

/**
 * The splash mark split into its two planes, each on the mark's full canvas so that, at rest, the
 * pair is pixel for pixel the native splash. iOS draws its splash colours as Display P3, so the
 * iOS copies carry that profile; otherwise the hand-off would show a shift in colour.
 */
const PLANES =
  Platform.OS === 'ios'
    ? {
        green: require('../../assets/images/launch-plane-green-p3.png'),
        orange: require('../../assets/images/launch-plane-orange-p3.png'),
      }
    : {
        green: require('../../assets/images/launch-plane-green.png'),
        orange: require('../../assets/images/launch-plane-orange.png'),
      };
/**
 * The website footer's travel doodles, byte for byte (`public/gallery/bgfooter.webp`): grey
 * line art at about 7% alpha on transparent, 1919 x 956 pixels.
 */
const texture = require('../../assets/images/launch-texture.webp');
const TEXTURE_PX = { height: 956, width: 1919 };
/**
 * The file's own alpha is too faint on a phone, so it is drawn this many times over itself,
 * which roughly multiplies its strength (the owner's call: about twice).
 */
export const TEXTURE_LAYERS = 2;

/**
 * Matches the native splash in app.json: Citius blue (#102a83), the planes 180 points wide,
 * centred. On iOS that blue is drawn as Display P3, which is #032b88 in sRGB.
 */
const SPLASH_BLUE = Platform.OS === 'ios' ? '#032b88' : citius.blue;
const PLANES_SIZE = 180;
/** The texture's arrival over the blue while the app is still loading; the exit never waits for it. */
const TEXTURE_IN_MS = 420;
/**
 * The whole exit, native splash or curtain: the first screen is already drawn underneath, so the
 * curtain never holds it back for longer than this.
 */
export const CURTAIN_OUT_MS = 150;
/**
 * The longest the launch waits for the native splash, or the curtain, to report that it has gone:
 * from the request to hide the native splash, and from the start of the curtain's fade. A cold
 * start's work can hold either fade well past CURTAIN_OUT_MS; this only stops a fade that never
 * reports from holding the first screen's entrance for good.
 */
export const CURTAIN_GONE_LIMIT_MS = 1000;
/** If the texture never reports loaded, the native splash still goes after this long. */
const NATIVE_SPLASH_LIMIT_MS = 1500;
/**
 * The planes' hover while the app loads: one slow breath up a few points and back, then still (A7:
 * no endless loop). It lasts as long as the native splash may, so a long wait ends at rest.
 */
const HOVER_MS = NATIVE_SPLASH_LIMIT_MS;
/**
 * The longest the launch waits for the first screen's lead photo to be drawn (the sign-in's
 * destination, decoded from the app's own files) before it goes anyway: the photo is there as the
 * splash leaves, so the hand-off shows no empty frame (F14, CH11).
 */
export const FIRST_PAINT_LIMIT_MS = 500;

// The native splash leaves with a short fade (its default is a 400 ms fade on Android, a cut on iOS).
SplashScreen.setOptions({ duration: CURTAIN_OUT_MS, fade: true });

interface Launch {
  /**
   * The first real screen (or an error screen) is ready to be shown. `'paint'`: its lead photo is
   * still being drawn, so the launch waits for `painted` (at most FIRST_PAINT_LIMIT_MS).
   */
  done: (wait?: 'paint') => void;
  /** The first screen's lead photo is on screen. */
  painted: () => void;
}

const noop = () => undefined;
const LaunchContext = createContext<Launch>({ done: noop, painted: noop });
/** The launch screen has left (always, outside a launch): first-screen entrances start here. */
const ShownContext = createContext(true);

/** Call once the first real screen (or an error screen) is ready to be shown. */
export function useLaunchDone() {
  return use(LaunchContext).done;
}

/** Call when the first screen's lead photo is drawn (a no-op once the app is showing). */
export function useLaunchPainted() {
  return use(LaunchContext).painted;
}

/**
 * Whether the launch screen is leaving the first screen in view (always true outside a launch): the
 * native splash once it reports its fade has finished, and the curtain as its own fade begins. A
 * first screen mounted under it holds its entrance until then. The native splash's fade cannot be
 * timed from here, so an entrance never starts under it; the curtain's can, and the entrance rises
 * as the blue clears rather than after it, so the photo never sits over an empty sheet (#91 F5).
 */
export function useLaunchShown() {
  return use(ShownContext);
}

/**
 * The loading screen. The app renders underneath it from the start; the curtain only covers a
 * wait. When the first screen is ready while the native splash is still up (a returning traveller
 * on saved trips, or sign-in), there is no curtain: the native splash fades straight onto it.
 * Otherwise the curtain takes over from the native splash (a flat blue with the planes, all that
 * Android 12+ allows) with the planes in exactly the same place, fades the website's doodle
 * texture in, and the planes take a breath. Once the first screen is ready the planes and the
 * blue fade together, all within CURTAIN_OUT_MS, once the native splash has finished leaving (it
 * may still be fading over the curtain), and the first screen's entrance starts with that fade, in
 * the same frame. A first screen led by a photo (sign-in) is ready
 * only once the photo is drawn, so the splash always leaves onto the photo, never onto its
 * placeholder colour.
 */
export function LaunchCurtain({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  /** The native splash has finished leaving (or stopped being waited for). */
  const [splashGone, setSplashGone] = useState(false);
  const [phase, setPhase] = useState<Phase>('splash');
  /** The native splash has been asked to go (it goes once). */
  const handedOff = useRef(false);
  /** The first screen asked to be drawn before it shows, and whether its photo has been. */
  const paint = useRef({
    drawn: false,
    /** Stops waiting for the native splash to report that it has gone. */
    limit: null as ReturnType<typeof setTimeout> | null,
    shown: false,
    timer: null as ReturnType<typeof setTimeout> | null,
    waiting: false,
  });
  const handOff = useMemo(
    () => (next: Phase) => {
      if (handedOff.current) return;
      handedOff.current = true;
      setPhase(next);
      const gone = () => {
        if (paint.current.limit) clearTimeout(paint.current.limit);
        setSplashGone(true);
      };
      paint.current.limit = setTimeout(gone, CURTAIN_GONE_LIMIT_MS);
      hideNativeSplash(gone);
    },
    []
  );
  const launch = useMemo<Launch>(() => {
    const show = () => {
      if (paint.current.timer) clearTimeout(paint.current.timer);
      paint.current.shown = true;
      setReady(true);
      // Ready while the native splash is still up: no curtain, the splash fades straight onto the
      // first screen. (With the curtain up, this does nothing: the curtain leaves on `ready`.)
      handOff('gone');
    };
    return {
      done: (wait) => {
        if (paint.current.shown) return;
        if (wait !== 'paint' || paint.current.drawn) return show();
        paint.current.waiting = true;
        if (!paint.current.timer) paint.current.timer = setTimeout(show, FIRST_PAINT_LIMIT_MS);
      },
      painted: () => {
        paint.current.drawn = true;
        if (paint.current.waiting && !paint.current.shown) show();
      },
    };
  }, [handOff]);
  useEffect(() => {
    const current = paint.current;
    return () => {
      if (current.timer) clearTimeout(current.timer);
      if (current.limit) clearTimeout(current.limit);
    };
  }, []);
  const leave = useMemo(() => () => setPhase('gone'), []);
  return (
    <LaunchContext value={launch}>
      <ShownContext value={splashGone && (phase === 'gone' || (phase === 'curtain' && ready))}>{children}</ShownContext>
      {phase === 'gone' ? null : (
        <Curtain handOff={handOff} onGone={leave} phase={phase} ready={ready} splashGone={splashGone} />
      )}
    </LaunchContext>
  );
}

/**
 * White status bar icons over the blue, as on the native splash. iOS takes the style only from a
 * native screen (this app uses view-controller-based status bars); Android from StatusBar.
 */
function LightStatusBar({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'ios') {
    return (
      <>
        <StatusBar style="light" />
        {children}
      </>
    );
  }
  return (
    <ScreenContainer pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Screen activityState={2} pointerEvents="box-none" statusBarStyle="light" style={StyleSheet.absoluteFill}>
        {children}
      </Screen>
    </ScreenContainer>
  );
}

/**
 * The doodles tiled at their native size: one image pixel per screen pixel, never enlarged,
 * repeated to fill the screen, composited over the blue as they are.
 */
function Doodles({ onReady }: { onReady: () => void }) {
  const { height, width } = useWindowDimensions();
  const scale = PixelRatio.get();
  const tile = { height: TEXTURE_PX.height / scale, width: TEXTURE_PX.width / scale };
  const columns = Math.ceil(width / tile.width);
  const rows = Math.ceil(height / tile.height);
  const tiles = Array.from({ length: TEXTURE_LAYERS * rows * columns }, (_, index) => {
    const cell = index % (rows * columns);
    return { key: `${index}`, left: (cell % columns) * tile.width, top: Math.floor(cell / columns) * tile.height };
  });
  return tiles.map(({ key, left, top }) => (
    <Image
      contentFit="fill"
      key={key}
      onDisplay={key === '0' ? onReady : undefined}
      onError={key === '0' ? onReady : undefined}
      source={texture}
      style={[styles.tile, { height: tile.height, left, top, width: tile.width }]}
    />
  ));
}

/**
 * Asks the native splash to go, and calls `gone` once it has: expo-splash-screen is patched
 * (patches/) so that hideAsync settles only when the splash has left the screen, its fade included
 * (on iOS, at the end of the cross-dissolve; on Android, at the end of the exit animation, which is
 * why package.json has Android build the module from source rather than link its prebuilt copy).
 * Nothing on the JS side can time that fade: it starts when the system gets round to it, which on
 * a busy cold start is well after the request.
 *
 * The request waits for the next JS task. A commit is mounted at the end of the task that made it,
 * and the first screen's commit is what calls for the splash to go; asked for in that same task,
 * the request could reach the main thread ahead of the mount whenever the rest of the task ran
 * long, and the splash would fade onto the empty ground with the screen drawn only after it. From
 * the next task, the mount is ahead of it on the main thread.
 */
function hideNativeSplash(gone: () => void) {
  setTimeout(() => {
    // A failed request leaves nothing to wait for.
    void SplashScreen.hideAsync().then(gone, gone);
  }, 0);
}

/** One plane, on the mark's canvas: hovering while the app loads, then fading where it is. */
function Plane({
  exit,
  hover,
  source,
  sway,
}: {
  exit: { get: () => number };
  hover: { get: () => number };
  source: number;
  sway: number;
}) {
  const style = useAnimatedStyle(() => planeFrame(exit.get(), hover.get(), sway));
  return (
    <Animated.View pointerEvents="none" style={[styles.centre, style]}>
      <Image contentFit="contain" source={source} style={styles.planes} />
    </Animated.View>
  );
}

/**
 * - `splash`: the native splash is still up; the curtain is drawn under it so the texture can load.
 * - `curtain`: the native splash has handed over; the curtain covers the wait.
 * - `gone`: the first screen is showing.
 */
type Phase = 'splash' | 'curtain' | 'gone';

function Curtain({
  handOff,
  onGone,
  phase,
  ready,
  splashGone,
}: {
  handOff: (next: Phase) => void;
  onGone: () => void;
  phase: Phase;
  ready: boolean;
  splashGone: boolean;
}) {
  const reduced = useReducedMotion();
  const textureOpacity = useSharedValue(0);
  const exit = useSharedValue(0);
  const hover = useSharedValue(0);

  useEffect(() => {
    const timer = setTimeout(() => handOff('curtain'), NATIVE_SPLASH_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [handOff]);

  const onTextureReady = () => {
    if (phase !== 'splash') return;
    // The curtain already matches the native splash, so the hand-off can't be seen; the texture
    // then fades in over the blue, on its own cached layer.
    handOff('curtain');
    textureOpacity.set(reduced ? 1 : withTiming(1, { duration: TEXTURE_IN_MS }));
  };

  // While the app is still loading, the planes take one breath: the wait reads as the app at work,
  // and a long wait does not loop (A7). Reduced motion: still.
  useEffect(() => {
    if (reduced || phase !== 'curtain' || ready) return;
    hover.set(
      withSequence(
        withTiming(1, { duration: HOVER_MS / 2, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: HOVER_MS / 2, easing: Easing.inOut(Easing.sin) })
      )
    );
  }, [hover, phase, ready, reduced]);

  // The first screen is ready under the curtain: the planes and the blue fade, at once, and the
  // curtain is gone when the fade says it has finished (at most CURTAIN_GONE_LIMIT_MS from here).
  // The first screen's entrance starts in the same commit (`ShownContext`). While the native splash
  // is still fading over the curtain, the curtain waits: its own fade would run unseen beneath, and
  // the first screen's entrance would start under the native one.
  useEffect(() => {
    if (!ready || !splashGone || phase !== 'curtain') return;
    exit.set(
      withTiming(1, { duration: CURTAIN_OUT_MS, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(onGone);
      })
    );
    const limit = setTimeout(onGone, CURTAIN_GONE_LIMIT_MS);
    return () => clearTimeout(limit);
  }, [exit, onGone, phase, ready, splashGone]);

  const groundStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.get() }));
  const textureStyle = useAnimatedStyle(() => ({ opacity: textureOpacity.get() }));

  return (
    <View
      accessibilityLabel="Citius"
      accessible
      pointerEvents={ready ? 'none' : 'auto'}
      style={StyleSheet.absoluteFill}
    >
      <LightStatusBar>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.curtain, groundStyle]}>
          {/* The doodles never change, so they are cached as one layer; only its opacity animates. */}
          <Animated.View
            pointerEvents="none"
            renderToHardwareTextureAndroid
            shouldRasterizeIOS
            style={[StyleSheet.absoluteFill, textureStyle]}
          >
            <Doodles onReady={onTextureReady} />
          </Animated.View>
        </Animated.View>
        {/* The green plane sits behind the orange one, as in the mark; the orange one leads. */}
        <Plane exit={exit} hover={hover} source={PLANES.green} sway={-1.5} />
        <Plane exit={exit} hover={hover} source={PLANES.orange} sway={1.5} />
      </LightStatusBar>
    </View>
  );
}

const styles = StyleSheet.create({
  centre: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  curtain: { backgroundColor: SPLASH_BLUE },
  planes: { height: PLANES_SIZE, width: PLANES_SIZE },
  tile: { position: 'absolute' },
});
