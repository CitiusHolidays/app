/**
 * Downloads what `build.ts` makes the list of places from. About half an hour; a file that is there is not fetched again,
 * so a run cut short goes on where it stopped.
 *
 *   bun scripts/places/fetch.ts <folder>
 *
 * Wikidata's query service stops a long answer without a word, so each one is counted first and refused when it is short.
 */
import { $ } from 'bun';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const to = process.argv[2] ?? '.';
mkdirSync(`${to}/geo`, { recursive: true });
const HEADERS = { 'User-Agent': 'offline-place-list-build/1.0' };
const have = (name: string) => existsSync(`${to}/${name}`);

/** The countries trips go to most: smaller towns and sights fewer have written about are in too. As `NEAR` in `build.ts`. */
const NEAR = 'IN NP BT LK MV TH ID MY SG VN JP AE GR'.split(' ');
const OTHERS = 'KH LA MM PH KR CN TW OM QA BH SA JO IL EG TR GE AM AZ KZ UZ IT FR ES PT CH AT DE NL BE GB IE CZ HU PL HR SI IS NO SE DK FI ZA KE TZ MU SC MA ZW ZM RW US CA MX AU NZ FJ PE BR AR RU VA MC'.split(' ');
/** Classes of sights, for those only a few languages write about: temples, forts, beaches, lakes, falls, gardens, markets and the like. */
const SIGHTS =
  'Q570116 Q44539 Q842402 Q32815 Q16970 Q2977 Q57821 Q57831 Q16560 Q751876 Q33506 Q207694 Q1107656 Q167346 Q22698 Q23397 Q131681 Q40080 Q34038 Q4989906 Q839954 Q5393308 Q845945 Q697295 Q23413 Q12280 Q133056 Q39816 Q8502 Q54050 Q46169 Q179049 Q43501 Q2281788 Q194195 Q330284 Q11315 Q12518 Q35509 Q1248784 Q644371 Q55488 Q1021645 Q1440300 Q6017969 Q740326 Q9259 Q2319498 Q1200957 Q15893266 Q3947 Q23442 Q174782 Q107679 Q42523'.split(' ');

async function ask(query: string) {
  const answer = await fetch('https://query.wikidata.org/sparql', { body: new URLSearchParams({ query }), headers: { ...HEADERS, Accept: 'text/tab-separated-values' }, method: 'POST', signal: AbortSignal.timeout(75_000) });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return answer.text();
}

