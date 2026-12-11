import { act, screen } from '@testing-library/react-native';

import { ReceiptCrop } from '@/features/expenses/receipt-crop';
import { renderWithTheme, withTheme } from '@/test/render';

/** The modal as a view that says whether it is up, and hands its `onShow` to the test. */
const mockModal: { onShow?: () => void } = {};
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ children, onShow, visible }: { children: React.ReactNode; onShow?: () => void; visible: boolean }) => {
      mockModal.onShow = onShow;
      return (
        <View testID={visible ? 'modal-up' : 'modal-down'}>{visible ? children : null}</View>
      );
    },
  };
});
/** Each status bar mounted, as a view named for its style. */
jest.mock('expo-status-bar', () => {
  const { View } = jest.requireActual('react-native');
  return { StatusBar: ({ style }: { style: string }) => <View testID={`status-bar-${style}`} /> };
});

const photo = { height: 4000, uri: 'file:///picked.jpg', width: 3000 };
const noop = { onCancel: jest.fn(), onDone: jest.fn(async () => undefined) };

describe('receipt crop status bar (iOS)', () => {
  it('turns the bar light once the modal is up, not as it presents, so iOS takes it', async () => {
    await renderWithTheme(<ReceiptCrop image={photo} {...noop} />);
    expect(screen.getByTestId('modal-up')).toBeOnTheScreen();
    // Presenting: a light bar set now is the one iOS captures, and it keeps the dark style it found.
    expect(screen.queryByTestId('status-bar-light')).not.toBeOnTheScreen();
    await act(async () => mockModal.onShow?.());
    expect(screen.getByTestId('status-bar-light')).toBeOnTheScreen();
  });

  it('waits for the show again when the same photo is picked after a Cancel', async () => {
    const view = await renderWithTheme(<ReceiptCrop image={photo} {...noop} />);
    await act(async () => mockModal.onShow?.());
    expect(screen.getByTestId('status-bar-light')).toBeOnTheScreen();
    await act(async () => view.rerender(withTheme(<ReceiptCrop image={null} {...noop} />)));
    await act(async () => view.rerender(withTheme(<ReceiptCrop image={photo} {...noop} />)));
    expect(screen.getByTestId('modal-up')).toBeOnTheScreen();
    expect(screen.queryByTestId('status-bar-light')).not.toBeOnTheScreen();
    await act(async () => mockModal.onShow?.());
    expect(screen.getByTestId('status-bar-light')).toBeOnTheScreen();
  });

  it('has no light bar while there is no photo to crop', async () => {
    await renderWithTheme(<ReceiptCrop image={null} {...noop} />);
    expect(screen.getByTestId('modal-down')).toBeOnTheScreen();
    expect(screen.queryByTestId('status-bar-light')).not.toBeOnTheScreen();
  });
});
