import { createLogger } from './logger.js';

const log = createLogger('event-bus');
const listeners = new Map();

export function subscribe(eventName, handler) {
  if (!listeners.has(eventName)) listeners.set(eventName, []);
  listeners.get(eventName).push(handler);
  return () => {
    const list = listeners.get(eventName) || [];
    listeners.set(eventName, list.filter((fn) => fn !== handler));
  };
}

export function publish(eventName, payload) {
  const list = listeners.get(eventName) || [];
  log.info(`Publishing ${eventName}`, { subscribers: list.length });
  for (const handler of list) {
    try {
      handler(payload);
    } catch (err) {
      log.error(`Listener failed for ${eventName}`, err);
    }
  }
}
