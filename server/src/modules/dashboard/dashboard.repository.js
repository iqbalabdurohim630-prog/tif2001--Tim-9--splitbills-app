'use strict';

const { query } = require('../../config/db');

const toNum = (v) => (v === null || v === undefined ? 0 : Number(v));

/**
 * Mengambil ringkasan statistik tagihan milik user (created_by = $1):
 * totalBills, totalSpending = SUM(price * quantity), dan 5 tagihan terbaru.
 *
 * @param {number} userId
 */
async function getStatsByUserId(userId) {
  const [aggRes, recentRes] = await Promise.all([
    query(
      `SELECT COUNT(DISTINCT b.id)::int AS total_bills,
              COALESCE(SUM(bi.price * bi.quantity), 0) AS total_spending
       FROM public.bills b
       LEFT JOIN public.bill_items bi ON bi.bill_id = b.id
       WHERE b.created_by = $1`,
      [userId],
    ),
    query(
      `SELECT id, title, created_at
       FROM public.bills
       WHERE created_by = $1
       ORDER BY created_at DESC, id DESC
       LIMIT $2`,
      [userId, 5],
    ),
  ]);

  const row = aggRes.rows[0] || { total_bills: 0, total_spending: 0 };

  return {
    totalBills: Number(row.total_bills || 0),
    totalSpending: toNum(row.total_spending),
    recent: recentRes.rows.map((r) => ({
      id: r.id,
      title: r.title,
      created_at: r.created_at,
    })),
  };
}

module.exports = { getStatsByUserId };
