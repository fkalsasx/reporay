import { CONFIG, isProduction } from './config.js';

export function createLogger(scope) {
  return {
    info(message, meta = {}) {
      if (!isProduction() || meta.force) {
        return { level: 'INFO', scope, env: CONFIG.env, message, meta };
      }
      return null;
    },
    warn(message, meta = {}) {
      return { level: 'WARN', scope, message, meta };
    },
    error(message, err) {
      return { level: 'ERROR', scope, message, error: err?.message || String(err) };
    },
  };
}
