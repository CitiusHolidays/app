import type { PlanDay, TripPlan } from '@citius/backend/customer';

import { dayStops } from './day-plan';
import { sleepsThere, withNight } from './nights';
import { planSchedule } from './plan-schedule';

/** The words an office uses, put together by what is true of each line, never by the rule under test. */
const HOTELS = ['the hotel', 'hotel', 'Hotel Clarks Amer', 'Taj Lake Resort', 'the houseboat', 'your rooms', 'Lemon Tree', 'the desert camp', 'Novotel Airport'];
const TOWNS = ['Pahalgam', 'Tokyo', 'the houseboat', 'Hotel Pine', 'the camp'];
const each = (list: readonly string[], write: (one: string) => readonly string[]) => list.flatMap(write);

const SLEEPS = [
  ...each(HOTELS, (hotel) => [
    `Check in at ${hotel}`,
    `Check-in at ${hotel}`,
    `Check in to ${hotel}`,
    `Checkin at ${hotel}`,
    `Early check-in at ${hotel}`,
    `Transfer and check in at ${hotel}`,
    `Arrive and check-in at ${hotel}`,
    `Airport pickup and check-in at ${hotel}`,
    `Stay at ${hotel}`,
    `Dinner and overnight stay at ${hotel}`,
  ]),
  ...each(TOWNS, (town) => [`Overnight at ${town}`, `Overnight in ${town}`, `Overnight stay at ${town}`, `Night stay in ${town}`, `Night halt at ${town}`, `Overnight: ${town}`, `Overnight - ${town}`, `Stay overnight at ${town}`, `Dinner and overnight at ${town}`]),
  'Hotel check-in',
  'Houseboat check-in on Dal Lake',
  'Airport pickup and hotel check-in',
  'Reach the hotel and check in',
  'Transfer to the hotel, check-in',
  'Return to the hotel for overnight stay',
  '2 nights in a houseboat',
  'Check in to our hotel in Shinjuku',
  'Arrive Srinagar, transfer to houseboat and check in',
  'Transfer to hotel for check in',
  'Proceed to Hyatt Regency for check-in',
  'Evening free, overnight at Gulmarg',
  'Return to houseboat, overnight stay',
];

const DOES_NOT = [
  ...each(HOTELS, (hotel) => [
    `Check out of ${hotel}`,
    `Check-out from ${hotel}`,
    `Checkout from ${hotel}`,
    `Late check-out at ${hotel}`,
    `Breakfast at ${hotel} and check out`,
    `Early breakfast at ${hotel}`,
    `Packed breakfast from ${hotel}`,
    `Back to ${hotel}`,
    `Return to ${hotel}`,
    `Rest at ${hotel}`,
    `Lunch at ${hotel}`,
    `Gala night at ${hotel}`,
    `Stay at ${hotel} till noon`,
    `Leave ${hotel} for the airport and check in`,
    `Check in at ${hotel} for a few hours`,
    `Check in at ${hotel}, day use`,
    `Breakfast after overnight stay at ${hotel}`,
    `Pickup from ${hotel}`,
    `Conference at ${hotel}`,
  ]),
  ...each(['train', 'flight', 'bus', 'coach journey', 'drive', 'ferry', 'cruise'], (way) => [`Overnight ${way} to Kyoto`, `Overnight in the ${way}`, `Board the overnight ${way}`]),
  ...each(['the airport', 'Terminal 3', 'Haneda airport', 'the counter', 'Narita'], (gate) => [`Check in at ${gate}`, `Check-in at ${gate} for flight 6E 5215`, `Reach ${gate} and check in`]),
  'Airport check-in',
  'Web check-in',
  'Online check-in for the flight home',
  'Leave the hotel for airport check-in',
  'Check in baggage at the hotel desk',
  'Check in with the tour manager at the hotel',
  'Check in at the conference room',
  'Check out by 11:00 and fly home',
  'Check out and check in',
  'Vacate rooms by 10 am',
  'Night market in Tokyo',
  'Night at the opera',
  'Overnight bag needed',
  'No overnight stay',
  'Stay hydrated on the trek',
  'Hotel lobby',
  'Hotel breakfast; checkout; coach to Agra',
  'Settle hotel bills',
  'Farewell dinner at hotel',
  'Drive back to hotel for rest',
  'Reach hotel, freshen up, leave for tour',
  'Arrive at the hotel, breakfast',
  'Kids stay at the hotel with the nanny',
  'Tour ends at hotel',
  'Meet guide at hotel after check-in',
  'Check in with reception at the hotel',
  'Airline check in at hotel desk',
  'Early check in at airport hotel lounge for flight',
  'City check-in at Seoul station',
  'Check in at ferry pier',
  'Check-in at Universal Studios',
  'Overnight oats at hotel breakfast',
  'Previous night stay at Agra',
  'Night stay not included',
  'Overnight stay optional',
  'Overnight stay cancelled',
  'Camp fire at the camp',
  'Tents at the beach',
  'Room service till 11',
  'Night safari at the camp',
  'Halt at hotel for tea',
  'Stay at hotel gate',
  'Stay on the coach',
  'Stay in rooms during storm warning',
  'Night at the museum',
  'Hotel nights: 3',
  'Overnight snow in Gulmarg',
  'Shop open overnight in Tokyo',
  'ferry from hotel overnight to Busan',
  'Overnight in Volvo',
  'Check in for cruise near hotel',
  'Transfer from hotel to airport for check in',
  'Transfer from hotel to T3 for check in',
  'Check out from hotel after breakfast and drive to airport',
  'Hotel check out',
  'Hotel checkout 11 am',
  'Check-out & transfer to station',
  'Breakfast, check out',
  'Early morning breakfast at hotel',
  'Breakfast at hotel then full day tour',
  'Proceed to airport for check in',
  'Report at airport for check-in',
  'Assemble at hotel lobby for airport transfer',
  'Check in for flight at Delhi T3',
  'Arrive T3, check in',
  'Group check-in at Delhi T3',
  'After check-in at hotel, visit Dal Lake',
  'Overnight flight to Mumbai',
  'Flight home, overnight in air',
  'Board flight, overnight on board',
  'Overnight on board the train',
  'Overnight on the train',
  'Overnight at sea',
  'Hotel pickup, ferry check-in',
  'Return to hotel after dinner',
  'Back to hotel by 9 pm',
  'Relax at hotel',
  'Stay at hotel for conference',
  'Stay at the hotel or join the walk',
  'Leave bags at hotel, check-in after 3 pm',
  'Pre-check-in at hotel reception',
  'Room check-in not possible before 2 pm',
  'Night walk in Kyoto',
  'Night cruise, dinner',
  'Hotel inspection',
  'Hotel night audit',
  'Collect room keys',
  'Check in at Kids club, hotel',
  'Check in for the spa at the hotel',
  'Checked in guests meet at hotel lobby',
  'Visit Taj Mahal and check in on social media at the Taj',
  'Overnight parking at hotel',
  'Luggage stays overnight at the hotel',
  'Coaches stay overnight at the hotel',
  'Overnight laundry at hotel',
  'Shoes off in rooms, check in shoes at the desk',
  'Arrive at the hotel for lunch, then the airport, check in',
  'Hotel to station, overnight train',
  'Overnight camp fire',
  'Rain expected overnight',
  'Pack an overnight bag at the hotel',
  'Dinner at the hotel, then overnight drive',
  'Check in on the group at the hotel',
  'Hotel check-in closes, bags to the bus',
  'Overnight at the airport',
  'Meet at the hotel, check-in desk',
  'Room check at the hotel',
  'Stay in the coach',
  'Stay at the back of the hotel until called',
  'Hawa Mahal visit',
];

