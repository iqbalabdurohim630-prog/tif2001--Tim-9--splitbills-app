'use strict';

const { query, withTransaction } = require('../../config/db');

const toNum = (v) => (v === null || v === undefined ? 0 : Number(v));

function mapBillRow(row) {
  return {
    id: row.id ?? row.bill_id,
    title: row.title,
    created_by: row.created_by,
    bill_date: row.bill_date,
    due_date: row.due_date || null,
    notes: row.notes ?? null,
    split_method: row.split_method,
    category: row.category || null,
    tax: toNum(row.tax),
    service_charge: toNum(row.service_charge),
    created_at: row.created_at,
  };
}

async function findAll({ userId, search, status, category, page = 1, limit = 10 }) {
  const params = [userId];
  let where = `WHERE (b.created_by = $1 OR EXISTS (
    SELECT 1 FROM public.bill_participants bp
    WHERE bp.bill_id = b.id AND bp.user_id = $1
  ))`;

  if (search) {
    params.push(`%${search}%`);
    where += ` AND (b.title ILIKE $${params.length} OR COALESCE(b.category, '') ILIKE $${params.length} OR COALESCE(b.notes, '') ILIKE $${params.length})`;
  }
  if (status) {
    params.push(status);
    where += ` AND vs.status = $${params.length}`;
  }
  if (category) {
    params.push(category);
    where += ` AND b.category = $${params.length}`;
  }

  const offset = (page - 1) * limit;
  const countRes = await query(
    `SELECT COUNT(*)::int AS total
     FROM public.bills b
     JOIN public.v_bill_summary vs ON vs.bill_id = b.id
     ${where}`,
    params,
  );

  const rowsRes = await query(
    `SELECT b.id, b.title, b.created_by, b.bill_date, b.due_date, b.notes,
            b.split_method, b.category, b.tax, b.service_charge, b.created_at,
            vs.subtotal, vs.total, vs.participants, vs.paid_count, vs.paid_percent, vs.status
     FROM public.bills b
     JOIN public.v_bill_summary vs ON vs.bill_id = b.id
     ${where}
     ORDER BY b.created_at DESC, b.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset],
  );

  const totalRows = countRes.rows[0].total;
  const totalPages = Math.ceil(totalRows / limit) || 1;

  const rows = rowsRes.rows.map((r) => ({
    ...mapBillRow(r),
    subtotal: toNum(r.subtotal),
    total: toNum(r.total),
    participants_count: Number(r.participants || 0),
    paid_count: Number(r.paid_count || 0),
    paid_percent: r.paid_percent === null ? 0 : Number(r.paid_percent),
    status: r.status,
  }));

  return { rows, meta: { totalRows, totalPages, currentPage: page } };
}

async function findById(id) {
  const billRes = await query(
    `SELECT b.*, vs.subtotal, vs.total, vs.participants AS participants_count,
            vs.paid_count, vs.paid_percent, vs.status AS summary_status
     FROM public.bills b
     LEFT JOIN public.v_bill_summary vs ON vs.bill_id = b.id
     WHERE b.id = $1
     LIMIT 1`,
    [id],
  );
  if (!billRes.rows.length) {
    return null;
  }

  const b = billRes.rows[0];

  const [participantsRes, itemsRes, splitsRes, paymentsRes] = await Promise.all([
    query(
      `SELECT bp.id, bp.bill_id, bp.user_id, u.name, u.avatar_url,
              bp.amount_due, bp.status, bp.paid_at, bp.created_at
       FROM public.bill_participants bp
       JOIN public.users u ON u.id = bp.user_id
       WHERE bp.bill_id = $1
       ORDER BY bp.user_id ASC`,
      [id],
    ),
    query(
      `SELECT id, bill_id, item_name, price, quantity, category
       FROM public.bill_items
       WHERE bill_id = $1
       ORDER BY id ASC`,
      [id],
    ),
    query(
      `SELECT id, bill_id, item_id, user_id
       FROM public.bill_splits
       WHERE bill_id = $1
       ORDER BY id ASC`,
      [id],
    ),
    query(
      `SELECT pay.id, pay.participant_id, bp.user_id, pay.method, pay.amount,
              pay.reference_no, pay.status, pay.paid_at, pay.verified_at
       FROM public.payments pay
       JOIN public.bill_participants bp ON bp.id = pay.participant_id
       WHERE bp.bill_id = $1
       ORDER BY pay.paid_at DESC, pay.id DESC`,
      [id],
    ),
  ]);

  const splitMap = new Map();
  splitsRes.rows.forEach((s) => {
    if (!splitMap.has(s.item_id)) {
      splitMap.set(s.item_id, []);
    }
    splitMap.get(s.item_id).push(s.user_id);
  });

  return {
    ...mapBillRow(b),
    subtotal: toNum(b.subtotal),
    total: toNum(b.total),
    participants_count: Number(b.participants_count || 0),
    paid_count: Number(b.paid_count || 0),
    paid_percent: b.paid_percent === null ? 0 : Number(b.paid_percent),
    status: b.summary_status || 'menunggu',
    participants: participantsRes.rows.map((p) => ({
      id: p.id,
      bill_id: p.bill_id,
      user_id: p.user_id,
      name: p.name,
      avatar_url: p.avatar_url || null,
      amount_due: toNum(p.amount_due),
      status: p.status,
      paid_at: p.paid_at || null,
      created_at: p.created_at,
    })),
    items: itemsRes.rows.map((it) => ({
      id: it.id,
      bill_id: it.bill_id,
      item_name: it.item_name,
      price: toNum(it.price),
      quantity: it.quantity,
      category: it.category || null,
      assignee_user_ids: splitMap.get(it.id) || [],
    })),
    payments: paymentsRes.rows.map((pay) => ({
      id: pay.id,
      participant_id: pay.participant_id,
      user_id: pay.user_id,
      method: pay.method,
      amount: toNum(pay.amount),
      reference_no: pay.reference_no,
      status: pay.status,
      paid_at: pay.paid_at,
      verified_at: pay.verified_at || null,
    })),
  };
}

async function create({
  createdBy,
  title,
  billDate,
  dueDate,
  notes,
  splitMethod,
  category,
  tax,
  serviceCharge,
  participantUserIds = [],
}) {
  return withTransaction(async (client) => {
    const billRes = await client.query(
      `INSERT INTO public.bills
         (title, created_by, bill_date, due_date, notes, split_method, category, tax, service_charge)
       VALUES ($1, $2, COALESCE($3::date, current_date), $4::date, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        title,
        createdBy,
        billDate || null,
        dueDate || null,
        notes || null,
        splitMethod,
        category || null,
        tax,
        serviceCharge,
      ],
    );
    const bill = billRes.rows[0];

    // Sesuai asumsi skema Patungan: created_by juga terdaftar sebagai peserta
    const uniqueUsers = Array.from(new Set([createdBy, ...participantUserIds]));
    for (const uid of uniqueUsers) {
      await client.query(
        `INSERT INTO public.bill_participants (bill_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (bill_id, user_id) DO NOTHING`,
        [bill.id, uid],
      );
    }

    return mapBillRow(bill);
  });
}

