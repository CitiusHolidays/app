import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type RosterEntry } from '@/features/trip-pack/trip-pack';

import { findPeople, noMatchWords } from './find-people';

const base = buildTripPack({ batches, commandCenter, complete: true, savedAt: 1, tourManagers, travellers });
const [someone] = base.roster;
if (!someone) throw new Error('no traveller');
const person = (name: string, batchId: string, travelling = true): RosterEntry => ({ ...someone, batchId, id: name, name, travelling });
const pack = {
  ...base,
  roster: [
    person('Meera Banerjee', 'tb_1'),
    person('Chetan Menon', 'tb_1'),
    person('Tanvi Mehra', 'tb_2'),
    person('Arjun Menon', 'tb_2'),
    person('Karim Ahmed', 'tb_2'),
    person('Mehul Gone', 'tb_2', false),
    person('Mercy O’Brien-Lée', ''),
  ],
};
const names = (query: string, present: string[] = [], held?: Map<string, boolean>) => findPeople(pack, query, new Set(present), held).map((found) => found.entry.name);

describe('findPeople', () => {
  it('finds people in every coach, those still to mark first, each with their coach', () => {
    const found = findPeople(pack, 'me', new Set(['Meera Banerjee', 'Chetan Menon']));
    expect(found.map(({ entry, here, where }) => [entry.name, here, where])).toEqual([
      ['Arjun Menon', false, 'Bus 2, to mark'],
      ['Mercy O’Brien-Lée', false, 'No bus, to mark'],
      ['Tanvi Mehra', false, 'Bus 2, to mark'],
      ['Chetan Menon', true, 'Bus 1, here'],
      ['Meera Banerjee', true, 'Bus 1, here'],
    ]);
  });

  it('matches from the start of any word, not inside one', () => {
    expect(names('menon')).toEqual(['Arjun Menon', 'Chetan Menon']);
    expect(names('arjun  MEN ')).toEqual(['Arjun Menon']);
    expect(names('enon')).toEqual([]);
  });

  /** Whether a search on a trip with only this person finds them. */
  const finds = (name: string, query: string) => findPeople({ batches: [], roster: [person(name, '')] }, query, new Set()).length === 1;

  /** One table of spellings: how the name is saved, and the ways people type it. */
  const SPELLINGS: [kind: string, name: string, typed: string[]][] = [
    ['any words, any order', 'Arjun Kumar Menon', ['arjun menon', 'menon arjun', 'men kum', 'arjun k', 'arjunkumar']],
    ['initials with dots', 'S.K. Rao', ['sk rao', 'sk', 'skrao', 'rao sk', 'rao s.k.', 's k rao', 'k rao']],
    ['initials with dots', 'S. K. Rao', ['rao', 'sk rao', 's.k. rao', 'k rao']],
    ['initials with dots', 'A.P.J. Kalam', ['apj kalam', 'apj', 'kalam apj', 'pj kal']],
    ['initials apart', 'S K Rao', ['sk rao', 'sk', 'rao sk', 's.k. rao']],
    ['initials joined', 'SK Rao', ['s k rao', 's.k. rao', 's k', 'rao s k']],
    ['parts apart', 'Abdul Rahman', ['abdulrahman', 'abdulrah', 'abdul-rahman']],
    ['parts joined', 'AbdulRahman Khan', ['abdul rahman', 'khan abdul rahman']],
    ['hyphen', 'Jean-Pierre Roy', ['jeanpierre', 'jean pierre', 'roy jeanpierre', 'pierreroy']],
    ['hyphen', 'Mercy O’Brien-Lée', ['brien', 'obrien', "o'brien", 'brien lee', 'O’Brien-Lée', 'lee', 'lée', 'mercy lee', 'brienlee']],
    ['d’', 'Ivan D’Costa', ['costa', 'dcosta', "d'costa", 'd’costa', 'd costa', 'costa ivan', "d'c"]],
    ['d’', "Maria D'Souza", ['souza', 'd souza', 'dsouza', 'D’SOUZA maria', 'mariadsouza']],
    ['d apart', 'Maria D Souza', ['dsouza', "d'souza", 'maria dsouza', 'dsouza maria']],
    ['d joined', 'Maria DSouza', ['d souza', 'd’souza', 'd souza maria']],
    ['o joined', 'OBrien Das', ["o'brien", 'o brien']],
    ['de', 'Ana de Souza', ['desouza', 'de souza', 'souza', 'ana desouza']],
    ['de joined', 'Ana DeSouza', ['de souza', 'desouza']],
    ['al-', 'Omar Al-Rashid', ['alrashid', 'al rashid', 'al-rashid', 'rashid', 'omar alrashid']],
    ['al joined', 'Omar AlRashid', ['al rashid', 'al-rashid']],
    ['brackets', 'Priya (Pinky) Shah', ['pinky', '(pinky)', 'priya shah', 'pinky shah', 'shah (p']],
    ['accents', 'Renée Müller', ['renee', 'muller', 'renée müller', 'reneemuller']],
    ['accents', 'Søren Łuk', ['soren', 'luk', 'søren łuk', 'SØREN', 'sorenluk']],
    ['accents', 'Đorđe Strauß', ['dorde', 'strauss', 'strauß']],
    ['accents', 'Æsa Þor', ['aesa', 'thor', 'æsa']],
  ];
  it.each(SPELLINGS.flatMap(([kind, name, typed]) => typed.map((query) => [kind, name, query] as const)))('spelling, %s: finds %s by "%s"', (_, name, query) => {
    expect(finds(name, query)).toBe(true);
  });

  it('finds every way of writing a name with its spaces, dots and hyphens kept, changed or dropped', () => {
    const marks = ['', ' ', '.', '. ', '-'];
    const people = [['S', 'K', 'Rao'], ['A', 'P', 'J', 'Kalam'], ['Maria', 'D', 'Souza'], ['Abdul', 'Rahman', 'Khan'], ['Jean', 'Pierre', 'Roy'], ['Mohd', 'Ali'], ['Søren', 'Łuk']];
    const write = (parts: readonly string[]): string[] =>
      parts.slice(1).reduce<string[]>((forms, part) => forms.flatMap((form) => marks.map((mark) => form + mark + part)), [parts[0] ?? '']);
    const missed: string[] = [];
    let tried = 0;
    for (const parts of people) {
      const forms = write(parts);
      for (const name of forms) {
        const roster = [person(name, '')];
        // Every fifth form of the longest name is enough: they repeat the same joins.
        for (const query of forms.filter((_, index) => forms.length < 100 || index % 5 === 0)) {
          tried += 1;
          if (findPeople({ batches: [], roster }, query, new Set()).length !== 1) missed.push(`${name} by ${query}`);
        }
      }
    }
    expect(missed).toEqual([]);
    expect(tried).toBeGreaterThan(5000);
  });

  it('still says nobody for a name that is not there, however it is written', () => {
    const trip = { ...pack, batches: [], complete: true, roster: ['S.K. Rao', 'Maria D Souza', 'Abdul Rahman', 'Jean-Pierre Roy'].map((name) => person(name, '')) };
    for (const query of ['sr', 'ks rao', 'skr ao x', 'mariasouza', 'souzad', 'rahmanabdul', 'bdul', 'ierre', 'jeanroy', 'sk roy', 'ao']) {
      expect([query, findPeople(trip, query, new Set()).length]).toEqual([query, 0]);
      expect(noMatchWords(query, trip).text).toBe(`Nobody on this trip is called ${query}.`);
    }
  });

  it('keeps numbers whole', () => {
    expect(finds('Guest 12', '1 2')).toBe(false);
    expect(finds('Guest 1 2', '12')).toBe(false);
    expect(finds('Guest 12', '2')).toBe(false);
    for (const query of ['guest 12', 'guest12', '12 guest', '1']) expect([query, finds('Guest 12', query)]).toEqual([query, true]);
  });

  it('only narrows with each letter typed', () => {
    const roster = ['S.K. Rao', 'SK Rao', 'Maria D’Souza', 'Maria DSouza', 'Abdul Rahman', 'Jean-Pierre Roy', 'Søren Łuk', 'Guest 1 2', 'Guest 12', 'Strauß Rao'].map((name) => person(name, ''));
    const found = (query: string) => findPeople({ batches: [], roster }, query, new Set()).map((hit) => hit.entry.name);
    const letters = [..."skraomdu 'j-.p12ß"];
    let seed = 5;
    for (let round = 0; round < 3000; round += 1) {
      let query = '';
      let before: string[] | null = null;
      for (let step = 0; step < 7; step += 1) {
        seed = (seed * 16807) % 2147483647;
        query += letters[seed % letters.length];
        const now = found(query);
        // Before the first letter there is no search yet, so nobody was left out.
        if (before) expect([query, now.filter((name) => !before?.includes(name))]).toEqual([query, []]);
        before = /[a-z0-9ß]/.test(query) ? now : null;
      }
    }
  });

  it('needs every typed word: a wrong one finds nobody', () => {
    expect(names('arjun mehra')).toEqual([]);
    expect(names('souza')).toEqual([]);
  });

  it('keeps Hindi vowels: they are not accents', () => {
    const hindi = { ...pack, roster: [person('मीरा राव', 'tb_1'), person('मोरा राव', 'tb_1')] };
    expect(findPeople(hindi, 'मी', new Set()).map((found) => found.entry.name)).toEqual(['मीरा राव']);
  });

  it('keeps a row where it was tapped until it folds, showing its new state', () => {
    const before = names('men');
    expect(names('men', ['Arjun Menon'], new Map([['Arjun Menon', false]]))).toEqual(before);
    expect(findPeople(pack, 'arjun', new Set(['Arjun Menon']), new Map([['Arjun Menon', false]]))[0]).toMatchObject({ here: true, where: 'Bus 2, here' });
    expect(names('men', ['Arjun Menon'])).toEqual(['Chetan Menon', 'Arjun Menon']);
  });

  it('lists nobody for an empty search, or for someone not travelling', () => {
    expect(names('  ')).toEqual([]);
    expect(names('.')).toEqual([]);
    expect(names('mehul')).toEqual([]);
  });

  it('names no coach on a trip without batches', () => {
    expect(findPeople({ batches: [], roster: [person('Karim Ahmed', '')] }, 'karim', new Set())[0]?.where).toBeNull();
  });
});

