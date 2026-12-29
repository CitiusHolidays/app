import type { TripDetail } from '@citius/backend/customer';
import { useClock } from '@citius/core/clock';
import { Avatar, REST_OF_ROW, space, StatusPill, Surface, Text, useAppTheme, useLargeText } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { CallButton } from '@/components/kit';
import { documentProgress, shownVisaStatus, statusKind } from '@/features/trips/model';
import { copyable } from '@/features/travel/phone-number';
import { useI18n } from '@/i18n/i18n';

/** A tour manager the traveller can call, with their reporting note. */
export function ContactRow({ contact, last }: { contact: TripDetail['contacts'][number]; last?: boolean }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const role = contact.scope === 'group' ? t('trip.contactGroup') : t('trip.contactTrip');
  // Large text: the name and role take a line of their own, between the avatar and the Call button.
  const large = useLargeText();
  return (
    <View
      style={{
        borderBottomColor: theme.color.line,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        gap: space.sm,
        paddingVertical: space.md,
      }}
    >
      <View style={styles.wrapRow}>
        <Avatar name={contact.name} size={44} />
        <View accessibilityLabel={[contact.name, role, contact.phone].filter(Boolean).join(', ')} accessible style={[styles.contactText, large ? styles.fullLine : null]}>
          <Text variant="rowTitle">{contact.name}</Text>
          <Text tone="quiet" variant="secondary">
            {role}
          </Text>
          {contact.phone ? (
            <Text {...copyable(contact.phone)} tabular tone="quiet" variant="label">
              {contact.phone}
            </Text>
          ) : null}
        </View>
        {contact.phone ? <CallButton label={t('common.call', { name: contact.name })} phone={contact.phone} /> : null}
      </View>
      {contact.reportingInstructions ? (
        <View style={{ backgroundColor: theme.color.fill, borderRadius: theme.radius.inner, padding: space.md }}>
          <Text variant="secondary">{contact.reportingInstructions}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Each person's passport, visa and ticket status words, as Operations recorded them. */
export function DocumentsCard({ documents }: { documents: TripDetail['documents'] }) {
  const theme = useAppTheme();
  const { t, tWord } = useI18n();
  const large = useLargeText();
  const { done, total } = documentProgress(documents);
  return (
    <Surface style={{ gap: space.md }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" variant="section">
          {t('trip.documents')}
        </Text>
        <Text tabular tone="quiet" variant="bodyStrong">
          {done}/{total}
        </Text>
      </View>
      <View style={{ backgroundColor: theme.color.fill, borderRadius: theme.radius.pill, height: 6, overflow: 'hidden' }}>
        <View style={{ backgroundColor: theme.color.success, height: 6, width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
      </View>
      {documents.map((person, index) => {
        const rows = [
          { kind: 'passport', label: t('doc.passport'), status: person.passportStatus },
          { kind: 'visa', label: t('doc.visa'), status: shownVisaStatus(person) },
          { kind: 'ticket', label: t('doc.ticket'), status: person.ticketStatus },
        ];
        return (
          <View
            key={person.travellerId}
            style={{
              borderTopColor: theme.color.line,
              borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
              gap: space.sm,
              paddingTop: index === 0 ? 0 : space.md,
            }}
          >
            <View style={large ? styles.stack : styles.wrapRow}>
              <Text style={large ? null : styles.grow} variant="bodyStrong">
                {person.fullName}
              </Text>
              {person.isMinor ? <StatusPill kind="neutral" label={t('trip.minor')} /> : null}
            </View>
            {rows.map((row) => (
              <View key={row.kind} style={[large ? styles.stack : styles.wrapRow, styles.docRow]}>
                <Text style={large ? null : styles.grow} tone="quiet" variant="secondary">
                  {row.label}
                </Text>
                <StatusPill
                  kind={statusKind(row.status)}
                  label={row.status ? tWord(`status.${row.kind}.${row.status}`, row.status) : t('doc.notRecorded')}
                />
              </View>
            ))}
          </View>
        );
      })}
      <Text tone="quiet" variant="label">
        {t('trip.documentsNote')}
      </Text>
    </Surface>
  );
}

/** One message from a tour manager. */
export function AnnouncementItem({ announcement, last }: { announcement: TripDetail['announcements'][number]; last?: boolean }) {
  const theme = useAppTheme();
  const { moment, t } = useI18n();
  // Only this line reads the clock, and it re-renders only when the words change ("5 min ago").
  const when = useClock('minute', (now) => moment(announcement.sharedAt, now));
  return (
    <View
      accessible
      style={{
        borderBottomColor: theme.color.line,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: space.md,
        paddingVertical: space.md,
      }}
    >
      <View style={{ backgroundColor: theme.color.nowMark, borderRadius: theme.radius.pill, marginTop: 6, width: 3 }} />
      <View style={{ flex: 1, gap: space.xs }}>
        <Text>{announcement.body}</Text>
        <Text tone="quiet" variant="label">
          {t('updates.from', { name: announcement.authorName })} · {when}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // At a large text size the Call button wraps under the name rather than squeezing it.
  contactText: { ...REST_OF_ROW, gap: 2 },
  fullLine: { width: '100%' },
  docRow: { minHeight: 32 },
  grow: { flexGrow: 1, flexShrink: 1 },
  // At a large text size a name or document and its pill stack, so the words keep the full line
  // and never break mid-word ("Tick/et"): a wrapping row alone does not do it, as Yoga shrinks
  // the words before it wraps the pill.
  stack: { alignItems: 'flex-start', gap: space.xs },
  // A label or name and its pill side by side at the default size.
  wrapRow: { alignItems: 'center', columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.xs },
});
