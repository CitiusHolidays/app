import { staffThemes } from '@citius/ui';
import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ReceiptField } from '@/features/expenses/receipt-field';
import { renderWithTheme } from '@/test/render';

import type { SyncItem } from './queue';
import { SyncLine } from './sync-line';

const refused = { args: {}, key: 'announcement:a1', kind: 'announcement', problem: 'Tell Operations.', staffId: 'staff_1', status: 'needsAttention', updatedAt: 0 } as unknown as SyncItem;
const line = (words: string) => StyleSheet.flatten(screen.getByText(words).props.style);

describe('short titles that take two lines at a large text size', () => {
  const { fontSize, lineHeight } = { fontSize: staffThemes.light.type.rowTitle.fontSize, lineHeight: staffThemes.light.type.body.lineHeight };

  it('gives a refusal the open line height, not the one for a single line', async () => {
    await renderWithTheme(<SyncLine ignoredNote={String} items={[refused]} onDiscard={jest.fn()} onRetry={jest.fn()} />);
    expect(line('Not synced to the office')).toMatchObject({ fontSize, lineHeight });
  });

  it('does the same for the receipt button, and keeps both its lines centred under the camera', async () => {
    await renderWithTheme(<ReceiptField onChoose={jest.fn()} onTake={jest.fn()} receipt={null} />);
    expect(line('Take receipt photo')).toMatchObject({ fontSize, lineHeight, textAlign: 'center' });
    expect(line('The whole receipt, flat and in focus')).toMatchObject({ textAlign: 'center' });
  });
});