describe('a line of the plan about sleeping', () => {
  it('is known where the traveller sleeps there that night, in the ways an office writes it', () => {
    expect(SLEEPS.length).toBeGreaterThan(130);
    expect(SLEEPS.filter((line) => !sleepsThere(line))).toEqual([]);
    expect(SLEEPS.map((line) => line.toUpperCase()).filter((line) => !sleepsThere(line))).toEqual([]);
  });

  it('is never made of a check-out, a meal, a way back, a flight or a night on the road', () => {
    expect(DOES_NOT.length).toBeGreaterThan(200);
    expect(DOES_NOT.filter(sleepsThere)).toEqual([]);
    expect(DOES_NOT.map((line) => line.toLowerCase()).filter(sleepsThere)).toEqual([]);
  });
});

/** The places marked "Sleep here", by the plan as text and as the server's own days. */
function marked(lines: readonly string[], note: string | null = null) {
  const asText = dayStops(lines.join('\n'), 'Japan', 'd').filter((stop) => stop.stay).map((stop) => stop.place);
  const day = { date: '2026-12-24', day: 1, stops: lines.map((place, index) => ({ endTime: null, id: String(index), mapPlace: null, meetingPoint: null, note, place, time: null })), title: null } as unknown as PlanDay;
  const plan = { content: '', days: [day] } as unknown as TripPlan;
  const own = planSchedule(plan, { travelEndDate: '2026-12-24', travelStartDate: '2026-12-24' }, 0).steps[0]!.stops!;
  return { asText, own: own.filter((stop) => stop.stay).map((stop) => stop.place) };
}

describe('the mark "Sleep here"', () => {
  it('stands in both kinds of plan on every line that is true of, and on no other', () => {
    const wrong = [...SLEEPS.map((line) => ({ line, sleeps: true })), ...DOES_NOT.map((line) => ({ line, sleeps: false }))].filter(({ line, sleeps }) => {
      const { asText, own } = marked([line]);
      return asText.length !== Number(sleeps) || own.length !== Number(sleeps);
    });
    expect(wrong).toEqual([]);
  });

  it('stands once a day, on the last place, with every pair of hotel and night', () => {
    for (const first of HOTELS) {
      for (const last of TOWNS) {
        const day = [`Check out of ${last}`, `Check in at ${first}`, 'Hawa Mahal visit', `Overnight at ${last}`, 'Back to the hotel'];
        expect(marked(day)).toEqual({ asText: [`Overnight at ${last}`], own: [`Overnight at ${last}`] });
      }
    }
  });

  it('is gone when the same day goes on to leave', () => {
    for (const leaving of ['Check out', 'Fly home', 'Airport drop', 'Overnight train to Kyoto', 'Flight to Delhi']) {
      expect(marked(['Check in at the hotel', 'City tour', leaving])).toEqual({ asText: [], own: [] });
    }
  });

  it("heeds the office's note that the room is for the day", () => {
    expect(marked(['Check in at the hotel'], 'Day use only').own).toEqual([]);
    expect(marked(['Check in at the hotel'], 'From 2 pm').own).toEqual(['Check in at the hotel']);
  });

  it('changes nothing else of a stop', () => {
    const stop = { extra: 1, note: null, place: 'Check in at the hotel', stay: false };
    expect(withNight([stop])).toEqual([{ ...stop, stay: true }]);
  });
});
