'use strict';

const { query } = require('../../config/db');

/**
 * @param {string} email
 */
async function findByEmail(email) {
  const { rows } = await query(
    `SELECT id, name, email, password, role, avatar_url, created_at
     FROM public.users
     WHERE lower(email) = lower($1)
     LIMIT 1`,
    [email],
  );
  return rows[0] || null;
}

/**
 * @param {{ name:string, email:string, hashedPassword:string, avatarUrl?:string|null }} data
 */
async function create({ name, email, hashedPassword, avatarUrl = null }) {
  const { rows } = await query(
    `INSERT INTO public.users (name, email, password, avatar_url)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, role, avatar_url, created_at`,
    [name, email, hashedPassword, avatarUrl],
  );
  return rows[0];
}

/**
 * @param {number} id
 */
async function findById(id) {
  const { rows } = await query(
    `SELECT id, name, email, role, avatar_url, created_at
     FROM public.users
     WHERE id = $1
     LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

module.exports = { findByEmail, create, findById };
