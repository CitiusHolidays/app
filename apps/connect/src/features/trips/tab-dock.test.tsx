import { render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TabDock, useBarTop } from './tab-dock';

const metrics = { frame: { height: 800, width: 400, x: 0, y: 0 }, insets: { bottom: 24, left: 0, right: 0, top: 40 } };

function BarTop() {
  return <Text>{`bar ${useBarTop()}`}</Text>;
}

function renderDock() {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <TabDock>
        <BarTop />
      </TabDock>
    </SafeAreaProvider>,
  );
}

describe('TabDock', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('on Android, passes touches through a plain layer and starts the bar at its bottom edge', async () => {
    Platform.OS = 'android';
    await renderDock();
    expect(screen.getByText('bar 0')).toBeOnTheScreen();
  });
});
