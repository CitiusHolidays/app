import type { TripDetail } from '@citius/backend/customer';

import { firstCaller } from './first-caller';

const contact = (id: string, scope: 'trip' | 'group', phone: string | null): TripDetail['contacts'][number] => ({ id, name: id, phone, reportingInstructions: null, scope });

describe('first caller', () => {
  it("rings the group's own tour manager first", () => {
    expect(firstCaller({ contacts: [contact('desk', 'trip', '+91 22 0000 0001'), contact('rahul', 'group', '+91 22 0000 0002')] })?.id).toBe('rahul');
  });

  it("falls back to the trip's contact, and skips anyone without a number", () => {
    expect(firstCaller({ contacts: [contact('rahul', 'group', null), contact('desk', 'trip', '+91 22 0000 0001')] })?.id).toBe('desk');
  });

  it('skips a number that cannot be dialled as written', () => {
    expect(firstCaller({ contacts: [contact('rahul', 'group', '+91 22 0000 0001 ext. 24'), contact('desk', 'trip', '+91 22 0000 0002')] })?.id).toBe('desk');
  });

  it('has no one to call without a phone number, or before the detail arrives', () => {
    expect(firstCaller({ contacts: [contact('rahul', 'group', null)] })).toBeNull();
    expect(firstCaller(undefined)).toBeNull();
  });
});
