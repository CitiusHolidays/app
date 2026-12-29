/**
 * Plan lines of the kind offices write, misspelt ones too, and where each is (for `place.test.ts`). `at` is what a
 * person would point to: looked up in OpenStreetMap (by hand for the few it does not know by that name), not in the list
 * of places the app carries. A pin is right within 1 km for a sight and 3 km for a town.
 */
export interface PlaceLine {
  /** No `at`, and `named`: the line names a place, and where it is could not be looked up; a pin on it counts as wrong. */
  at?: readonly [lat: number, lng: number];
  named?: true;
  /** How far from `at` is still right, in km. */
  within?: number;
  words: string;
}

export interface PlaceTrip {
  days: readonly (readonly PlaceLine[])[];
  destination: string;
}

/** Names no one place: a pin on it would be wrong. */
const none = (words: string): PlaceLine => ({ words });
const somewhere = (words: string): PlaceLine => ({ named: true, words });
const sight = (words: string, lat: number, lng: number): PlaceLine => ({ at: [lat, lng], within: 1, words });
const town = (words: string, lat: number, lng: number): PlaceLine => ({ at: [lat, lng], within: 3, words });
/** Larger than its kind: `why` says how. */
const large = (words: string, lat: number, lng: number, within: number, _why: string): PlaceLine => ({ at: [lat, lng], within, words });

