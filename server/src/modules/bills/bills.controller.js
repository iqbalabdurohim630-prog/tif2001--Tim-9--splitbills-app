'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const billsService = require('./bills.service');

const list = asyncHandler(async (req, res) => {
  const { search, status, category, page, limit } = req.query;
  const result = await billsService.listBills({
    userId: req.user.id,
    search,
    status,
    category,
    page,
    limit,
  });
  res.json({
    success: true,
    message: 'Bills fetched successfully',
    data: result.rows,
    meta: result.meta,
  });
});

const getOne = asyncHandler(async (req, res) => {
  const bill = await billsService.getBill(req.params.id, req.user.id);
  res.json({ success: true, message: 'Bill fetched successfully', data: bill });
});

const create = asyncHandler(async (req, res) => {
  const bill = await billsService.createBill(req.user.id, req.body);
  res.status(201).json({ success: true, message: 'Bill created successfully', data: bill });
});

const update = asyncHandler(async (req, res) => {
  const bill = await billsService.updateBill(req.params.id, req.user.id, req.body);
  res.json({ success: true, message: 'Bill updated successfully', data: bill });
});

const remove = asyncHandler(async (req, res) => {
  await billsService.deleteBill(req.params.id, req.user.id);
  res.json({ success: true, message: 'Bill deleted successfully', data: null });
});

const addParticipant = asyncHandler(async (req, res) => {
  const participant = await billsService.addParticipant(req.params.id, req.user.id, req.body);
  res.status(201).json({
    success: true,
    message: 'Participant added successfully',
    data: participant,
  });
});

const updateParticipantAmount = asyncHandler(async (req, res) => {
  const participant = await billsService.updateParticipantAmount(
    req.params.id,
    req.params.participantId,
    req.user.id,
    req.body.amountDue,
  );
  res.json({
    success: true,
    message: 'Participant amount updated successfully',
    data: participant,
  });
});

const addItem = asyncHandler(async (req, res) => {
  const item = await billsService.addItem(req.params.id, req.user.id, req.body);
  res.status(201).json({ success: true, message: 'Item added successfully', data: item });
});

const getSummary = asyncHandler(async (req, res) => {
  const summary = await billsService.getSummary(req.params.id, req.user.id);
  res.json({ success: true, message: 'Bill summary fetched successfully', data: summary });
});

const createPayment = asyncHandler(async (req, res) => {
  const payment = await billsService.createPayment(req.params.id, req.user.id, req.body);
  res.status(201).json({
    success: true,
    message: 'Payment submitted successfully',
    data: payment,
  });
});

const verifyPayment = asyncHandler(async (req, res) => {
  const payment = await billsService.verifyPayment(
    req.params.id,
    req.params.paymentId,
    req.user.id,
    req.body.status,
  );
  res.json({
    success: true,
    message: 'Payment status updated successfully',
    data: payment,
  });
});

const receivables = asyncHandler(async (req, res) => {
  const data = await billsService.getReceivables(req.user.id);
  res.json({
    success: true,
    message: 'Receivable summary fetched successfully',
    data,
  });
});

module.exports = {
  list,
  getOne,
  create,
  update,
  remove,
  addParticipant,
  updateParticipantAmount,
  addItem,
  getSummary,
  createPayment,
  verifyPayment,
  receivables,
};
