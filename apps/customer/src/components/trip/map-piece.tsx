import { Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import { GroundBand } from '@/components/map/ground-band';
import { inMegabytes, pieceShows } from '@/features/map/piece-words';
import type { PieceState, TripPiece } from '@/features/map/trip-piece';
import { useI18n } from '@/i18n/i18n';
import { useAnnounce } from '@/lib/use-announce';

/** At a large text size the open part of the map is one button high. Two lines fit it at this scale, set this close, in Hindi too. */
const LOW_SCALE = 1.15;
const LOW_LINE = 1.4;
const USUAL_SCALE = 1.4;
/** From the middle of the low map to its own pin's edge. */
const RING = 20;

export interface PieceBox {
  height: number;
  width: number;
}

/**
 * On the map's top corner: that it works without internet, or the button that makes it so, or neither. A map that is blank
 * for want of internet says that there instead (`needs`): with no internet the button could only fail. It lies over the map,
 * so nothing on the page moves as it comes and goes, and no pin is drawn under it (`onBox`). The pin of the page is below it,
 * or at a large text size beside it.
 */
export function MapPiece({ band, low, needs, onBox, online, piece, width }: { /** How far down the map's ground stands behind a line of words, so that it cuts no name; null: not at all. */ band: number | null; low: boolean; needs: boolean; onBox: (box: PieceBox) => void; online: boolean; piece: TripPiece; /** The panel's. */ width: number }) {
  const { t } = useI18n();
  const { color } = useAppTheme();
  // Only who asked is told how it goes: a copy that comes by itself is not worth a word in the middle of another.
  const [asked, setAsked] = useState(false);
  const { save, state } = piece;
  const spoken = { failed: t('map.notSaved'), none: null, ready: null, refused: t('map.notSaved'), saved: t('map.savedSpoken'), saving: t('map.saving') }[state];
  useAnnounce(asked ? spoken : null);
  const blank = needs && state !== 'saved';
  const line = useLine(blank, state);
  const first = useFirstTime(blank);
  useAnnounce(first ? t('map.needsInternet') : null);
  if (!blank && !pieceShows(piece, online)) return null;
  const live = first || (asked && !blank) ? 'polite' : 'none';
  const onSave = () => {
    setAsked(true);
    save();
  };
  return (
    <>
      {band !== null && line && !blank ? <GroundBand ground={color.mapGround} height={band} testID="piece-band" /> : null}
      <View
        onLayout={({ nativeEvent: { layout } }) => onBox({ height: layout.height, width: layout.width })}
        pointerEvents={line ? 'none' : 'box-none'}
        style={[styles.place, low ? { maxWidth: width / 2 - RING - space.xs, top: 0 } : { maxWidth: width - space.xs * 2 }]}
        testID="map-piece"
      >
        {line ? <StateLine {...line} live={live} low={low} /> : <SaveButton live={live} low={low} onSave={onSave} piece={piece} />}
      </View>
    </>
  );
}

/** Whether `now` is so for the first time: what is so on card after card is said once. */
function useFirstTime(now: boolean) {
  const [told, setTold] = useState({ now: false, times: 0 });
  if (told.now !== now) setTold({ now, times: told.times + (now ? 1 : 0) });
  return now && told.times <= 1;
}

/** The words for a map with nothing to tap: blank, saved, or that the server gives no more today, when another try would only meet the same. */
function useLine(blank: boolean, state: PieceState) {
  const { t } = useI18n();
  if (blank) return { spoken: t('map.needsInternet'), words: t('map.needsInternet') };
  if (state === 'saved') return { spoken: t('map.savedSpoken'), words: t('map.saved') };
  return state === 'refused' ? { spoken: t('map.notSaved'), words: t('map.notSaved') } : null;
}

interface Words {
  /** Whether a change of it is spoken on Android. */
  live: 'none' | 'polite';
  low: boolean;
}

/** How the words are set, in the room there is. */
function useSetting(low: boolean) {
  const { fontSize } = useAppTheme().type.label;
  return { maxFontSizeMultiplier: low ? LOW_SCALE : USUAL_SCALE, style: low ? { lineHeight: fontSize * LOW_LINE } : null };
}

function StateLine({ live, low, spoken, words }: Words & { spoken: string; words: string }) {
  const theme = useAppTheme();
  const setting = useSetting(low);
  return (
    <View accessibilityLabel={spoken} accessibilityLiveRegion={live} accessible style={[styles.line, low && styles.lowLine, { backgroundColor: theme.color.mapGround }]}>
      <Text {...setting} numberOfLines={low ? 2 : 1} variant="label">
        {words}
      </Text>
    </View>
  );
}

function useButtonWords({ bytes, state }: TripPiece): string[] {
  const { t } = useI18n();
  if (state === 'saving') return [t('map.saving')];
  if (state === 'failed') return [t('map.notSaved'), t('common.retry')];
  return bytes === null ? [t('map.save')] : [t('map.save'), t('map.size', { size: inMegabytes(bytes) })];
}

function SaveButton({ live, low, onSave, piece }: Words & { onSave: () => void; piece: TripPiece }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const words = useButtonWords(piece);
  const { style, ...scale } = useSetting(low);
  const saving = piece.state === 'saving';
  const color = saving ? theme.color.quiet : theme.color.link;
  const icon = piece.state === 'failed' ? ({ ios: 'arrow.clockwise', md: 'refresh' } as const) : ({ ios: 'arrow.down.to.line', md: 'download' } as const);
  return (
    <PressableScale
      accessibilityHint={saving ? undefined : t('map.saveHint')}
      accessibilityLabel={words.join(', ')}
      accessibilityLiveRegion={live}
      accessibilityRole="button"
      accessibilityState={{ busy: saving, disabled: saving }}
      disabled={saving}
      onPress={onSave}
      style={[styles.button, { backgroundColor: theme.color.raised, borderColor: theme.color.line, minHeight: theme.minTarget }, low && styles.low]}
    >
      {low || saving ? null : <Icon color={color} {...icon} size={16} />}
      <View style={styles.words}>
        {(low ? words : [words.join(' · ')]).map((line) => (
          <Text {...scale} key={line} numberOfLines={low && words.length === 1 ? 2 : 1} style={[style, { color }]} variant="label">
            {line}
          </Text>
        ))}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', borderRadius: corners.pill, borderWidth: 1, flexDirection: 'row', gap: 6, paddingHorizontal: 12 },
  line: { borderRadius: corners.pill, paddingHorizontal: space.sm, paddingVertical: 3 },
  low: { borderRadius: corners.small, paddingHorizontal: 5 },
  lowLine: { paddingVertical: 1 },
  place: { left: space.xs, position: 'absolute', top: space.xs },
  words: { flexShrink: 1 },
});
