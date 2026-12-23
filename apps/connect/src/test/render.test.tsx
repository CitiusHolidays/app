import { Text, TextInput, View } from 'react-native';

import { connectThemes } from '@/lib/theme';

import { faintWords, renderWithTheme } from './render';

const theme = connectThemes.dark;
const { ink } = theme.color;

describe('faintWords', () => {
  it('finds nothing in full ink on the screen', async () => {
    await renderWithTheme(<Text style={{ color: ink, fontSize: 15 }}>Asha</Text>, theme);
    expect(faintWords(theme)).toEqual([]);
  });

  it('counts a text’s own opacity, and that of every view above it', async () => {
    await renderWithTheme(
      <View>
        <Text style={{ color: ink, fontSize: 15, opacity: 0.4 }}>Faded</Text>
        <View style={{ opacity: 0.4 }}>
          <Text style={{ color: ink, fontSize: 15 }}>In a faded view</Text>
        </View>
        <View style={{ opacity: 0.6 }}>
          <View style={{ opacity: 0.6 }}>
            <Text style={{ color: ink, fontSize: 15 }}>Faded twice</Text>
          </View>
        </View>
      </View>,
      theme
    );
    expect(faintWords(theme).map((line) => line.split(':')[0])).toEqual(['Faded', 'In a faded view', 'Faded twice']);
  });

  it('fades a panel with its words: what is measured is what both end up as', async () => {
    await renderWithTheme(
      <View style={{ backgroundColor: '#ffffff', opacity: 0.5 }}>
        <Text style={{ color: '#000000', fontSize: 15 }}>On a faded panel</Text>
      </View>,
      theme
    );
    // Paper at night is #0b1026: the white panel ends up a mid grey and the black words near black, 5.6:1.
    expect(faintWords(theme)).toEqual([]);
  });

  it('reads a field’s value, and its placeholder while it is empty', async () => {
    await renderWithTheme(
      <View>
        <TextInput placeholder="Hidden behind the value" placeholderTextColor="#202020" style={{ color: '#303030', fontSize: 15 }} value="Typed" />
        <TextInput placeholder="Your name" placeholderTextColor="#303030" style={{ color: ink, fontSize: 15 }} value="" />
      </View>,
      theme
    );
    expect(faintWords(theme).map((line) => line.split(':')[0])).toEqual(['Typed', 'Your name']);
  });

  it('leaves out what is disabled', async () => {
    await renderWithTheme(
      <View accessibilityState={{ disabled: true }} style={{ opacity: 0.4 }}>
        <Text style={{ color: ink, fontSize: 15 }}>Send</Text>
      </View>,
      theme
    );
    expect(faintWords(theme)).toEqual([]);
  });
});
