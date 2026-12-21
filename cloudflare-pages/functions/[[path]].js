// Rota curinga: toda URL do Pages passa pelo cache (ver _lib/cache.js).
import { handle } from './_lib/cache.js';

export async function onRequest(context) {
  return handle(context.request, context);
}
