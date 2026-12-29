import {
  ListCard,
  SkeletonBlock as Block,
  SkeletonButton as ButtonBlock,
  SkeletonCircle as Circle,
  SkeletonLine as Line,
  SkeletonParagraph as Paragraph,
  SkeletonPill as Pill,
  SkeletonPulse as Pulse,
  SkeletonSection as SectionLine,
  space,
  Surface,
  useAppTheme,
  useLargeText,
} from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { corners } from '@/components/corners';
import { DESTINATION_TYPE } from '@/components/destination-type';
import { useOneLine } from '@/components/one-line';
import { TRIP_PASS_WINDOW } from '@/components/journeys/sizes';
import { HERO_FACE } from '@/components/trip/hero-size';

/**
 * The customer app's loading states, each drawn as the screen it stands in for from the shared
 * placeholder shapes (`@citius/ui` skeleton): nothing moves when the data lands, and the bars
 * breathe slowly while a 3G answer is on its way.
 */

/** One message row: the orange rule, a two-line message and the sender line. */
function AnnouncementRow({ last }: { last?: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        borderBottomColor: theme.color.line,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: space.md,
        paddingVertical: space.md,
      }}
    >
      <Block style={{ borderRadius: corners.pill, marginTop: 6, width: 3 }} />
      <View style={{ flex: 1, gap: space.xs }}>
        <Paragraph />
        <Line variant="label" width="40%" />
      </View>
    </View>
  );
}

/**
 * The trip screen's photo header, for a trip the phone knows nothing about yet (opened from a link
 * before the trip list arrived): the pill, the place, its group and dates and the party's faces, each
 * where `PosterHero` puts it. The back button is the real one, in its real place. At night it is the
 * lifted navy, as the photo's own ground is the page's colour there.
 */
export function TripHeroSkeleton({ back, height }: { back: ReactNode; height?: number }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const large = useLargeText();
  return (
    <Pulse>
      <View style={{ backgroundColor: theme.color.panel, minHeight: height ?? insets.top + 470 }}>
        <View
          style={{
            flex: 1,
            justifyContent: 'space-between',
            paddingBottom: theme.radius.card + space.xl,
            paddingHorizontal: theme.frame,
            paddingTop: insets.top + space.sm,
          }}
        >
          {back}
          <View style={{ gap: space.sm }}>
            <Pill dark width={100} />
            <Line dark variant="hero" width="60%" />
            {large ? null : (
              <>
                <View style={{ paddingTop: 2 }}>
                  <Line dark variant="secondary" width="65%" />
                </View>
                <Line dark width="78%" />
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: space.md - 2, paddingTop: space.lg }}>
                  <Circle dark size={HERO_FACE + 4} />
                  <Line dark variant="label" width="45%" />
                </View>
              </>
            )}
          </View>
        </View>
      </View>
    </Pulse>
  );
}

/** A tour manager row: avatar, name, role and phone, and the call button. */
function ContactRowSkeleton() {
  const theme = useAppTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: theme.color.line,
        borderBottomWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: space.md,
        paddingVertical: space.md,
      }}
    >
      <Circle size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Line variant="rowTitle" width="55%" />
        <Line variant="secondary" width="70%" />
        <Line variant="label" width="40%" />
      </View>
      <Circle size={theme.minTarget} />
    </View>
  );
}

/** The office email row that closes the contacts card. */
function EmailRowSkeleton() {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 60, paddingVertical: space.md }}>
      <Block style={{ height: 20, width: 20 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Line variant="rowTitle" width="50%" />
        <Line variant="secondary" width="65%" />
      </View>
    </View>
  );
}

/**
 * The trip screen's sheet while the trip's detail is on its way: Today (only for a trip under
 * way, as on the real screen), who to call, and the latest updates. It goes inside the screen's
 * own sheet, so the sheet itself never moves.
 */
export function TripSheetSkeleton({ label, ongoing }: { label: string; ongoing: boolean }) {
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.lg + 4 }}>
        {ongoing ? (
          <Surface style={{ gap: space.sm }} variant="hero">
            <Line variant="bodyStrong" width="45%" />
            <Line variant="section" width="30%" />
            <Paragraph />
            <Paragraph last="55%" variant="secondary" />
          </Surface>
        ) : null}
        <View style={{ gap: space.sm }}>
          <SectionLine />
          <ListCard>
            <ContactRowSkeleton />
            <EmailRowSkeleton />
          </ListCard>
        </View>
        <View style={{ gap: space.sm }}>
          <SectionLine width="30%" />
          <ListCard>
            <AnnouncementRow />
            <AnnouncementRow last />
          </ListCard>
        </View>
      </View>
    </Pulse>
  );
}

/**
 * The day-by-day plan: the day bar's line, the title with its group and dates, then a day's heading over its stop
 * cards, as the plan draws them.
 */
export function PlanSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  const dayLine = useOneLine('lead');
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.lg + 4 }}>
        <Line style={dayLine} variant="bodyStrong" width="45%" />
        <View style={{ gap: space.xs + 2 }}>
          <Line variant="display" width="70%" />
          <Line variant="secondary" width="50%" />
          <Line variant="meta" width="35%" />
        </View>
        <View style={{ gap: space.sm }}>
          <View style={{ paddingBottom: space.xs }}>
            <Line variant="section" width="55%" />
          </View>
          {[0, 1, 2].map((index) => (
            <View
              key={index}
              style={{ backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest, gap: space.xs, padding: space.lg }}
            >
              <Line variant="bodyStrong" width="20%" />
              <Line variant="rowTitle" width="60%" />
              <Paragraph />
            </View>
          ))}
        </View>
      </View>
    </Pulse>
  );
}

/** The invite: the greeting and the line under it, the destination card and the paragraph under it. */
export function InviteSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.xl }}>
        <View style={{ gap: 2 }}>
          <Line variant="display" width="60%" />
          <Line variant="secondary" width={90} />
        </View>
        {/* The trip pass: its paper, the photo window with the destination, the chips and the rule. */}
        <View style={[styles.pass, { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest }]}>
          <View style={[styles.passSlot, { backgroundColor: theme.color.paper }]} />
          <View style={[styles.passWindow, { backgroundColor: theme.color.navy, borderRadius: theme.radius.inner }]}>
            <Line dark style={DESTINATION_TYPE.invite} variant="display" width="45%" />
          </View>
          <Line variant="meta" width={90} />
          <View style={styles.passChips}>
            <Pill paddingVertical={5} width={170} />
            <Pill paddingVertical={5} width={90} />
          </View>
          <Paragraph last="85%" />
        </View>
      </View>
    </Pulse>
  );
}

/** The delete-account step while it is checked: shaped as "Confirm it's you", the usual first step. */
export function DeletionStepSkeleton({ label }: { label: string }) {
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.md }}>
        <SectionLine width="55%" />
        <Paragraph />
        <ButtonBlock />
      </View>
    </Pulse>
  );
}

const styles = StyleSheet.create({
  pass: { gap: space.md, padding: space.lg },
  passSlot: { alignSelf: 'center', borderBottomLeftRadius: corners.small, borderBottomRightRadius: corners.small, height: 10, position: 'absolute', top: 0, width: 46 },
  passChips: { flexDirection: 'row', gap: space.sm },
  passWindow: { height: TRIP_PASS_WINDOW, justifyContent: 'flex-end', padding: space.lg },
});
