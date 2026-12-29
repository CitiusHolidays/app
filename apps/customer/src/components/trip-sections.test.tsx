import type { TripDetail } from '@citius/backend/customer';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { AnnouncementItem, ContactRow, DocumentsCard } from './trip-sections';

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
  it('says who keeps the documents, and that this is only where they stand', async () => {
    await renderWithTheme(<DocumentsCard documents={documents} />);
    expect(screen.getByText('Citius keeps your documents. This shows their status.')).toBeOnTheScreen();
  });

  it('gives a document its own line over the pill at a large text size, never "Tick/et" (C-M6)', async () => {
    const direction = (text: string) => StyleSheet.flatten(screen.getByText(text).parent?.props.style)?.flexDirection;
    await textSize(1);
    await renderWithTheme(<DocumentsCard documents={documents} />);
    expect(direction('Ticket')).toBe('row');
    await textSize(1.9);
    expect(direction('Ticket')).toBeUndefined();
  });
});

describe('a contact', () => {
  it('has a line of its own at large text, and stands between the avatar and Call again after it', async () => {
    const contact = { name: 'Rahul Mehta', phone: null, reportingInstructions: null, scope: 'group' } as unknown as TripDetail['contacts'][number];
    await textSize(1);
    await renderWithTheme(<ContactRow contact={contact} />);
    const words = () => StyleSheet.flatten(screen.getByText('Rahul Mehta').parent!.props.style);
    // Widths, not flex bases: the phone keeps the first basis a view had, whatever it is given later.
    expect(words()).toEqual({ flexGrow: 1, gap: 2, width: 0 });
    await textSize(1.9);
    expect(words()).toEqual({ flexGrow: 1, gap: 2, width: '100%' });
  });
});

describe('a message on the trip page', () => {
  it('names its sender alone to the eye, and says who it is from to a screen reader', async () => {
    const announcement = { authorName: 'Rahul Mehta', body: 'Coach at 08:30.', id: 'a', sharedAt: Date.now() } as unknown as TripDetail['announcements'][number];
    await renderWithTheme(<AnnouncementItem announcement={announcement} last />);
    expect(screen.getByLabelText(/^From Rahul Mehta · /)).toHaveTextContent(/^Rahul Mehta · /);
  });
});