/** The first set: some of the rules were made from what it got wrong. */
export const PLACE_TRIPS: readonly PlaceTrip[] = [
  {
    days: [
      [town('Arrive in Srinagar', 34.084, 74.797), sight('Houseboat check-in on Dal Lake', 34.114, 74.87), sight('Shikara ride on Dal lake at sunset', 34.114, 74.87)],
      [none('Mughal gardens'), sight('Nishat Bagh', 34.125, 74.88), sight('Shalimar garden', 34.149, 74.873), sight('Hazratbal shrine', 34.128, 74.842), none('Free time')],
      [none('Coaches leave the hotel lobby'), town('Drive to Gulmarg', 34.05, 74.384), none('Gulmarg gondola to Kongdoori'), none('Lunch in the meadow')],
      [town('Pehalgam via the saffron fields of Pampore', 34.01, 75.318), sight('Betab Valley', 34.055, 75.364), none('Overnight at the hotel in Pahalgam')],
      [town('Day trip to Sonmarg', 34.304, 75.294), none('Dinner at Ahdoos')],
      [none('Breakfast at the hotel'), sight('Transfer to Srinagar airport', 33.987, 74.774), none('Flight to Delhi')],
    ],
    destination: 'Kashmir',
  },
  {
    days: [
      [town('Arrival in Jaipur', 26.915, 75.82), none('Check-in at Hotel Clarks Amer'), sight('Hawa Mahal visit', 26.924, 75.827)],
      [sight('Amber Fort (elephant ride optional)', 26.986, 75.851), sight('Jantar Mantar', 26.925, 75.824), sight('City Palace, Jaipur', 26.926, 75.824), none('Bapu Bazar shopping')],
      [town('Jaipur to Jodhpur by road', 26.28, 73.02), sight('Mehrangarh Fort', 26.298, 73.018), sight('Jaswant Thada', 26.304, 73.025)],
      [town('Drive to Udaipur via Ranakpur', 24.58, 73.69), sight('Lake Pichola boat ride', 24.572, 73.678), none('Gala dinner at the resort')],
      [sight('Udaipur City Palace', 24.576, 73.683), sight('Kumbhalgarh fort', 25.148, 73.587)],
      [sight('Jaisalmer: camel safari on the dunes', 26.913, 70.915), town('Drive to Pushkar', 26.49, 74.551), none('Rest day')],
    ],
    destination: 'Rajasthan',
  },
  {
    days: [
      [large('Arrive Kochi', 9.94, 76.26, 5, 'the city lies on both sides of its harbour'), town('Fort Kochi walk', 9.966, 76.242), sight('Chinese fishing nets, Fort Kochi', 9.968, 76.242)],
      [town('Drive to Munar', 10.089, 77.06), none('Tea museum'), sight('Eravikulam National Park', 10.2, 77.08)],
      [sight('Thekady: spice plantation walk', 9.6, 77.16), sight('Periyar lake boat ride', 9.57, 77.2)],
      [sight('Alleppey houseboat', 9.498, 76.339), none('Overnight on the houseboat')],
      [town('Kovalam beach', 8.4, 76.979), sight('Padmanabhaswamy temple, Trivandrum', 8.483, 76.944), none('Kathakali show')],
    ],
    destination: 'Kerala',
  },
  {
    days: [
      [town('Land at Haneda', 35.549, 139.78), sight('Asakusa and Sensoji temple', 35.7135, 139.796), sight('Tokyo Skytree', 35.71, 139.811), none('Dinner at Gonpachi')],
      [sight('Meiji Jingu', 35.676, 139.699), sight('Shibuya crossing', 35.6595, 139.7005), town('Harajuku', 35.67, 139.703), town('Shinjuku by night', 35.692, 139.703)],
      [sight('Tokyo Tower', 35.6586, 139.7454), sight('teamLab Planets, Toyosu', 35.649, 139.79), town('Ginza shopping', 35.671, 139.765)],
      [sight('Hakone: Lake Ashi cruise', 35.206, 139.0), none('Mount Fuji view if the weather is clear')],
      [town('Bullet train to Kyoto', 35.01, 135.768), sight('Fushimi Inari shrine', 34.967, 135.773), town('Gion walk', 35.004, 135.775)],
      [sight('Kinkakuji', 35.039, 135.729), town('Arashiyama bamboo grove', 35.015, 135.673), sight('Nijo Castle', 35.014, 135.748), sight('Kiyomizudera temple', 34.995, 135.785)],
      [town('Day trip to Nara', 34.685, 135.805), sight('Todaiji temple', 34.689, 135.84)],
    ],
    destination: 'Japan: Tokyo and Kyoto',
  },
  {
    days: [
      [none('Arrive in Bali'), none('Transfer to the resort'), town('Seminyak beach', -8.69, 115.16)],
      [town('Ubud: rice terraces', -8.507, 115.263), sight('Tegalalang rice terrace', -8.434, 115.279), sight('Sacred Monkey Forest, Ubud', -8.519, 115.259), none('Balinese dance')],
      [sight('Tanah Lot sunset', -8.621, 115.087), sight('Uluwatu temple and Kecak dance', -8.829, 115.085), none('Seafood dinner at Jimbaran beach, 7 pm')],
      [sight('Nusa Penida day cruise', -8.74, 115.53), sight('Kelingking Beach', -8.75, 115.474)],
      [sight('Mount Batur sunrise trek', -8.242, 115.375), none('Spa evening'), sight('Besakih Temple', -8.374, 115.451)],
    ],
    destination: 'Bali',
  },
  {
    days: [
      [sight('Arrive in Santorini', 36.41, 25.44), town('Oia sunset', 36.462, 25.376), town('Fira old town', 36.417, 25.432)],
      [sight('Akrotiri ruins', 36.352, 25.404), sight('Red beach', 36.348, 25.395), town('Kamari', 36.376, 25.481), none('Wine tasting')],
      [town('Ferry to Athens', 37.984, 23.728), town('Acropolis', 37.9715, 23.726), town('Plaka evening walk', 37.973, 23.73), sight('Temple of Poseidon, Sounion', 37.65, 24.024)],
    ],
    destination: 'Santorini and Athens',
  },
  {
    days: [
      [town('Burj Khalifa: At the Top', 25.197, 55.274), sight('Dubai Mall', 25.198, 55.279), sight('Dubai fountain show', 25.195, 55.275)],
      [none('Desert safari with BBQ dinner'), sight('Palm Jumeirah', 25.117, 55.134), sight('Atlantis Aquaventure, Palm Jumeirah', 25.133, 55.12)],
      [town('Dubai Marina dhow cruise', 25.08, 55.14), sight('Global Village', 25.07, 55.306), sight('Dubai Frame', 25.235, 55.3), none('Gold and spice souk')],
      [sight('Abu Dhabi: Sheikh Zayed Mosque', 24.412, 54.475), sight('Ferrari World', 24.484, 54.607), none('Shopping and own arrangements in Dubai')],
    ],
    destination: 'Dubai',
  },
  {
    days: [
      [none('Land in Srinagar, transfer to houseboat'), sight('Pari Mahal', 34.081, 74.877), sight('Chashme Shahi garden', 34.086, 74.887), sight('Shankaracharya temple', 34.079, 74.844)],
      [sight('Doodhpathri picnic', 33.861, 74.567), none('Lunch at a local dhaba'), none('Back to hotel by 6 pm')],
      [town('Drive to Pahalgam', 34.032, 75.323), large('Aru valley', 34.09, 75.262, 2, 'a valley, not a spot'), town('Chandanwari', 34.08, 75.418), none('Pony ride')],
      [sight('Jama Masjid and old city walk', 34.098, 74.809), sight('Lal Chowk shopping', 34.071, 74.811), sight('Tulip Garden', 34.097, 74.881)],
    ],
    destination: 'Kashmir',
  },
  {
    days: [
      [town('Arrive Delhi', 28.614, 77.209), sight('India Gate', 28.613, 77.229), sight('Qutub Minar', 28.524, 77.185), none('Dinner at Karims')],
      [sight("Humayun's Tomb", 28.593, 77.251), sight('Red Fort', 28.656, 77.241), sight('Lotus temple', 28.553, 77.259)],
      [town('Drive to Agra by Yamuna Expressway', 27.175, 78.01), sight('Taj Mahal at sunrise', 27.175, 78.042), sight('Agra Fort', 27.18, 78.021), town('Fatehpur Sikri', 27.097, 77.665)],
      [town('Jaipur: city tour', 26.915, 75.819), sight('Nahargarh Fort', 26.94, 75.817), sight('Jal Mahal photo stop', 26.953, 75.846), sight('Jantar Mantar', 26.925, 75.825)],
    ],
    destination: 'Golden Triangle',
  },
  {
    days: [
      [sight('Baga Beach', 15.557, 73.751), sight('Fort Aguada', 15.492, 73.774), none('Team dinner on the beach')],
      [sight('Basilica of Bom Jesus, Old Goa', 15.501, 73.912), sight('Dudhsagar falls', 15.316, 74.314), town('Panjim walk', 15.499, 73.828)],
    ],
    destination: 'Goa',
  },
  {
    days: [
      [sight('Laxman Jhula', 30.126, 78.33), none('River rafting from Shivpuri'), sight('Ganga aarti at Triveni Ghat', 30.104, 78.305)],
      [sight('Haridwar: Har ki Pauri', 29.957, 78.171), none('Yoga session')],
    ],
    destination: 'Rishikesh',
  },
  {
    days: [
      [none('Arrive Leh, rest day'), sight('Shanti Stupa', 34.174, 77.575), sight('Leh Palace', 34.166, 77.586)],
      [none('Nubra valley via Khardung La'), sight('Diskit monastery', 34.541, 77.56), sight('Hunder sand dunes', 34.584, 77.472)],
      [sight('Pangong Lake', 33.707, 78.821), sight('Thiksey monastery', 34.057, 77.667)],
    ],
    destination: 'Leh Ladakh',
  },
  {
    days: [
      [large('Patong beach', 7.899, 98.309, 2, 'the beach is 3 km long'), sight('Phi Phi islands by speedboat', 7.752, 98.777), sight('Big Buddha', 7.828, 98.313)],
      [sight('Krabi: Ao Nang', 7.721, 98.766), town('Railay Beach', 8.011, 98.837), sight('Tiger Cave Temple', 8.125, 98.926)],
    ],
    destination: 'Thailand: Phuket and Krabi',
  },
  {
    days: [
      [sight('Gardens by the Bay', 1.281, 103.865), sight('Marina Bay Sands skypark', 1.284, 103.861), town('Merlion Park', 1.286, 103.854)],
      [sight('Sentosa island', 1.25, 103.83), sight('Universal Studios', 1.254, 103.823), town('Little India dinner', 1.307, 103.849), sight('Clarke Quay', 1.288, 103.846)],
    ],
    destination: 'Singapore',
  },
  {
    days: [
      [none('Jumeirah beach photo stop'), sight('Burj Al Arab', 25.141, 55.185), sight('Gold Souk', 25.27, 55.298), sight('Miracle Garden', 25.06, 55.245)],
      [sight('Museum of the Future', 25.219, 55.282), none('Welcome dinner at Punjab Grill')],
    ],
    destination: 'Dubai',
  },
  {
    days: [
      [sight('Uluwatu', -8.828, 115.088), sight('Kuta beach', -8.718, 115.169), town('Sanur', -8.695, 115.261), sight('GWK Cultural Park', -8.814, 115.167)],
      [sight('Ulun Danu Beratan temple', -8.275, 115.166), sight('Tirta Empul', -8.414, 115.316), sight('Goa Gajah', -8.524, 115.287), none('Lunch at Bebek Bengil')],
    ],
    destination: 'Bali',
  },
  {
    days: [
      [sight('Osaka castle', 34.687, 135.525), sight('Dotonbori food walk', 34.669, 135.502), sight('Umeda Sky Building', 34.705, 135.491)],
      [sight('Ginkakuji', 35.027, 135.798), sight('Nishiki Market', 35.005, 135.766), sight('Uji matcha tasting', 34.925, 135.799), none('Kimono fitting')],
    ],
    destination: 'Kyoto and Osaka',
  },
  {
    days: [
      [sight('Vagamon', 9.689, 76.907), sight('Kumarakom bird sanctuary', 9.627, 76.429), sight('Marari beach', 9.603, 76.298), none('Ayurveda massage')],
      [sight('Varkala cliff', 8.734, 76.725), sight('Athirapally waterfalls', 10.285, 76.569), sight('Guruvayur temple', 10.594, 76.039), none('Wayanad')],
    ],
    destination: 'Kerala',
  },
  {
    days: [
      [town('Zurich arrival', 47.374, 8.541), sight('Mount Titlis', 46.772, 8.438), sight('Lucerne: Chapel Bridge', 47.052, 8.308), town('Interlaken', 46.686, 7.859)],
      [sight('Jungfraujoch excursion', 46.548, 7.979), town('Zermatt', 46.021, 7.749), none('Farewell dinner')],
    ],
    destination: 'Switzerland',
  },
];

