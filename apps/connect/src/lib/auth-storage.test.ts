import { deleteStoredSession, SESSION_STORAGE_KEYS } from './auth-storage';

jest.mock('@/lib/clients', () => ({ APP_SCHEME: 'citiusconnect', clients: null }));

function fakeSecureStore(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    deleteItemAsync: async (key: string) => {
      data.delete(key);
    },
    getItemAsync: async (key: string) => data.get(key) ?? null,
  };
}

describe('stored session', () => {
  it('names the Expo plugin keys for this app scheme', () => {
    expect(SESSION_STORAGE_KEYS).toEqual(['citiusconnect_cookie', 'citiusconnect_session_data']);
  });

  it('deletes the stored session, including chunked values, and leaves the database key alone', async () => {
    const store = fakeSecureStore({
      'citiusconnect.dbkey': 'k'.repeat(64),
      citiusconnect_cookie: '__chunked__2:0',
      'citiusconnect_cookie.0.0': 'part-a',
      'citiusconnect_cookie.0.1': 'part-b',
      citiusconnect_session_data: '{"session":{"id":"s"}}',
      'citiusconnect_session_data.0': 'old-chunk',
    });
    await deleteStoredSession(store);
    expect([...store.data.keys()]).toEqual(['citiusconnect.dbkey']);
  });
});
