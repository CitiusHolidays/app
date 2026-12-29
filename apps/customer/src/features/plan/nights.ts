/**
 * Whether a line of the plan says that the traveller sleeps at that place that night. The app writes "Sleep here" on it, so
 * a line in doubt has no mark: a missing one hides nothing, as the line itself is there, and a wrong one is false.
 */

/** What people sleep in, and the names of hotels that offices write alone ("Check in at Taj"). */
const LODGING =
  '(?:hotels?|resorts?|hostel|motel|inn|lodge|guest ?house|home ?stay|house ?boats?|villas?|cottages?|chalet|bungalow|haveli|ryokan|riad|suites?|apartments?|' +
  'camp|camps|tents?|rooms?|accommodation|retreat|residency|taj|vivanta|marriott|hilton|hyatt|novotel|ibis|radisson|lemon tree|itc|oberoi|leela|' +
  'sheraton|westin|ramada|courtyard|le meridien|accor|mercure|pullman|sofitel|intercontinental|crowne plaza|fairmont|four seasons|ritz)';
const LODGED = new RegExp(`\\b${LODGING}\\b`, 'i');
/** A lodging right before the words: "Hotel check-in", "Houseboat: early check-in". */
const LODGED_JUST_BEFORE = new RegExp(`\\b${LODGING}\\s*[:,–—-]?\\s*(?:early\\s+|late\\s+|group\\s+)?$`, 'i');

const CHECK_IN = /(?<!\bpre[\s-]?)\bcheck(?:ing)?[\s-]?in(?:to)?\b/i;
const CHECK_OUT = /\b(?:check(?:ing|ed|s)?[\s-]?out|vacate)\b/i;
/** A check-in that is not for the night, whatever else the line names. */
const NOT_FOR_THE_NIGHT =
  /\b(?:airports?\s+(?:for\s+)?check|check[\s-]?in\s+(?:with\b|on\s+(?:you|them|everyone|guests?|the\s+group)\b)|flights?|airlines?|cruise|ferry|desk|lounge|near|counters?|terminal|boarding|online|web|luggage|baggage|bags?|day[\s-]?(?:use|rooms?)|wash|freshen|few hours|hours?\s+(?:only|rest)|(?:conference|meeting|ball|dining|class|show|locker|store|waiting|board|changing)\s?rooms?|registration|(?:for|before|until|till)\s+(?:the\s+|a\s+|an\s+)?(?:lunch|breakfast|dinner|conference|event|meeting|tour|spa|wedding|party|evening|noon|afternoon))\b/i;
/** Said of another night, or of none. */
const NOT_THIS_NIGHT = /\b(?:no|not|without|after|following|from|optional|if|cancelled|canceled|instead of|previous|last|open)\b[^,;]*$/i;
/** The night is spent on the way. */
const ON_THE_WAY = /\b(?:flights?|fly|flying|trains?|rail|bus|buses|coach|coaches|volvo|sleeper|journey|travel|travelling|traveling|drive|driving|transfer|ferry|sail|sailing|cruise|ship|airports?|station|transit|layover|trek|on board|onboard|deck|air|sea|parking|bags?|luggage|baggage|vehicles?|cars?|laundry|passports?)\b/i;

/** "Overnight at Pahalgam", "Overnight stay", "Night halt in Tokyo", "Stay overnight at the camp". */
const NIGHT = /\b(?:overnight(?:\s+(?:stay|halt|rest))?|night[\s-]+(?:stay|halt)|(?:stay|halt|sleep)\s+(?:overnight|(?:for\s+)?the\s+night))\b/i;
const SOMEWHERE = /^\s*(?:[:–—-]\s*\S|(?:is\s+)?(?:at|in|on|near)\s+\S)/i;
/** "Stay at Hotel Clarks", "Night at the resort", "2 nights in a houseboat". */
const STAY_AT = /^\s*(?:(?:one|two|three|four|five|\d+)\s+)?(?:stay|sleep|nights?)\s+(?:at|in|on)\s+/i;
/** "Stay in the hotel till noon", "Gala night at the hotel", "Night market". */
const NOT_ASLEEP = /\b(?:till|until|by|for|or|with|during|while|gate|lobby|pool|bar|reception|restaurant)\b|\b(?:gala|awards?|theme|dj|cocktail|music|dance|dandiya|bollywood|cultural|casino|party|farewell|welcome|bonfire|movie|karaoke|opening|closing|first|last)\s+nights?\b|\b(?:dinner|show|event|party)\b/i;

