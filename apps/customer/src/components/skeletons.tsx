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
} from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DESTINATION_TYPE } from '@/components/destination-type';
import { TRIP_PASS_WINDOW } from '@/components/journeys/sizes';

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
        borderBottomColor: theme.color.rule,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: space.md,
        paddingVertical: space.md,
      }}
    >
      <Block style={{ borderRadius: 2, marginTop: 6, width: 3 }} />
      <View style={{ flex: 1, gap: space.xs }}>
        <Paragraph />
        <Line variant="label" width="40%" />
      </View>
    </View>
  );
}

/**
 * The trip screen's photo header, for a trip the phone knows nothing about yet (opened from a link
 * before the trip list arrived). The back button is the real one, in its real place.
 */
export function TripHeroSkeleton({ back, height }: { back: ReactNode; height?: number }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <Pulse>
      <View style={{ backgroundColor: theme.color.photoBase, minHeight: height ?? insets.top + 470 }}>
        <View
          style={{
            flex: 1,
            justifyContent: 'space-between',
            paddingBottom: space.xxl + space.xl,
            paddingHorizontal: theme.frame,
            paddingTop: insets.top + space.sm,
          }}
        >
          {back}
          <View style={{ gap: space.sm }}>
            <Pill dark width={130} />
            <View style={{ gap: space.xs }}>
              <Line dark variant="secondary" width="55%" />
              <Line dark style={DESTINATION_TYPE.hero} variant="display" width="55%" />
              <Line dark width="75%" />
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm, paddingTop: space.xs }}>
              <Pill dark paddingVertical={5} width={150} />
              <Pill dark paddingVertical={5} width={90} />
            </View>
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
        borderBottomColor: theme.color.rule,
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
  const theme = useAppTheme();
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.lg + 4 }}>
        {ongoing ? (
          <Surface style={{ borderColor: theme.color.primary, borderWidth: 1.5, gap: space.sm }} variant="hero">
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

/** The day-by-day plan: its title block, then numbered stops on a line, as the plan draws them. */
export function PlanSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  const stops = 4;
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.lg + 4 }}>
        <View style={{ gap: space.xs + 2 }}>
          <Line variant="mono" width="35%" />
          <Line variant="display" width="70%" />
          <Line variant="secondary" width="50%" />
        </View>
        <View>
          {Array.from({ length: stops }, (_, index) => {
            const last = index === stops - 1;
            return (
              <View key={index} style={{ flexDirection: 'row', gap: space.md }}>
                <View style={{ alignItems: 'center', width: 28 }}>
                  <View style={{ borderColor: theme.color.tickOff, borderRadius: 14, borderWidth: 2, height: 28, marginTop: 2, width: 28 }} />
                  {last ? null : <View style={{ backgroundColor: theme.color.border, flex: 1, marginVertical: 4, width: StyleSheet.hairlineWidth * 2 }} />}
                </View>
                <View style={{ flex: 1, gap: space.xs, paddingBottom: last ? 0 : space.xl }}>
                  <Line variant="bodyStrong" width="40%" />
                  <Paragraph />
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </Pulse>
  );
}

/** The invite: kicker and greeting, the destination card and the paragraph under it. */
export function InviteSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.xl }}>
        <View style={{ gap: space.sm }}>
          <Line variant="mono" width={90} />
          <Line variant="display" width="60%" />
        </View>
        {/* The trip pass: its paper, the photo window with the destination, the chips and the rule. */}
        <View style={[styles.pass, { borderColor: theme.color.border, borderRadius: theme.radius.hero }]}>
          <View style={[styles.passSlot, { borderColor: theme.color.border }]} />
          <View style={[styles.passWindow, { backgroundColor: theme.color.dark, borderRadius: theme.radius.inset }]}>
            <Line dark style={DESTINATION_TYPE.invite} variant="display" width="45%" />
          </View>
          <Line variant="mono" width={90} />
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
  pass: { borderWidth: StyleSheet.hairlineWidth, gap: space.lg, padding: space.xl },
  passSlot: { alignSelf: 'center', borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, height: 14, marginTop: -space.sm, width: 64 },
  passChips: { flexDirection: 'row', gap: space.sm },
  passWindow: { height: TRIP_PASS_WINDOW, justifyContent: 'flex-end', padding: space.lg },
});
