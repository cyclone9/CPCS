import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { setupUpdates } from '../src/js/updates.js';

function fixture({ installed = true, draft = false, offline = false } = {}) {
  const win = new EventTarget();
  const workers = new EventTarget();
  const log = { checks: 0, reloads: 0, registrations: [] };
  workers.controller = installed ? {} : null;
  workers.register = async (url, options) => {
    log.registrations.push([url, options]);
    if (offline) throw new Error('offline');
    return { active: workers.controller, update: async () => { log.checks++; } };
  };
  win.navigator = { serviceWorker: workers };
  win.document = new EventTarget();
  win.location = { reload() { log.reloads++; } };
  setupUpdates(win, () => draft);
  return {
    win, log,
    activate() {
      workers.controller = {};
      workers.dispatchEvent(new Event('controllerchange'));
    },
    reconnect() {
      offline = false;
      win.dispatchEvent(new Event('online'));
    },
  };
}

test('first install does not reload, later activation reloads an idle editor once', async () => {
  const { log, activate } = fixture({ installed: false });
  await setImmediate();
  assert.deepEqual(log.registrations, [['sw.js', { updateViaCache: 'none' }]]);
  assert.equal(log.checks, 0);
  activate();
  assert.equal(log.reloads, 0);
  activate();
  activate();
  assert.equal(log.reloads, 1);
});

test('a card in progress survives activation', () => {
  const { log, activate } = fixture({ draft: true });
  activate();
  assert.equal(log.reloads, 0);
});

test('checks on startup, return to foreground and restoration from back-forward cache', async () => {
  const { win, log } = fixture();
  await setImmediate();
  assert.equal(log.checks, 1);
  win.document.hidden = true;
  win.document.dispatchEvent(new Event('visibilitychange'));
  await setImmediate();
  assert.equal(log.checks, 1);
  win.document.hidden = false;
  win.document.dispatchEvent(new Event('visibilitychange'));
  await setImmediate();
  win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  await setImmediate();
  assert.equal(log.checks, 3);
  assert.equal(log.reloads, 0);
});

test('offline registration can recover, simultaneous triggers share a check', async () => {
  const { log, reconnect } = fixture({ offline: true });
  await setImmediate();
  reconnect();
  reconnect();
  await setImmediate();
  assert.equal(log.checks, 1);
  assert.equal(log.reloads, 0);
});
