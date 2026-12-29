import { clients } from './clients';

/** A Convex token for the signed-in traveller: null when there is no sign-in, a throw when no answer came. */
export async function freshToken() {
  const answer = await clients?.auth.convex.token({ fetchOptions: { throw: false } });
  const status = answer?.error?.status;
  if (answer?.error && status !== 401 && status !== 403) throw new TypeError('No token');
  return answer?.data?.token ?? null;
}
