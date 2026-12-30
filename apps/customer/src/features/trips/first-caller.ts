import type { TripDetail } from '@citius/backend/customer';

import { dialled } from '@/features/travel/phone-number';

/**
 * The person the trip's Call action rings: the group's own tour manager, else the trip's, else
 * anyone listed with a number that can be dialled. Null when no one has one (the action offers email instead).
 */
export function firstCaller(detail: Pick<TripDetail, 'contacts'> | undefined) {
  const withPhone = (detail?.contacts ?? []).filter((contact) => contact.phone && dialled(contact.phone));
  return withPhone.find((contact) => contact.scope === 'group') ?? withPhone[0] ?? null;
}
