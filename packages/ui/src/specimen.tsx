import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActionPill, Chip, ChipRow, HoldButton, RoundButton, Segmented, Tag, TextField } from "./controls";
import { UpNextCard } from "./field";
import { Icon } from "./icon";
import { MessageScreen, PageTitle, SectionTitle, Spacer } from "./layout";
import { Rise } from "./motion-views";
import { Banner, Button, PressableScale, StatusPill, Surface, Text, ThemeProvider, useAppTheme } from "./primitives";
import { Avatar, IconTile, ListCard, ListCardCell, Row } from "./rows";
import { PlaceholderRows, SkeletonLine, SkeletonParagraph, SkeletonPill, SkeletonPulse } from "./skeleton";
import { ProblemBanner, QuietState } from "./states";
import { Ticker, type TickerPreset } from "./ticker";
import { type AppTheme, colorRoles, motion, palette, type RampStep, space, type ThemePair, themeForScript } from "./tokens";
import type { TypeScale } from "./typefaces";

/**
 * The design system on one screen, for review on a device: every ramp, the app's semantic colours
 * in light and dark side by side, each type role (and its Indic line heights where the app has
 * them), the motion tokens as live demos, and every shared component in its states in both
 * schemes. Dev builds only, or a build made with EXPO_PUBLIC_SPECIMEN=1; each app gates its route.
 */
export function Specimen({ hindi, themes }: { hindi?: string; themes: ThemePair }) {
  const insets = useSafeAreaInsets();
  return (
    <ThemeProvider theme={themes.light}>
      <ScrollView contentContainerStyle={styles.page} style={{ backgroundColor: themes.light.color.paper }}>
        <Block>
          <PageTitle kicker={themes.light.name} meta="Ramps, colours, type, motion and every shared component." title="Specimen" />
        </Block>
        <Block>
          <Ramps />
        </Block>
        <Block>
          <SemanticColours themes={themes} />
        </Block>
        <Block>
          <TypeRoles hindi={hindi} />
        </Block>
        <Block>
          <MotionDemos />
        </Block>
        <Kit theme={themes.light} />
        <Kit theme={themes.dark} />
        <Spacer height={insets.bottom} />
      </ScrollView>
    </ThemeProvider>
  );
}

