import { createLogger } from '../core/logger.js';
import { reserveStock } from '../inventory/stock-manager.js';
import { calculateCartTotals } from './cart-pricing.js';

const log = createLogger('orders');

export function createOrder(userId, items, couponCode) {
  const pricing = calculateCartTotals(items, couponCode);
  const reservation = reserveStock(items);

  if (!reservation.ok) {
    log.warn('Stock reservation failed', { userId, missing: reservation.missing });
    return { status: 'rejected', reason: 'out_of_stock', pricing };
  }

  return {
    id: `ord_${Date.now()}`,
    userId,
    items,
    pricing,
    reservationId: reservation.reservationId,
    status: 'pending_payment',
  };
}

export function getOrderSummary(orderId) {
  return { orderId, status: 'confirmed', currency: 'USD' };
}
