import { customerThemes } from '@citius/ui';
// Outside the package index, so only this route pulls it in.
import { Specimen } from '@citius/ui/src/specimen';
import { Redirect } from 'expo-router';

import { SPECIMEN } from '@/lib/specimen';

/** The design-system specimen; dev builds, or a build made with EXPO_PUBLIC_SPECIMEN=1, only. */
export default function SpecimenScreen() {
  if (!SPECIMEN) return <Redirect href="/" />;
  return <Specimen hindi="बस 07:30 · 14 में से 9 यहाँ" themes={customerThemes} />;
}
