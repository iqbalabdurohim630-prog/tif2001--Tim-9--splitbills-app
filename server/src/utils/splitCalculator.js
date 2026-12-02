'use strict';

/**
 * Bagi bilangan bulat `total` ke `n` bagian secara adil (largest-remainder).
 * Sisa pembagian (total % n) diberikan 1 per orang ke indeks pertama.
 * Jumlah semua bagian SELALU sama dengan total.
 *
 * @param {number} total  bilangan bulat >= 0
 * @param {number} n      bilangan bulat > 0
 * @returns {number[]}
 */
function splitEvenly(total, n) {
  if (!Number.isInteger(total) || total < 0) {
    throw new Error('total harus bilangan bulat >= 0');
  }
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error('n harus bilangan bulat > 0');
  }
  const base = Math.floor(total / n);
  const remainder = total % n;
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0));
}

/**
 * Bagi `total` secara proporsional terhadap array `weights`.
 * Sisa pembulatan dialokasikan dengan largest-remainder.
 *
 * @param {number}   total
 * @param {number[]} weights
 * @returns {number[]}
 */
function splitProportionally(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) {
    return splitEvenly(total, weights.length);
  }
  const raw = weights.map((w) => (total * w) / sum);
  const result = raw.map(Math.floor);
  let left = total - result.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k += 1, left -= 1) {
    result[order[k].i] += 1;
  }
  return result;
}

/**
 * Koreksi selisih pembulatan tepat ke peserta dengan amountDue > 0 ber-userId terkecil,
 * selaras dengan fungsi SQL `public.recalculate_bill_participants`.
 *
 * @param {Array<{userId:number, amountDue:number}>} rows
 * @param {number} targetTotal
 */
function applyRoundingCorrection(rows, targetTotal) {
  const sum = rows.reduce((acc, r) => acc + r.amountDue, 0);
  const diff = targetTotal - sum;
  if (diff === 0 || !rows.length) {
    return;
  }
  const candidates = rows.filter((r) => r.amountDue > 0).sort((a, b) => a.userId - b.userId);
  const target = candidates[0] || [...rows].sort((a, b) => a.userId - b.userId)[0];
  target.amountDue = Math.max(target.amountDue + diff, 0);
}

/**
 * Menghitung pembagian tagihan sesuai skema Patungan Supabase:
 * - `tax` & `serviceCharge` berupa persen (0..100) dari subtotal item.
 * - `splitMethod`:
 *   - `'equal'`: total tagihan (subtotal + pajak + service) dibagi rata ke semua peserta.
 *   - `'by_item'`: tiap item dibagi rata ke pemakainya (`bill_splits`), lalu dikali
 *     faktor `(1 + (tax + serviceCharge) / 100)` dan dibulatkan.
 *   - `'custom'`: memakai `amountDue` tiap peserta dan menghitung `unallocated`
 *     (`grandTotal - sum(amountDue)`).
 * - Selisih pembulatan pada `'equal'` / `'by_item'` dikoreksi pada peserta ber-userId terkecil.
 *
 * @param {Object} bill
 * @param {'equal'|'by_item'|'custom'} [bill.splitMethod='by_item']
 * @param {number} [bill.tax=0]             persen 0..100
 * @param {number} [bill.serviceCharge=0]   persen 0..100
 * @param {Array<{userId:number, name?:string, amountDue?:number}>} bill.participants
 * @param {Array<{id?:number, price:number, quantity:number, assigneeUserIds?:number[]}>} [bill.items=[]]
 */
function calculateSplit(bill) {
  const {
    splitMethod = 'by_item',
    tax = 0,
    serviceCharge = 0,
    participants = [],
    items = [],
  } = bill;

  if (!['equal', 'by_item', 'custom'].includes(splitMethod)) {
    throw new Error(`splitMethod tidak valid: ${splitMethod}`);
  }
  if (tax < 0 || tax > 100) {
    throw new Error('tax harus berada di antara 0 dan 100');
  }
  if (serviceCharge < 0 || serviceCharge > 100) {
    throw new Error('serviceCharge harus berada di antara 0 dan 100');
  }
  if (!participants.length) {
    throw new Error('Minimal 1 peserta');
  }

  const orderedParticipants = [...participants].sort((a, b) => a.userId - b.userId);
  const participantSet = new Set(orderedParticipants.map((p) => p.userId));

  const subtotal = items.reduce(
    (sum, item) => sum + Number(item.price) * Number(item.quantity ?? 1),
    0,
  );
  const factor = 1 + (Number(tax) + Number(serviceCharge)) / 100;
  const grandTotal = Math.round(subtotal * factor);
  const taxTotal = Math.round((subtotal * Number(tax)) / 100);
  const serviceTotal = grandTotal - Math.round(subtotal) - taxTotal;

  let perPerson;

  if (splitMethod === 'custom') {
    perPerson = orderedParticipants.map((p) => ({
      userId: p.userId,
      name: p.name || null,
      itemSubtotal: 0,
      amountDue: Math.round(Number(p.amountDue || 0) * 100) / 100,
    }));
    const allocated = perPerson.reduce((acc, p) => acc + p.amountDue, 0);
    return {
      splitMethod,
      subtotal,
      taxPercent: Number(tax),
      serviceChargePercent: Number(serviceCharge),
      taxTotal,
      serviceTotal,
      grandTotal,
      unallocated: grandTotal - allocated,
      perPerson,
    };
  }

  if (splitMethod === 'equal') {
    const n = orderedParticipants.length;
    perPerson = orderedParticipants.map((p) => ({
      userId: p.userId,
      name: p.name || null,
      itemSubtotal: Math.round(subtotal / n),
      amountDue: Math.round(grandTotal / n),
    }));
    applyRoundingCorrection(perPerson, grandTotal);
  } else {
    // by_item: hitung bagian item per peserta, lalu kalikan factor (tax + service)
    const rawItemTotals = new Map(orderedParticipants.map((p) => [p.userId, 0]));

    items.forEach((item) => {
      const assignees = item.assigneeUserIds || [];
      if (!assignees.length) {
        return;
      }
      const lineTotal = Number(item.price) * Number(item.quantity ?? 1);
      const perAssignee = lineTotal / assignees.length;
      assignees.forEach((uid) => {
        if (!participantSet.has(uid)) {
          throw new Error(`Peserta ${uid} tidak terdaftar pada tagihan`);
        }
        rawItemTotals.set(uid, rawItemTotals.get(uid) + perAssignee);
      });
    });

    perPerson = orderedParticipants.map((p) => {
      const itemShare = rawItemTotals.get(p.userId) || 0;
      return {
        userId: p.userId,
        name: p.name || null,
        itemSubtotal: Math.round(itemShare),
        amountDue: Math.round(itemShare * factor),
      };
    });

    const hasAnySplit = items.some((it) => (it.assigneeUserIds || []).length > 0);
    if (hasAnySplit) {
      applyRoundingCorrection(perPerson, grandTotal);
    }
  }

  const allocated = perPerson.reduce((acc, p) => acc + p.amountDue, 0);
  return {
    splitMethod,
    subtotal,
    taxPercent: Number(tax),
    serviceChargePercent: Number(serviceCharge),
    taxTotal,
    serviceTotal,
    grandTotal,
    unallocated: grandTotal - allocated,
    perPerson,
  };
}

module.exports = {
  splitEvenly,
  splitProportionally,
  applyRoundingCorrection,
  calculateSplit,
};
