import { customerTheme } from '@citius/ui';

/** The approved corners, for a `StyleSheet`: the same by day and by night. `pill` also rounds dots, rules and thin bars. */
const { inner, pill, small } = customerTheme.radius;
export const corners = { inner, pill, small } as const;
