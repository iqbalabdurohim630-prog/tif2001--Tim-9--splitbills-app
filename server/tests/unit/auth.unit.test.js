'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const verifyToken = require('../../src/middlewares/verifyToken');

describe('bcryptjs – password hashing', () => {
  const password = 'Password123!';
  let hash;

  beforeAll(async () => {
    hash = await bcrypt.hash(password, 10);
  });

  test('hash berbeda dari plaintext dan diawali $2', () => {
    expect(hash).not.toBe(password);
    expect(hash).toMatch(/^\$2/);
  });

  test('compare benar dan salah', async () => {
    expect(await bcrypt.compare(password, hash)).toBe(true);
    expect(await bcrypt.compare('wrong-password', hash)).toBe(false);
  });
});

describe('jsonwebtoken – token JWT (integer sub)', () => {
  const secret = process.env.JWT_SECRET;
  const payload = { sub: 12, role: 'user' };

  test('sign dan verify berhasil', () => {
    const token = jwt.sign(payload, secret, { expiresIn: '24h' });
    const decoded = jwt.verify(token, secret);
    expect(decoded.sub).toBe(12);
    expect(decoded.role).toBe('user');
  });

  test('token kedaluwarsa atau secret salah melempar error', () => {
    const expired = jwt.sign(payload, secret, { expiresIn: -10 });
    expect(() => jwt.verify(expired, secret)).toThrow(jwt.TokenExpiredError);

    const token = jwt.sign(payload, secret, { expiresIn: '1h' });
    expect(() => jwt.verify(token, 'wrong-secret')).toThrow(jwt.JsonWebTokenError);
  });
});

describe('verifyToken middleware', () => {
  const run = (authorization) => {
    const req = { headers: authorization ? { authorization } : {} };
    const next = jest.fn();
    verifyToken(req, {}, next);
    return { req, next };
  };

  test('tanpa header / format salah / token invalid -> 401', () => {
    expect(run().next.mock.calls[0][0].statusCode).toBe(401);
    expect(run('Basic abc').next.mock.calls[0][0].statusCode).toBe(401);
    expect(run('Bearer invalid.jwt.token').next.mock.calls[0][0].statusCode).toBe(401);
  });

  test('sub bukan integer positif -> 401', () => {
    const token = jwt.sign({ sub: 'not-an-int', role: 'user' }, process.env.JWT_SECRET);
    const { next } = run(`Bearer ${token}`);
    expect(next.mock.calls[0][0].statusCode).toBe(401);
  });

  test('token valid -> req.user berisi id integer dan next() tanpa error', () => {
    const token = jwt.sign({ sub: 7, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const { req, next } = run(`Bearer ${token}`);
    expect(req.user).toEqual({ id: 7, role: 'user' });
    expect(next.mock.calls[0][0]).toBeUndefined();
  });
});