/** The screen's side margin around a block. */
function Block({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  return <View style={{ gap: space.md, paddingHorizontal: theme.frame }}>{children}</View>;
}

const STEPS: RampStep[] = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const RAMPS = Object.keys(palette) as (keyof typeof palette)[];

/** Each ramp as a strip of swatches, 50 to 950, with its step under each one. */
function Ramps() {
  return (
    <>
      <SectionTitle>Ramps</SectionTitle>
      {RAMPS.map((name) => (
        <View key={name} style={styles.ramp}>
          <Text variant="label">{name}</Text>
          <View style={styles.rampRow}>
            {STEPS.map((step) => (
              <View key={step} style={styles.rampStep}>
                <View style={[styles.rampSwatch, { backgroundColor: palette[name][step] }]} />
                <Text style={styles.stepLabel} tone="quiet" variant="meta">
                  {step}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </>
  );
}

/** The theme's semantic colours, light and dark side by side, each on its own ground. */
function SemanticColours({ themes }: { themes: ThemePair }) {
  return (
    <>
      <SectionTitle>Semantic colours</SectionTitle>
      <View style={styles.columns}>
        <ColourColumn theme={themes.light} />
        <ColourColumn theme={themes.dark} />
      </View>
    </>
  );
}

function ColourColumn({ theme }: { theme: AppTheme }) {
  return (
    <ThemeProvider theme={theme}>
      <View style={[styles.column, { backgroundColor: theme.color.paper, borderColor: theme.color.line, borderRadius: theme.radius.inner }]}>
        <Text variant="bodyStrong">{theme.scheme === "dark" ? "Dark" : "Light"}</Text>
        {colorRoles.map((key) => (
          <View key={key} style={styles.colour}>
            <View style={[styles.colourDot, { backgroundColor: theme.color[key], borderColor: theme.color.line }]} />
            <View style={styles.colourText}>
              <Text numberOfLines={1} variant="label">
                {key}
              </Text>
              <Text numberOfLines={1} tone="quiet" variant="meta">
                {theme.color[key]}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </ThemeProvider>
  );
}

const ROLES: (keyof TypeScale)[] = ["hero", "display", "title", "dayTitle", "figure", "section", "rowTitle", "bodyStrong", "body", "secondary", "meta", "label"];

/** The longest one-word destination with tall and low letters, and Hindi's tallest and lowest marks: what a title cuts first. */
const TITLE_SAMPLE = "Ålesund, Thiruvananthapuram";
const HINDI_TITLE_SAMPLE = "काठमांडू, यात्राएँ";

/** Each type role with its name, size and line height, in Latin and (when given) in Hindi. */
function TypeRoles({ hindi }: { hindi?: string }) {
  const theme = useAppTheme();
  const indic = themeForScript(theme, "indic");
  return (
    <>
      <SectionTitle>Type</SectionTitle>
      {ROLES.map((role) => (
        <View key={role} style={[styles.role, { borderBottomColor: theme.color.line }]}>
          <Text tone="quiet" variant="meta">
            {`${role} · ${theme.type[role].fontSize}/${theme.type[role].lineHeight}`}
          </Text>
          <Text variant={role}>Bus 07:30 · 9 of 14 here</Text>
          {theme.type[role].fontFamily === "display" ? <Text variant={role}>{TITLE_SAMPLE}</Text> : null}
          {hindi ? (
            <ThemeProvider theme={indic}>
              <Text tone="quiet" variant="meta">
                {`${role} · ${indic.type[role].fontSize}/${indic.type[role].lineHeight}`}
              </Text>
              <Text variant={role}>{hindi}</Text>
              {theme.type[role].fontFamily === "display" ? <Text variant={role}>{HINDI_TITLE_SAMPLE}</Text> : null}
            </ThemeProvider>
          ) : null}
        </View>
      ))}
    </>
  );
}

const SPRINGS = Object.keys(motion.spring) as (keyof typeof motion.spring)[];
const STAGGER = ["Passport", "Visa", "Tickets", "Hotel", "Insurance"];
const DOT = 20;

/** The motion tokens, live: a press, each spring moving a dot, and the stagger. */
function MotionDemos() {
  const theme = useAppTheme();
  const [replay, setReplay] = useState(0);
  return (
    <>
      <SectionTitle>Motion</SectionTitle>
      <Text tone="quiet" variant="secondary">
        {`Press ${motion.pressIn}ms in, ${motion.pressRelease}ms out, scale ${motion.pressScale}. Colour ${motion.colorChange}, quick ${motion.quick}, state ${motion.stateChange}, insert ${motion.contentInsert}, fast ${motion.fast}, morph ${motion.morph}, emphasis ${motion.emphasis}ms. Nothing shows for a wait under ${motion.showAfter}ms.`}
      </Text>
      <PressableScale accessibilityRole="button" style={[styles.pressDemo, { backgroundColor: theme.color.raised, borderColor: theme.color.line, borderRadius: theme.radius.card }]}>
        <Text variant="bodyStrong">Press and hold</Text>
      </PressableScale>
      {SPRINGS.map((name) => (
        <SpringDemo key={name} name={name} />
      ))}
      <SectionTitle>Ticker</SectionTitle>
      <TickerDemo preset="default" />
      <TickerDemo preset="frequent" />
      <SectionTitle action={{ label: "Replay", onPress: () => setReplay((count) => count + 1) }}>{`Stagger · ${motion.stagger.join(", ")}ms`}</SectionTitle>
      <View key={replay} style={styles.stagger}>
        {STAGGER.map((label, index) => (
          <Rise index={index} key={label}>
            <Surface variant="inset">
              <Text variant="body">{label}</Text>
            </Surface>
          </Rise>
        ))}
      </View>
    </>
  );
}

/**
 * One Ticker preset with a value to push up and down: `default` rolls a day of a trip, `frequent`
 * a headcount, as each is used in the apps.
 */
function TickerDemo({ preset }: { preset: TickerPreset }) {
  const [count, setCount] = useState(preset === "frequent" ? 9 : 3);
  const timing = motion.ticker[preset];
  const value = preset === "frequent" ? String(count) : `Day ${count} of 12`;
  return (
    <View style={styles.ticker}>
      <View style={styles.tickerValue}>
        <Text tone="quiet" variant="label">{`${preset} · ${timing.enter}ms in, ${timing.exit}ms out`}</Text>
        <Ticker preset={preset} value={value} variant={preset === "frequent" ? "figure" : "bodyStrong"} />
      </View>
      <RoundButton accessibilityLabel={`Lower the ${preset} ticker`} icon={{ ios: "minus", md: "remove" }} onPress={() => setCount((now) => Math.max(1, now - 1))} />
      <RoundButton accessibilityLabel={`Raise the ${preset} ticker`} icon={{ ios: "plus", md: "add" }} onPress={() => setCount((now) => Math.min(preset === "frequent" ? 120 : 12, now + 1))} />
    </View>
  );
}

/** One spring moving a dot across its track and back, each tap. */
function SpringDemo({ name }: { name: keyof typeof motion.spring }) {
  const theme = useAppTheme();
  const track = useSharedValue(0);
  const at = useSharedValue(0);
  const target = useSharedValue(0);
  const dot = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() * Math.max(0, track.get() - DOT) }] }));
  const spring = motion.spring[name];
  return (
    <PressableScale
      accessibilityLabel={`Play the ${name} spring`}
      accessibilityRole="button"
      onPress={() => {
        const next = target.get() === 1 ? 0 : 1;
        target.set(next);
        at.set(withSpring(next, spring));
      }}
      style={styles.spring}
    >
      <Text variant="label">{`${name} · ${spring.duration}ms, damping ${spring.dampingRatio}`}</Text>
      <View onLayout={(event) => track.set(event.nativeEvent.layout.width)} style={[styles.track, { backgroundColor: theme.color.fill }]}>
        <Animated.View style={[styles.dot, { backgroundColor: theme.color.link }, dot]} />
      </View>
    </PressableScale>
  );
}

const DEPTHS = [
  { corner: "small", shadow: "touch" },
  { corner: "inner", shadow: "rest" },
  { corner: "card", shadow: "float" },
] as const;

const SEGMENTS = [
  { label: "Today", value: "today" },
  { label: "Roster", value: "roster" },
  { label: "Bus 2", value: "bus" },
];

/** Every shared component in its states, on one scheme's ground. */
function Kit({ theme }: { theme: AppTheme }) {
  const [segment, setSegment] = useState("today");
  const [chip, setChip] = useState("INR");
  return (
    <ThemeProvider theme={theme}>
      <View style={[styles.kit, { backgroundColor: theme.color.paper, paddingHorizontal: theme.frame }]}>
        <PageTitle kicker={theme.name} meta="Every shared component in its states." title={`Kit · ${theme.scheme}`} />
        <SectionTitle>Buttons</SectionTitle>
        <Button label="Primary" />
        <Button label="Secondary" variant="secondary" />
        <Button label="Danger" variant="danger" />
        <Button busy label="Busy" />
        <Button disabled label="Disabled" />
        <Button disabled label="Disabled, secondary" variant="secondary" />
        <HoldButton holdLabel="Hold to save" label="Hold to confirm" onCommit={() => undefined} />
        <View style={styles.wrap}>
          <RoundButton accessibilityLabel="Call" icon={{ ios: "phone.fill", md: "call" }} />
          <RoundButton accessibilityLabel="Close" icon={{ ios: "xmark", md: "close" }} />
          <RoundButton accessibilityLabel="Disabled" disabled icon={{ ios: "xmark", md: "close" }} />
          <ActionPill icon={{ ios: "doc.text", md: "description" }} label="View" onPress={() => undefined} />
        </View>
        <SectionTitle>Navy panel</SectionTitle>
        <Surface style={styles.panel} variant="panel">
          <Text tone="onNavy" variant="bodyStrong">
            29 still to mark
          </Text>
          <Text tone="onNavyQuiet" variant="secondary">
            97 of 126 here
          </Text>
          <View style={styles.wrap}>
            <Avatar name="Asha Example" tone="dark" />
            <Tag label="Tour manager" tone="dark" />
            <RoundButton accessibilityLabel="Back" glass icon={{ ios: "chevron.left", md: "arrow_back" }} />
          </View>
          <Button label="Take headcount" onPanel />
          <Button label="Announce" onPanel variant="secondary" />
          <Button disabled label="Disabled" onPanel />
        </Surface>
        <SectionTitle>Depth and corners</SectionTitle>
        <View style={styles.depth}>
          {DEPTHS.map(({ corner, shadow }) => (
            <View key={shadow} style={[styles.depthCard, { backgroundColor: theme.color.raised, borderRadius: theme.radius[corner], boxShadow: theme.elevation[shadow] }]}>
              <Text variant="label">{shadow}</Text>
              <Text tone="quiet" variant="meta">{`${corner} ${theme.radius[corner]}`}</Text>
            </View>
          ))}
        </View>
        <SectionTitle>Status</SectionTitle>
        <View style={styles.wrap}>
          <StatusPill kind="good" label="Here" />
          <StatusPill kind="attention" label="No response" />
          <StatusPill kind="danger" label="Missed" />
          <StatusPill kind="neutral" label="Pending" />
          <StatusPill kind="live" label="Live" />
          <Tag label="8 nights" />
        </View>
        <Banner>
          <Text variant="secondary">Neutral banner.</Text>
        </Banner>
        <Banner tone="good">
          <Text variant="secondary">Everything is sent.</Text>
        </Banner>
        <Banner tone="attention">
          <Text variant="secondary">Two expenses wait for a connection.</Text>
        </Banner>
        <ProblemBanner text="The amount needs a number." />
        <SectionTitle>Choices</SectionTitle>
        <Segmented label="View" onChange={setSegment} options={SEGMENTS} value={segment} />
        <ChipRow label="Currency" showLabel>
          {["INR", "USD", "EUR"].map((code) => (
            <Chip key={code} label={code} onPress={() => setChip(code)} selected={chip === code} />
          ))}
        </ChipRow>
        <SectionTitle>Fields</SectionTitle>
        <TextField label="Description" placeholder="Taxi from the airport" />
        <TextField invalid label="Amount" placeholder="0.00" />
        <TextField hint="As written on the passport." icon={{ ios: "person", md: "person" }} label="Full name" placeholder="Asha Example" />
        <SectionTitle action={{ label: "See all", onPress: () => undefined }}>Rows</SectionTitle>
        <ListCard>
          <Row chevron leading={<Avatar checked name="Asha Example" />} onPress={() => undefined} subtitle="Bus 1 · Seat 12" title="Asha Example" />
          <Row detail={<StatusPill kind="attention" label="No response" />} leading={<Avatar checked={false} name="Ravi Kumar" />} subtitle="Bus 2" title="Ravi Kumar" />
          <Row leading={<IconTile icon={{ ios: "car", md: "directions_car" }} />} subtitle="₹ 640 · Today" title="Taxi" trailing={<Icon color={theme.color.quiet} ios="clock" md="schedule" size={16} />} />
          <Row last subtitle="A long explanation that shows in full, line after line, without being cut." subtitleLines={0} title="Settings row" />
        </ListCard>
        <SectionTitle>Cards</SectionTitle>
        <UpNextCard
          action={{ icon: { ios: "calendar", md: "calendar_month" }, label: "See the day", onPress: () => undefined }}
          figure="10:15"
          figureNote="in 34 min"
          label="Up next"
          live
          meta="Bus 2"
          people={{ names: ["Asha Example", "Ravi Kumar"] }}
          title="Cable car to the top station"
        />
        <UpNextCard figure="Day 6" figureNote="Mon, 7 Dec" label="Up next" live meta="In 12 days" title="Cable car to the top station" />
        <Surface style={styles.note} variant="inset">
          <Avatar name="Asha Example" tone="onFill" />
          <Text style={styles.noteWords} variant="secondary">
            Meet at the hotel lobby at 08:15 each morning.
          </Text>
        </Surface>
        <View>
          <ListCardCell first last={false}>
            <Row subtitle="First slice of a long list" title="Meera Shah" />
          </ListCardCell>
          <ListCardCell first={false} last>
            <Row last subtitle="Last slice" title="Kabir Sethi" />
          </ListCardCell>
        </View>
        <SectionTitle>Sheet</SectionTitle>
        <Surface style={styles.sheet} variant="sheet">
          <Text variant="section">New stop</Text>
          <TextField label="Name" placeholder="For example: Temple car park" />
          <Button label="Start new stop" />
          <Button label="Cancel" variant="secondary" />
        </Surface>
        <SectionTitle>States</SectionTitle>
        <Surface>
          <QuietState text="No announcements yet." />
          <QuietState good text="Everyone is here." />
        </Surface>
        <SectionTitle>Loading</SectionTitle>
        <PlaceholderRows rows={2} />
        <SkeletonPulse>
          <Surface style={styles.skeleton}>
            <SkeletonPill width={110} />
            <SkeletonLine variant="section" width="50%" />
            <SkeletonParagraph />
          </Surface>
        </SkeletonPulse>
        <SectionTitle>Message screen</SectionTitle>
        <View style={[styles.message, { borderColor: theme.color.line, borderRadius: theme.radius.card }]}>
          <MessageScreen
            actions={<Button label="Try again" />}
            detail="If it keeps happening, call the office."
            icon={{ ios: "wifi.slash", md: "wifi_off" }}
            kicker="Offline"
            text="The phone is not connected."
            title="Still connecting"
          />
        </View>
      </View>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  colour: { alignItems: "center", flexDirection: "row", gap: space.sm },
  colourDot: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, height: 20, width: 20 },
  colourText: { flex: 1 },
  column: { borderWidth: StyleSheet.hairlineWidth, flex: 1, gap: space.sm, padding: space.sm },
  columns: { flexDirection: "row", gap: space.sm },
  depth: { flexDirection: "row", gap: space.lg, paddingBottom: space.lg },
  depthCard: { alignItems: "center", flex: 1, gap: 2, padding: space.md },
  dot: { borderRadius: DOT / 2, height: DOT, width: DOT },
  kit: { gap: space.md, paddingVertical: space.xl },
  message: { borderWidth: StyleSheet.hairlineWidth, height: 520, overflow: "hidden" },
  note: { alignItems: "center", flexDirection: "row", gap: space.md },
  noteWords: { flex: 1 },
  page: { gap: space.xxl, paddingBottom: space.xxl, paddingTop: space.lg },
  panel: { gap: space.md },
  pressDemo: { alignItems: "center", borderWidth: StyleSheet.hairlineWidth, padding: space.xl },
  ramp: { gap: space.xs },
  rampRow: { flexDirection: "row", gap: 2 },
  rampStep: { alignItems: "center", flex: 1, gap: 2 },
  rampSwatch: { alignSelf: "stretch", borderRadius: 4, height: 32 },
  role: { borderBottomWidth: StyleSheet.hairlineWidth, gap: space.xs, paddingBottom: space.md },
  sheet: { gap: space.md, paddingBottom: space.xl },
  skeleton: { gap: space.sm },
  spring: { gap: space.xs },
  stagger: { gap: space.sm },
  stepLabel: { fontSize: 10, lineHeight: 12 },
  ticker: { alignItems: "center", flexDirection: "row", gap: space.sm },
  tickerValue: { flex: 1, gap: space.xs },
  track: { borderRadius: DOT / 2, height: DOT },
  wrap: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
