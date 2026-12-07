import { render, screen } from '@testing-library/react-native';
import { Profiler, type ReactNode } from 'react';
import { Text } from 'react-native';

import { createSliceContext } from './slice-context';

interface Value {
  count: number;
  label: string;
}

const Slices = createSliceContext<Value>('useValue needs its provider');

function Counted({ children, onRender }: { children: ReactNode; onRender: () => void }) {
  return (
    <Profiler id="counted" onRender={onRender}>
      {children}
    </Profiler>
  );
}

function LabelReader() {
  const { label } = Slices.useSlice('label');
  return <Text>{`label:${label}`}</Text>;
}

function WholeReader() {
  const value = Slices.useSlice();
  return <Text>{`whole:${value.label}/${value.count}`}</Text>;
}

describe('slice context', () => {
  it('re-renders a consumer only when a field it named changes', async () => {
    const labelRenders = jest.fn();
    const wholeRenders = jest.fn();
    // The readers are created once, as a provider's children are, so only the store re-renders them.
    const readers = (
      <>
        <Counted onRender={labelRenders}>
          <LabelReader />
        </Counted>
        <Counted onRender={wholeRenders}>
          <WholeReader />
        </Counted>
      </>
    );
    const view = await render(<Slices.Provider value={{ count: 0, label: 'a' }}>{readers}</Slices.Provider>);
    expect(labelRenders).toHaveBeenCalledTimes(1);
    expect(wholeRenders).toHaveBeenCalledTimes(1);

    await view.rerender(<Slices.Provider value={{ count: 1, label: 'a' }}>{readers}</Slices.Provider>);
    expect(screen.getByText('whole:a/1')).toBeOnTheScreen();
    expect(labelRenders).toHaveBeenCalledTimes(1);
    expect(wholeRenders).toHaveBeenCalledTimes(2);

    await view.rerender(<Slices.Provider value={{ count: 1, label: 'b' }}>{readers}</Slices.Provider>);
    expect(screen.getByText('label:b')).toBeOnTheScreen();
    expect(labelRenders).toHaveBeenCalledTimes(2);
    expect(wholeRenders).toHaveBeenCalledTimes(3);
  });

  it('says which provider is missing', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(render(<LabelReader />)).rejects.toThrow('useValue needs its provider');
    jest.restoreAllMocks();
  });
});
