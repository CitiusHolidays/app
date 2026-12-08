import { FONT_NOTICES, type FontNotice } from '@citius/ui/src/licences';

import type { MessageKey } from '@/i18n/locales/en';

/**
 * Noto Sans Devanagari: the customer app sets its interface in it for Hindi and the other Indic
 * languages (Connect does not carry it). The copyright line is the one in its licence file.
 */
const NOTO: FontNotice = {
  copyright: ['Copyright 2022 The Noto Project Authors (https://github.com/notofonts/devanagari)'],
  licence: 'OFL-1.1',
  name: 'Noto Sans Devanagari',
  use: 'The interface in Hindi',
};

/**
 * The faces the customer app bundles, in the order Me → Licences lists them: the shared ones
 * (Allo, Halant, JetBrains Mono, and Material Symbols on Android, where expo-symbols draws the
 * icons with it), with Noto Sans Devanagari before the icons. `notices.test.ts` holds the list to
 * the fonts in `app.json` and each copyright line to its licence file.
 */
export const CUSTOMER_FONT_NOTICES: readonly FontNotice[] = [
  ...FONT_NOTICES.filter((notice) => notice.licence === 'OFL-1.1'),
  NOTO,
  ...FONT_NOTICES.filter((notice) => notice.licence !== 'OFL-1.1'),
];

/** What each face does in the app, in the traveller's language. */
export const FONT_USE: Record<string, MessageKey> = {
  Allo: 'licences.useInterface',
  Halant: 'licences.useTitles',
  'JetBrains Mono': 'licences.useCodes',
  'Material Symbols': 'licences.useIcons',
  'Noto Sans Devanagari': 'licences.useHindi',
};
