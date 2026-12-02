'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const dashboardService = require('./dashboard.service');

const getStats = asyncHandler(async (req, res) => {
  const stats = await dashboardService.getStats(req.user.id);
  res.json({
    success: true,
    message: 'Dashboard stats fetched successfully',
    data: stats,
  });
});

module.exports = { getStats };
