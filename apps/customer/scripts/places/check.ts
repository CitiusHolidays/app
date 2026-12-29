/**
 * Asks OpenStreetMap, through QLever's public service, where it has the things the list took from Wikidata (`taken.txt`,
 * which `build.ts` writes), by the Wikidata number its objects carry. The answer (`osm.tsv`) is only compared: the next
 * `build.ts` leaves out what the two put apart, and copies no position.
 *
 *   bun scripts/places/build.ts <folder> && bun scripts/places/check.ts <folder> && bun scripts/places/build.ts <folder>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const at = process.argv[2] ?? '.';
const ids = [...new Set(readFileSync(`${at}/taken.txt`, 'utf8').split('\n').filter(Boolean))];
const AT_ONCE = 1500;

async function ask(some: readonly string[], turn = 1): Promise<string[]> {
  const query = `PREFIX geo: <http://www.opengis.net/ont/geosparql#> PREFIX geof: <http://www.opengis.net/def/function/geosparql/> PREFIX wd: <http://www.wikidata.org/entity/>
SELECT ?w (geof:centroid(?g) AS ?c) WHERE { VALUES ?w { ${some.map((id) => `wd:${id}`).join(' ')} } ?o <https://osm2rdf.cs.uni-freiburg.de/rdf/key#wikidata> ?w . ?o geo:hasGeometry/geo:asWKT ?g }`;
  try {
    const answer = await fetch('https://qlever.dev/api/osm-planet', { body: new URLSearchParams({ query }), headers: { Accept: 'text/tab-separated-values', 'User-Agent': 'offline-place-list-check/1.0' }, method: 'POST', signal: AbortSignal.timeout(120_000) });
    if (!answer.ok) throw new Error((await answer.text()).slice(0, 300));
    return [...(await answer.text()).matchAll(/(Q\d+)>\tPOINT\((-?[\d.]+) (-?[\d.]+)\)/g)].map((match) => `${match[1]}\t${match[3]}\t${match[2]}`);
  } catch (error) {
    // The service gives each address some minutes of its time an hour, and says how long to wait for more.
    const wait = Number(/retry in (\d+)s/.exec(String(error))?.[1] ?? 10 * turn);
    if (turn === 6) throw error;
    console.error(`waiting ${wait} s: ${String(error).slice(0, 80)}`);
    return Bun.sleep((wait + 2) * 1000).then(() => ask(some, turn + 1));
  }
}

const parts = Array.from({ length: Math.ceil(ids.length / AT_ONCE) }, (_, index) => ids.slice(index * AT_ONCE, (index + 1) * AT_ONCE));
/** One after another: it is somebody else's machine. */
const all = await parts.reduce<Promise<string[]>>((before, part) => before.then((found) => ask(part).then((more) => [...found, ...more])), Promise.resolve([]));
writeFileSync(`${at}/osm.tsv`, all.join('\n'));
console.log(JSON.stringify({ asked: ids.length, found: new Set(all.map((line) => line.split('\t')[0])).size }));
