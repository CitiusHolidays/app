import { countWords, newStopWords } from './bar-words';
import type { CoachGroup } from './coach-groups';

const coach = (here: number, total: number): CoachGroup => ({ here, kind: 'coach', label: 'K01', left: total - here, total, value: 'k1' });
const base = { complete: true, groups: [coach(97, 126)], marked: false, names: true, stop: 'Gondola base' };

describe('the bar at the foot', () => {
  it('counts the trip and says what a tap does', () => {
    expect(countWords(base)).toEqual({ text: '29 to mark. Tap a name when you see them', title: '97 of 126 here' });
    expect(countWords({ ...base, names: false }).text).toBe('29 to mark');
    expect(countWords({ ...base, marked: true }).text).toBe('Tap a name to take the mark off');
  });
  it('names the stop when all are here, and never says all over a list that did not load', () => {
    const groups = [coach(126, 126)];
    expect(countWords({ ...base, groups })).toEqual({ text: 'Gondola base', title: 'All 126 here' });
    expect(countWords({ ...base, complete: false, groups, names: false })).toEqual({ text: '0 to mark', title: '126 of 126 here' });
  });
  it('says what the stop before a new one came to', () => {
    expect(newStopWords({ expected: 126, present: 126, stopLabel: 'Gondola base' }, true)).toEqual({ text: 'Gondola base: all 126 here', title: 'New stop started' });
    expect(newStopWords({ expected: 3, present: 3, stopLabel: 'Lobby' }, false).text).toBe('Lobby: 3 of 3 here');
  });
});
