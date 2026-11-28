import { evaluateDiscountRules } from '../billing/discount-engine.js';
import { CONFIG } from '../core/config.js';

export function computeBaseSubtotal(items) {
  return items.reduce((sum, item) => sum + item.unitCents * item.qty, 0);
}

export function calculateCartTotals(items, couponCode) {
  const subtotal = computeBaseSubtotal(items);
  const discount = couponCode ? evaluateDiscountRules(items, couponCode) : 0;
  const taxable = Math.max(0, subtotal - discount);
  const tax = Math.round(taxable * CONFIG.taxRate);
  return { subtotal, discount, tax, total: taxable + tax };
}
