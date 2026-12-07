/** The Better Auth session state the gates read (`authClient.useSession()`). */
export interface AuthSessionState {
  data: unknown;
  error: unknown;
  isPending: boolean;
}

/**
 * True only when the server itself said there is no valid session: an empty answer, or 401/403.
 * A network failure, a timeout or a 5xx is not a rejection: the phone keeps its saved data.
 */
export function sessionRejectedByServer(state: AuthSessionState) {
  if (state.isPending || state.data) {
    return false;
  }
  if (!state.error) {
    return true;
  }
  const status = typeof state.error === 'object' && 'status' in state.error ? state.error.status : undefined;
  return status === 401 || status === 403;
}

/** How long a gate waits for the server before saying so (and before using the offline rules). */
export const SERVER_STALL_MS = 8_000;
