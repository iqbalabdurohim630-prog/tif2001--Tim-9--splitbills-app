'use strict';

/**
 * Integration test untuk endpoint autentikasi.
 * Database tidak digunakan – auth.repository.js di-mock penuh dengan ID integer.
 */

const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const app = require('../../src/app');

jest.mock('../../src/modules/auth/auth.repository', () => ({
  findByEmail: jest.fn(),
  create: jest.fn(),
  findById: jest.fn(),
}));

const authRepo = require('../../src/modules/auth/auth.repository');

const BASE = '/api/v1/auth';

describe('POST /auth/register', () => {
  beforeEach(() => jest.clearAllMocks());

  test('201 – registrasi berhasil dengan id integer dan tanpa password', async () => {
    authRepo.findByEmail.mockResolvedValue(null);
    authRepo.create.mockResolvedValue({
      id: 1,
      name: 'Andi',
      email: 'andi@test.com',
      role: 'user',
      avatar_url: null,
      created_at: new Date().toISOString(),
    });

    const res = await request(app).post(`${BASE}/register`).send({
      name: 'Andi',
      email: 'andi@test.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('token');
    expect(res.body.data.user.id).toBe(1);
    expect(res.body.data.user).not.toHaveProperty('password');
  });

  test('400 – validasi gagal (email tidak valid / field tak dikenal)', async () => {
    const res1 = await request(app).post(`${BASE}/register`).send({
      name: 'A',
      email: 'bukan-email',
      password: 'short',
    });
    expect(res1.status).toBe(400);

    const res2 = await request(app).post(`${BASE}/register`).send({
      name: 'Andi',
      email: 'andi@test.com',
      password: 'Password123!',
      role: 'admin',
    });
    expect(res2.status).toBe(400);
  });

  test('409 – email sudah terdaftar', async () => {
    authRepo.findByEmail.mockResolvedValue({ id: 1 });

    const res = await request(app).post(`${BASE}/register`).send({
      name: 'Andi',
      email: 'andi@test.com',
      password: 'Password123!',
    });
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });
});

describe('POST /auth/login', () => {
  beforeEach(() => jest.clearAllMocks());

  test('200 – login berhasil menerbitkan JWT dengan sub integer', async () => {
    const hashedPw = await bcrypt.hash('Password123!', 10);
    authRepo.findByEmail.mockResolvedValue({
      id: 42,
      name: 'Andi',
      email: 'andi@test.com',
      role: 'user',
      avatar_url: null,
      password: hashedPw,
      created_at: new Date().toISOString(),
    });

    const res = await request(app).post(`${BASE}/login`).send({
      email: 'andi@test.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).not.toHaveProperty('password');
    const decoded = jwt.verify(res.body.data.token, process.env.JWT_SECRET);
    expect(decoded.sub).toBe(42);
  });

  test('401 – pesan sama untuk email salah dan password salah', async () => {
    authRepo.findByEmail.mockResolvedValueOnce(null);
    const r1 = await request(app).post(`${BASE}/login`).send({
      email: 'nope@test.com',
      password: 'Password123!',
    });

    const hashedPw = await bcrypt.hash('Password123!', 10);
    authRepo.findByEmail.mockResolvedValueOnce({
      id: 1,
      name: 'Andi',
      email: 'andi@test.com',
      role: 'user',
      password: hashedPw,
    });
    const r2 = await request(app).post(`${BASE}/login`).send({
      email: 'andi@test.com',
      password: 'WrongPassword!',
    });

    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r1.body.message).toBe(r2.body.message);
  });

  test('400 – body kosong', async () => {
    const res = await request(app).post(`${BASE}/login`).send({});
    expect(res.status).toBe(400);
  });
});

describe('GET /auth/me', () => {
  beforeEach(() => jest.clearAllMocks());

  test('401 – tanpa token atau token tidak valid', async () => {
    const r1 = await request(app).get(`${BASE}/me`);
    const r2 = await request(app).get(`${BASE}/me`).set('Authorization', 'Bearer token-salah');
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
  });

  test('200 – token valid mengembalikan profil user', async () => {
    authRepo.findById.mockResolvedValue({
      id: 1,
      name: 'Andi',
      email: 'andi@test.com',
      role: 'user',
      avatar_url: null,
      created_at: new Date().toISOString(),
    });
    const token = jwt.sign({ sub: 1, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    const res = await request(app).get(`${BASE}/me`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(1);
    expect(res.body.data.user.email).toBe('andi@test.com');
  });
});
