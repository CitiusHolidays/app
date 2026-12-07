import { ConvexError } from 'convex/values';

import { CONNECTION_LOST_MESSAGE, isConnectionLost, isServerRefusal } from './refusal';

describe('isConnectionLost', () => {
  it('matches the error Convex throws for an action cut off by a reconnect', () => {
    // As ConvexClient.action words it: the function path, then the client's message.
    const error = new Error(`[CONVEX A(crm/fieldPassportActions:getFieldPassportFile)] ${CONNECTION_LOST_MESSAGE}\n  Called by client`);
    expect(isConnectionLost(error)).toBe(true);
    expect(isServerRefusal(error)).toBe(false);
  });

  it('does not take a server refusal or any other failure for a lost connection', () => {
    expect(isConnectionLost(new ConvexError(CONNECTION_LOST_MESSAGE))).toBe(false);
    expect(isConnectionLost(new ConvexError('FORBIDDEN'))).toBe(false);
    expect(isConnectionLost(new Error('[CONVEX A(x)] Server Error'))).toBe(false);
    expect(isConnectionLost(CONNECTION_LOST_MESSAGE)).toBe(false);
    expect(isConnectionLost(undefined)).toBe(false);
  });

  it('uses the words of the Convex client this app ships with', () => {
    // This app's tsconfig has no Node types, so the two Node calls are typed here.
    const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('fs');
    const { resolve } = require as unknown as { resolve: (id: string) => string };
    const source = readFileSync(resolve('convex/package.json').replace(/package\.json$/, 'src/browser/sync/request_manager.ts'), 'utf8');
    expect(source).toContain(`errorMessage: "${CONNECTION_LOST_MESSAGE}"`);
  });
});
