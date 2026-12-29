import { AIM_MS, type Aim, type Clock, createMarkedFold, FOLD_WAIT_MS, foldRows, MOVING_MS } from './marked-fold';

/**
 * React Native's own responder and Pressability, given native touch events, on rows wired as the
 * screen wires them. Which finger gets a press, and when, is theirs to say and not this test's.
 */
interface Touch {
  identifier: number;
  pageX: number;
  pageY: number;
}
interface TouchEvent {
  nativeEvent: { changedTouches: Touch[]; touches: Touch[] };
}
type Props = Record<string, unknown>;

jest.mock('react-native/src/private/webapis/dom/nodes/ReadOnlyElement', () => ({ __esModule: true, default: class {} }));
jest.mock('react-native/src/private/webapis/dom/nodes/internals/NodeInternals', () => ({ getCurrentProps: (node: { props: Props }) => node.props, getNativeElementReference: () => null }));
jest.mock('react-native/Libraries/Renderer/shims/ReactNativeViewConfigRegistry', () => {
  const both = (name: string) => ({ phasedRegistrationNames: { bubbled: name, captured: `${name}Capture` } });
  return { customBubblingEventTypes: { topTouchCancel: both('onTouchCancel'), topTouchEnd: both('onTouchEnd'), topTouchStart: both('onTouchStart') }, customDirectEventTypes: {} };
});
interface MockNode {
  parent: MockNode | null;
  props: Props;
}
jest.mock('react-native/src/private/webapis/dom/events/internals/EventTargetInternals', () => ({
  // The bubble phase; nothing here listens to the other.
  dispatchTrustedEvent: (target: MockNode, event: { type: string }) => {
    const names: Record<string, string> = { touchcancel: 'onTouchCancel', touchend: 'onTouchEnd', touchstart: 'onTouchStart' };
    for (let node: MockNode | null = target; node; node = node.parent) {
      const heard = node.props[names[event.type.toLowerCase()] ?? ''];
      if (typeof heard === 'function') heard(event);
    }
  },
  getEventTargetParent: (node: MockNode) => node.parent,
}));

const Element: new () => object = jest.requireMock('react-native/src/private/webapis/dom/nodes/ReadOnlyElement').default;
const dispatch: (on: Node, type: string, payload: object) => void = jest.requireActual('react-native/src/private/renderer/events/dispatchNativeEvent').default;
const Pressability: new (config: { onPress: () => void }) => { getEventHandlers: () => Props } = jest.requireActual('react-native/Libraries/Pressability/Pressability').default;
const flags: { enableNativeEventTargetEventDispatching: () => boolean } = jest.requireActual('react-native/src/private/featureflags/ReactNativeFeatureFlags');

class Node extends Element {
  constructor(
    public props: Props,
    public parent: Node | null
  ) {
    super();
  }
  contains(other: Node | null) {
    for (let node = other; node; node = node.parent) if (node === this) return true;
    return false;
  }
  measure() {}
}

type System = 'android' | 'ios';

/** A screen with `views` row views over `people`. A view is drawn for whoever comes next once rows leave, as the list does. */
function phone(system: System, people: readonly string[], views: number) {
  let now = 1000;
  let timers: { at: number; run: () => void }[] = [];
  const clock: Clock = {
    after: (ms, run) => {
      const timer = { at: now + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter((other) => other !== timer);
      };
    },
    now: () => now,
  };
  const fold = createMarkedFold(clock);
  const present = new Set<string>();
  const drawn = () => foldRows(people.map((id) => ({ id })), present, fold.state(), 'left').map(({ id }) => id);
  let movedLast = -Infinity;
  fold.beforeFold((_leaving, held, _keep, settled) => {
    movedLast = now;
    clock.after(0, settled);
    return new Set(foldRows(people.map((id) => ({ id })), present, held, 'left').map(({ id }) => id));
  });
  const presses: { marked: string | null; view: number }[] = [];
  const page = new Node({ onTouchCancel: (event: TouchEvent) => fold.touch(event.nativeEvent.touches.length > 0), onTouchEnd: (event: TouchEvent) => fold.touch(event.nativeEvent.touches.length > 0), onTouchStart: () => fold.touch(true) }, null);
  const rows = Array.from({ length: views }, (_, view) => {
    let own: Aim | null = null;
    const row = new Node({ onTouchStart: ({ nativeEvent }: TouchEvent) => (own = fold.down(drawn()[view] ?? 'nobody', nativeEvent.touches.length === 1, own)) }, page);
    const press = () => {
      const { id, refused } = fold.aim(drawn()[view] ?? 'nobody', own);
      if (!refused) {
        fold.tap(id, present.has(id), { finger: true, last: false });
        if (!present.delete(id)) present.add(id);
      }
      presses.push({ marked: refused ? null : id, view });
    };
    return { node: new Node(new Pressability({ onPress: press }).getEventHandlers(), row), press };
  });
  const down = new Map<number, Node>();
  const send = (type: 'topTouchEnd' | 'topTouchStart', finger: number, on: Node) => {
    const touch = (identifier: number) => ({ identifier, pageX: 1, pageY: 1 });
    if (type === 'topTouchStart') down.set(finger, on);
    else down.delete(finger);
    dispatch(on, type, { ...touch(finger), changedTouches: [touch(finger)], touches: [...down.keys()].map(touch) });
  };
  return {
    drawn,
    fold,
    lift: (finger: number) => send('topTouchEnd', finger, down.get(finger)!),
    movedLast: () => movedLast,
    now: () => now,
    pass: (ms: number) => {
      const end = now + ms;
      for (;;) {
        const next = timers.filter((timer) => timer.at <= end).sort((left, right) => left.at - right.at)[0];
        if (!next) break;
        timers = timers.filter((timer) => timer !== next);
        now = next.at;
        next.run();
      }
      now = end;
    },
    presses,
    /** A finger lands on a row view, or on the page beside the rows. Android gives every finger to the view of the first. */
    put: (finger: number, view: number | 'page') => {
      const first: Node | undefined = down.values().next().value;
      send('topTouchStart', finger, (system === 'android' ? first : undefined) ?? (view === 'page' ? page : rows[view]!.node));
    },
    rows,
  };
}

