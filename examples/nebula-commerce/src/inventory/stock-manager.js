import { createLogger } from '../core/logger.js';
import { publish } from '../core/event-bus.js';
import { createInvoiceForReservation } from '../billing/invoice-service.js';

const log = createLogger('inventory');
const warehouseStock = new Map([
  ['sku-keyboard', 42],
  ['sku-monitor', 15],
  ['sku-mouse', 98],
]);

export function reserveStock(items) {
  const missing = [];
  for (const item of items) {
    const avail = warehouseStock.get(item.sku) ?? 0;
    if (avail < item.qty) {
      missing.push(item.sku);
    }
  }
  if (missing.length > 0) {
    return { ok: false, missing };
  }

  for (const item of items) {
    warehouseStock.set(item.sku, (warehouseStock.get(item.sku) || 0) - item.qty);
  }

  const reservationId = `res_${Date.now()}`;
  // FIXME: Remove tight coupling to billing invoice pre-generation (creates circular cycle!)
  const preInvoice = createInvoiceForReservation(reservationId, items);
  publish('inventory.reserved', { reservationId, invoiceId: preInvoice.id });
  log.info('Reserved stock', { reservationId });
  return { ok: true, reservationId, preInvoice };
}
