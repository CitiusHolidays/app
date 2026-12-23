import type { OfficeAnnouncement } from '@citius/backend';

const HOUR = 60 * 60 * 1000;

function sampleMessages(now: number): OfficeAnnouncement[] {
  const message = (id: string, hoursAgo: number, groupCode: string | null, recipientCount: number, body: string): OfficeAnnouncement => ({
    authorName: 'Ops Person',
    body,
    groupCode,
    id,
    recipientCount,
    sharedAt: now - hoursAgo * HOUR,
  });
  return [
    message('office_1', 1, null, 126, 'Lunch is on the first floor today, not in the garden.'),
    message('office_2', 3, 'K02', 42, 'Please keep your room card with you. The hotel asks for it at breakfast and at the pool.'),
    message(
      'office_3',
      26,
      null,
      126,
      'Tomorrow starts early, so pack tonight.\n\nLeave large bags outside your door before you sleep. Keep your medicines, papers and a warm layer with you, because the large bags travel separately and you will not see them until the evening.'
    ),
    message('office_4', 50, 'K01', 1, 'Your spare key is at the front desk.'),
  ];
}

/** Invented messages for specimen builds (`office: 'messages'`): enough for "See all", one of them long. */
export const SAMPLE_OFFICE_MESSAGES = sampleMessages(Date.now());
