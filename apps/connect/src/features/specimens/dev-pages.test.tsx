import { fireEvent, screen } from '@testing-library/react-native';
import { Text as mockText } from 'react-native';

import CoachesScreen from '@/app/dev/coaches';
import SpecimenScreen from '@/app/dev/specimen';
import { renderWithTheme } from '@/test/render';

const mockBuild = { SPECIMEN: true };
const mockPush = jest.fn();
jest.mock('@/lib/specimen', () => ({
  get SPECIMEN() {
    return mockBuild.SPECIMEN;
  },
}));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => jest.requireActual('react').createElement(mockText, null, `to ${href}`),
  router: { navigate: jest.fn(), push: (...args: unknown[]) => mockPush(...args) },
  Stack: { Screen: () => null },
}));

describe('the pages for developers', () => {
  it('links the coach picture page beside the others', async () => {
    mockBuild.SPECIMEN = true;
    await renderWithTheme(<SpecimenScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Open Coaches' }));
    expect(mockPush).toHaveBeenCalledWith('/dev/coaches');
  });

  it('shows neither page in a store build', async () => {
    mockBuild.SPECIMEN = false;
    const view = await renderWithTheme(<SpecimenScreen />);
    expect(screen.getByText('to /')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open Coaches' })).toBeNull();
    await view.unmount();
    await renderWithTheme(<CoachesScreen />);
    expect(screen.getByText('to /')).toBeOnTheScreen();
  });
});
