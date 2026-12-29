import { SectionTitle, space } from '@citius/ui';
import { View } from 'react-native';

import { SCREEN_GAP, ScreenList } from '@/components/kit';
import { ExpenseDayCaption, OnThisPhone, PartialServerList, type PhoneExpense, SubmittedCell, SubmittedList } from '@/features/expenses/expense-lists';
import { type SubmittedItem, submittedItemType, submittedItems, submittedKey } from '@/features/expenses/submitted-items';
import { useOutbox } from '@/features/expenses/outbox-context';
import { useServerExpenses } from '@/features/expenses/server-expenses';
import { SpendCard } from '@/features/expenses/spend-card';
import { spendEntries, submittedRows } from '@/features/expenses/totals';
import { useTrips } from '@/features/trips/trips-context';

const SUBMITTED_TITLE = 'Submitted for this trip';

/** "What have I spent and has it been sent?" */
export default function Expenses() {
  const { arrived, choose, discard, holdBack, items, letGo, retry, sending } = useOutbox();
  const { selected, trips } = useTrips();
  const server = useServerExpenses(selected?.id ?? null);
  // The spend and the submitted list are the selected trip's; with no trip, everything on the phone.
  const tripItems = selected ? items.filter((item) => item.jobCardId === selected.id) : items;
  // Sent expenses leave the phone's list (the server list shows them); unsent ones show for every trip.
  const onPhone: PhoneExpense[] = items
    .filter((item) => item.status !== 'done')
    .map((item) => ({
      item,
      otherTrip: !selected || item.jobCardId === selected.id ? null : (trips.find((trip) => trip.id === item.jobCardId)?.jobCode ?? 'Another trip'),
    }));
  const serverRows = server.kind === 'loaded' ? server.rows : null;
  const entries = spendEntries(tripItems, serverRows);
  const submitted = serverRows ? submittedRows(tripItems, serverRows) : [];
  const hasLocal = tripItems.some((item) => item.status !== 'done');
  // The submitted expenses are drawn only near the screen (a virtualized list), however many.
  const listed = server.kind === 'loaded' && submitted.length > 0;
  const listItems: SubmittedItem[] = listed ? submittedItems(submitted) : [];
  return (
    <ScreenList
      data={listItems}
      footer={listed && !server.complete ? <PartialServerList /> : null}
      getItemType={submittedItemType}
      keyExtractor={submittedKey}
      kicker={selected ? [selected.clientName, selected.jobCode].filter(Boolean).join(' · ') : undefined}
      renderItem={({ item }) =>
        item.kind === 'title' ? (
          <SectionTitle>{SUBMITTED_TITLE}</SectionTitle>
        ) : item.kind === 'day' ? (
          <ExpenseDayCaption day={item.day} />
        ) : (
          <SubmittedCell last={item.last} row={item.row} />
        )
      }
      title="Expenses"
    >
      <SpendCard
        entries={entries}
        label={serverRows ? 'Spent on this trip' : 'Saved on this phone'}
        loading={server.kind === 'loading'}
        partial={server.kind === 'loaded' && !server.complete}
      />
      <OnThisPhone arrived={arrived} entries={onPhone} gap={SCREEN_GAP} holdBack={holdBack} letGo={letGo} onChoose={choose} onDiscard={discard} onRetry={retry} sending={sending} />
      {listed ? null : (
        <View style={{ gap: space.md }}>
          <SectionTitle>{SUBMITTED_TITLE}</SectionTitle>
          <SubmittedList hasLocal={hasLocal} server={server} submitted={submitted} />
        </View>
      )}
    </ScreenList>
  );
}
