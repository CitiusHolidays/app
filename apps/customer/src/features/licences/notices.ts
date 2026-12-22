import { type FontNotice, fontNotices } from '@citius/ui/src/licences';

import type { MessageKey } from '@/i18n/locales/en';

/**
 * The faces the customer app bundles, in the order Me → Licences lists them: the type set's own
 * (`typefaces.ts` in `@citius/ui`), Noto Sans Devanagari for Hindi among them, then Material Symbols
 * on Android, where expo-symbols draws the icons with it. `notices.test.ts` holds the list to the
 * fonts in `app.json` and each copyright line to its licence file.
 */
export const CUSTOMER_FONT_NOTICES: readonly FontNotice[] = fontNotices('customer');

/** What each face does in the app, in the traveller's language: every face either type set can use. */
export const FONT_USE: Record<string, MessageKey> = {
  Allo: 'licences.useInterface',
  Halant: 'licences.useTitles',
  Inter: 'licences.useInterface',
  'JetBrains Mono': 'licences.useCodes',
  'Material Symbols': 'licences.useIcons',
  'Noto Sans Devanagari': 'licences.useHindi',
  Poppins: 'licences.useTitles',
};
