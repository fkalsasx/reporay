import { createLogger } from '../core/logger.js';
import { publish } from '../core/event-bus.js';

const log = createLogger('notifications');

export function sendOrderConfirmation(userId, orderId, totalCents) {
  const payload = {
    channel: 'email',
    userId,
    orderId,
    amountFormatted: `$${(totalCents / 100).toFixed(2)}`,
  };
  publish('notifications.sent', payload);
  log.info('Dispatched confirmation email', payload);
  return payload;
}

export function sendFraudAlert(userId, orderId, riskReason) {
  log.warn('Fraud alert raised', { userId, orderId, riskReason });
  publish('notifications.fraud_alert', { userId, orderId, riskReason });
}
