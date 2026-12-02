'use strict';

const AppError = require('../../utils/AppError');
const { calculateSplit } = require('../../utils/splitCalculator');
const billsRepository = require('./bills.repository');

function ensureAccess(bill, userId) {
  const isCreator = bill.created_by === userId;
  const isParticipant = (bill.participants || []).some((p) => p.user_id === userId);
  if (!isCreator && !isParticipant) {
    throw new AppError('Anda tidak memiliki akses ke tagihan ini', 403);
  }
}

function ensureCreator(bill, userId) {
  if (bill.created_by !== userId) {
    throw new AppError('Hanya pembuat tagihan yang dapat melakukan aksi ini', 403);
  }
}

async function listBills({ userId, search, status, category, page, limit }) {
  return billsRepository.findAll({ userId, search, status, category, page, limit });
}

async function getBill(id, userId) {
  const bill = await billsRepository.findById(id);
  if (!bill) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureAccess(bill, userId);
  return bill;
}

async function createBill(createdBy, data) {
  return billsRepository.create({ createdBy, ...data });
}

async function updateBill(id, userId, data) {
  const existing = await billsRepository.findById(id);
  if (!existing) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureCreator(existing, userId);

  const effectiveBillDate = data.billDate || String(existing.bill_date).slice(0, 10);
  const effectiveDueDate =
    data.dueDate !== undefined
      ? data.dueDate
      : existing.due_date
        ? String(existing.due_date).slice(0, 10)
        : null;
  if (effectiveDueDate && effectiveDueDate < effectiveBillDate) {
    throw new AppError('dueDate tidak boleh lebih awal dari billDate', 400, [
      { field: 'dueDate', message: 'dueDate tidak boleh lebih awal dari billDate' },
    ]);
  }

  await billsRepository.update(id, userId, data);
  return billsRepository.findById(id);
}

async function deleteBill(id, userId) {
  const existing = await billsRepository.findById(id);
  if (!existing) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureCreator(existing, userId);

  const deleted = await billsRepository.remove(id, userId);
  if (!deleted) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
}

async function addParticipant(billId, userId, data) {
  const existing = await billsRepository.findById(billId);
  if (!existing) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureCreator(existing, userId);
  return billsRepository.addParticipant(billId, data);
}

async function updateParticipantAmount(billId, participantId, userId, amountDue) {
  const existing = await billsRepository.findById(billId);
  if (!existing) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureCreator(existing, userId);
  if (existing.split_method !== 'custom') {
    throw new AppError('Pengubahan amountDue manual hanya berlaku pada mode split custom', 422);
  }
  const updated = await billsRepository.updateParticipantAmount(billId, participantId, amountDue);
  if (!updated) {
    throw new AppError('Peserta tagihan tidak ditemukan', 404);
  }
  return updated;
}

async function addItem(billId, userId, data) {
  const existing = await billsRepository.findById(billId);
  if (!existing) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureCreator(existing, userId);

  if (existing.split_method === 'by_item' && !data.assigneeUserIds.length) {
    throw new AppError('Mode by_item mewajibkan minimal 1 penanggung pada assigneeUserIds', 422, [
      { field: 'assigneeUserIds', message: 'Minimal 1 peserta harus dipilih' },
    ]);
  }

  const participantIds = new Set((existing.participants || []).map((p) => p.user_id));
  const invalidAssignee = data.assigneeUserIds.find((uid) => !participantIds.has(uid));
  if (invalidAssignee !== undefined) {
    throw new AppError(`User ${invalidAssignee} bukan peserta pada tagihan ini`, 422, [
      { field: 'assigneeUserIds', message: 'Semua penanggung harus peserta tagihan' },
    ]);
  }

  return billsRepository.addItem(billId, data);
}

async function getSummary(billId, userId) {
  const bill = await billsRepository.findById(billId);
  if (!bill) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureAccess(bill, userId);

  if (!bill.participants.length) {
    throw new AppError('Tagihan belum memiliki peserta', 422);
  }

  const calculated = calculateSplit({
    splitMethod: bill.split_method,
    tax: bill.tax,
    serviceCharge: bill.service_charge,
    participants: bill.participants.map((p) => ({
      userId: p.user_id,
      name: p.name,
      amountDue: p.amount_due,
    })),
    items: bill.items.map((it) => ({
      id: it.id,
      price: it.price,
      quantity: it.quantity,
      assigneeUserIds: it.assignee_user_ids,
    })),
  });

  const dbUnallocated = await billsRepository.getUnallocated(billId);

  return {
    billId: bill.id,
    title: bill.title,
    splitMethod: bill.split_method,
    subtotal: bill.subtotal,
    taxPercent: bill.tax,
    serviceChargePercent: bill.service_charge,
    total: bill.total,
    unallocated: bill.split_method === 'custom' ? dbUnallocated : calculated.unallocated,
    status: bill.status,
    paidCount: bill.paid_count,
    paidPercent: bill.paid_percent,
    participants: bill.participants,
    calculatedBreakdown: calculated.perPerson,
  };
}

async function createPayment(billId, userId, { participantId, method, amount }) {
  const bill = await billsRepository.findById(billId);
  if (!bill) {
    throw new AppError('Tagihan tidak ditemukan', 404);
  }
  ensureAccess(bill, userId);

  const participant = await billsRepository.findParticipantById(participantId, billId);
  if (!participant) {
    throw new AppError('Peserta tagihan tidak ditemukan', 404);
  }
  if (bill.created_by !== userId && participant.user_id !== userId) {
    throw new AppError('Anda hanya dapat membayar untuk bagian Anda sendiri', 403);
  }
  if (participant.status === 'paid') {
    throw new AppError('Tagihan peserta ini sudah berstatus paid', 422);
  }

  return billsRepository.createPayment({ participantId, method, amount });
}

async function verifyPayment(billId, paymentId, userId, status) {
  const payment = await billsRepository.findPaymentWithBill(paymentId);
  if (!payment || payment.bill_id !== billId) {
    throw new AppError('Data pembayaran tidak ditemukan', 404);
  }
  if (payment.created_by !== userId) {
    throw new AppError('Hanya pembuat tagihan yang dapat memverifikasi pembayaran', 403);
  }
  return billsRepository.updatePaymentStatus(paymentId, status);
}

async function getReceivables(userId) {
  return billsRepository.getReceivables(userId);
}

module.exports = {
  listBills,
  getBill,
  createBill,
  updateBill,
  deleteBill,
  addParticipant,
  updateParticipantAmount,
  addItem,
  getSummary,
  createPayment,
  verifyPayment,
  getReceivables,
};
