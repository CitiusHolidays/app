import { titleTop } from './title-top';

describe('where a tab title starts', () => {
  it('tucks up beside the island, and stands just clear of a plain status bar', () => {
    expect(titleTop(62)).toBe(55);
    expect(titleTop(24)).toBe(28);
  });
});
