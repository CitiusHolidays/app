import type { TripDetail } from '@citius/backend/customer';

/**
 * The person the trip's Call action rings: the group's own tour manager, else the trip's, else
 * anyone listed with a phone. Null when no one has a number (the action offers email instead).
 */
export function firstCaller(detail: Pick<TripDetail, 'contacts'> | undefined) {
  const withPhone = (detail?.contacts ?? []).filter((contact) => contact.phone);
  return withPhone.find((contact) => contact.scope === 'group') ?? withPhone[0] ?? null;
}