async function save(name: string, where: string, select: (where: string) => string, whole = true, turn = 1): Promise<void> {
  if (have(name)) return;
  try {
    const count = Number(/\n"?(\d+)/.exec(await ask(`SELECT (COUNT(DISTINCT ?i) AS ?k) WHERE { ${where} }`))?.[1]);
    const text = await ask(select(where));
    const got = new Set(text.match(/\n<[^>]*\/Q\d+>/g)).size;
    // A thing with no class is in the count and not in the classes.
    if (got < count * (whole ? 0.999 : 0.98) - 1) throw new Error(`short: ${got} of ${count}`);
    writeFileSync(`${to}/${name}`, text);
    console.log(name, got);
  } catch (error) {
    if (turn === 5) {
      console.error(name, 'FAILED', String(error));
      return;
    }
    await Bun.sleep(turn * 5000);
    return save(name, where, select, whole, turn + 1);
  }
}

const names = (where: string) => `SELECT ?i ?n ?c ?s (GROUP_CONCAT(DISTINCT ?a;separator="|") AS ?as) WHERE { ${where} OPTIONAL{?i skos:altLabel ?a FILTER(LANG(?a)="en")} } GROUP BY ?i ?n ?c ?s`;
const classes = (where: string) => `SELECT ?i ?t WHERE { ${where} ?i wdt:P31 ?t }`;

/* ---- GeoNames ---- */
const GEONAMES = 'https://download.geonames.org/export/dump';
async function geonames(file: string) {
  const answer = await fetch(`${GEONAMES}/${file}`, { headers: HEADERS });
  if (!answer.ok) throw new Error(`${file}: HTTP ${answer.status}`);
  return answer;
}
async function plain(file: string, name: string) {
  if (!have(name)) writeFileSync(`${to}/${name}`, await (await geonames(file)).text());
}
async function unzipped(name: string) {
  const zip = `${to}/${name}.zip`;
  await Bun.write(zip, await geonames(`${name}.zip`));
  return $`unzip -p ${zip} ${name}.txt`.quiet().text();
}
await plain('admin1CodesASCII.txt', 'admin1.txt');
await plain('countryInfo.txt', 'country.txt');
if (!have('cities500.txt')) writeFileSync(`${to}/cities500.txt`, await unzipped('cities500'));
await Promise.all(
  NEAR.filter((country) => !have(`geo/${country}.tsv`)).map(async (country) => {
    const lines = (await unzipped(country)).split('\n').map((line) => line.split('\t'));
    writeFileSync(`${to}/geo/${country}.tsv`, lines.filter((f) => 'STHLV'.includes(f[6] || '-')).map((f) => [f[1], f[2], f[4], f[5]].join('\t')).join('\n'));
  }),
);

/* ---- Wikidata ---- */
if (!have('iso.tsv')) writeFileSync(`${to}/iso.tsv`, await ask('SELECT ?q ?iso WHERE { ?q wdt:P297 ?iso }'));
const ids = new Map([...(await Bun.file(`${to}/iso.tsv`).text()).matchAll(/(Q\d+)>\t"(\w\w)"/g)].reverse().map((match) => [match[2]!, match[1]!]));
const jobs: (() => Promise<void>)[] = [];
const known = (country: string, from: number, below?: number) =>
  `?i wdt:P17 wd:${ids.get(country)}; wdt:P625 ?c; wikibase:sitelinks ?s. FILTER(?s>=${from}${below ? ` && ?s<${below}` : ''}) ?i rdfs:label ?n FILTER(LANG(?n)="en") `;
const band = (country: string, from: number, below?: number) => {
  jobs.push(() => save(`n.${country}.${from}.tsv`, known(country, from, below), names), () => save(`t.${country}.${from}.tsv`, known(country, from, below), classes, false));
};
for (const country of NEAR) {
  band(country, 8);
  if (country !== 'IN' && country !== 'JP') band(country, 5, 8);
  for (let index = 0; index < SIGHTS.length; index += 3) {
    const some = SIGHTS.slice(index, index + 3).map((id) => `wd:${id}`);
    jobs.push(() => save(`s.${country}.${index}.tsv`, `VALUES ?t {${some.join(' ')}} ?i wdt:P31 ?t. ${known(country, NEAR.indexOf(country) < 5 || country === 'AE' ? 1 : 3, 8)}`, names));
  }
}
for (const country of OTHERS) {
  // Tens of thousands each: in one piece the service gives up.
  const steps = country === 'US' || country === 'FR' ? [14, 18, 21, 24, 28, 32, 36, 40, 45, 70] : [14];
  steps.forEach((from, index) => band(country, from, steps[index + 1]));
}
const next = jobs[Symbol.iterator]();
async function work(): Promise<void> {
  const job = next.next();
  if (job.done) return;
  await job.value();
  return work();
}
// As many at once as the service allows one address, less one.
await Promise.all(Array.from({ length: 4 }, work));

/* ---- the names of the classes ---- */
const used = new Set<string>();
for await (const file of new Bun.Glob('t.*.tsv').scan(to)) for (const line of (await Bun.file(`${to}/${file}`).text()).split('\n')) used.add(/Q\d+>\s*$/.exec(line)?.[0].replace(/\D+$/, '') ?? '');
const all = [...used].filter(Boolean);
const labels = await Promise.all(
  Array.from({ length: Math.ceil(all.length / 1000) }, async (_, index) => {
    const some = all.slice(index * 1000, (index + 1) * 1000).map((id) => `wd:${id}`);
    const text = await ask(`SELECT ?i ?l WHERE { VALUES ?i {${some.join(' ')}} ?i rdfs:label ?l FILTER(LANG(?l)="en") }`);
    return [...text.matchAll(/(Q\d+)>\t"(.*?)"@en/g)].map((match) => `${match[1]}\t${match[2]}`);
  }),
);
writeFileSync(`${to}/labels.tsv`, labels.flat().join('\n'));
console.log('done');
