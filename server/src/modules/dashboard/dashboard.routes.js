'use strict';

const { Router } = require('express');
const dashboardController = require('./dashboard.controller');
const verifyToken = require('../../middlewares/verifyToken');
const validate = require('../../middlewares/validate');
const { statsQuerySchema } = require('./dashboard.validation');

const router = Router();

router.use(verifyToken);

router.get('/stats', validate(statsQuerySchema, 'query'), dashboardController.getStats);

module.exports = router;