/** A reviewer's set, one line after another as they were given: the rules were made stricter from what it got wrong. */
export const REVIEW_LINES: readonly { destination: string; lines: readonly PlaceLine[] }[] = [
  { destination: 'Sikkim and Darjeeling', lines: [town('Arrive Bagdogra, drive to Gangtok', 27.329, 88.612), sight('MG Marg evening walk', 27.329, 88.612), sight('Rumtek monastery', 27.289, 88.561), sight('Tsomgo Lake', 27.375, 88.762), sight('Nathula Pass', 27.387, 88.831), town('Drive to Darjeeling', 27.038, 88.263), sight('Tiger Hill sunrise', 26.995, 88.285), sight('Batasia Loop', 27.017, 88.247), sight('Ghoom Monastery', 27.012, 88.25), sight('Happy Valley tea estate', 27.051, 88.259), sight('Himalayan Mountaineering Institute', 27.059, 88.253), sight('Peace Pagoda', 27.028, 88.259), none('Mall Road')] },
  { destination: 'Himachal: Shimla and Manali', lines: [town('Arrive Shimla', 31.104, 77.171), sight('The Ridge', 31.105, 77.175), sight('Mall Road, Shimla', 31.105, 77.162), sight('Jakhu Temple', 31.101, 77.184), town('Kufri', 31.101, 77.263), town('Drive to Manali', 32.245, 77.187), sight('Hadimba temple', 32.248, 77.181), town('Solang Valley', 32.317, 77.156), sight('Rohtang Pass', 32.371, 77.246), town('Old Manali', 32.255, 77.177), town('Vashisht', 32.267, 77.188), sight('Atal Tunnel', 32.402, 77.148), sight('Naggar Castle', 32.112, 77.165), none('Mall Road')] },
  { destination: 'Uttarakhand', lines: [town('Mussoorie', 30.457, 78.078), sight('Kempty Falls', 30.488, 78.037), sight('Gun Hill', 30.459, 78.075), town('Nainital', 29.391, 79.461), sight('Naini Lake', 29.386, 79.46), somewhere('Neem Karoli Baba ashram'), sight('Jim Corbett', 29.557, 78.842), town('Auli', 30.538, 79.566), town('Kedarnath', 30.734, 79.067), sight('Badrinath temple', 30.745, 79.491)] },
  { destination: 'Karnataka: Mysore, Coorg and Hampi', lines: [sight('Mysore Palace', 12.305, 76.655), sight('Chamundi Hills', 12.274, 76.671), sight('Brindavan Gardens', 12.421, 76.574), sight('St Philomena church', 12.321, 76.658), sight('Abbey Falls', 12.522, 75.739), somewhere('Raja Seat'), sight('Dubare elephant camp', 12.371, 75.905), town('Talakaveri', 12.385, 75.495), sight('Golden Temple, Bylakuppe', 12.43, 75.967), sight('Virupaksha temple', 15.335, 76.459), sight('Vittala Temple', 15.342, 76.475), sight('Lotus Mahal', 15.32, 76.471), town('Hampi', 15.336, 76.461)] },
  { destination: 'Tamil Nadu', lines: [sight('Marina Beach', 13.053, 80.283), sight('Kapaleeshwarar temple', 13.033, 80.269), sight('Mahabalipuram: Shore Temple', 12.617, 80.199), town('Pondicherry', 11.934, 79.83), town('Auroville', 12.007, 79.81), sight('Madurai Meenakshi Temple', 9.92, 78.119), town('Rameswaram', 9.284, 79.313), town('Ooty', 11.413, 76.703), none('Botanical Garden'), town('Coonoor', 11.346, 76.797), sight('Kodaikanal lake', 10.234, 77.487), town('Kanyakumari', 8.079, 77.55), town('Vivekananda Rock', 8.078, 77.555)] },
  { destination: 'Varanasi', lines: [sight('Dashashwamedh Ghat', 25.307, 83.01), sight('Assi Ghat', 25.289, 83.007), sight('Kashi Vishwanath temple', 25.311, 83.011), town('Sarnath', 25.373, 83.026), sight('Manikarnika Ghat', 25.311, 83.014), sight('Ramnagar Fort', 25.27, 83.024)] },
  { destination: 'Amritsar', lines: [sight('Golden Temple', 31.62, 74.877), sight('Wagah Border', 31.605, 74.576), sight('Jallianwala Bagh', 31.621, 74.88), sight('Durgiana Temple', 31.627, 74.867), sight('Partition Museum', 31.626, 74.879)] },
  { destination: 'Gujarat', lines: [town('Sabarmati Ashram', 23.06, 72.581), sight('Statue of Unity', 21.838, 73.719), sight('Somnath temple', 20.888, 70.401), town('Dwarka', 22.242, 68.967), sight('Gir National Park', 21.092, 70.809), sight('Rann of Kutch', 23.791, 70.497), sight('Adalaj stepwell', 23.167, 72.58), sight('Rani ki Vav', 23.859, 72.102), sight('Laxmi Vilas Palace', 22.292, 73.188)] },
  { destination: 'Meghalaya', lines: [town('Shillong', 25.576, 91.883), sight('Umiam Lake', 25.652, 91.889), sight('Elephant Falls', 25.538, 91.822), town('Cherrapunji', 25.278, 91.729), sight('Nohkalikai Falls', 25.276, 91.687), town('Dawki', 25.186, 92.022), town('Mawlynnong', 25.202, 91.916), none('Living root bridge')] },
  { destination: 'Andaman', lines: [town('Port Blair', 11.665, 92.739), sight('Cellular Jail', 11.674, 92.748), town('Havelock Island', 11.965, 92.996), sight('Radhanagar Beach', 11.983, 92.957), sight('Ross Island', 11.676, 92.763), town('Neil Island', 11.831, 93.042), sight('Elephant Beach', 12.01, 92.948), somewhere('Corbyn Cove beach')] },
  { destination: 'Mumbai', lines: [sight('Gateway of India', 18.922, 72.835), sight('Marine Drive', 18.94, 72.824), sight('Elephanta Caves', 18.963, 72.931), sight('Siddhivinayak temple', 19.017, 72.83), sight('Haji Ali', 18.983, 72.809), sight('Juhu Beach', 19.103, 72.825), sight('Colaba Causeway', 18.921, 72.831), sight('Bandra Worli Sea Link', 19.041, 72.82)] },
  { destination: 'Sri Lanka', lines: [town('Colombo', 6.939, 79.854), sight('Kandy: Temple of the Tooth', 7.294, 80.641), town('Sigiriya rock', 7.95, 80.746), sight('Dambulla cave temple', 7.857, 80.648), town('Nuwara Eliya', 6.968, 80.783), sight('Gregory Lake', 6.954, 80.78), town('Ella', 6.874, 81.049), sight('Nine Arch Bridge', 6.877, 81.061), sight("Little Adam's Peak", 6.865, 81.063), sight('Galle Fort', 6.03, 80.217), sight('Mirissa beach', 5.943, 80.462), sight('Yala National Park', 6.571, 81.507), town('Bentota', 6.422, 79.998), sight('Pinnawala elephant orphanage', 7.301, 80.387)] },
  { destination: 'Nepal: Kathmandu and Pokhara', lines: [sight('Pashupatinath', 27.71, 85.349), sight('Boudhanath stupa', 27.721, 85.362), sight('Swayambhunath', 27.716, 85.289), sight('Patan Durbar Square', 27.673, 85.325), town('Bhaktapur', 27.671, 85.426), sight('Phewa Lake', 28.212, 83.949), town('Sarangkot sunrise', 28.245, 83.948), sight('Davis Falls', 28.192, 83.964), sight('World Peace Pagoda', 28.201, 83.945), sight('Gupteshwor cave', 28.227, 83.675)] },
  { destination: 'Vietnam', lines: [town('Hanoi', 21.028, 105.854), sight('Hoan Kiem Lake', 21.029, 105.853), sight('Ho Chi Minh Mausoleum', 21.037, 105.835), sight('Temple of Literature', 21.029, 105.836), none('Old Quarter'), sight('Halong Bay cruise', 20.908, 107.068), town('Hoi An', 15.88, 108.332), sight('Japanese Bridge', 15.877, 108.326), sight('Marble Mountains', 16.004, 108.263), sight('Ba Na Hills: Golden Bridge', 15.995, 107.996), sight('My Khe beach', 16.076, 108.247), sight('Dragon Bridge', 16.061, 108.228), sight('Cu Chi tunnels', 11.063, 106.529), sight('Ben Thanh market', 10.773, 106.698), sight('War Remnants Museum', 10.779, 106.692)] },
  { destination: 'Bangkok and Pattaya', lines: [sight('Grand Palace', 13.749, 100.492), sight('Wat Arun', 13.744, 100.489), sight('Wat Pho', 13.746, 100.493), sight('Chatuchak market', 13.8, 100.551), sight('Safari World', 13.865, 100.703), sight('Khao San Road', 13.759, 100.497), town('Coral Island', 12.917, 100.778), sight('Sanctuary of Truth', 12.973, 100.889), sight('Nong Nooch garden', 12.765, 100.936), sight('Big Buddha', 12.914, 100.869), sight('Walking Street', 12.927, 100.875), sight('Pattaya beach', 12.94, 100.884), none('Floating market')] },
  { destination: 'Paris', lines: [sight('Eiffel Tower', 48.858, 2.295), sight('Louvre', 48.861, 2.338), sight('Montmartre', 48.885, 2.339), sight('Notre Dame', 48.853, 2.35), town('Versailles', 48.804, 2.127), sight('Arc de Triomphe', 48.874, 2.295), sight('Disneyland', 48.872, 2.776), sight('Moulin Rouge', 48.884, 2.332), none('Seine cruise')] },
  { destination: 'Italy: Rome, Florence and Venice', lines: [sight('Colosseum', 41.891, 12.492), sight('Trevi Fountain', 41.901, 12.483), somewhere('Vatican Museum'), sight('Spanish Steps', 41.906, 12.483), sight('Pantheon', 41.899, 12.477), none('Duomo'), sight('Ponte Vecchio', 43.768, 11.253), sight('Uffizi gallery', 43.768, 11.255), sight('Leaning Tower of Pisa', 43.723, 10.397), sight("St Mark's Square", 45.434, 12.339), sight('Rialto bridge', 45.438, 12.336), town('Murano island', 45.458, 12.353), town('Burano', 45.485, 12.418)] },
  { destination: 'London', lines: [sight('Big Ben', 51.501, -0.125), sight('Tower Bridge', 51.506, -0.075), sight('London Eye', 51.503, -0.12), sight('Buckingham Palace', 51.501, -0.143), sight('British Museum', 51.519, -0.127), sight('Hyde Park', 51.507, -0.162), sight('Camden market', 51.542, -0.147), sight('Windsor Castle', 51.484, -0.604), sight('Stonehenge', 51.179, -1.826), town('Oxford', 51.752, -1.258)] },
  { destination: 'Turkey: Istanbul and Cappadocia', lines: [sight('Hagia Sophia', 41.009, 28.98), sight('Blue Mosque', 41.005, 28.977), sight('Topkapi Palace', 41.011, 28.983), sight('Grand Bazaar', 41.011, 28.968), sight('Galata Tower', 41.026, 28.974), sight('Taksim Square', 41.038, 28.985), none('Bosphorus cruise'), sight('Goreme open air museum', 38.639, 34.846), sight('Uchisar castle', 38.63, 34.805), sight('Pasabag', 38.677, 34.855), sight('Derinkuyu underground city', 38.374, 34.735), sight('Love Valley', 38.659, 34.823), sight('Pamukkale', 37.92, 29.122)] },
  { destination: 'Hyderabad', lines: [sight('Charminar', 17.362, 78.475), sight('Golconda Fort', 17.383, 78.401), sight('Ramoji Film City', 17.252, 78.68), sight('Hussain Sagar', 17.423, 78.475), sight('Salar Jung Museum', 17.371, 78.48), sight('Birla Mandir', 17.406, 78.469), sight('Laad Bazaar', 17.363, 78.473), sight('Chowmahalla Palace', 17.358, 78.472)] },
  { destination: 'Kolkata', lines: [sight('Victoria Memorial', 22.545, 88.343), sight('Howrah Bridge', 22.585, 88.347), sight('Dakshineswar temple', 22.655, 88.358), sight('Belur Math', 22.632, 88.356), town('Kalighat', 22.515, 88.348), sight('Park Street', 22.555, 88.35), sight('Indian Museum', 22.558, 88.351), sight('Eden Gardens', 22.565, 88.343), sight('Science City', 22.54, 88.396)] },
  { destination: 'Madhya Pradesh', lines: [town('Khajuraho', 24.852, 79.926), sight('Kandariya Mahadev temple', 24.853, 79.92), town('Orchha', 25.353, 78.64), sight('Gwalior Fort', 26.224, 78.167), somewhere('Sanchi stupa'), sight('Bhimbetka', 22.938, 77.613), town('Mandu', 22.34, 75.405), sight('Bandhavgarh', 23.644, 81.025), sight('Marble Rocks', 23.13, 79.795), town('Bhedaghat', 23.132, 79.801)] },
  { destination: 'Malaysia', lines: [sight('Petronas Towers', 3.158, 101.711), sight('Batu Caves', 3.238, 101.681), town('Genting Highlands', 3.424, 101.793), sight('KL Tower', 3.153, 101.704), town('Putrajaya', 2.938, 101.692), town('Langkawi', 6.37, 99.793), sight('Penang Hill', 5.425, 100.269), sight('Kek Lok Si', 5.4, 100.274)] },
  { destination: 'Mauritius', lines: [town('Port Louis', -20.162, 57.503), town('Chamarel', -20.425, 57.391), sight('Le Morne', -20.454, 57.321), sight('Ile aux Cerfs', -20.272, 57.804), sight('Grand Bassin', -20.418, 57.492), sight('Trou aux Cerfs', -20.318, 57.511), sight('Pamplemousses garden', -20.107, 57.58)] },
];

