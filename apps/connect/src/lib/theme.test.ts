import { barTheme, connectThemes } from './theme';

const size = ({ fontSize, lineHeight }: { fontSize: number; lineHeight: number }) => `${fontSize}/${lineHeight}`;

it.each([connectThemes.light, connectThemes.dark])('sets the approved text sizes, $name', (theme) => {
  const { type } = theme;
  expect({
    body: size(type.secondary),
    button: size(type.bodyStrong),
    lead: size(type.body),
    name: size(type.rowTitle),
    oneLineBody: size(barTheme(theme).type.secondary),
    small: [size(type.label), size(type.meta)],
  }).toEqual({ body: '15/21', button: '15/21', lead: '17/24', name: '17/21', oneLineBody: '15/19', small: ['13/18', '13/18'] });
});
