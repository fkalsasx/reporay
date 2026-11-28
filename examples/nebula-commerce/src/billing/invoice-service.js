import { CONFIG } from '../core/config.js';
import { createLogger } from '../core/logger.js';
import { getOrderSummary } from '../orders/order-service.js';

const log = createLogger('billing-invoice');

export function createInvoiceForReservation(reservationId, items) {
  const subtotal = items.reduce((sum, i) => sum + i.unitCents * i.qty, 0);
  const tax = Math.round(subtotal * CONFIG.taxRate);
  log.info('Generated provisional invoice', { reservationId, subtotal, tax });
  return {
    id: `inv_${reservationId}`,
    subtotal,
    tax,
    total: subtotal + tax,
  };
}

export function finalizeInvoice(orderId) {
  const summary = getOrderSummary(orderId);
  return {
    invoiceId: `inv_${orderId}`,
    orderStatus: summary.status,
    paid: true,
  };
}
