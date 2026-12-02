'use strict';

const { z } = require('zod');

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const positiveInt = (label) =>
  z.coerce
    .number({ invalid_type_error: `${label} harus berupa angka` })
    .int(`${label} harus bilangan bulat`)
    .positive(`${label} harus lebih dari 0`);

const idParamSchema = z.object({
  id: positiveInt('ID bill'),
});

const participantParamSchema = z.object({
  id: positiveInt('ID bill'),
  participantId: positiveInt('ID peserta'),
});

const paymentParamSchema = z.object({
  id: positiveInt('ID bill'),
  paymentId: positiveInt('ID pembayaran'),
});

const createBillSchema = z
  .object({
    title: z.string().trim().min(1, 'Judul wajib diisi').max(150, 'Judul maksimal 150 karakter'),
    billDate: z.string().regex(dateRegex, 'Format billDate: YYYY-MM-DD').optional(),
    dueDate: z.string().regex(dateRegex, 'Format dueDate: YYYY-MM-DD').nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    splitMethod: z.enum(['equal', 'by_item', 'custom']).default('by_item'),
    category: z.string().trim().max(80).nullable().optional(),
    tax: z.coerce.number().min(0, 'Pajak minimal 0%').max(100, 'Pajak maksimal 100%').default(0),
    serviceCharge: z.coerce
      .number()
      .min(0, 'Service charge minimal 0%')
      .max(100, 'Service charge maksimal 100%')
      .default(0),
    participantUserIds: z.array(positiveInt('ID peserta')).optional().default([]),
  })
  .strict()
  .refine((data) => !data.dueDate || !data.billDate || data.dueDate >= data.billDate, {
    message: 'dueDate tidak boleh lebih awal dari billDate',
    path: ['dueDate'],
  });

const updateBillSchema = z
  .object({
    title: z.string().trim().min(1, 'Judul wajib diisi').max(150).optional(),
    billDate: z.string().regex(dateRegex, 'Format billDate: YYYY-MM-DD').optional(),
    dueDate: z.string().regex(dateRegex, 'Format dueDate: YYYY-MM-DD').nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    splitMethod: z.enum(['equal', 'by_item', 'custom']).optional(),
    category: z.string().trim().max(80).nullable().optional(),
    tax: z.coerce.number().min(0).max(100).optional(),
    serviceCharge: z.coerce.number().min(0).max(100).optional(),
  })
  .strict()
  .refine((data) => !data.dueDate || !data.billDate || data.dueDate >= data.billDate, {
    message: 'dueDate tidak boleh lebih awal dari billDate',
    path: ['dueDate'],
  });

const listBillQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: z.enum(['selesai', 'menunggu']).optional(),
  category: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const addParticipantSchema = z
  .object({
    userId: positiveInt('userId'),
    amountDue: z.coerce.number().min(0, 'amountDue tidak boleh negatif').optional().default(0),
  })
  .strict();

const updateParticipantAmountSchema = z
  .object({
    amountDue: z.coerce.number().min(0, 'amountDue tidak boleh negatif'),
  })
  .strict();

const addItemSchema = z
  .object({
    itemName: z.string().trim().min(1, 'Nama item wajib diisi').max(150),
    price: z.coerce.number().min(0, 'Harga tidak boleh negatif'),
    quantity: z.coerce.number().int().positive('Jumlah minimal 1').default(1),
    category: z.string().trim().max(80).nullable().optional(),
    assigneeUserIds: z.array(positiveInt('ID peserta')).optional().default([]),
  })
  .strict();

const createPaymentSchema = z
  .object({
    participantId: positiveInt('participantId'),
    method: z.enum(['qris', 'virtual_account']),
    amount: z.coerce.number().positive('Nominal pembayaran harus lebih dari 0'),
  })
  .strict();

const updatePaymentStatusSchema = z
  .object({
    status: z.enum(['verified', 'failed']),
  })
  .strict();

module.exports = {
  idParamSchema,
  participantParamSchema,
  paymentParamSchema,
  createBillSchema,
  updateBillSchema,
  listBillQuerySchema,
  addParticipantSchema,
  updateParticipantAmountSchema,
  addItemSchema,
  createPaymentSchema,
  updatePaymentStatusSchema,
};
