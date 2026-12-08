import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';

import { Freshness } from './freshness';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const fill = (text: string, vars: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_match: string, name: string) => String(vars[name] ?? ''));
  const t = (key: string, vars: Record<string, string | number> = {}) => fill(en[key] as string, vars);
  const tn = (key: string, count: number) => fill(en[`${key}_${count === 1 ? 'one' : 'other'}`] as string, { count });
  const { formatMoment } = jest.requireActual('@/i18n/format');
  const moment = (value: number, at: number) => formatMoment('en-GB', value, at);
  return { useI18n: () => ({ dayRange: () => '15–20 Nov', formatDate: () => 'date', locale: 'en', moment, t, tn }) };
});

describe('freshness line', () => {
  const savedAt = new Date(2026, 11, 7, 15, 43).getTime();
  afterEach(() => jest.restoreAllMocks());

  it('gives only the time for something saved today', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 7, 18, 0).getTime());
    await renderWithTheme(<Freshness offline savedAt={savedAt} />);
    expect(screen.getByText(/Updated 15:43$/)).toBeOnTheScreen();
  });

  it('adds the day for something saved on an earlier day, so old data does not look fresh', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 12, 9, 0).getTime());
    await renderWithTheme(<Freshness offline savedAt={savedAt} />);
    expect(screen.getByText(/Updated 7 Dec, 15:43$/)).toBeOnTheScreen();
  });
});
