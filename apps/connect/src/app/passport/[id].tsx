import { ActionPill, Banner, Button, PageTitle, QuietState, REST_OF_ROW, SkeletonReveal, space, Surface, Text, useAppTheme, WrappingTitle } from '@citius/ui';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/kit';
import { useCanReachServer } from '@/features/gate/reach';
import { PassportPdf } from '@/features/passports/passport-pdf';
import { PassportSkeleton } from '@/features/passports/passport-skeleton';
import { type ScanState, usePassportScan } from '@/features/passports/use-passport-scan';
import { useTrips } from '@/features/trips/trips-context';
import { useLargeText } from '@/lib/large-text';
import { useDismissPan } from '@/lib/use-dismiss-pan';

/**
 * iOS presents the viewer as the platform's own sheet (grabber, swipe down to close: see
 * `sheet-options`). Android has no sheet with a gesture like it, so there the page itself is
 * pulled down to close, over the screen it came from (a transparent modal).
 */
const PULL_TO_CLOSE = Platform.OS === 'android';

type ImageScan = Extract<ScanState, { kind: 'image' }>;

/** The scan as an image: the preview fades to full quality, or stays with a way to try again. */
function ScanImage({
  imageAspect,
  name,
  onAspect,
  onRetry,
  view,
}: {
  imageAspect: number;
  name: string;
  onAspect: (aspect: number) => void;
  onRetry: () => void;
  view: ImageScan;
}) {
  const theme = useAppTheme();
  return (
    <Surface style={{ padding: space.sm }}>
      <Image
        accessibilityLabel={`Passport scan of ${name}`}
        accessible
        cachePolicy="none"
        contentFit="contain"
        onLoad={({ source }) => {
          if (source.width > 0 && source.height > 0) onAspect(source.width / source.height);
        }}
        placeholder={view.previewUri ? { uri: view.previewUri } : undefined}
        placeholderContentFit="contain"
        source={{ uri: view.uri }}
        style={{
          aspectRatio: view.aspect ?? imageAspect,
          backgroundColor: theme.color.fill,
          borderRadius: theme.radius.inner,
          width: '100%',
        }}
        transition={180}
      />
      {/* One status line in both states, so the card keeps its height when the full scan arrives
          first (no preview) and matches the skeleton's line. */}
      {view.quality === 'previewOnly' ? (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <Text accessibilityLiveRegion="polite" tone="quiet" variant="secondary">
            Showing a lower-quality copy. The full scan could not be loaded.
          </Text>
          <Button label="Try full quality" onPress={onRetry} variant="secondary" />
        </View>
      ) : (
        <Text accessibilityLiveRegion="polite" style={{ marginTop: space.sm }} tone="quiet" variant="secondary">
          {view.quality === 'preview' ? 'Loading full quality…' : 'Shown in full quality.'}
        </Text>
      )}
    </Surface>
  );
}

/**
 * Everything the viewer can show in place of a PDF: the scan, its loading state or why it is not
 * there. The scan's card crossfades in over its placeholder (F1).
 */
function ScanBody(props: Parameters<typeof ScanAnswer>[0]) {
  const loading = !props.offline && props.view.kind === 'loading';
  return (
    <SkeletonReveal loading={loading} skeleton={<PassportSkeleton />}>
      {loading ? null : <ScanAnswer {...props} />}
    </SkeletonReveal>
  );
}

/** The scan, or why it is not there, once it is no longer loading. */
function ScanAnswer({
  offline,
  view,
  ...image
}: {
  imageAspect: number;
  name: string;
  offline: boolean;
  onAspect: (aspect: number) => void;
  onRetry: () => void;
  view: ScanState;
}) {
  const { onRetry } = image;
  if (offline && view.kind !== 'image' && view.kind !== 'pdf') {
    return (
      <Banner tone="attention">
        <WrappingTitle>You are offline</WrappingTitle>
        <Text variant="secondary">Passports open only online, and are never saved on this phone.</Text>
      </Banner>
    );
  }
  switch (view.kind) {
    case 'loading':
      return null;
    case 'image':
      return <ScanImage {...image} view={view} />;
    case 'pdf':
      return null;
    case 'hidden':
      return (
        <Surface style={{ gap: space.md }}>
          <QuietState text="The passport was hidden when you left the app." />
          <Button label="Show again" onPress={onRetry} variant="secondary" />
        </Surface>
      );
    case 'problem':
      return (
        <Banner tone="danger">
          <Text accessibilityLiveRegion="polite" variant="secondary">
            {view.problem}
          </Text>
          <View style={{ marginTop: space.sm }}>
            <Button label="Try again" onPress={onRetry} variant="secondary" />
          </View>
        </Banner>
      );
    default:
      return (
        <Banner tone="attention">
          <Text variant="secondary">
            {view.kind === 'pdfUnsupported'
              ? 'This passport scan is a PDF, which this version of the app cannot show. Update the app, or ask Operations for it.'
              : 'This passport scan is in a file type the app cannot show. Ask Operations for it.'}
          </Text>
        </Banner>
      );
  }
}

