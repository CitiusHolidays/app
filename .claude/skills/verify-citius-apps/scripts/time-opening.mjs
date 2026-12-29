#!/usr/bin/env node
// Times a trip opening through its Journeys window, and closing again, from the lines the app logs itself
// (apps/customer/src/components/journeys/flight-marks.ts).
//
//   time-opening.mjs android <serial> [count] --tap X,Y   taps the front window, the photo and Back by itself (adb; X,Y in pixels)
//   time-opening.mjs ios <simulator UDID> [count]         you (or agent-device) tap the window, the photo and Back, a second or more apart
//   time-opening.mjs file <saved log>                     reads lines saved earlier
//
// Needs a RELEASE build made with EXPO_PUBLIC_PERF_LOG=1 (and EXPO_PUBLIC_SPECIMEN=1 for the sample trips), standing on Journeys.
// Times are in ms from the tap as the app hears it. A gap is the wait before the first frame as well.
// Exit 0: every goal met every time, the worst opening included. 1: a goal missed, if only once. 64: usage. 3: too few openings.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';

const GOALS = { filled: 300, gap: 50, rest: 1300, touchable: 550 };
const SAYS = { filled: 'place fills the screen', gap: 'longest wait for a frame', rest: 'at rest', touchable: 'trip takes touches' };
const [kind, target, ...rest] = process.argv.slice(2);
const tapAt = rest.includes('--tap') ? rest[rest.indexOf('--tap') + 1]?.split(',') : undefined;
const count = Number(rest.find((word) => /^\d+$/.test(word)) ?? 16);
if (!['android', 'file', 'ios'].includes(kind) || !target || (kind === 'android' && tapAt?.length !== 2)) {
  console.error(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 13).join('\n').replaceAll('// ', '').replaceAll('//', ''));
  process.exit(64);
}

const seen = { closing: [], opening: [], tabs: [], touch: [] };
const read = (line) => {
  const found = /\[citius-opening\] (\{.*?\})/.exec(line);
  if (!found) return;
  const mark = JSON.parse(found[1].replaceAll('\\"', '"'));
  seen[mark.name].push(mark);
  console.log(`${mark.name.padEnd(8)} ${JSON.stringify(mark)}`);
};

function report() {
  let missed = false;
  const middle = (values) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
  console.log(`\n${seen.opening.length} openings, ${seen.closing.length} closings. Median / worst, in ms:`);
  for (const [key, goal] of Object.entries(GOALS)) {
    // 0 says it never got there: as bad as can be.
    const values = seen.opening.map((mark) => (key === 'gap' ? Math.max(mark.gap, mark.first) : mark[key] || Infinity));
    const ok = values.every((value) => value <= goal);
    missed ||= !ok;
    console.log(`  ${ok ? 'PASS' : 'MISS'}  ${SAYS[key].padEnd(28)} ${middle(values)} / ${Math.max(...values)}   goal ${goal}, ${values.filter((value) => value <= goal).length} of ${values.length} inside`);
  }
  // What the app says of itself passed once while a view in the way took every touch: only a real one proves it.
  if (kind === 'android' || seen.touch.length) {
    const ok = seen.touch.length >= seen.opening.length;
    missed ||= !ok;
    console.log(`  ${ok ? 'PASS' : 'MISS'}  ${'a real tap reached the page'.padEnd(28)} ${seen.touch.length} of ${seen.opening.length}${seen.touch.length ? `, the first after ${Math.min(...seen.touch.map((mark) => mark.ms))}` : ''}`);
  }
  if (seen.closing.length) console.log(`        ${'closing, at rest'.padEnd(28)} ${middle(seen.closing.map((mark) => mark.rest))} / ${Math.max(...seen.closing.map((mark) => mark.rest))}`);
  process.exit(missed ? 1 : 0);
}

if (kind === 'file') {
  fs.readFileSync(target, 'utf8').split('\n').forEach(read);
  if (!seen.opening.length) { console.error('no openings in that log'); process.exit(3); }
  report();
}

const log = kind === 'android' ? spawn('adb', ['-s', target, 'logcat', '-T', '1', '-v', 'raw']) : spawn('xcrun', ['simctl', 'spawn', target, 'log', 'stream', '--level', 'debug', '--predicate', 'eventMessage CONTAINS "[citius-opening]"']);
let part = '';
log.stdout.on('data', (data) => {
  const lines = (part + data).split('\n');
  part = lines.pop();
  lines.forEach(read);
});
log.on('error', (error) => { console.error(String(error)); process.exit(1); });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const adb = (...words) => execFileSync('adb', ['-s', target, 'shell', 'input', ...words]);
const [wide, tall] = kind === 'android' ? /(\d+)x(\d+)\s*$/.exec(String(execFileSync('adb', ['-s', target, 'shell', 'wm', 'size'])).trim()).slice(1).map(Number) : [];
await pause(1000);
if (kind === 'ios') console.log(`Tap the front window, then the photo, wait until it is still, tap Back; ${count} times.`);
for (let turn = 0; turn < count; turn += 1) {
  if (kind === 'android') {
    adb('tap', ...tapAt);
    await pause(500);
    // On the photo, clear of every button. adb is slow, so this lands somewhat later than half a second.
    adb('tap', String(Math.round(wide / 2)), String(Math.round(tall * 0.3)));
    await pause(2000);
    adb('keyevent', '4');
    await pause(2500);
  } else for (let waited = 0; seen.closing.length <= turn && waited < 60_000; waited += 200) await pause(200);
}
await pause(500);
log.kill();
if (seen.opening.length < count) { console.error(`only ${seen.opening.length} of ${count} openings were logged: is it a build with EXPO_PUBLIC_PERF_LOG=1, on Journeys, and is the tap on the window?`); process.exit(3); }
report();
