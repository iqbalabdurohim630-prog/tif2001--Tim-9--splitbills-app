'use strict';

const AppError = require('../../utils/AppError');
const dashboardRepository = require('./dashboard.repository');

/**
 * @param {number} userId
 */
async function getStats(userId) {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError('User tidak valid', 401);
  }
  return dashboardRepository.getStatsByUserId(userId);
}

module.exports = { getStats };
