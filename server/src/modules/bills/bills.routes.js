'use strict';

const { Router } = require('express');
const billsController = require('./bills.controller');
const verifyToken = require('../../middlewares/verifyToken');
const validate = require('../../middlewares/validate');
const {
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
} = require('./bills.validation');

const router = Router();

// Semua route tagihan wajib terautentikasi
router.use(verifyToken);

router.get('/receivables', billsController.receivables);
router.get('/', validate(listBillQuerySchema, 'query'), billsController.list);
router.post('/', validate(createBillSchema), billsController.create);
router.get('/:id', validate(idParamSchema, 'params'), billsController.getOne);
router.put(
  '/:id',
  validate(idParamSchema, 'params'),
  validate(updateBillSchema),
  billsController.update,
);
router.delete('/:id', validate(idParamSchema, 'params'), billsController.remove);

router.post(
  '/:id/participants',
  validate(idParamSchema, 'params'),
  validate(addParticipantSchema),
  billsController.addParticipant,
);
router.patch(
  '/:id/participants/:participantId',
  validate(participantParamSchema, 'params'),
  validate(updateParticipantAmountSchema),
  billsController.updateParticipantAmount,
);

router.post(
  '/:id/items',
  validate(idParamSchema, 'params'),
  validate(addItemSchema),
  billsController.addItem,
);
router.get('/:id/summary', validate(idParamSchema, 'params'), billsController.getSummary);

router.post(
  '/:id/payments',
  validate(idParamSchema, 'params'),
  validate(createPaymentSchema),
  billsController.createPayment,
);
router.patch(
  '/:id/payments/:paymentId',
  validate(paymentParamSchema, 'params'),
  validate(updatePaymentStatusSchema),
  billsController.verifyPayment,
);

module.exports = router;
