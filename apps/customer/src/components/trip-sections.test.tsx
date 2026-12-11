import type { TripDetail } from '@citius/backend/customer';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { DocumentsCard } from './trip-sections';

jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

const documents = [
  { fullName: 'Ravi Testguest', isMinor: true, passportStatus: 'Received', ticketStatus: 'Issued', travellerId: 'ravi', visaRequired: true, visaStatus: 'Approved' },
] as unknown as TripDetail['documents'];

const window = Dimensions.get('window');
const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));

afterEach(async () => {
  await textSize(window.fontScale);
});

describe('documents card', () => {
  it('gives a name or document its own line over the pill at a large text size, never "Tick/et" (C-M6)', async () => {
    const direction = (text: string) => StyleSheet.flatten(screen.getByText(text).parent?.props.style)?.flexDirection;
    await textSize(1);
    await renderWithTheme(<DocumentsCard documents={documents} />);
    expect(direction('Ravi Testguest')).toBe('row');
    expect(direction('Ticket')).toBe('row');
    await textSize(1.9);
    expect(direction('Ravi Testguest')).toBeUndefined();
    expect(direction('Ticket')).toBeUndefined();
  });
});
