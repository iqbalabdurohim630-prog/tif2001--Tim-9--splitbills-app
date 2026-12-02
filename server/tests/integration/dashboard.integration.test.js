'use strict';

/**
 * Integration test untuk modul dashboard (/api/v1/dashboard/stats).
 * dashboard.repository.js di-mock agar berjalan tanpa DB aktif.
 */

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../../src/app');

jest.mock('../../src/modules/dashboard/dashboard.repository', () => ({
  getStatsByUserId: jest.fn(),
}));

const dashboardRepo = require('../../src/modules/dashboard/dashboard.repository');

const ENDPOINT = '/api/v1/dashboard/stats';
const makeToken = (id = 1) =>
  jwt.sign({ sub: id, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

describe('GET /api/v1/dashboard/stats', () => {
  beforeEach(() => jest.clearAllMocks());

  test('401 – tanpa token', async () => {
    const res = await request(app).get(ENDPOINT);
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(dashboardRepo.getStatsByUserId).not.toHaveBeenCalled();
  });

  test('401 – token tidak valid', async () => {
    const res = await request(app).get(ENDPOINT).set('Authorization', 'Bearer token-tidak-valid');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('400 – menolak query parameter yang tidak dikenal', async () => {
    const res = await request(app)
      .get(`${ENDPOINT}?unknown=123`)
      .set('Authorization', `Bearer ${makeToken(1)}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(dashboardRepo.getStatsByUserId).not.toHaveBeenCalled();
  });

  test('200 – mengembalikan totalBills, totalSpending, dan 5 recent milik user login', async () => {
    const mockStats = {
      totalBills: 2,
      totalSpending: 155000,
      recent: [
        { id: 12, title: 'Kopi Sore', created_at: '2026-12-02T10:00:00.000Z' },
        { id: 11, title: 'Makan Siang', created_at: '2026-12-01T12:00:00.000Z' },
      ],
    };
    dashboardRepo.getStatsByUserId.mockResolvedValue(mockStats);

    const res = await request(app)
      .get(ENDPOINT)
      .set('Authorization', `Bearer ${makeToken(7)}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: 'Dashboard stats fetched successfully',
      data: mockStats,
    });
    expect(dashboardRepo.getStatsByUserId).toHaveBeenCalledWith(7);
  });

  test('200 – user tanpa tagihan mengembalikan nilai 0 dan array kosong', async () => {
    dashboardRepo.getStatsByUserId.mockResolvedValue({
      totalBills: 0,
      totalSpending: 0,
      recent: [],
    });

    const res = await request(app)
      .get(ENDPOINT)
      .set('Authorization', `Bearer ${makeToken(9)}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      totalBills: 0,
      totalSpending: 0,
      recent: [],
    });
    expect(dashboardRepo.getStatsByUserId).toHaveBeenCalledWith(9);
  });

  test('500 – error repository diteruskan ke errorHandler tanpa bocor detail', async () => {
    dashboardRepo.getStatsByUserId.mockRejectedValue(new Error('DB connection failed'));

    const res = await request(app)
      .get(ENDPOINT)
      .set('Authorization', `Bearer ${makeToken(1)}`);

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Terjadi kesalahan pada server');
  });
});
