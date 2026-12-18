/* Entrada da API na Vercel: todas as chamadas /api/... passam por aqui. */
'use strict';
const { createApi, sendError, fail } = require('../lib/core');
const { createBlobStorage } = require('../lib/storage-blob');

let handler = null;
function getHandler() {
  if (!handler) {
    handler = createApi({
      storage: createBlobStorage(require('@vercel/blob')),
      getPassword: () => process.env.SENHA || '',
      maxBody: 4 * 1024 * 1024, // a Vercel aceita no máximo ~4,5 MB por pedido
    });
  }
  return handler;
}

module.exports = async (req, res) => {
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
      return fail(res, 500, 'Falta conectar o Blob store ao projeto na Vercel (veja o README).');
    }
    await getHandler()(req, res, new URL(req.url, 'http://x'));
  } catch (e) { sendError(res, e); }
};
