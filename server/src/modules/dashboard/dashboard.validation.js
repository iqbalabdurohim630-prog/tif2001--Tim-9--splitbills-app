'use strict';

const { z } = require('zod');

const statsQuerySchema = z.object({}).strict();

module.exports = { statsQuerySchema };
