import type { DestinationPhoto, TripDetail, TripSummary } from '@citius/backend/customer';

import type { Seed } from './variants';

/**
 * Fake trips for the specimen route's seed toggle (dev and EXPO_PUBLIC_SPECIMEN=1 builds only), so
 * the owner can see states that are hard to reach with a real account: a trip under way, several
 * to come, a past one, a destination without a photo, a child awaiting consent. Dates are counted
 * from today, so "Day 3 of 8" stays true. The photos are the website's own destination covers.
 * Nothing here is sent anywhere; ids start with `seed-` so they never match a real trip.
 */

const COVERS = {
  bali: { path: '/images/event-photo-booth/bali.webp', placeholder: 'UjHoE?t6V@oKL4NHn~fP?dRlaxj@x^ayaya#' },
  japan: { path: '/images/destinations/japan.webp', placeholder: 'UdJ?$}S$S$t7~VNGRje.GFt7xaofIcjZsmWB' },
  kashmir: { path: '/images/destinations/kashmir.webp', placeholder: 'UPE;f,-;oLtR?w%Loet7xZofaeoLNLWBR*WB' },
  santorini: { path: '/gallery/account/amalfi-santorini/santorini.webp', placeholder: 'UXH_lRRjoft7_1NKbIWB~VR+V@oc?HV@aet7' },
} satisfies Record<string, DestinationPhoto>;

/** The calendar day `offset` days from `now`, as YYYY-MM-DD. */
function day(now: number, offset: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

interface SeedTrip {
  cover: DestinationPhoto | null;
  days: string[];
  destination: string;
  end: number;
  groupName: string;
  id: string;
  minors: string[];
  role?: TripSummary['role'];
  start: number;
}

const TRIPS: SeedTrip[] = [
  {
    cover: COVERS.kashmir,
    days: [
      'Arrive in Srinagar. Houseboat check-in on Dal Lake.',
      'Shikara ride at sunrise\nMughal gardens: Nishat and Shalimar.',
      'Gulmarg gondola to Kongdoori\nLunch in the meadow, back by 5 pm.',
      'Pahalgam via the saffron fields of Pampore.',
      'Betaab Valley and Aru Valley.',
      'Sonamarg and the Thajiwas glacier.',
      'Old city walk and Shankaracharya temple.',
      'Fly home from Srinagar.',
    ],
    destination: 'Kashmir',
    end: 5,
    groupName: 'Rao family · Kashmir in December',
    id: 'seed-kashmir',
    minors: ['Mira Rao'],
    start: -2,
  },
  {
    cover: COVERS.japan,
    days: ['Land in Tokyo. Shinjuku by night.', 'Asakusa and the Sumida river.', 'Bullet train to Kyoto.', 'Fushimi Inari at dawn.', 'Arashiyama bamboo grove.', 'Nara day trip.', 'Osaka food walk.', 'Fly home from Kansai.'],
    destination: 'Japan: Tokyo and Kyoto',
    end: 19,
    groupName: 'Sunrise Tours · Japan in winter',
    id: 'seed-japan',
    minors: [],
    start: 12,
  },
  {
    cover: COVERS.santorini,
    days: ['Athens and the Acropolis.', 'Ferry to Santorini.', 'Oia at sunset.', 'Fira to Oia caldera walk.', 'Fly home.'],
    destination: 'Santorini and Athens',
    end: 65,
    groupName: 'Mehta wedding party',
    id: 'seed-santorini',
    minors: [],
    role: 'organizer',
    start: 61,
  },
  {
    cover: null,
    days: [],
    destination: 'Rishikesh',
    end: 94,
    groupName: 'Office offsite 2027',
    id: 'seed-rishikesh',
    minors: [],
    start: 90,
  },
  {
    cover: COVERS.bali,
    days: ['Arrive in Denpasar.', 'Ubud rice terraces.', 'Uluwatu temple at sunset.', 'Fly home.'],
    destination: 'Bali',
    end: -136,
    groupName: 'Rao family · Bali',
    id: 'seed-bali',
    minors: ['Mira Rao'],
    start: -140,
  },
];

function summary(trip: SeedTrip, now: number): TripSummary {
  const phase = trip.end < 0 ? 'past' : trip.start <= 0 ? 'ongoing' : 'upcoming';
  return {
    cover: trip.cover,
    destination: trip.destination,
    groupCode: `${trip.destination.slice(0, 1).toUpperCase()}02`,
    groupName: trip.groupName,
    jobCode: `JC-${trip.id}`,
    minorCount: trip.minors.length,
    phase,
    role: trip.role ?? 'traveller',
    travelEndDate: day(now, trip.end),
    travelStartDate: day(now, trip.start),
    travellerName: 'Asha Rao',
    tripId: trip.id,
  };
}

/** The trips a seed shows on Journeys; null for a seed that shows no data (loading). */
export function seedTrips(seed: Seed, now: number): TripSummary[] | null {
  switch (seed) {
    case 'empty':
      return [];
    case 'loading':
      return null;
    case 'one':
      return [summary(TRIPS[0]!, now)];
    default:
      return TRIPS.map((trip) => summary(trip, now));
  }
}

/** A seeded trip's detail, or undefined for an id that is not a seed. */
export function seedDetail(tripId: string | undefined, now: number): TripDetail | undefined {
  const trip = TRIPS.find((item) => item.id === tripId);
  if (!trip) return undefined;
  const sharedAt = now - 3 * 3_600_000;
  return {
    announcements: [
      { authorName: 'Rahul Mehta', body: 'Coach leaves the hotel at 08:30 sharp tomorrow. Carry a warm layer for the gondola.', id: 'a1', sharedAt },
      { authorName: 'Rahul Mehta', body: 'Dinner tonight is on the houseboat at 8 pm.', id: 'a2', sharedAt: sharedAt - 86_400_000 },
      { authorName: 'Citius Holidays', body: 'Your e-tickets are ready. Your tour manager has a printed copy.', id: 'a3', sharedAt: sharedAt - 3 * 86_400_000 },
    ],
    contacts: [
      { id: 'c1', name: 'Rahul Mehta', phone: '+91 98200 00000', reportingInstructions: 'Meet at the hotel lobby at 08:15 each morning.', scope: 'group' },
      { id: 'c2', name: 'Citius trip desk', phone: '+91 22 0000 0000', reportingInstructions: null, scope: 'trip' },
    ],
    documents: [
      { fullName: 'Asha Rao', isMinor: false, passportStatus: 'Received', ticketStatus: 'Issued', travellerId: 'me', visaRequired: false, visaStatus: null },
      ...trip.minors.map((name, index) => ({
        fullName: name,
        isMinor: true,
        passportStatus: 'Pending',
        ticketStatus: 'Issued',
        travellerId: `minor-${index}`,
        visaRequired: true,
        visaStatus: 'Applied',
      })),
    ],
    me: { fullName: 'Asha Rao', groupCode: summary(trip, now).groupCode ?? null, travellerId: 'me' },
    minors: trip.minors.map((fullName, index) => ({ consent: 'none' as const, fullName, travellerId: `minor-${index}` })),
    plan: trip.days.length
      ? { content: trip.days.map((text, index) => `Day ${index + 1}: ${text}`).join('\n'), title: trip.destination, updatedAt: now - 2 * 86_400_000, version: 3 }
      : null,
    trip: summary(trip, now),
    updatedAt: now,
  };
}