function dice(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 16807) % 2147483647;
    return at % below;
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const PEOPLE = Array.from({ length: 200 }, (_, index) => `p${index}`);

it('is the way this version of React Native gives out touches', () => {
  expect(flags.enableNativeEventTargetEventDispatching()).toBe(true);
});

describe.each(['ios', 'android'] as const)('fingers on the names, on %s', (system) => {
  it('mark the name under the finger that tapped, when another finger on a second name lifts last', () => {
    const { lift, pass, presses, put } = phone(system, PEOPLE, 3);
    put(0, 0);
    pass(60);
    put(1, 1);
    pass(60);
    lift(0);
    pass(60);
    lift(1);
    expect(presses).toEqual([{ marked: 'p0', view: 0 }]);
  });

  it('keep the rows while one rests beside them', () => {
    const { drawn, fold, lift, pass, presses, put } = phone(system, PEOPLE, 3);
    fold.tap('p7', false);
    put(0, 0);
    put(1, 'page');
    lift(0);
    pass(FOLD_WAIT_MS * 2);
    expect(fold.state().size).toBe(1);
    expect(drawn()[0]).toBe('p0');
    lift(1);
    expect(presses).toEqual([{ marked: 'p0', view: 0 }]);
  });

  it.each([['alone', false], ['with another finger beside the rows', true]])('on a name that stands still while others leave, %s: a press marks and nothing is told; without one it is told once', (_, second) => {
    const { fold, lift, pass, presses, put } = phone(system, PEOPLE, 3);
    const told = jest.fn();
    fold.onRefused(told);
    const others = new Set(['p1', 'p2']);
    fold.moved(others);
    put(0, 0);
    if (second) put(1, 'page');
    lift(0);
    if (second) lift(1);
    expect(presses).toEqual([{ marked: 'p0', view: 0 }]);
    expect(told).not.toHaveBeenCalled();
    // The phone hears the finger, and gives no press.
    fold.moved(others);
    fold.touch(true);
    expect(fold.down('p0', true, null).refused).toBe(false);
    expect(told).not.toHaveBeenCalled();
    fold.touch(false);
    expect(told).toHaveBeenCalledTimes(1);
    // Rows that were never said to have stopped are not waited for longer than that.
    pass(MOVING_MS);
    fold.touch(true);
    fold.down('p0', true, null);
    fold.touch(false);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('leave a screen reader’s press alone, also when one was on a row that was taken away', () => {
    const { presses, put, rows } = phone(system, PEOPLE, 3);
    put(0, 2);
    rows[1]!.press();
    expect(presses).toEqual([{ marked: 'p1', view: 1 }]);
  });

  it('end every press as one mark for the name its own finger came down on, or as a refusal where rows had just moved', () => {
    const seen = { alone: 0, refused: 0, together: 0 };
    for (let seed = 1; seed <= 250; seed += 1) {
      const roll = dice(seed);
      const { drawn, fold, lift, movedLast, now, pass, presses, put } = phone(system, PEOPLE, 6);
      for (let gesture = 0; gesture < 12; gesture += 1) {
        /** Who each view was drawn for as a finger first came down on it, and whether that was just after a move. */
        const under = new Map<number, { just: boolean; name: string | undefined }>();
        const on: number[] = [];
        let left = 1 + roll(4);
        let most = 0;
        presses.length = 0;
        while (left > 0 || on.length > 0) {
          const free = [0, 1, 2].filter((finger) => !on.includes(finger));
          if (left > 0 && free.length > 0 && (on.length === 0 || roll(2) === 0)) {
            const finger = free[roll(free.length)]!;
            const view = roll(4) === 0 ? 'page' : roll(6);
            if (view !== 'page' && !under.has(view)) under.set(view, { just: now() - movedLast() < AIM_MS, name: drawn()[view] });
            put(finger, view);
            on.push(finger);
            most = Math.max(most, on.length);
            left -= 1;
          } else lift(on.splice(roll(on.length), 1)[0]!);
          pass(roll(12) === 0 ? roll(FOLD_WAIT_MS * 2) : roll(150));
          if (on.length === 0) break;
        }
        expect(presses.length).toBeLessThanOrEqual(1);
        for (const { marked, view } of presses) {
          const { just, name } = under.get(view)!;
          expect(marked).toBe(just ? null : name);
          if (just) seen.refused += 1;
          else if (most > 1) seen.together += 1;
          else seen.alone += 1;
        }
        // Sometimes the next finger lands just as the rows leave.
        const due = roll(3) === 0 && fold.state().size > 0;
        if (due) {
          const waited = now();
          while (fold.state().size > 0 && now() - waited < FOLD_WAIT_MS) pass(20);
          pass(roll(AIM_MS * 2));
        } else pass(roll(1500));
      }
    }
    expect(seen.alone).toBeGreaterThan(300);
    expect(seen.together).toBeGreaterThan(300);
    expect(seen.refused).toBeGreaterThan(50);
  });
});
