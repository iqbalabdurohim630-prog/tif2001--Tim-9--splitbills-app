'use strict';

const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');
const env = require('../config/env');

/**
 * Middleware: verifikasi Bearer JWT, isi req.user = { id, role }.
 * ID user pada skema Patungan bertipe integer.
 */
module.exports = (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError('Token tidak ditemukan', 401));
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new AppError('Token tidak valid atau kedaluwarsa', 401));
    }
    req.user = { id: userId, role: payload.role || 'user' };
    return next();
  } catch {
    return next(new AppError('Token tidak valid atau kedaluwarsa', 401));
  }
};
