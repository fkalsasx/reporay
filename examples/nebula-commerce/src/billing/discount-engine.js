import { computeBaseSubtotal } from '../orders/cart-pricing.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('discount-engine');

// TODO: Break bidirectional dependency with cart-pricing by passing subtotal directly
export function evaluateDiscountRules(items, couponCode) {
  const subtotal = computeBaseSubtotal(items);
  if (!couponCode || subtotal <= 0) return 0;

  if (couponCode === 'WELCOME10') return Math.round(subtotal * 0.1);
  if (couponCode === 'VIP25' && subtotal >= 10000) return Math.round(subtotal * 0.25);
  if (couponCode === 'FLAT500' && subtotal >= 2500) return 500;

  log.info('Unknown or ineligible coupon', { couponCode });
  return 0;
}
