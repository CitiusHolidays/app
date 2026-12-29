import { ListCard, Row, SectionTitle, space, Surface, Text } from '@citius/ui';
// Outside the package index, so only this route pulls the licence texts in.
import { APACHE_TEXT, type FontNotice, LICENCE_NAMES, OFL_TEXT } from '@citius/ui/src/licences';
import { Platform, View } from 'react-native';

import { Screen } from '@/components/kit';
import { BSD_TEXT, CUSTOMER_FONT_NOTICES, FONT_USE, MAP_NOTICES, MIT_TEXT } from '@/features/licences/notices';
import { openUrl } from '@/lib/open-url';
import { useI18n } from '@/i18n/i18n';

/** A line in capitals is one of the licence's headings. */
const isHeading = (paragraph: string) => !/[a-z]/.test(paragraph) && paragraph.length < 60;

/** One licence in full, its headings set apart from its paragraphs. Licences stay in English, as written. */
function LicenceText({ paragraphs, title }: { paragraphs: readonly string[]; title: string }) {
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle>{title}</SectionTitle>
      <Surface style={{ gap: space.md }}>
        {/* Every paragraph of a licence is different (licences.test.ts), so the text is its key. */}
        {paragraphs.map((paragraph) =>
          isHeading(paragraph) ? (
            <Text accessibilityRole="header" key={paragraph} tone="quiet" variant="label">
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
 * Me → Licences: the fonts the app carries, each with what it does, its copyright notice and
 * licence, the map and its places with theirs, then the licences in full, as the OFL and Apache 2.0 ask of anything that bundles them.
 */
export default function Licences() {
  const { t } = useI18n();
  const notices = CUSTOMER_FONT_NOTICES.filter(shipped);
  const apache = notices.some((notice) => notice.licence === 'Apache-2.0');
  return (
    <Screen contentInsetAdjustmentBehavior="automatic" tabBar={false}>
      <Text tone="quiet">{t('licences.intro')}</Text>
      <ListCard>
        {notices.map((notice, index) => (
          <Row
            key={notice.name}
            last={index === notices.length - 1}
            subtitle={[FONT_USE[notice.name] ? t(FONT_USE[notice.name]!) : notice.use, ...notice.copyright, LICENCE_NAMES[notice.licence]].join('\n')}
            subtitleLines={0}
            title={notice.name}
          />
        ))}
      </ListCard>
      <View style={{ gap: space.md }}>
        <SectionTitle>{t('licences.map')}</SectionTitle>
        <ListCard>
          {MAP_NOTICES.map((notice, index) => (
            <Row key={notice.name} last={index === MAP_NOTICES.length - 1} onPress={notice.link ? () => openUrl(notice.link!) : undefined} subtitle={notice.lines.join('\n')} subtitleLines={0} title={notice.name} />
          ))}
        </ListCard>
      </View>
      <LicenceText paragraphs={OFL_TEXT} title={LICENCE_NAMES['OFL-1.1']} />
      {apache ? <LicenceText paragraphs={APACHE_TEXT} title={LICENCE_NAMES['Apache-2.0']} /> : null}
      <LicenceText paragraphs={BSD_TEXT} title="BSD 2-Clause License" />
      <LicenceText paragraphs={MIT_TEXT} title="MIT License" />
    </Screen>
  );
}
