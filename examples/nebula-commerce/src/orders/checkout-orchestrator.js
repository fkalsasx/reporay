import { CONFIG } from '../core/config.js';
import { createLogger } from '../core/logger.js';
import { publish } from '../core/event-bus.js';
import { verifySessionToken, hasRole } from '../auth/session.js';
import { createOrder } from './order-service.js';
import { finalizeInvoice } from '../billing/invoice-service.js';
import { sendOrderConfirmation, sendFraudAlert } from '../notifications/mailer.js';

const log = createLogger('checkout-orchestrator');

// TODO: Split fraud checks, payment retries, and fulfillment into dedicated pipeline stages
export function runCheckout({ token, items, couponCode, shippingCountry, express }) {
  const session = verifySessionToken(token);
  if (!session.valid) {
    return { ok: false, code: 401, error: 'Unauthorized checkout session' };
  }

  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, code: 400, error: 'Cart is empty' };
  }

  const totalQty = items.reduce((s, i) => s + (i.qty || 0), 0);
  if (totalQty > 50 && !hasRole(session, 'admin')) {
    return { ok: false, code: 403, error: 'Bulk order requires admin approval' };
  }

  const order = createOrder(session.userId, items, couponCode);
  if (order.status !== 'pending_payment') {
    return { ok: false, code: 409, error: order.reason || 'Order creation failed' };
  }

  // Risk & fraud rules
  let riskPoints = 0;
  if (order.pricing.total >= CONFIG.fraudThresholdCents) riskPoints += 40;
  if (express && shippingCountry && shippingCountry !== 'US') riskPoints += 25;
  if (couponCode === 'VIP25' && items.length === 1) riskPoints += 15;
  if (items.some((i) => i.unitCents > 120000)) riskPoints += 20;

  if (riskPoints >= 60) {
    sendFraudAlert(session.userId, order.id, `score:${riskPoints}`);
    return { ok: false, code: 402, error: 'Manual fraud verification required' };
  }

  let invoice = null;
  let attempts = 0;
  while (attempts < CONFIG.maxRetryAttempts && !invoice) {
    attempts += 1;
    try {
      invoice = finalizeInvoice(order.id);
    } catch (err) {
      log.error('Billing attempt failed', err);
      if (attempts >= CONFIG.maxRetryAttempts) {
        return { ok: false, code: 502, error: 'Billing gateway unreachable' };
      }
    }
  }

  const receipt = sendOrderConfirmation(session.userId, order.id, order.pricing.total);
  publish('checkout.completed', { orderId: order.id, invoiceId: invoice.invoiceId });

  return {
    ok: true,
    code: 200,
    orderId: order.id,
    invoice,
    receipt,
  };
}
