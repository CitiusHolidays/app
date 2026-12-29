import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Whether a screen reader is running, now and as it is turned on or off. */
export function useScreenReader() {
  const [running, setRunning] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (live) setRunning(on);
    });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setRunning);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return running;
}