async function update(id, createdBy, fields) {
  const colMap = {
    title: 'title',
    billDate: 'bill_date',
    dueDate: 'due_date',
    notes: 'notes',
    splitMethod: 'split_method',
    category: 'category',
    tax: 'tax',
    serviceCharge: 'service_charge',
  };

  const keys = Object.keys(fields).filter((k) => colMap[k]);
  if (!keys.length) {
    return findById(id);
  }

  return withTransaction(async (client) => {
    const setClauses = keys.map((k, idx) => `${colMap[k]} = $${idx + 1}`).join(', ');
    const values = keys.map((k) => fields[k]);
    values.push(id, createdBy);

    const { rows } = await client.query(
      `UPDATE public.bills
       SET ${setClauses}
       WHERE id = $${values.length - 1} AND created_by = $${values.length}
       RETURNING *`,
      values,
    );
    if (!rows.length) {
      return null;
    }

    const needsRecalc = keys.some((k) => ['splitMethod', 'tax', 'serviceCharge'].includes(k));
    if (needsRecalc) {
      await client.query('SELECT public.recalculate_bill_participants($1)', [id]);
    }

    return mapBillRow(rows[0]);
  });
}

async function remove(id, createdBy) {
  const { rowCount } = await query('DELETE FROM public.bills WHERE id = $1 AND created_by = $2', [
    id,
    createdBy,
  ]);
  return rowCount > 0;
}

async function addParticipant(billId, { userId, amountDue = 0 }) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO public.bill_participants (bill_id, user_id, amount_due)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [billId, userId, amountDue],
    );
    await client.query('SELECT public.recalculate_bill_participants($1)', [billId]);

    const updated = await client.query(
      `SELECT bp.*, u.name, u.avatar_url
       FROM public.bill_participants bp
       JOIN public.users u ON u.id = bp.user_id
       WHERE bp.id = $1`,
      [rows[0].id],
    );
    const p = updated.rows[0];
    return {
      id: p.id,
      bill_id: p.bill_id,
      user_id: p.user_id,
      name: p.name,
      avatar_url: p.avatar_url || null,
      amount_due: toNum(p.amount_due),
      status: p.status,
      paid_at: p.paid_at || null,
      created_at: p.created_at,
    };
  });
}

