import { Button, haptic, motion, PressableScale, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { type LayoutChangeEvent, Modal, Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { type CropShare, cropShare, dragCorner, fitRect, type Grab, grabAt, moveFrame, pinchFrame, type Rect, settleRect, stageGutter, touchesEdge } from './crop-frame';
import type { PickedImage } from './receipt-files';

const NO_RECT: Rect = { height: 0, width: 0, x: 0, y: 0 };
/** Long enough to cover the stage past the frame on any phone; the stage clips it. */
const OUTSIDE_SPREAD = 2000;
/** The dimming over the photo outside the frame, drawn as the frame's own spread: a mask, not a shadow. */
const outside = (dim: string) => `0 0 0 ${OUTSIDE_SPREAD}px ${dim}`;
/** The bar's three words share one line, so they stop growing here, as a native bar's do. */
const BAR_TEXT_CAP = 1.6;
const HANDLE = 26;
const HANDLE_LINE = 3;
/** The dark rim round each handle, so a white corner still shows on a white receipt. */
const HANDLE_RIM = 1.5;

/**
 * The receipt photo, between the camera (or library) and the form: a frame over the photo to cut
 * it to the receipt (board pick 25), so the office reads the receipt and not the table under it.
 *
 * It opens as a native full-screen modal, so the platform's own transition opens it (F15; a fade
 * under reduced motion). Inside, the frame is the finger (G8):
 * - a corner follows the finger 1:1, the opposite corner stays put; a touch inside the frame drags
 *   it whole, or takes the nearest corner while the frame still covers the whole photo (it has
 *   nowhere to move); two fingers pinch it around the point between them;
 * - past the photo's edge it rubber-bands (0.55), and let go, it settles back inside with
 *   `spring.settle`; a touch catches it mid-settle;
 * - a `selection` haptic marks taking a corner, and the moment an edge meets the photo's edge.
 *
 * The corners are white Ls on a dark rim, so they show on a white receipt too.
 *
 * Distances are measured from where the finger came down (`absoluteX - start`), not from the
 * gesture's translation, so the corner stays under the finger from the first frame. Nothing here
 * sits in a scroll, so no scroll competes for the touch.
 *
 * "Use photo" with the frame untouched keeps the whole photo. A screen reader gets the buttons:
 * Use photo, Reset and Cancel.
 *
 * The status bar is light over the navy, in either theme. Neither platform takes a bar style set
 * inside the modal as it opens: iOS keeps the style it finds when it presents the modal until the
 * app changes it afterwards, and Android copies the app's bar into the modal only as it shows. So
 * iOS switches to the light bar once the modal is up (`onShow`), and Android switches a frame
 * before the modal shows.
 */
export function ReceiptCrop({
  image,
  onCancel,
  onDone,
}: {
  /** The photo to crop; the crop view shows while there is one. */
  image: PickedImage | null;
  onCancel: () => void;
  /** The share of the photo to keep, or null for all of it. */
  onDone: (crop: CropShare | null) => Promise<void>;
}) {
  const reduced = useReducedMotion();
  const uri = image?.uri ?? null;
  // The photo whose crop view has the light bar in place: iOS once presented, Android once set.
  const [lightFor, setLightFor] = useState<string | null>(null);
  // Closed: forget it, so the same photo picked again waits for its own show, not the last one's.
  if (uri === null && lightFor !== null) setLightFor(null);
  const lightBar = uri !== null && (BAR_BEFORE_SHOW || lightFor === uri);
  useEffect(() => {
    if (!BAR_BEFORE_SHOW || uri === null) return undefined;
    const frame = requestAnimationFrame(() => setLightFor(uri));
    return () => cancelAnimationFrame(frame);
  }, [uri]);
  return (
    <>
      {lightBar ? <StatusBar style="light" /> : null}
      <Modal
        animationType={reduced ? 'fade' : 'slide'}
        navigationBarTranslucent
        onRequestClose={onCancel}
        onShow={() => setLightFor(uri)}
        presentationStyle="fullScreen"
        statusBarTranslucent
        visible={uri !== null && (!BAR_BEFORE_SHOW || lightFor === uri)}
      >
        {image ? <CropCanvas image={image} key={image.uri} onCancel={onCancel} onDone={onDone} /> : null}
      </Modal>
    </>
  );
}

/** Android copies the app's status bar into a modal as it shows, so the bar is set first there. */
const BAR_BEFORE_SHOW = Platform.OS === 'android';

function CropCanvas({ image, onCancel, onDone }: { image: PickedImage; onCancel: () => void; onDone: (crop: CropShare | null) => Promise<void> }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState({ height: 0, width: 0 });
  // What the picker says until the photo is decoded; then what was decoded (turned upright).
  const [natural, setNatural] = useState({ height: image.height ?? 0, width: image.width ?? 0 });
  const [saving, setSaving] = useState(false);
  const bounds = fitRect(natural.width, natural.height, stage.width, stage.height);
  const ready = bounds.width > 0 && bounds.height > 0;

  // The frame, and the photo's place, on the UI thread.
  const area = useSharedValue<Rect>(NO_RECT);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  // What a gesture holds while the finger is down.
  const grab = useSharedValue<Grab>('none');
  const down = useSharedValue({ x: 0, y: 0 });
  const start = useSharedValue<Rect>(NO_RECT);
  const pinching = useSharedValue(false);
  const pinchStart = useSharedValue<Rect>(NO_RECT);
  const focal = useSharedValue({ x: 0, y: 0 });
  /** Set when a pinch ends under a finger still down: that finger's drag starts again from here. */
  const rebase = useSharedValue(false);
  const atEdge = useSharedValue(false);

  // A new photo place (the stage measured, the photo decoded): the frame covers the whole photo.
  // The place and the frame change in one UI-thread frame, so the frame never sits on the old place.
  const { height: boundsHeight, width: boundsWidth, x: boundsX, y: boundsY } = bounds;
  useEffect(() => {
    scheduleOnUI(() => {
      'worklet';
      const next = { height: boundsHeight, width: boundsWidth, x: boundsX, y: boundsY };
      area.set(next);
      x.set(next.x);
      y.set(next.y);
      width.set(next.width);
      height.set(next.height);
    });
  }, [area, boundsHeight, boundsWidth, boundsX, boundsY, height, width, x, y]);

  const frameNow = (): Rect => {
    'worklet';
    return { height: height.get(), width: width.get(), x: x.get(), y: y.get() };
  };
  const place = (next: Rect) => {
    'worklet';
    x.set(next.x);
    y.set(next.y);
    width.set(next.width);
    height.set(next.height);
    const touching = touchesEdge(next, area.get());
    if (touching && !atEdge.get()) scheduleOnRN(haptic, 'selection');
    atEdge.set(touching);
  };
  const hold = () => {
    'worklet';
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(width);
    cancelAnimation(height);
  };
  const settle = () => {
    'worklet';
    const to = settleRect(frameNow(), area.get());
    x.set(withSpring(to.x, motion.spring.settle));
    y.set(withSpring(to.y, motion.spring.settle));
    width.set(withSpring(to.width, motion.spring.settle));
    height.set(withSpring(to.height, motion.spring.settle));
  };

  const pan = usePanGesture({
    enabled: ready && !saving,
    minDistance: 1,
    onBegin: (event) => {
      'worklet';
      hold();
      const frame = frameNow();
      const taken = grabAt(event.x, event.y, frame, area.get());
      grab.set(taken);
      // A corner taken: a tick as the finger lands, in the same frame (G8).
      if (taken !== 'frame' && taken !== 'none') scheduleOnRN(haptic, 'selection');
      down.set({ x: event.absoluteX, y: event.absoluteY });
      start.set(frame);
      atEdge.set(touchesEdge(frame, area.get()));
    },
    onFinalize: () => {
      'worklet';
      grab.set('none');
      if (!pinching.get()) settle();
    },
    onUpdate: (event) => {
      'worklet';
      if (pinching.get()) return;
      if (rebase.get()) {
        rebase.set(false);
        down.set({ x: event.absoluteX, y: event.absoluteY });
        start.set(frameNow());
      }
      const taken = grab.get();
      if (taken === 'none') return;
      const dx = event.absoluteX - down.get().x;
      const dy = event.absoluteY - down.get().y;
      place(taken === 'frame' ? moveFrame(start.get(), dx, dy, area.get()) : dragCorner(start.get(), taken, dx, dy, area.get()));
    },
    testID: 'receipt-crop-pan',
  });

  const pinch = usePinchGesture({
    enabled: ready && !saving,
    onActivate: (event) => {
      'worklet';
      hold();
      pinching.set(true);
      pinchStart.set(frameNow());
      focal.set({ x: event.focalX, y: event.focalY });
    },
    onFinalize: () => {
      'worklet';
      if (!pinching.get()) return;
      pinching.set(false);
      rebase.set(true);
      settle();
    },
    onUpdate: (event) => {
      'worklet';
      const from = focal.get();
      place(pinchFrame(pinchStart.get(), event.scale, from.x, from.y, event.focalX - from.x, event.focalY - from.y, area.get()));
    },
    testID: 'receipt-crop-pinch',
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  const frameStyle = useAnimatedStyle(() => ({
    height: height.get(),
    transform: [{ translateX: x.get() }, { translateY: y.get() }],
    width: width.get(),
  }));

  const measure = (event: LayoutChangeEvent) => {
    const { height: stageHeight, width: stageWidth } = event.nativeEvent.layout;
    setStage({ height: stageHeight, width: stageWidth });
  };
  const reset = () => {
    const whole = bounds;
    scheduleOnUI(() => {
      'worklet';
      x.set(withSpring(whole.x, motion.spring.settle));
      y.set(withSpring(whole.y, motion.spring.settle));
      width.set(withSpring(whole.width, motion.spring.settle));
      height.set(withSpring(whole.height, motion.spring.settle));
    });
  };
  const keep = () => {
    setSaving(true);
    const share = cropShare({ height: height.get(), width: width.get(), x: x.get(), y: y.get() }, bounds);
    const done = () => setSaving(false);
    void onDone(share).then(done, done);
  };

  return (
    <GestureHandlerRootView style={[styles.canvas, { backgroundColor: theme.color.navy, paddingBottom: insets.bottom + space.lg, paddingTop: insets.top }]}>
      <View style={[styles.bar, { paddingHorizontal: theme.frame }]}>
        <PressableScale accessibilityRole="button" disabled={saving} hitSlop={8} onPress={onCancel} style={styles.barButton}>
          <Text maxFontSizeMultiplier={BAR_TEXT_CAP} tone={saving ? 'onNavyQuiet' : 'onNavy'} variant="bodyStrong">
            Cancel
          </Text>
        </PressableScale>
        <Text accessibilityRole="header" maxFontSizeMultiplier={BAR_TEXT_CAP} tone="onNavy" variant="rowTitle">
          Crop receipt
        </Text>
        <PressableScale accessibilityRole="button" disabled={saving} hitSlop={8} onPress={reset} style={styles.barButton}>
          <Text maxFontSizeMultiplier={BAR_TEXT_CAP} tone={saving ? 'onNavyQuiet' : 'onNavy'} variant="bodyStrong">
            Reset
          </Text>
        </PressableScale>
      </View>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} onLayout={measure} style={[styles.stage, { marginHorizontal: stageGutter(Platform.OS, theme.frame) }]}>
          <Image
            accessibilityLabel="Receipt photo to crop"
            contentFit="contain"
            onLoad={({ source }) => {
              if (source.width > 0 && source.height > 0) setNatural({ height: source.height, width: source.width });
            }}
            source={{ uri: image.uri }}
            style={StyleSheet.absoluteFill}
          />
          {ready ? (
            <Animated.View pointerEvents="none" style={[styles.frame, { borderColor: theme.color.onNavy, boxShadow: outside(theme.color.scrimTitle) }, frameStyle]}>
              {CORNERS.map((corner) => (
                <Handle color={theme.color.onNavy} corner={corner} key={corner} rim={theme.color.scrimTitle} />
              ))}
            </Animated.View>
          ) : null}
        </View>
      </GestureDetector>
      <View style={[styles.foot, { paddingHorizontal: theme.frame }]}>
        <Text style={styles.centred} tone="onNavyQuiet" variant="secondary">
          Drag the corners to the edges of the receipt.
        </Text>
        <Button busy={saving} label="Use photo" onPanel onPress={keep} />
      </View>
    </GestureHandlerRootView>
  );
}

const CORNERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;

/** One corner's L, white on a dark `rim` so it reads on a white receipt as well as a dark table. */
function Handle({ color, corner, rim }: { color: string; corner: (typeof CORNERS)[number]; rim: string }) {
  const top = corner === 'topLeft' || corner === 'topRight';
  const left = corner === 'topLeft' || corner === 'bottomLeft';
  // The L sits just outside the frame's corner; its rim is the same L grown by HANDLE_RIM all round.
  const place = (grow: number) => ({
    [top ? 'borderTopWidth' : 'borderBottomWidth']: HANDLE_LINE + grow * 2,
    [left ? 'borderLeftWidth' : 'borderRightWidth']: HANDLE_LINE + grow * 2,
    [top ? 'top' : 'bottom']: -(HANDLE_LINE + grow),
    [left ? 'left' : 'right']: -(HANDLE_LINE + grow),
    height: HANDLE + grow * 2,
    width: HANDLE + grow * 2,
  });
  return (
    <>
      <View style={[styles.handle, { borderColor: rim }, place(HANDLE_RIM)]} />
      <View style={[styles.handle, { borderColor: color }, place(0)]} />
    </>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52 },
  barButton: { justifyContent: 'center', minHeight: 44, minWidth: 64 },
  canvas: { flex: 1 },
  centred: { textAlign: 'center' },
  foot: { gap: space.md, paddingTop: space.lg },
  frame: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    left: 0,
    position: 'absolute',
    top: 0,
  },
  handle: { position: 'absolute' },
  stage: { flex: 1, marginTop: space.sm, overflow: 'hidden' },
});
