import { handleRequest } from './api/gateway.js';
import { subscribe } from './core/event-bus.js';
import { createLogger } from './core/logger.js';

const log = createLogger('bootstrap');

export function bootNebulaCommerce() {
  subscribe('checkout.completed', (evt) => {
    log.info('Analytics hook recorded completed order', evt);
  });

  return {
    dispatch: handleRequest,
  };
}