async function updateParticipantAmount(billId, participantId, amountDue) {
  const { rows } = await query(
    `UPDATE public.bill_participants
     SET amount_due = $1
     WHERE id = $2 AND bill_id = $3
     RETURNING *`,
    [amountDue, participantId, billId],
  );
  if (!rows.length) {
    return null;
  }
  const p = rows[0];
  return {
    id: p.id,
    bill_id: p.bill_id,
    user_id: p.user_id,
    amount_due: toNum(p.amount_due),
    status: p.status,
    paid_at: p.paid_at || null,
    created_at: p.created_at,
  };
}

async function addItem(billId, { itemName, price, quantity, category, assigneeUserIds = [] }) {
  return withTransaction(async (client) => {
    const itemRes = await client.query(
      `INSERT INTO public.bill_items (bill_id, item_name, price, quantity, category)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [billId, itemName, price, quantity, category || null],
    );
    const item = itemRes.rows[0];

    const uniqueAssignees = Array.from(new Set(assigneeUserIds));
    for (const uid of uniqueAssignees) {
      await client.query(
        `INSERT INTO public.bill_splits (bill_id, item_id, user_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (item_id, user_id) DO NOTHING`,
        [billId, item.id, uid],
      );
    }

    await client.query('SELECT public.recalculate_bill_participants($1)', [billId]);

    return {
      id: item.id,
      bill_id: item.bill_id,
      item_name: item.item_name,
      price: toNum(item.price),
      quantity: item.quantity,
      category: item.category || null,
      assignee_user_ids: uniqueAssignees,
    };
  });
}

async function getUnallocated(billId) {
  const { rows } = await query('SELECT public.bill_unallocated($1) AS unallocated', [billId]);
  return rows.length ? toNum(rows[0].unallocated) : 0;
}

async function findParticipantById(participantId, billId) {
  const { rows } = await query(
    'SELECT * FROM public.bill_participants WHERE id = $1 AND bill_id = $2 LIMIT 1',
    [participantId, billId],
  );
  return rows[0] || null;
}

async function createPayment({ participantId, method, amount }) {
  const { rows } = await query(
    `INSERT INTO public.payments (participant_id, method, amount)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [participantId, method, amount],
  );
  const pay = rows[0];
  return {
    id: pay.id,
    participant_id: pay.participant_id,
    method: pay.method,
    amount: toNum(pay.amount),
    reference_no: pay.reference_no,
    status: pay.status,
    paid_at: pay.paid_at,
    verified_at: pay.verified_at || null,
  };
}

async function findPaymentWithBill(paymentId) {
  const { rows } = await query(
    `SELECT pay.*, bp.bill_id, b.created_by
     FROM public.payments pay
     JOIN public.bill_participants bp ON bp.id = pay.participant_id
     JOIN public.bills b ON b.id = bp.bill_id
     WHERE pay.id = $1
     LIMIT 1`,
    [paymentId],
  );
  return rows[0] || null;
}

async function updatePaymentStatus(paymentId, status) {
  const { rows } = await query(
    `UPDATE public.payments
     SET status = $1
     WHERE id = $2
     RETURNING *`,
    [status, paymentId],
  );
  if (!rows.length) {
    return null;
  }
  const pay = rows[0];
  return {
    id: pay.id,
    participant_id: pay.participant_id,
    method: pay.method,
    amount: toNum(pay.amount),
    reference_no: pay.reference_no,
    status: pay.status,
    paid_at: pay.paid_at,
    verified_at: pay.verified_at || null,
  };
}

async function getReceivables(userId) {
  const { rows } = await query(
    `SELECT user_id, total_receivable, from_people
     FROM public.v_user_receivable
     WHERE user_id = $1
     LIMIT 1`,
    [userId],
  );
  if (!rows.length) {
    return { user_id: userId, total_receivable: 0, from_people: 0 };
  }
  return {
    user_id: rows[0].user_id,
    total_receivable: toNum(rows[0].total_receivable),
    from_people: Number(rows[0].from_people || 0),
  };
}

module.exports = {
  findAll,
  findById,
  create,
  update,
  remove,
  addParticipant,
  updateParticipantAmount,
  addItem,
  getUnallocated,
  findParticipantById,
  createPayment,
  findPaymentWithBill,
  updatePaymentStatus,
  getReceivables,
};
