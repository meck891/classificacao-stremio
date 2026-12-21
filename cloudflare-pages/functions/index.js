// Raiz "/" — a rota curinga [[path]] não cobre a raiz no Pages.
import { handle } from './_lib/cache.js';

export async function onRequest(context) {
  return handle(context.request, context);
}
