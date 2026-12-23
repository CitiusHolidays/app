import type { CommandCenter, DestinationPhoto, OfficeAnnouncement, StaffLocalContact, StaffTripPlan, TourManagerRow, TravelBatchRow, TravellerRow } from '@citius/backend';

import { APP_LOCALE, CLOCK_OPTIONS, parseDay } from '@/lib/dates';

/**
 * Version 2 added `complete`; version 3 keeps only the tour manager's own group (the server
 * narrows the roster; batches follow it). Older packs are ignored and fetched again.
 */
export const TRIP_PACK_VERSION = 3;
export const TRIP_PACK_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RosterEntry {
  batchId: string;
  batchLabel: string;
  callingStatus: string;
  /** Who a minor travels with. Kept for minors only, for the line under their name. */
  guardians?: TravellerRow['guardians'];
  guestType: string;
  id: string;
  /** Only ever true: missing for everyone else, from an older server, and in packs saved before it. */
  isMinor?: true;
  name: string;
  /** Status words only (for example "Received"); never a file, number or date. */
  passportStatus: string;
  /** Dialable form (digits and a leading +), empty when Citius holds no number. */
  phone: string;
  /** False for cancellations and last-minute drops: they are listed but not counted. */
  travelling: boolean;
  visaStatus: string;
}

export interface TripContact {
  name: string;
  note?: string;
  phone?: string;
  role: string;
}

export interface TripPack {
  /**
   * Each batch's travel dates ("YYYY-MM-DD", or empty) give its departure window on the roster.
   * Optional: packs saved before they were kept show no window until the next refresh.
   */
  batches: { id: string; label: string; travelEndDate?: string; travelStartDate?: string }[];
  clientName: string;
  /** False when a batch, traveller or contact list hit the page budget: the roster may be short. */
  complete: boolean;
  contacts: TripContact[];
  /**
   * The destination's photo on the website, or null when Citius has none. Optional: packs saved
   * before covers existed have no field and show the navy poster until the next refresh.
   */
  cover?: DestinationPhoto | null;
  destination: string;
  expiresAt: number;
  jobCardId: string;
  jobCode: string;
  /**
   * People at the destination, and whether travellers see each one. Optional: an older server sends
   * none, and packs saved before them have no field.
   */
  localContacts?: StaffLocalContact[];
  /**
   * What the office sent to this tour manager's travellers, newest first. Optional: an older server
   * sends none, and packs saved before them have no field.
   */
  officeMessages?: OfficeAnnouncement[];
  /**
   * The published day plans: the trip's and its groups' own. Optional: an older server sends none,
   * and packs saved before them read `schedule` until the next refresh.
   */
  plans?: StaffTripPlan[];
  /**
   * Each assigned tour manager's reporting note with the batch it is for, or null for the whole
   * trip. Optional: in packs saved before it only `contacts` has the notes, joined per person.
   */
  reportingNotes?: { batchId: string | null; text: string }[];
  roster: RosterEntry[];
  savedAt: number;
  schedule: { itineraryText: string; proposalCode: string };
  status: string;
  travelEndDate: string;
  travelStartDate: string;
  version: typeof TRIP_PACK_VERSION;
}

export interface TripPackSource {
  batches: TravelBatchRow[];
  commandCenter: CommandCenter;
  /** Every list was read to the end. */
  complete: boolean;
  savedAt: number;
  tourManagers: TourManagerRow[];
  travellers: TravellerRow[];
}

/**
 * A contact's list key. Tour managers are one entry per name and phone, and each office role is
 * listed once, so role, name and phone together name exactly one contact.
 */
export function contactKey(contact: TripContact) {
  return [contact.role, contact.name, contact.phone ?? ''].join('|');
}

function dialable(phone: string | undefined | null) {
  const trimmed = (phone ?? '').trim();
  const digits = trimmed.replace(/[^\d]/g, '');
  if (!digits) {
    return '';
  }
  return trimmed.replace(/[()\s]/g, '').startsWith('+') ? `+${digits}` : digits;
}

