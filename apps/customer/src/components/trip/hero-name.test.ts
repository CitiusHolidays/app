import { heroNameSize } from './hero-size';

/** The larger two sizes at normal text, and at the largest (each grows to its own cap). */
const NORMAL = { display: 40, hero: 64 };
const LARGEST = { display: 60, hero: 76.8 };
const ROOM = 402 - 40;
const PLANE = 37;

describe("the size of a place's name on its header", () => {
  it.each([
    ['Kashmir', 'hero'],
    ['Santorini', 'hero'],
    ['वाराणसी', 'hero'],
    ['Kuala Lumpur', 'display'],
    ['Amalfi and Santorini', 'display'],
    ['Thiruvananthapuram', 'title'],
    ['Dubai, Abu Dhabi, Sharjah, Muscat and Salalah', 'title'],
  ])('sets %s as %s', (name, size) => {
    expect(heroNameSize(name, ROOM, NORMAL, PLANE)).toBe(size);
  });

  it('steps down on a narrow phone and at the largest text before a word would break', () => {
    expect(heroNameSize('Santorini', 360 - 40, NORMAL, PLANE)).toBe('hero');
    expect(heroNameSize('Bangalore', 320 - 40, NORMAL, PLANE)).toBe('display');
    expect(heroNameSize('Kashmir', 360 - 40, LARGEST)).toBe('hero');
    expect(heroNameSize('Visakhapatnam', 360 - 40, LARGEST)).toBe('title');
  });
});
