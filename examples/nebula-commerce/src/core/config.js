export const CONFIG = {
  env: process.env.NODE_ENV || 'development',
  currency: 'USD',
  taxRate: 0.08,
  maxRetryAttempts: 3,
  fraudThresholdCents: 250000,
};

export function isProduction() {
  return CONFIG.env === 'production';
}