/** "JC-001 / B01" reads as "B01" inside its own trip: the Job Card code is already on screen. */
function batchLabel(batch: Pick<TravelBatchRow, 'batchCode' | 'batchReference'>, jobCode = '') {
  const label = batch.batchReference.trim() || batch.batchCode.trim() || 'Batch';
  const code = jobCode.trim();
  if (code && label.startsWith(code)) {
    const rest = label.slice(code.length).replace(/^[\s/:·\-–—]+/, '').trim();
    if (rest) return rest;
  }
  return label;
}

const byText = (left: string, right: string) => left.localeCompare(right, undefined, { sensitivity: 'base' });

/** A minor's own fields; nothing for anyone else. */
function minorFields({ guardians, isMinor }: TravellerRow): Pick<RosterEntry, 'guardians' | 'isMinor'> {
  if (isMinor !== true) return {};
  return { isMinor, ...(guardians && { guardians: guardians.map(({ fullName, id }) => ({ fullName, id })) }) };
}

/** A plan's own fields by name, like the rest of the pack. */
function savedPlan({ changeNote, content, days, groupCode, scope, title, travelBatchId, updatedAt, version }: StaffTripPlan): StaffTripPlan {
  return {
    ...(changeNote !== undefined && { changeNote }),
    content,
    ...(days && {
      days: days.map((day) => ({
        date: day.date,
        day: day.day,
        stops: day.stops.map(({ endTime, id, mapPlace, meetingPoint, note, place, time }) => ({ endTime, id, mapPlace, meetingPoint, note, place, time })),
        title: day.title,
      })),
    }),
    groupCode,
    ...(scope && { scope }),
    title,
    travelBatchId,
    updatedAt,
    version,
  };
}

/** An office message's own fields by name, like the rest of the pack. */
const savedOfficeMessage = ({ authorName, body, groupCode, id, recipientCount, sharedAt }: OfficeAnnouncement): OfficeAnnouncement => ({
  authorName,
  body,
  groupCode,
  id,
  recipientCount,
  sharedAt,
});

/** A local contact's own fields by name, with the number in dialable form. */
const savedLocalContact = ({ id, name, phone, role, shownToTravellers }: StaffLocalContact): StaffLocalContact => ({
  id,
  name: name.trim(),
  phone: dialable(phone),
  role: role.trim(),
  shownToTravellers,
});

/** The pack expires 7 days after the trip's last day ends; without an end date, 7 days after saving. */
export function packExpiresAt({ savedAt, travelEndDate }: { savedAt: number; travelEndDate: string }) {
  const end = parseDay(travelEndDate.trim());
  if (!end) {
    return savedAt + TRIP_PACK_TTL_DAYS * DAY_MS;
  }
  const expiry = new Date(end);
  expiry.setDate(expiry.getDate() + 1 + TRIP_PACK_TTL_DAYS);
  return expiry.getTime();
}

export function isPackExpired(pack: Pick<TripPack, 'expiresAt'>, now: number) {
  return now >= pack.expiresAt;
}

/**
 * Builds the offline trip pack from server rows. Every stored field is named here; anything
 * else in the responses (passport scan flags and expiry, email, consent, finance) is dropped.
 */
