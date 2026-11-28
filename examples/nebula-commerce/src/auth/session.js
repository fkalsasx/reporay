import { createLogger } from '../core/logger.js';
import { CONFIG } from '../core/config.js';

const log = createLogger('auth');

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'missing_token' };
  }
  if (token.startsWith('neb_live_') || token.startsWith('neb_dev_')) {
    return { valid: true, userId: token.slice(9), env: CONFIG.env };
  }
  log.warn('Rejected malformed token');
  return { valid: false, reason: 'invalid_prefix' };
}

export function hasRole(session, role) {
  if (!session?.valid) return false;
  if (role === 'admin') return session.userId.startsWith('adm_');
  return true;
}