/** Written when the rules were done, tried once, and no rule was changed for it. */
export const LATER_TRIPS: readonly PlaceTrip[] = [
  {
    days: [
      [large('Arrive in Bhubaneswar', 20.26, 85.839, 5, 'the city is some 15 km long: the pin is in its newer half, 4.1 km from the older one'), sight('Lingaraj Temple', 20.238, 85.834), sight('Udayagiri and Khandagiri caves', 20.262, 85.786), none('Dinner at Dalma')],
      [town('Drive to Puri', 19.808, 85.825), sight('Jagannath temple darshan', 19.805, 85.818), sight('Golden beach', 19.797, 85.826)],
      [sight('Konark Sun Temple', 19.888, 86.094), sight('Chilika lake dolphin cruise', 19.685, 85.25), none('Free evening')],
    ],
    destination: 'Odisha',
  },
  {
    days: [
      [town('Land at Guwahati', 26.181, 91.754), sight('Kamakhya temple', 26.165, 91.706), somewhere('Umananda island by ferry')],
      [somewhere('Kaziranga jeep safari'), none('Overnight at the lodge')],
      [town('Shillong via Umiam', 25.576, 91.883), somewhere("Ward's Lake"), somewhere('Laitlum canyon'), sight('Don Bosco Museum', 25.593, 91.883)],
    ],
    destination: 'Assam and Meghalaya',
  },
  {
    days: [
      [sight('Chowmahalla palace', 17.358, 78.472), sight('Qutb Shahi tombs', 17.397, 78.4), none('Biryani lunch at Paradise')],
      [town('Road trip to Hampi', 15.336, 76.461), sight('Virupaksha temple', 15.335, 76.459), sight('Matanga hill sunrise', 15.332, 76.468)],
    ],
    destination: 'Hyderabad and Hampi',
  },
  {
    days: [
      [town('Arrive Paro', 27.431, 89.413), sight('Rinpung Dzong', 27.427, 89.423), sight('National Museum', 27.429, 89.426)],
      [sight("Hike to Tiger's Nest", 27.492, 89.363), town('Drive to Thimphu', 27.471, 89.634)],
      [sight('Buddha Dordenma', 27.444, 89.645), sight('Tashichho Dzong', 27.489, 89.635), none('Archery session')],
      [town('Punakha via Dochula Pass', 27.584, 89.859), sight('Punakha Dzong', 27.582, 89.863)],
    ],
    destination: 'Bhutan',
  },
  {
    days: [
      [sight('Sultan Qaboos Grand Mosque', 23.584, 58.389), sight('Muttrah souq', 23.619, 58.564), sight('Al Alam Palace', 23.616, 58.595), sight('Royal Opera House', 23.614, 58.469)],
      [town('Drive to Nizwa', 22.932, 57.531), sight('Nizwa Fort', 22.933, 57.53), sight('Jebel Shams', 23.237, 57.264)],
    ],
    destination: 'Oman: Muscat and Nizwa',
  },
  {
    days: [
      [town('Baku city tour', 40.376, 49.833), sight('Flame Towers', 40.36, 49.826), sight('Maiden Tower', 40.366, 49.837), sight('Heydar Aliyev Center', 40.396, 49.87)],
      [somewhere('Gobustan rock art'), somewhere('Ateshgah fire temple'), sight('Yanar Dag', 40.502, 49.891)],
      [somewhere('Day trip to Gabala'), sight('Tufandag cable car', 41.033, 47.888)],
    ],
    destination: 'Azerbaijan: Baku',
  },
  {
    days: [
      [sight('Cairo: Egyptian Museum', 30.048, 31.234), sight('Khan el-Khalili bazaar', 30.049, 31.261)],
      [sight('Pyramids of Giza', 29.976, 31.131), sight('Great Sphinx', 29.975, 31.137), none('Camel ride')],
      [town('Fly to Luxor', 25.702, 32.647), sight('Karnak temple', 25.716, 32.658), sight('Valley of the Kings', 25.74, 32.602), none('Nile dinner cruise')],
      [sight('Abu Simbel', 22.337, 31.626)],
    ],
    destination: 'Egypt',
  },
  {
    days: [
      [sight('Gyeongbokgung Palace', 37.58, 126.977), sight('Bukchon Hanok Village', 37.582, 126.986), sight('N Seoul Tower', 37.551, 126.988), sight('Myeongdong street food', 37.561, 126.985)],
      [town('KTX train to Busan', 35.18, 129.075), sight('Haeundae beach', 35.158, 129.158), sight('Gamcheon Culture Village', 35.096, 129.009), sight('Beomeosa temple', 35.284, 129.069)],
    ],
    destination: 'South Korea: Seoul and Busan',
  },
  {
    days: [
      [sight('Barcelona: Sagrada Familia', 41.404, 2.174), sight('Park Guell', 41.414, 2.152), sight('La Rambla stroll', 41.384, 2.171)],
      [town('Train to Madrid', 40.417, -3.704), sight('Prado Museum', 40.414, -3.692), sight('Plaza Mayor', 40.415, -3.707), none('Flamenco show')],
      [town('Toledo day trip', 39.856, -4.024), sight('Alcazar', 39.858, -4.021)],
    ],
    destination: 'Spain',
  },
  {
    days: [
      [sight('Sydney Opera House', -33.857, 151.215), sight('Bondi beach', -33.891, 151.272), sight('Taronga Zoo', -33.844, 151.241), none('Harbour cruise')],
      [sight('Blue Mountains: Three Sisters', -33.735, 150.315)],
      [town('Fly to Melbourne', -37.814, 144.963), sight('Federation Square', -37.818, 144.969), somewhere('Great Ocean Road'), sight('Queen Victoria Market', -37.807, 144.957)],
    ],
    destination: 'Australia: Sydney and Melbourne',
  },
  {
    days: [
      [sight('Victoria Peak', 22.276, 114.145), sight('Tian Tan Buddha', 22.254, 113.905), sight('Ocean Park', 22.235, 114.171), sight('Temple Street night market', 22.304, 114.17)],
      [sight("Ruins of St Paul's", 22.198, 113.541), sight('Senado Square', 22.194, 113.54)],
    ],
    destination: 'Hong Kong and Macau',
  },
  {
    days: [
      [sight('Bhuj: Aina Mahal', 23.255, 69.669), none('White Rann sunset'), sight('Mandvi beach', 22.826, 69.338)],
    ],
    destination: 'Kutch',
  },
  {
    days: [
      [sight('Promenade beach walk', 11.932, 79.836), sight('Sri Aurobindo Ashram', 11.937, 79.834), none('French Quarter')],
      [town('Drive to Mahabalipuram', 12.62, 80.194), sight("Arjuna's Penance", 12.618, 80.193), sight('Pancha Rathas', 12.609, 80.19)],
    ],
    destination: 'Pondicherry and Mahabalipuram',
  },
  {
    days: [
      [town('Arrive Leh', 34.164, 77.585), somewhere('Hall of Fame museum'), sight('Hemis monastery', 33.913, 77.703), sight('Magnetic Hill', 34.171, 77.352), town('Alchi', 34.224, 77.174)],
    ],
    destination: 'Ladakh',
  },
];
