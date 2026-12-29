import type { DestinationInfo } from '@citius/backend/customer';

/**
 * What a seeded trip says about its place. Japan has every kind of section, with the server's own
 * word pairs and numbers. Kashmir is an older answer: words only, so no pairs and nothing to call,
 * a hospital to find in maps, and a kind of section this build does not know. Every statement is true of the place.
 */
export const ABOUT_SEEDS = new Map<string, Omit<DestinationInfo, 'updatedAt'>>([
  [
    'seed-japan',
    {
      intro: 'Japan in winter is dry, bright and cold, with snow in the mountains and clear views of Mount Fuji. Pack layers: rooms and trains are warm.',
      sections: [
        { body: 'The group travels between Tokyo and Kyoto by bullet train. On your own, a Suica or ICOCA card pays on nearly every train and bus.', kind: 'gettingAround', title: 'Getting around' },
        { body: 'The currency is the yen. Cards work in most shops and hotels, but carry some cash for small restaurants and temples. Tipping is not expected.', kind: 'money', title: 'Money' },
        { body: 'Many soups and sauces are made with fish stock, so ask before you order if you eat vegetarian or Jain food.', kind: 'food', title: 'Food' },
        { body: 'Shoes come off in temple halls, homes and some restaurants. Keep your voice low on trains.', kind: 'dressAndCustoms', title: 'Dress and customs' },
        { body: 'Sockets take two flat pins, at 100 volts. Indian plugs need an adapter.', kind: 'plugsAndPhone', title: 'Plugs and phone' },
        {
          body: '',
          kind: 'usefulWords',
          rows: [
            { label: 'Hello', value: 'Konnichiwa' },
            { label: 'Thank you', value: 'Arigato gozaimasu' },
            { label: 'Excuse me', value: 'Sumimasen' },
            { label: 'Delicious', value: 'Oishii' },
          ],
          title: 'Useful words',
        },
        {
          body: '',
          kind: 'emergencyNumbers',
          rows: [
            { label: 'Police', value: '110' },
            { label: 'Ambulance and fire', value: '119' },
          ],
          title: 'Emergency numbers',
        },
        {
          body: '',
          kind: 'places',
          places: [
            { mapQuery: 'Tokyo Station', name: 'Tokyo Station' },
            { mapQuery: 'Kyoto Station', name: 'Kyoto Station' },
          ],
          title: 'Places',
        },
      ],
      title: 'Japan',
      tripNote: 'Our coach waits outside the arrivals hall. Look for the Citius Holidays board.',
    },
  ],
  [
    'seed-kashmir',
    {
      intro: '',
      sections: [
        { body: 'In December the days are short and the nights fall below freezing. Bring gloves, a warm cap and shoes with grip.', kind: 'weather', title: 'Weather' },
        { body: 'Shukriya means thank you.', kind: 'usefulWords', title: 'Useful words' },
        { body: 'Dial 112 for the police, an ambulance or the fire service.', kind: 'emergencyNumbers', places: [{ mapQuery: 'SMHS Hospital, Srinagar', name: 'SMHS Hospital, Srinagar' }], title: 'Emergency numbers' },
      ],
      title: 'Kashmir',
      tripNote: null,
    },
  ],
]);
