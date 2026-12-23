import type { OfficeAnnouncement } from '@citius/backend';

export const travellers = (count: number) => `${count} ${count === 1 ? 'traveller' : 'travellers'}`;

/** "K02", or "everyone" for a message to the whole trip. */
export const audienceOf = (message: Pick<OfficeAnnouncement, 'groupCode'>) => message.groupCode?.trim() || 'everyone';

/** Whose travellers were told: names the trip when the tour manager has several. */
export const officeHint = (tripName: string | null) => `What Operations has told your travellers${tripName ? ` on ${tripName}` : ''}`;
