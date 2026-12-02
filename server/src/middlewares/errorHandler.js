'use strict';

const { Sentry } = require('../config/sentry');

module.exports = (err, req, res, _next) => {
  let status = err.statusCode || err.status || 500;
  let message = err.message || 'Terjadi kesalahan pada server';
  let errors = err.errors || [];

  if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Format JSON tidak valid';
  } else if (err.name === 'MulterError') {
    status = 400;
    message =
      err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran file maksimal 2 MB' : 'Upload file tidak valid';
    errors = [{ field: 'receipt', message }];
  } else if (err.code === '22P02') {
    status = 400;
    message = 'Format ID atau parameter tidak valid';
  } else if (err.code === '23505') {
    status = 409;
    message = 'Data sudah ada (duplikat)';
  } else if (err.code === '23503') {
    status = 400;
    message = 'Referensi data tidak ditemukan';
  } else if (err.code === '23514') {
    status = 400;
    message = 'Nilai input melanggar batasan skema database';
  }

  if (status >= 500) {
    // eslint-disable-next-line no-console
    console.error('[error]', err);
    Sentry.captureException(err);
  }

  res.status(status).json({
    success: false,
    message: status >= 500 ? 'Terjadi kesalahan pada server' : message,
    errors,
  });
};
