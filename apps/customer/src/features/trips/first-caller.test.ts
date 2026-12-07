import type { TripDetail } from '@citius/backend/customer';

import { firstCaller } from './first-caller';

const contact = (id: string, scope: 'trip' | 'group', phone: string | null): TripDetail['contacts'][number] => ({ id, name: id, phone, reportingInstructions: null, scope });

describe('first caller', () => {
  it("rings the group's own tour manager first", () => {
    expect(firstCaller({ contacts: [contact('desk', 'trip', '+911'), contact('rahul', 'group', '+912')] })?.id).toBe('rahul');
  });

  it("falls back to the trip's contact, and skips anyone without a number", () => {
    expect(firstCaller({ contacts: [contact('rahul', 'group', null), contact('desk', 'trip', '+911')] })?.id).toBe('desk');
  });

  it('has no one to call without a phone number, or before the detail arrives', () => {
    expect(firstCaller({ contacts: [contact('rahul', 'group', null)] })).toBeNull();
    expect(firstCaller(undefined)).toBeNull();
  });
});
