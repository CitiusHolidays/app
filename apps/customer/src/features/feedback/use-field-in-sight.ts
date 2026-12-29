import { type ComponentRef, type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Keyboard, type ScrollViewInstance, type View } from 'react-native';

/** The space left between the field being typed in and what is over and under it. */
const CLEAR = 16;

/** The height a field can have and still stand clear of both the bar and what is under it. */
const roomBetween = (barBottom: number, bottom: number) => bottom - barBottom - CLEAR * 2;

/**
 * Where the scroll goes so a field stands between the bar and `bottom`, where the keyboard or the foot
 * begins; null when it already does. Only an empty field can be taller than that room, for its prompt (`fieldHeight`): its top is kept in
 * sight, as the first word goes there.
 */
export function fieldScrollTarget({ barBottom, bottom, fieldBottom, fieldTop, offset }: { barBottom: number; bottom: number; fieldBottom: number; fieldTop: number; offset: number }) {
  if (fieldBottom - fieldTop > roomBetween(barBottom, bottom)) {
    const to = Math.max(0, offset + fieldTop - barBottom - CLEAR);
    return Math.abs(to - offset) < 1 ? null : to;
  }
  const under = fieldBottom + CLEAR - bottom;
  if (under > 0) return offset + under;
  const over = barBottom + CLEAR - fieldTop;
  // Down only as far as there is room under it.
  return over > 0 && offset > 0 ? Math.max(0, offset - Math.min(over, -under)) : null;
}

type Box = ComponentRef<typeof View>;

/** The longest a phone takes over a scroll the form asked for, in ms. */
const GLIDE_MS = 500;

/** How the page was left after the last look: scrolling `from` here `to` there, with the field then standing at `seen` over `edge`. */
interface Left {
  from: number;
  seen?: { bottom: number; edge: number; top: number };
  to: number;
  /** When that scroll is over at the latest. */
  until: number;
}

/**
 * Whether the page still goes with the field. It does while it is where it was left, or, as long as that
 * can take, on its way there (the page's end can stop it short), and after a scroll that kept the whole field in sight. Anywhere
 * else is where the traveller put it.
 */
function follows(left: Left | null, offset: number, barBottom: number) {
  if (!left) return false;
  const from = Date.now() < left.until ? left.from : left.to;
  if (offset > Math.min(from, left.to) - 1 && offset < Math.max(from, left.to) + 1) return true;
  const moved = offset - left.from;
  return left.seen !== undefined && left.seen.top - moved >= barBottom && left.seen.bottom - moved <= left.seen.edge;
}

/**
 * Keeps the field being typed in clear of what covers the page's end, on a form with a field on every
 * part of the page. (`useRevealEndOnKeyboard` shows a form's end instead, which here would scroll the
 * first question away from whoever is answering it.) That is the keyboard, or, when there is none on
 * the screen (a hardware keyboard, a screen reader's typing), the foot: `cover` is how much of the page's
 * own view lies under it. It looks when typing moves to a field, as the keyboard comes, and as the field,
 * the page or the foot changes size; but once the traveller has scrolled the field out of sight, the page
 * stays where they put it, until they type, choose a field or call for the keyboard.
 *
 * `inset` is what the keyboard covers, for the foot of the page: Android draws edge to edge, so the
 * window does not shrink, and iOS is given the same room the same way.
 */
export function useFieldInSight({ barBottom, cover, offset, scroll }: { barBottom: number; cover: number; offset: () => number; scroll: RefObject<ScrollViewInstance | null> }) {
  const field = useRef<Box | null>(null);
  const keyboardTop = useRef<number | null>(null);
  const left = useRef<Left | null>(null);
  const [inset, setInset] = useState(0);
  const [room, setRoom] = useState<number | null>(null);

  /** From here on the page follows the field again, wherever it stands now. */
  const follow = () => {
    left.current = { from: offset(), to: offset(), until: 0 };
  };
  const look = () => {
    const box = field.current;
    if (!box || !follows(left.current, offset(), barBottom)) return;
    scroll.current?.measureInWindow((_left, top, _across, tall) => {
      const bottom = Math.min(keyboardTop.current ?? Number.POSITIVE_INFINITY, top + tall - cover);
      setRoom(roomBetween(barBottom, bottom));
      box.measureInWindow((_x, y, _width, height) => {
        const to = fieldScrollTarget({ barBottom, bottom, fieldBottom: y + height, fieldTop: y, offset: offset() });
        left.current = { from: offset(), seen: { bottom: y + height, edge: bottom, top: y }, to: to ?? offset(), until: Date.now() + GLIDE_MS };
        if (to !== null) scroll.current?.scrollTo({ animated: true, y: to });
      });
    });
  };
  /** Makes the keyboard's room at the end of the page, then looks. */
  const makeRoom = (covered: number) => {
    // Where the page's end changes, `onRoom` looks once it has: before that there is nowhere to scroll to.
    if (covered === inset || Math.max(covered, inset) + CLEAR <= cover) look();
    setInset(covered);
  };
  const shown = useEffectEvent((top: number) => {
    const came = keyboardTop.current === null;
    keyboardTop.current = top;
    scroll.current?.measureInWindow((_x, y, _width, height) => {
      // Called for by a tap on the field, which was in sight to be tapped. A phone also puts a keyboard back by itself.
      // A page already going with the field is left to it: it may still be on its way there.
      if (came)
        field.current?.measureInWindow((_left, fieldTop, _across, tall) => {
          if (fieldTop + tall > barBottom && fieldTop < y + height && !follows(left.current, offset(), barBottom)) follow();
        });
      makeRoom(Math.max(0, y + height - top));
    });
  });
  const hidden = useEffectEvent(() => {
    keyboardTop.current = null;
    makeRoom(0);
  });
  useEffect(() => {
    const listeners = [Keyboard.addListener('keyboardDidShow', (event) => shown(event.endCoordinates.screenY)), Keyboard.addListener('keyboardDidHide', () => hidden())];
    return () => {
      for (const listener of listeners) listener.remove();
    };
  }, []);

  return {
    inset,
    /** The field took the focus. */
    onField: (box: Box | null) => {
      field.current = box;
      follow();
      look();
    },
    /** The field lost it. The next one may have taken it already. */
    onLeave: (box: Box | null) => {
      if (field.current !== box) return;
      field.current = null;
      setRoom(null);
    },
    /** The page or its view changed size: the keyboard's room is in, a field grew, or the foot did. */
    onRoom: look,
    /** Something was typed: the page goes with the field again. */
    onType: follow,
    /** The most height the field being typed in can have; null while none is. */
    room,
  };
}
