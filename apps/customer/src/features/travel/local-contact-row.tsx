import type { LocalContact } from '@citius/backend/customer';
import { Avatar, REST_OF_ROW, space, Text, useAppTheme, useLargeText } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { CallButton } from '@/components/kit';
import { useI18n } from '@/i18n/i18n';

import { copyable } from './phone-number';
import { written } from './words';

/** A guide or driver at the destination, as a tour manager's row is drawn. The Call button is there only for a number the phone can dial. */
export function LocalContactRow({ contact }: { contact: LocalContact }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  const [phone, role] = [written(contact.phone), written(contact.role)];
  return (
    <View style={[styles.row, { borderBottomColor: theme.color.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Avatar name={contact.name} size={44} />
      <View accessibilityLabel={[contact.name, role, phone].filter(Boolean).join(', ')} accessible style={[styles.words, large ? styles.fullLine : null]}>
        <Text variant="rowTitle">{contact.name}</Text>
        {role ? (
          <Text tone="quiet" variant="secondary">
            {role}
          </Text>
        ) : null}
        {phone ? (
          <Text {...copyable(phone)} tabular tone="quiet" variant="label">
            {phone}
          </Text>
        ) : null}
      </View>
      {phone ? <CallButton label={t('common.call', { name: contact.name })} phone={phone} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fullLine: { width: '100%' },
  row: { alignItems: 'center', columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap', paddingVertical: space.md, rowGap: space.xs },
  words: { ...REST_OF_ROW, gap: 2 },
});
