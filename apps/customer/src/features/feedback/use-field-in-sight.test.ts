import { fieldScrollTarget } from './use-field-in-sight';

const room = { barBottom: 120, bottom: 500 };

describe('keeping the field being typed in clear of the keyboard', () => {
  it('leaves a field already in sight where it is', () => {
    expect(fieldScrollTarget({ ...room, fieldBottom: 400, fieldTop: 300, offset: 50 })).toBeNull();
  });

  it('brings a field out from under the keyboard, and no further', () => {
    const to = fieldScrollTarget({ ...room, fieldBottom: 600, fieldTop: 500, offset: 50 })!;
    expect(600 - (to - 50)).toBe(500 - 16);
  });

  it('brings a field down from under the bar, never past the top of the page', () => {
    expect(fieldScrollTarget({ ...room, fieldBottom: 180, fieldTop: 80, offset: 200 })).toBe(200 - 56);
    expect(fieldScrollTarget({ ...room, fieldBottom: 180, fieldTop: 80, offset: 10 })).toBe(0);
  });

  it('keeps the top of a field too tall for the room in sight, where its first word goes', () => {
    expect(fieldScrollTarget({ ...room, fieldBottom: 700, fieldTop: 260, offset: 300 })).toBe(300 + 260 - 136);
    expect(fieldScrollTarget({ ...room, fieldBottom: 576, fieldTop: 136, offset: 300 })).toBeNull();
  });
});
