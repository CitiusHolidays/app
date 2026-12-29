import { router } from 'expo-router';
import type { GestureResponderEvent } from 'react-native';

import { closedFrom } from '@/components/journeys/flight';

/**
 * Leaves this screen: back where there is somewhere to go back to, else to Journeys (a cold start from a
 * link). As a button's `onPress` it says where that button is, so its second press is known as that.
 */
export function closeScreen(press?: GestureResponderEvent) {
  const button = press?.currentTarget;
  if (button && typeof button !== 'number') button.measureInWindow((x, y, width, height) => closedFrom({ height, width, x, y }));
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * To Journeys from a page that can lie over anything, as an invite link does, closing all that is
 * under it: put in the page's place, Journeys would stand twice, or over a trip still open beneath.
 * The Journeys that is there is the one shown again, as it was left. Started from a link the app has
 * none, and it takes the place of the last page.
 */
export function backToJourneys() {
  if (!router.canDismiss()) return router.replace('/');
  router.dismissAll();
  router.dismissTo('/');
  // The tabs come back on the tab they were left on.
  router.navigate('/');
}
