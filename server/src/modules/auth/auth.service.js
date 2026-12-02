'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const AppError = require('../../utils/AppError');
const env = require('../../config/env');
const authRepository = require('./auth.repository');

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || 'user',
    avatar_url: user.avatar_url || null,
    created_at: user.created_at,
  };
}

/**
 * @param {{ name:string, email:string, password:string, avatarUrl?:string }} data
 */
async function register({ name, email, password, avatarUrl }) {
  const existing = await authRepository.findByEmail(email);
  if (existing) {
    throw new AppError('Email sudah terdaftar', 409, [
      { field: 'email', message: 'Email sudah terdaftar' },
    ]);
  }
  const hashedPassword = await bcrypt.hash(password, 10);
  try {
    const user = await authRepository.create({ name, email, hashedPassword, avatarUrl });
    const safeUser = sanitizeUser(user);
    const token = jwt.sign({ sub: safeUser.id, role: safeUser.role }, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN,
    });
    return { user: safeUser, token };
  } catch (err) {
    if (err.code === '23505') {
      throw new AppError('Email sudah terdaftar', 409, [
        { field: 'email', message: 'Email sudah terdaftar' },
      ]);
    }
    throw err;
  }
}

/**
 * @param {{ email:string, password:string }} data
 */
async function login({ email, password }) {
  const user = await authRepository.findByEmail(email);
  const match = user && user.password ? await bcrypt.compare(password, user.password) : false;
  if (!match) {
    throw new AppError('Email atau kata sandi salah', 401);
  }
  const safeUser = sanitizeUser(user);
  const token = jwt.sign({ sub: safeUser.id, role: safeUser.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
  return { user: safeUser, token };
}

/**
 * @param {number} userId
 */
async function getMe(userId) {
  const user = await authRepository.findById(userId);
  if (!user) {
    throw new AppError('User tidak ditemukan', 404);
  }
  return sanitizeUser(user);
}

module.exports = { register, login, getMe };
