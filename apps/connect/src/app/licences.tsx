import { ListCard, Row, SectionTitle, space, Surface, Text } from '@citius/ui';
// Outside the package index, so only this route pulls the licence texts in.
import { APACHE_TEXT, FONT_NOTICES, type FontNotice, LICENCE_NAMES, OFL_TEXT } from '@citius/ui/src/licences';
import { Platform, View } from 'react-native';

import { Screen } from '@/components/kit';

/** A line in capitals is one of the licence's headings. */
const isHeading = (paragraph: string) => !/[a-z]/.test(paragraph) && paragraph.length < 60;

/** One licence in full, its headings set apart from its paragraphs. */
function LicenceText({ paragraphs, title }: { paragraphs: readonly string[]; title: string }) {
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle>{title}</SectionTitle>
      <Surface style={{ gap: space.md }}>
        {/* Every paragraph of a licence is different (licences.test.ts), so the text is its key. */}
        {paragraphs.map((paragraph) =>
          isHeading(paragraph) ? (
            <Text accessibilityRole="header" key={paragraph} tone="muted" variant="label">
              {paragraph}
            </Text>
          ) : (
            <Text key={paragraph} variant="secondary">
              {paragraph}
            </Text>
          )
        )}
      </Surface>
    </View>
  );
}

/** The fonts this build carries: Material Symbols draw the icons only on Android. */
function shipped(notice: FontNotice) {
  return !notice.platform || notice.platform === Platform.OS;
}

/**
 * Me → Licences: the fonts the app carries, each with its copyright notice and licence, then the
 * licences in full, as the OFL and Apache 2.0 ask of anything that bundles them.
 */
export default function Licences() {
  const notices = FONT_NOTICES.filter(shipped);
  const apache = notices.some((notice) => notice.licence === 'Apache-2.0');
  return (
    <Screen tabBar={false}>
      <Text tone="muted" variant="secondary">
        Citius Connect is set in these typefaces. Each is free software, used and shipped under its licence.
      </Text>
      <ListCard>
        {notices.map((notice, index) => (
          <Row
            key={notice.name}
            last={index === notices.length - 1}
            subtitle={[notice.use, ...notice.copyright, LICENCE_NAMES[notice.licence]].join('\n')}
            subtitleLines={0}
            title={notice.name}
          />
        ))}
      </ListCard>
      <LicenceText paragraphs={OFL_TEXT} title={LICENCE_NAMES['OFL-1.1']} />
      {apache ? <LicenceText paragraphs={APACHE_TEXT} title={LICENCE_NAMES['Apache-2.0']} /> : null}
    </Screen>
  );
}
