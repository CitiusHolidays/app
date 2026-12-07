import { initialScan, MAX_RESUMES, type ScanEvent, type ScanMachine, scanRead, scanReducer, scanView } from './scan-machine';

const first = initialScan('open-a');
const run = (events: ScanEvent[], from: ScanMachine = first) => events.reduce(scanReducer, from);
const preview = { kind: 'image', quality: 'preview', uri: 'data:preview' } as const;
const full = { kind: 'image', quality: 'full', uri: 'data:full' } as const;
const PROBLEM = 'Could not load the passport. Check the connection and try again.';
const lost: ScanEvent = { open: 0, problem: PROBLEM, type: 'lost' };

describe('passport scan machine', () => {
  it('waits, reads, shows the preview, then the full scan', () => {
    expect(scanView(first)).toEqual({ kind: 'loading' });
    const reading = run([{ open: 0, type: 'start' }]);
    expect(reading).toEqual({ attempt: 0, open: 0, openId: 'open-a', phase: 'reading', view: { kind: 'loading' } });
    const previewing = run([{ final: false, open: 0, type: 'show', view: preview }], reading);
    expect(previewing).toEqual({ attempt: 0, open: 0, openId: 'open-a', phase: 'reading', view: preview });
    expect(run([{ final: true, open: 0, type: 'show', view: full }], previewing)).toEqual({ open: 0, phase: 'shown', view: full });
  });

  it('starts an open only once', () => {
    const shown = run([{ open: 0, type: 'start' }, { final: true, open: 0, type: 'show', view: full }]);
    expect(run([{ open: 0, type: 'start' }], shown)).toBe(shown);
  });

  it('reads only online at first, and keeps a read in flight going offline', () => {
    expect(scanRead(first, false)).toBeNull();
    expect(scanRead(first, true)).toEqual({ attempt: 0, open: 0, openId: 'open-a' });
    const reading = run([{ open: 0, type: 'start' }]);
    expect(scanRead(reading, false)).toEqual({ attempt: 0, open: 0, openId: 'open-a' });
  });

  it('waits when the connection is lost under the read, then reads again online with the same openId', () => {
    const waiting = run([{ open: 0, type: 'start' }, lost]);
    expect(waiting).toEqual({ attempt: 1, open: 0, openId: 'open-a', phase: 'waiting' });
    expect(scanView(waiting)).toEqual({ kind: 'loading' });
    // A new attempt of the same open: the screen starts one more read, for the same audit row.
    expect(scanRead(waiting, true)).toEqual({ attempt: 1, open: 0, openId: 'open-a' });
    const again = run([{ open: 0, type: 'start' }, { final: true, open: 0, type: 'show', view: full }], waiting);
    expect(again).toEqual({ open: 0, phase: 'shown', view: full });
  });

  it('does not read again while the server cannot be reached', () => {
    const waiting = run([{ open: 0, type: 'start' }, lost]);
    expect(scanRead(waiting, false)).toBeNull();
  });

  it('keeps a server refusal an error, read no more', () => {
    const refused = run([{ open: 0, type: 'start' }, { final: true, open: 0, type: 'show', view: { kind: 'problem', problem: 'Not in your group' } }]);
    expect(refused).toEqual({ open: 0, phase: 'shown', view: { kind: 'problem', problem: 'Not in your group' } });
    expect(scanRead(refused, true)).toBeNull();
    expect(run([lost], refused)).toBe(refused);
  });

  it(`gives up after ${MAX_RESUMES} reads again, and shows the problem with its "Try again"`, () => {
    const resumes = Array.from({ length: MAX_RESUMES }, (): ScanEvent[] => [{ open: 0, type: 'start' }, lost]).flat();
    const last = run(resumes);
    expect(last).toEqual({ attempt: MAX_RESUMES, open: 0, openId: 'open-a', phase: 'waiting' });
    const gaveUp = run([{ open: 0, type: 'start' }, lost], last);
    expect(gaveUp).toEqual({ open: 0, phase: 'shown', view: { kind: 'problem', problem: PROBLEM } });
    expect(scanRead(gaveUp, true)).toBeNull();
    expect(run([{ openId: 'open-b', type: 'again' }], gaveUp)).toEqual({ attempt: 0, open: 1, openId: 'open-b', phase: 'waiting' });
  });

  it('ignores a lost connection under another open', () => {
    const reading = run([{ open: 0, type: 'start' }, { openId: 'open-b', type: 'again' }, { open: 1, type: 'start' }]);
    expect(run([lost], reading)).toBe(reading);
  });

  it('ends the open when the app leaves, and drops what that open reads later', () => {
    const hidden = run([{ open: 0, type: 'start' }, { type: 'left' }]);
    expect(scanView(hidden)).toEqual({ kind: 'hidden' });
    expect(run([{ final: true, open: 0, type: 'show', view: full }], hidden)).toBe(hidden);
    expect(run([lost], hidden)).toBe(hidden);
  });

  it('hides an open waiting to read again when the app leaves, so it reads only on "Show again"', () => {
    const hidden = run([{ open: 0, type: 'start' }, lost, { type: 'left' }]);
    expect(hidden).toEqual({ open: 0, phase: 'hidden' });
    expect(scanRead(hidden, true)).toBeNull();
  });

  it('has nothing to hide before the read starts', () => {
    expect(run([{ type: 'left' }])).toBe(first);
  });

  it('opens afresh on again, with a new openId, and ignores the earlier open', () => {
    const again = run([{ open: 0, type: 'start' }, { openId: 'open-b', type: 'again' }]);
    expect(again).toEqual({ attempt: 0, open: 1, openId: 'open-b', phase: 'waiting' });
    expect(run([{ final: true, open: 0, type: 'show', view: full }], again)).toBe(again);
    expect(run([{ open: 1, type: 'start' }, { final: true, open: 1, type: 'show', view: full }], again)).toEqual({
      open: 1,
      phase: 'shown',
      view: full,
    });
  });

  it('turns a PDF the native view cannot open into a problem, and nothing else', () => {
    const pdf = run([{ open: 0, type: 'start' }, { final: true, open: 0, type: 'show', view: { kind: 'pdf', uri: 'file:///a.pdf' } }]);
    expect(scanView(run([{ problem: 'Cannot open', type: 'pdfFailed' }], pdf))).toEqual({ kind: 'problem', problem: 'Cannot open' });
    const image = run([{ open: 0, type: 'start' }, { final: true, open: 0, type: 'show', view: full }]);
    expect(run([{ problem: 'Cannot open', type: 'pdfFailed' }], image)).toBe(image);
  });
});