/**
 * One traveller's passport scan, for the tour manager's own group during the trip: a sheet on
 * iOS, a full-screen page pulled down to close on Android. Every open is a server read (and an
 * audit row).
 *
 * Images are held only in this screen's memory, as a `data:` URI with image caching off. A PDF
 * needs a file for the native view: one randomly named file in the private cache, deleted when
 * the screen closes or the app leaves the foreground (see passport-pdf-file). Neither ever goes
 * to the store, the outbox or a cache that outlives the screen.
 */
export default function PassportViewer() {
  // A passport on screen must not end up in screenshots, screen recordings or the app switcher.
  usePreventScreenCapture('passport');
  const theme = useAppTheme();
  const large = useLargeText();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const canReachServer = useCanReachServer();
  const { pack } = useTrips('pack');
  const name = pack?.roster.find((entry) => entry.id === id)?.name ?? 'Traveller';
  const { again, pdfFailed, view } = usePassportScan(id, canReachServer);
  // The scan's own shape once it has loaded, so a landscape data page is not boxed as portrait.
  const [imageAspect, setImageAspect] = useState(1.42);
  // Read on the UI thread, so a pull while the page is scrolled down scrolls it back instead.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
  });
  const pull = useDismissPan({ enabled: PULL_TO_CLOSE, onDismiss: () => router.back(), scrollY });

  const header = (
    <View
      style={{
        // At large text Close goes above the words, so the name and the note keep the whole width.
        alignItems: large ? 'flex-end' : 'flex-start',
        flexDirection: large ? 'column-reverse' : 'row',
        gap: space.md,
        paddingBottom: space.md,
        paddingHorizontal: theme.frame,
        // A sheet starts below the status bar, with its grabber above the title.
        paddingTop: PULL_TO_CLOSE ? insets.top + space.lg : space.xl,
      }}
    >
      <View style={large ? styles.words : styles.beside}>
        <PageTitle kicker="Passport" meta="Shown while this screen is open; never saved on this phone." title={name} />
      </View>
      {/* Swiping is not the only way out: a screen reader, a switch or a slip of the thumb gets a button. */}
      <ActionPill accessibilityLabel="Close passport" icon={{ ios: 'xmark', md: 'close' }} label="Close" onPress={() => router.back()} />
    </View>
  );
  // The PDF view scrolls and zooms by itself, so only the title above it takes the pull there.
  const pullable = (children: ReactNode) => (
    <GestureDetector gesture={pull.gesture}>
      <View style={view.kind === 'pdf' ? undefined : styles.fill}>{children}</View>
    </GestureDetector>
  );

  return (
    <GestureHandlerRootView style={styles.fill}>
      {PULL_TO_CLOSE ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.navy }, pull.veil]} />
      ) : null}
      <Animated.View style={[styles.fill, { backgroundColor: theme.color.paper }, pull.page]}>
        {/* Below the page, so a pull up past where it rests shows more page, not the screen under it. */}
        {PULL_TO_CLOSE ? <View style={[styles.overhang, { backgroundColor: theme.color.paper }]} /> : null}
        {view.kind === 'pdf' ? (
          <>
            {pullable(header)}
            <View style={{ flex: 1, paddingBottom: insets.bottom + space.md, paddingHorizontal: theme.frame }}>
              <PassportPdf
                name={name}
                onError={() => pdfFailed('This passport PDF could not be opened. Ask Operations for it.')}
                uri={view.uri}
              />
            </View>
          </>
        ) : (
          pullable(
            <>
              {header}
              <Screen onScroll={onScroll} tabBar={false}>
                <ScanBody imageAspect={imageAspect} name={name} offline={!canReachServer} onAspect={setImageAspect} onRetry={again} view={view} />
              </Screen>
            </>
          )
        )}
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  beside: REST_OF_ROW,
  fill: { flex: 1 },
  words: { alignSelf: 'stretch' },
  overhang: { bottom: '-100%', height: '100%', left: 0, position: 'absolute', right: 0 },
});
