'use strict';

const {
  splitEvenly,
  splitProportionally,
  applyRoundingCorrection,
  calculateSplit,
} = require('../../src/utils/splitCalculator');

describe('splitEvenly', () => {
  test('membagi 8000 ke 3 orang -> [2667, 2667, 2666]', () => {
    expect(splitEvenly(8000, 3)).toEqual([2667, 2667, 2666]);
  });

  test('membagi 0 ke 2 orang -> [0, 0]', () => {
    expect(splitEvenly(0, 2)).toEqual([0, 0]);
  });

  test('jumlah selalu sama dengan total (invarian)', () => {
    const parts = splitEvenly(99999, 7);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(99999);
  });

  test('error jika total bukan bilangan bulat atau n <= 0', () => {
    expect(() => splitEvenly(10.5, 3)).toThrow();
    expect(() => splitEvenly(10, 0)).toThrow();
  });
});

describe('splitProportionally', () => {
  test('proporsi 2:1:1 menghasilkan jumlah tepat 100', () => {
    const result = splitProportionally(100, [2, 1, 1]);
    expect(result).toEqual([50, 25, 25]);
  });

  test('semua bobot 0 -> dibagi rata', () => {
    expect(splitProportionally(90, [0, 0, 0])).toEqual([30, 30, 30]);
  });
});

describe('applyRoundingCorrection', () => {
  test('menambahkan selisih ke peserta ber-userId terkecil dengan amountDue > 0', () => {
    const rows = [
      { userId: 3, amountDue: 1000 },
      { userId: 1, amountDue: 0 },
      { userId: 2, amountDue: 1000 },
    ];
    applyRoundingCorrection(rows, 2001);
    expect(rows.find((r) => r.userId === 2).amountDue).toBe(1001);
    expect(rows.find((r) => r.userId === 1).amountDue).toBe(0);
  });
});

describe('calculateSplit – skema Patungan', () => {
  test('mode by_item: pajak + service_charge proporsional per item dan total pas', () => {
    const result = calculateSplit({
      splitMethod: 'by_item',
      tax: 10,
      serviceCharge: 5,
      participants: [
        { userId: 1, name: 'Andi' },
        { userId: 2, name: 'Budi' },
        { userId: 3, name: 'Cici' },
      ],
      items: [
        { id: 1, price: 40000, quantity: 1, assigneeUserIds: [1] },
        { id: 2, price: 25000, quantity: 1, assigneeUserIds: [2] },
        { id: 3, price: 15000, quantity: 1, assigneeUserIds: [3] },
      ],
    });

    expect(result.subtotal).toBe(80000);
    expect(result.grandTotal).toBe(92000);
    expect(result.unallocated).toBe(0);
    expect(result.perPerson.map((p) => p.amountDue)).toEqual([46000, 28750, 17250]);
  });

  test('mode by_item dengan item patungan + pembulatan -> invarian jumlah = grandTotal', () => {
    const result = calculateSplit({
      splitMethod: 'by_item',
      tax: 10,
      serviceCharge: 0,
      participants: [
        { userId: 10, name: 'A' },
        { userId: 20, name: 'B' },
        { userId: 30, name: 'C' },
      ],
      items: [{ id: 1, price: 10000, quantity: 1, assigneeUserIds: [10, 20, 30] }],
    });

    expect(result.grandTotal).toBe(11000);
    const totalAllocated = result.perPerson.reduce((a, p) => a + p.amountDue, 0);
    expect(totalAllocated).toBe(result.grandTotal);
  });

  test('mode equal -> membagi rata grandTotal dan koreksi pembulatan ke userId terkecil', () => {
    const result = calculateSplit({
      splitMethod: 'equal',
      tax: 10,
      serviceCharge: 0,
      participants: [
        { userId: 5, name: 'Budi' },
        { userId: 2, name: 'Andi' },
        { userId: 9, name: 'Cici' },
      ],
      items: [{ id: 1, price: 10000, quantity: 1 }],
    });

    expect(result.grandTotal).toBe(11000);
    expect(result.unallocated).toBe(0);
    expect(result.perPerson.reduce((a, p) => a + p.amountDue, 0)).toBe(11000);
    // userId 2 adalah yang terkecil -> menanggung selisih pembulatan (-1 dari 3*3667=11001)
    expect(result.perPerson[0]).toMatchObject({ userId: 2, amountDue: 3666 });
  });

  test('mode custom -> menghitung selisih unallocated', () => {
    const result = calculateSplit({
      splitMethod: 'custom',
      tax: 10,
      serviceCharge: 0,
      participants: [
        { userId: 1, name: 'Andi', amountDue: 6000 },
        { userId: 2, name: 'Budi', amountDue: 4000 },
      ],
      items: [{ id: 1, price: 10000, quantity: 1 }],
    });

    expect(result.grandTotal).toBe(11000);
    expect(result.unallocated).toBe(1000);
  });

  test('error jika peserta kosong atau tax di luar 0..100', () => {
    expect(() =>
      calculateSplit({
        splitMethod: 'equal',
        tax: 10,
        participants: [],
        items: [],
      }),
    ).toThrow('Minimal 1 peserta');

    expect(() =>
      calculateSplit({
        splitMethod: 'equal',
        tax: 120,
        participants: [{ userId: 1 }],
        items: [],
      }),
    ).toThrow();
  });
});
