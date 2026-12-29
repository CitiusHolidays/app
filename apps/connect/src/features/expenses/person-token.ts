/** Who a Convex token (a JWT) speaks for, or null when it cannot be read. */
function subjectOf(token: string) {
  try {
    const payload = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
    return typeof claims === 'object' && claims !== null && 'sub' in claims && typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}

/**
 * Tokens for one run of the queue, all for one person: the first is kept until the server says it
 * ran out, and a new one that speaks for somebody else is never used. `ask` gets a token from the
 * sign-in on this phone, null when nobody is signed in or the request failed.
 */
export function personToken(ask: () => Promise<string | null>) {
  let held: { subject: string; token: string } | null = null;
  return async (renew: boolean) => {
    if (held && !renew) return held.token;
    const token = await ask();
    const subject = token ? subjectOf(token) : null;
    if (!token || !subject) throw new TypeError('No token for the receipt');
    if (held && held.subject !== subject) throw new TypeError('Somebody else is signed in now');
    held = { subject, token };
    return token;
  };
}
