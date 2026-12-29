import type { TripSummary } from '@citius/backend/customer';

import { picturesDrawn } from '@/test/flight';

import { clearFlight, type Flight, flightMotion, layerTakes, openThrough, pageGone, pageHere, pageTouched, pullTo, sendTo, takeHold, turnFlight } from './flight';
import { reportFlight, reportTouch } from './flight-marks';

jest.mock('./flight-marks', () => ({ MEASURES: true, reportFlight: jest.fn(), reportTouch: jest.fn() }));

const { execPath, spawnSync } = {
  ...jest.requireActual<{ spawnSync: (file: string, args: string[], options: { encoding: 'utf8' }) => { status: number | null; stdout: string } }>('node:child_process'),
  ...jest.requireActual<{ execPath: string }>('node:process'),
};
const { mkdtempSync, rmSync, writeFileSync } = jest.requireActual<{
  mkdtempSync: (prefix: string) => string;
  rmSync: (path: string, options: { recursive: true }) => void;
  writeFileSync: (path: string, text: string) => void;
}>('node:fs');
const { tmpdir } = jest.requireActual<{ tmpdir: () => string }>('node:os');
// Jest runs from the app's folder.
const SCRIPT = '../../.claude/skills/verify-citius-apps/scripts/time-opening.mjs';
const good = { filled: 280, first: 18, gap: 33, name: 'opening', rest: 1200, touchable: 296 };

/** What the script makes of a saved log of these openings. */
function judge(...marks: object[]) {
  const folder = mkdtempSync(`${tmpdir()}/opening-`);
  try {
    writeFileSync(`${folder}/log`, marks.map((mark) => `I ReactNativeJS: [citius-opening] ${JSON.stringify(mark)}`).join('\n'));
    const { status, stdout } = spawnSync(execPath, [SCRIPT, 'file', `${folder}/log`], { encoding: 'utf8' });
    return { said: stdout, status };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

describe('timing the opening', () => {
  it('passes when every opening meets every goal', () => {
    expect(judge(good, good, good).status).toBe(0);
  });

  it('fails for one long gap among many good openings, however good the median is', () => {
    const { said, status } = judge(good, good, good, good, { ...good, gap: 51 });
    expect(status).toBe(1);
    expect(said).toMatch(/MISS\s+longest wait for a frame\s+33 \/ 51/);
  });

  it('takes no notice of a finger on the tabs, which is timed by itself', () => {
    expect(judge(good, { ms: 610, name: 'tabs', there: true }).status).toBe(0);
  });

  it('counts the wait before the first frame as a gap', () => {
    const { said, status } = judge(good, { ...good, first: 120 });
    expect(status).toBe(1);
    expect(said).toMatch(/MISS\s+longest wait for a frame\s+33 \/ 120/);
  });

  it('fails for one late opening, and for one that never took touches', () => {
    expect(judge(good, good, { ...good, filled: 301 }).status).toBe(1);
    expect(judge(good, good, { ...good, touchable: 0 }).status).toBe(1);
  });
});

describe('whether touches get through', () => {
  const touch = { ms: 612, name: 'touch' };

  it('passes only when a real tap has reached the page in every opening', () => {
    expect(judge(good, touch, good, touch).status).toBe(0);
    const { said, status } = judge(good, touch, good);
    expect(status).toBe(1);
    expect(said).toMatch(/MISS\s+a real tap reached the page\s+1 of 2, the first after 612/);
  });

  it('is marked when the page is there and nothing of the layer can take a touch, not before', () => {
    // The layer has the finger from the first frame until the photo has arrived.
    expect([layerTakes(false, 1, 0.01, 1), layerTakes(false, 1, 0.69, 1), layerTakes(false, 1, 0.7, 1), layerTakes(false, 1, 1, 1)]).toEqual([true, true, false, false]);
    // On the way back it has it from the moment of Back until Journeys is seen.
    expect([layerTakes(false, 1, 1, 0), layerTakes(false, 1, 0.7, 0), layerTakes(true, 1, 0.05, 0), layerTakes(false, 1, 0, 0)]).toEqual([true, true, false, false]);
  });
});

describe('what is timed', () => {
  const said = () => jest.mocked(reportFlight).mock.calls.map(([name]) => name);
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(reportFlight).mockClear();
    jest.mocked(reportTouch).mockClear();
    openThrough({ cardPixelWidth: 1, trip: { cover: null, tripId: 'kashmir' } as TripSummary, tripId: 'kashmir' } as Omit<Flight, 'phase'>, () => pageHere('kashmir'));
    picturesDrawn();
  });
  afterEach(() => {
    clearFlight();
    pageGone('kashmir');
    jest.useRealTimers();
  });

  it('has no touch mark for a page that never came, whatever the layer does', () => {
    jest.advanceTimersByTime(1300);
    expect(jest.mocked(reportFlight).mock.calls[0]![1].touchable).toBe(0);
  });

  it('says the first real touch on the page once, and only while it is open', () => {
    pageTouched();
    pageTouched();
    expect(reportTouch).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1300);
    turnFlight(0);
    pageTouched();
    expect(reportTouch).toHaveBeenCalledTimes(1);
  });

  it('is an opening and a closing from end to end', () => {
    flightMotion.laidOut.set(true);
    jest.advanceTimersByTime(1300);
    expect(jest.mocked(reportFlight).mock.calls[0]![1].touchable).toBeGreaterThan(0);
    expect(said()).toEqual(['opening']);
    turnFlight(0);
    jest.advanceTimersByTime(500);
    pageGone('kashmir');
    jest.advanceTimersByTime(800);
    expect(said()).toEqual(['opening', 'closing']);
  });

  it('leaves out a pull that was let go of, and an opening caught or turned round on its way', () => {
    jest.advanceTimersByTime(1300);
    jest.mocked(reportFlight).mockClear();
    takeHold();
    pullTo(0.9);
    jest.advanceTimersByTime(5000);
    sendTo(1, 0);
    jest.advanceTimersByTime(1300);
    expect(flightMotion.progress.get()).toBe(1);
    expect(said()).toEqual([]);
    turnFlight(0);
    jest.advanceTimersByTime(150);
    turnFlight(1);
    jest.advanceTimersByTime(1300);
    expect(flightMotion.progress.get()).toBe(1);
    expect(said()).toEqual([]);
  });
});
