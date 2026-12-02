'use strict';

/**
 * Integration test untuk modul bills sesuai skema Patungan Supabase.
 * bills.repository.js di-mock agar berjalan tanpa DB aktif.
 */

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../../src/app');

jest.mock('../../src/modules/bills/bills.repository', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  addParticipant: jest.fn(),
  updateParticipantAmount: jest.fn(),
  addItem: jest.fn(),
  getUnallocated: jest.fn(),
  findParticipantById: jest.fn(),
  createPayment: jest.fn(),
  findPaymentWithBill: jest.fn(),
  updatePaymentStatus: jest.fn(),
  getReceivables: jest.fn(),
}));

const billsRepo = require('../../src/modules/bills/bills.repository');

const BASE = '/api/v1/bills';
const makeToken = (id = 1) =>
  jwt.sign({ sub: id, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

describe('Bills endpoints (Patungan schema)', () => {
  beforeEach(() => jest.clearAllMocks());

  test('GET /bills – 200 daftar tagihan dengan paginasi', async () => {
    billsRepo.findAll.mockResolvedValue({
      rows: [{ id: 10, title: 'Kopi Kenangan', created_by: 1, status: 'menunggu', total: 88000 }],
      meta: { totalRows: 1, totalPages: 1, currentPage: 1 },
    });

    const res = await request(app)
      .get(`${BASE}?search=Kopi&status=menunggu&page=1&limit=10`)
      .set('Authorization', `Bearer ${makeToken(1)}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(billsRepo.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 1, search: 'Kopi', status: 'menunggu' }),
    );
  });

  test('POST /bills – 201 membuat tagihan dengan created_by', async () => {
    billsRepo.create.mockResolvedValue({
      id: 11,
      title: 'Makan Siang',
      created_by: 1,
      split_method: 'by_item',
      tax: 10,
      service_charge: 5,
    });

    const res = await request(app)
      .post(BASE)
      .set('Authorization', `Bearer ${makeToken(1)}`)
      .send({
        title: 'Makan Siang',
        billDate: '2026-12-01',
        dueDate: '2026-12-05',
        splitMethod: 'by_item',
        category: 'makanan',
        tax: 10,
        serviceCharge: 5,
        participantUserIds: [2, 3],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.created_by).toBe(1);
    expect(billsRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ createdBy: 1, participantUserIds: [2, 3] }),
    );
  });

  test('POST /bills – 400 jika dueDate < billDate', async () => {
    const res = await request(app)
      .post(BASE)
      .set('Authorization', `Bearer ${makeToken(1)}`)
      .send({
        title: 'Makan Siang',
        billDate: '2026-12-10',
        dueDate: '2026-12-01',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('GET /bills/:id – 400 jika id bukan integer positif', async () => {
    const res = await request(app)
      .get(`${BASE}/bukan-angka`)
      .set('Authorization', `Bearer ${makeToken(1)}`);
    expect(res.status).toBe(400);
  });

  test('GET /bills/:id – 403 jika user bukan pembuat dan bukan peserta', async () => {
    billsRepo.findById.mockResolvedValue({
      id: 10,
      created_by: 99,
      participants: [{ user_id: 2 }],
      items: [],
      payments: [],
    });

    const res = await request(app)
      .get(`${BASE}/10`)
      .set('Authorization', `Bearer ${makeToken(1)}`);
    expect(res.status).toBe(403);
  });

  test('POST /bills/:id/items – 422 pada mode by_item tanpa assigneeUserIds', async () => {
    billsRepo.findById.mockResolvedValue({
      id: 10,
      created_by: 1,
      split_method: 'by_item',
      participants: [{ user_id: 1 }],
    });

    const res = await request(app)
      .post(`${BASE}/10/items`)
      .set('Authorization', `Bearer ${makeToken(1)}`)
      .send({
        itemName: 'Latte',
        price: 30000,
        quantity: 1,
        assigneeUserIds: [],
      });

    expect(res.status).toBe(422);
  });

  test('GET /bills/:id/summary – 200 menghitung ringkasan sesuai skema Patungan', async () => {
    billsRepo.findById.mockResolvedValue({
      id: 10,
      title: 'Ngopi',
      created_by: 1,
      split_method: 'by_item',
      tax: 10,
      service_charge: 0,
      subtotal: 80000,
      total: 88000,
      status: 'menunggu',
      paid_count: 0,
      paid_percent: 0,
      participants: [
        { id: 1, user_id: 1, name: 'Andi', amount_due: 44000, status: 'unpaid' },
        { id: 2, user_id: 2, name: 'Budi', amount_due: 44000, status: 'unpaid' },
      ],
      items: [{ id: 100, item_name: 'Kopi', price: 40000, quantity: 2, assignee_user_ids: [1, 2] }],
    });
    billsRepo.getUnallocated.mockResolvedValue(0);

    const res = await request(app)
      .get(`${BASE}/10/summary`)
      .set('Authorization', `Bearer ${makeToken(1)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(88000);
    expect(res.body.data.calculatedBreakdown.map((p) => p.amountDue)).toEqual([44000, 44000]);
  });

  test('POST /bills/:id/payments – 201 kirim pembayaran oleh peserta', async () => {
    billsRepo.findById.mockResolvedValue({
      id: 10,
      created_by: 1,
      participants: [{ id: 50, user_id: 2, status: 'unpaid' }],
    });
    billsRepo.findParticipantById.mockResolvedValue({
      id: 50,
      bill_id: 10,
      user_id: 2,
      status: 'unpaid',
    });
    billsRepo.createPayment.mockResolvedValue({
      id: 7,
      participant_id: 50,
      method: 'qris',
      amount: 44000,
      reference_no: 'REF-20261202-001',
      status: 'pending',
    });

    const res = await request(app)
      .post(`${BASE}/10/payments`)
      .set('Authorization', `Bearer ${makeToken(2)}`)
      .send({ participantId: 50, method: 'qris', amount: 44000 });

    expect(res.status).toBe(201);
    expect(res.body.data.reference_no).toBe('REF-20261202-001');
  });

  test('GET /bills/receivables – 200 ringkasan piutang user', async () => {
    billsRepo.getReceivables.mockResolvedValue({
      user_id: 1,
      total_receivable: 44000,
      from_people: 1,
    });

    const res = await request(app)
      .get(`${BASE}/receivables`)
      .set('Authorization', `Bearer ${makeToken(1)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.total_receivable).toBe(44000);
  });
});