export function buildTripPack(source: TripPackSource): TripPack {
  const { jobCard, localContacts, officeAnnouncements, plans, proposal } = source.commandCenter;
  const allBatches = source.batches
    .map((batch) => ({
      id: batch.id,
      label: batchLabel(batch, jobCard.jobCode),
      travelEndDate: batch.travelEndDate ?? '',
      travelStartDate: batch.travelStartDate ?? '',
    }))
    .sort((left, right) => byText(left.label, right.label));
  const labelById = new Map(allBatches.map((batch) => [batch.id, batch.label]));
  // The batch list covers the whole Job Card, but a tour manager's roster is their own group:
  // offer only the batches someone in that group travels in (filters, audiences, counts).
  const inGroup = new Set(source.travellers.map((row) => row.travelBatchId));
  const batches = allBatches.filter((batch) => inGroup.has(batch.id));
  const batchOrder = new Map(batches.map((batch, index) => [batch.id, index]));

  const roster: RosterEntry[] = source.travellers
    .map((row) => ({
      batchId: row.travelBatchId ?? '',
      batchLabel: labelById.get(row.travelBatchId) ?? (row.travelBatchCode || ''),
      callingStatus: row.callingStatus ?? '',
      guestType: row.guestType ?? '',
      id: row.id,
      name: row.fullName.trim(),
      passportStatus: row.passportStatus ?? '',
      phone: dialable(row.contactNo),
      travelling: !(row.cancellation || row.lastMinuteDrop),
      visaStatus: row.visaStatus ?? '',
      ...minorFields(row),
    }))
    .sort((left, right) => {
      const batchDelta =
        (batchOrder.get(left.batchId) ?? Number.MAX_SAFE_INTEGER) -
        (batchOrder.get(right.batchId) ?? Number.MAX_SAFE_INTEGER);
      return batchDelta || byText(left.name, right.name);
    });

  // One contact per person: a tour manager assigned to several batches is one entry naming them all.
  const byPerson = new Map<string, { batches: string[]; name: string; notes: string[]; phone: string }>();
  for (const row of source.tourManagers.filter((candidate) => candidate.status === 'Assigned')) {
    const phone = dialable(row.phone);
    const key = `${row.name.trim().toLowerCase()}|${phone}`;
    const entry = byPerson.get(key) ?? { batches: [], name: row.name, notes: [], phone };
    const batch = row.travelBatchId ? labelById.get(row.travelBatchId) : undefined;
    if (batch && !entry.batches.includes(batch)) entry.batches.push(batch);
    const note = row.reportingInstructions.trim();
    if (note && !entry.notes.includes(note)) entry.notes.push(note);
    byPerson.set(key, entry);
  }
  const tourManagerContacts: TripContact[] = [...byPerson.values()].map((entry) => {
    const sorted = [...entry.batches].sort(byText);
    const contact: TripContact = { name: entry.name, role: sorted.length ? `Tour manager · ${sorted.join(', ')}` : 'Tour manager' };
    if (entry.notes.length) contact.note = entry.notes.join(' ');
    if (entry.phone) contact.phone = entry.phone;
    return contact;
  });
  const officeContacts: TripContact[] = [
    { name: jobCard.operationsOwnerName, role: 'Operations' },
    { name: jobCard.ticketingOwnerName, role: 'Ticketing' },
  ].filter((contact) => contact.name.trim());

  return {
    batches,
    clientName: jobCard.clientName,
    cover: source.commandCenter.destinationCover ?? null,
    complete: source.complete,
    contacts: [...tourManagerContacts, ...officeContacts],
    destination: jobCard.destination,
    expiresAt: packExpiresAt({ savedAt: source.savedAt, travelEndDate: jobCard.travelEndDate }),
    jobCardId: jobCard.id,
    jobCode: jobCard.jobCode,
    ...(localContacts && { localContacts: localContacts.map(savedLocalContact) }),
    ...(officeAnnouncements && { officeMessages: officeAnnouncements.map(savedOfficeMessage) }),
    ...(plans && { plans: plans.map(savedPlan) }),
    reportingNotes: source.tourManagers.flatMap(({ reportingInstructions, status, travelBatchId }) => {
      const text = reportingInstructions.trim();
      return status === 'Assigned' && text ? [{ batchId: travelBatchId || null, text }] : [];
    }),
    roster,
    savedAt: source.savedAt,
    schedule: {
      itineraryText: proposal?.itinerarySummary ?? '',
      proposalCode: proposal?.proposalCode ?? '',
    },
    status: jobCard.status,
    travelEndDate: jobCard.travelEndDate,
    travelStartDate: jobCard.travelStartDate,
    version: TRIP_PACK_VERSION,
  };
}

/** Only for tests, which pin the time zone. The locale and clock are the app's own (lib/dates). */
export interface FreshnessFormat {
  timeZone?: string;
}

function sameLocalDay(left: number, right: number) {
  const a = new Date(left);
  const b = new Date(right);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Saved, updated 07:12", with the date added when the save was on an earlier day. */
export function freshnessLabel(savedAt: number, now: number, format: FreshnessFormat = {}) {
  const time = new Intl.DateTimeFormat(APP_LOCALE, { ...CLOCK_OPTIONS, timeZone: format.timeZone }).format(savedAt);
  if (sameLocalDay(savedAt, now)) {
    return `Saved, updated ${time}`;
  }
  const day = new Intl.DateTimeFormat(APP_LOCALE, { day: 'numeric', month: 'short', timeZone: format.timeZone }).format(savedAt);
  return `Saved, updated ${day}, ${time}`;
}