/** A tap on the first row marks that person as here, so the wrong one on top can leave somebody behind. */
describe('the order of a search', () => {
  const trip = (all: string[]) => ({ batches: [], roster: all.map((name) => person(name, '')) });
  const order = (all: string[], query: string, here: string[] = []) => findPeople(trip(all), query, new Set(here)).map((found) => found.entry.name);

  it.each([
    ['raman', ['Rama Nair', 'Raman Iyer'], ['Raman Iyer', 'Rama Nair']],
    ['anita', ['Ani Tandon', 'Anita Shah'], ['Anita Shah', 'Ani Tandon']],
    ['devan', ['Dev Anand', 'Devan Pillai'], ['Devan Pillai', 'Dev Anand']],
    ['an', ['A Nair', 'Anil Shah'], ['Anil Shah', 'A Nair']],
    ['sk', ['S Kumar', 'S.K. Rao', 'Skanda Rao'], ['S.K. Rao', 'Skanda Rao', 'S Kumar']],
  ])('"%s" lists those with the word first', (query, all, right) => {
    expect(order(all, query)).toEqual(right);
  });

  it('puts someone here who has the word above someone to mark who has not: the one exception to "to mark first"', () => {
    expect(order(['Rama Nair', 'Raman Iyer', 'Raman Shah'], 'raman', ['Raman Iyer'])).toEqual(['Raman Shah', 'Raman Iyer', 'Rama Nair']);
    expect(order(['Rama Nair', 'Raman Iyer'], 'raman', ['Raman Iyer'])).toEqual(['Raman Iyer', 'Rama Nair']);
  });

  it('never puts a person without the typed name above one who has it, on 60 random lists', () => {
    const first = 'Aarav Aditi Ajay Amit Amita Anand Anil Anita Anjali Ankit Ankita Arjun Asha Ashok Bala Bhavna Chetan Deepa Deepak Dev Devan Devansh Dinesh Divya Gita Gopal Hari Harish Isha Jaya Jayan Kabir Kamal Kamala Karan Kavita Kiran Kishan Lakshmi Lata Leela Madhu Madhur Maya Mira Mohan Nisha Nitin Om Pooja Priya Priyan Radha Raj Raja Rajan Rajiv Ram Rama Raman Ramesh Ravi Ravin Rekha Rita Rohan Rohit Sachin Sana Sandhya Sanjay Sara Sharad Shiv Shiva Sita Sonal Sunil Sunita Suman Suresh Tara Uma Usha Varun Vijay Vijaya Vimal Vina Vinay Vinod Yash'.split(' ');
    const last = 'Agarwal Ahuja Bose Chopra Das Desai Dutta Gandhi Ghosh Gupta Iyer Jain Joshi Kapoor Khan Kulkarni Kumar Mehra Mehta Menon Mishra Nair Nambiar Naidu Pandey Patel Pillai Rao Reddy Roy Saxena Sen Shah Sharma Shetty Singh Sinha Tandon Thomas Tiwari Varma Verma Yadav'.split(' ');
    let seed = 4242;
    const roll = (below: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % below;
    };
    const pick = (from: readonly string[]) => from[roll(from.length)] ?? '';
    const count = { lists: 0, outOfOrder: 0, typed: 0, wrongFirst: 0 };
    for (let round = 0; round < 60; round += 1) {
      const all = [...new Set(Array.from({ length: 300 }, () => `${roll(8) === 0 ? pick([...'ABDKMNPRSTV']) : pick(first)} ${pick(last)}`))];
      const pack = trip(all);
      const marked = new Set(all.filter(() => roll(3) === 0));
      count.lists += 1;
      for (const word of new Set(all.map((name) => name.split(' ')[0] ?? '').filter((name) => name.length > 1))) {
        for (const present of [new Set<string>(), marked]) {
          const has = findPeople(pack, word, present).map((found) => found.entry.name.split(' ').some((part) => part.startsWith(word)));
          count.typed += 1;
          if (!has[0]) count.wrongFirst += 1;
          if (has.lastIndexOf(true) > has.indexOf(false) && has.includes(false)) count.outOfOrder += 1;
        }
      }
    }
    expect(count).toEqual({ lists: 60, outOfOrder: 0, typed: count.typed, wrongFirst: 0 });
    expect(count.typed).toBeGreaterThan(5000);
  });
});

describe('noMatchWords', () => {
  it('says nobody is called that when it is so', () => {
    expect(noMatchWords(' Ravi  Rao ', pack)).toEqual({ text: 'Nobody on this trip is called Ravi Rao.', title: 'No match' });
  });

  it('does not say it over a roster that did not fully load', () => {
    expect(noMatchWords('Ravi', { ...pack, complete: false }).text).toBe('Not every traveller could be loaded, so Ravi may be missing here.');
  });

  it('does not say it about someone who is on the list but not travelling', () => {
    expect(names('mehul')).toEqual([]);
    expect(noMatchWords('mehul', pack).text).toBe('Mehul Gone is not travelling.');
    const two = { ...pack, roster: [...pack.roster, person('Mehul Rao', 'tb_1', false)] };
    expect(noMatchWords('mehul', two).text).toBe('2 people called mehul are not travelling.');
  });

  it('speaks of the people who have the typed word, when any do', () => {
    const gone = { ...pack, roster: [person('Rama Nair', '', false), person('Raman Iyer', '', false)] };
    expect(noMatchWords('raman', gone).text).toBe('Raman Iyer is not travelling.');
  });
});
