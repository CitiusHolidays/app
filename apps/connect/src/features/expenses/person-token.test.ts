import { personToken } from './person-token';

const jwt = (claims: object) => `head.${btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.signature`;

describe('the token for a receipt in parts', () => {
  it('is asked for once and kept until a new one is wanted', async () => {
    const [first, second] = [jwt({ exp: 1, sub: 'person-a' }), jwt({ exp: 2, sub: 'person-a' })];
    const ask = jest.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const token = personToken(ask);
    expect([await token(false), await token(false)]).toEqual([first, first]);
    expect(await token(true)).toBe(second);
    expect(await token(false)).toBe(second);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('is never one that speaks for somebody else', async () => {
    const ask = jest.fn().mockResolvedValueOnce(jwt({ sub: 'person-a' })).mockResolvedValue(jwt({ sub: 'person-b' }));
    const token = personToken(ask);
    await token(false);
    await expect(token(true)).rejects.toThrow('Somebody else is signed in now');
  });

  it('fails like a lost line, not like a refusal, when there is none to be had or it cannot be read', async () => {
    for (const answer of [null, '', 'not-a-token', jwt({ name: 'no subject' })]) {
      await expect(personToken(async () => answer)(false)).rejects.toBeInstanceOf(TypeError);
    }
  });

  it('reads a name in any script beside the subject', async () => {
    // As a JWT carries it: UTF-8 bytes in base64url, here with both of its own signs.
    const payload = 'eyJuYW1lIjoi4KSF4KSoPz8-Pn5-Iiwic3ViIjoicGVyc29uLWEifQ';
    await expect(personToken(async () => `h.${payload}.s`)(false)).resolves.toBe(`h.${payload}.s`);
  });
});
