import { createLogger } from '../core/logger.js';
import { runCheckout } from '../orders/checkout-orchestrator.js';
import { verifySessionToken } from '../auth/session.js';

const log = createLogger('api-gateway');

export function handleRequest(route, body, headers = {}) {
  const token = headers.authorization?.replace(/^Bearer\s+/i, '');

  if (route === 'POST /checkout') {
    return runCheckout({
      token,
      items: body?.items || [],
      couponCode: body?.couponCode,
      shippingCountry: body?.shippingCountry || 'US',
      express: Boolean(body?.express),
    });
  }

  if (route === 'GET /me') {
    return verifySessionToken(token);
  }

  log.warn('Unknown route', { route });
  return { ok: false, code: 404, error: 'Route not found' };
}
