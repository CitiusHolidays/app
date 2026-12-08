import { StyleSheet } from 'react-native';

/** A rendered node as the tests walk it: its props, and the node it sits in. */
interface Node {
  readonly parent: Node | null;
  readonly props: Record<string, unknown>;
}

/**
 * The container that keeps `node` unseen, or null when it is drawn: the node or a node round it at
 * `opacity: 0`. Held room (a widest state laid out under the real one) is hidden this way, never by
 * a clear text colour: Android takes `transparent` (0) as no colour at all and draws the text in
 * its default black, so a colour is no proof that a copy is unseen.
 */
export function unseenBy(node: Node): Node | null {
  for (let at: Node | null = node; at; at = at.parent) {
    if (StyleSheet.flatten(at.props.style as never)?.opacity === 0) return at;
  }
  return null;
}
