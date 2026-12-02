'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-secret-yang-cukup-panjang-32char!!';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';