/** "Arrive at the hotel", before "and check in". */
const TO_LODGING = new RegExp(`\\b(?:arrive|arrival|reach|transfer|drive|proceed|head|go|return|move|walk)\\b[^,;]*\\b(?:at|to|the|our|your|reach)\\b[^,;]*\\b${LODGING}\\b|\\breach\\s+(?:the\\s+)?${LODGING}\\b`, 'i');
const LEAVING = /\b(?:leave|leaving|depart|departure|airports?|station|from\s+(?:the\s+)?hotel)\b/i;
const BARE_CHECK_IN = /^\s*(?:early\s+|late\s+)?check[\s-]?in(?:\s+(?:and|&)\s+(?:relax|rest|leisure|settle))?\s*[.!]?\s*$/i;

/** "Overnight - Tokyo" says what "Overnight: Tokyo" does, and "Novotel Airport" is a hotel. */
const DASH_AFTER = /\b(overnight|check[\s-]?in)\s+[–—-]\s+/gi;
const AIRPORT_HOTEL = new RegExp(`\\b(${LODGING})\\s+airport\\b`, 'gi');
const plain = (line: string) => line.replace(DASH_AFTER, '$1: ').replace(AIRPORT_HOTEL, '$1');

/** The line's parts, each with what it does: "Airport pickup", "hotel check-in". */
const parts = (line: string) => line.split(/\s*[;,.]\s+|\s+(?:and then|then|and|&|\+)\s+|\s*\/\s*|\s+[–—-]\s+/i).filter((part) => part.trim());

function checksIn(line: string) {
  const all = parts(line);
  return all.some((part, index) => {
    const match = CHECK_IN.exec(part);
    if (!match || NOT_FOR_THE_NIGHT.test(line)) return false;
    const lead = part.slice(0, match.index);
    const after = part.slice(match.index + match[0].length);
    if (NOT_THIS_NIGHT.test(lead) || /^\s+not\b/i.test(after)) return false;
    // "Check in at the hotel", but not "check in on social media at the hotel".
    if ((LODGED.test(after) && !/^\s+on\b/i.test(after)) || LODGED_JUST_BEFORE.test(lead)) return true;
    // "Transfer to the hotel for check-in".
    if (/\bfor\s+$/i.test(lead) && TO_LODGING.test(lead) && !LEAVING.test(lead)) return true;
    // "Reach the hotel and check in".
    const before = all[index - 1] ?? '';
    return BARE_CHECK_IN.test(part) && TO_LODGING.test(before) && !LEAVING.test(before);
  });
}

function staysNight(line: string) {
  return parts(line).some((part) => {
    if (ON_THE_WAY.test(part)) return false;
    const night = NIGHT.exec(part);
    if (night) {
      const after = part.slice(night.index + night[0].length);
      const said = /stay|halt|rest|sleep/i.test(night[0]);
      return !NOT_THIS_NIGHT.test(part.slice(0, night.index)) && (SOMEWHERE.test(after) || (said && !after.trim()));
    }
    const stay = STAY_AT.exec(part);
    return stay !== null && LODGED.test(part.slice(stay.index)) && !NOT_ASLEEP.test(part) && !NOT_FOR_THE_NIGHT.test(part) && !NOT_THIS_NIGHT.test(part.slice(0, stay.index));
  });
}

/** A line about sleeping at a place that night: a check-in to a hotel, or a night there. Never one with a check-out. */
export function sleepsThere(written: string) {
  const line = plain(written);
  return !CHECK_OUT.test(line) && (checksIn(line) || staysNight(line));
}

/** What ends a night at a place once it stands later in the same day. */
const LEAVES = /\b(?:check[\s-]?out|vacate|fly|flight|airport|overnight\s+(?:train|bus|coach|journey|drive|flight))\b/i;
const DAY_ONLY = /\b(?:day[\s-]?(?:use|rooms?)|few hours|wash(?:\s+and|\s*&)\s+change|freshen up only)\b/i;

/**
 * A day's stops with `stay` on the one the traveller sleeps at. There is one night to a day, so it is the last such line,
 * and none when the day goes on to leave the place.
 */
export function withNight<Stop extends { note: string | null; place: string; stay: boolean }>(stops: readonly Stop[], line: (stop: Stop) => string = (stop) => stop.place): Stop[] {
  const at = stops.findLastIndex((stop) => sleepsThere(line(stop)) && !DAY_ONLY.test(stop.note ?? ''));
  const left = at < 0 || stops.slice(at + 1).some((stop) => LEAVES.test(stop.place));
  return stops.map((stop, index) => ({ ...stop, stay: index === at && !left }));
}
