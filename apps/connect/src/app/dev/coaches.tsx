import { Redirect, Stack } from 'expo-router';

import { CoachPictureSample } from '@/features/headcount/coach-picture-sample';
import { SPECIMEN } from '@/lib/specimen';

/** Every size of the coach picture. Dev builds, or a build made with EXPO_PUBLIC_SPECIMEN=1, only. */
export default function CoachesScreen() {
  if (!SPECIMEN) return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ title: 'Coaches' }} />
      <CoachPictureSample />
    </>
  );
}
