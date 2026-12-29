import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { setupUpdates } from '../src/js/updates.js';
import { S } from '../src/js/strings.js';

function worker(state = 'activated') {
  return Object.assign(new EventTarget(), { state });
}

function fixture({ controlled = true, offline = false, standalone = true, ios = false, ua = 'Windows' } = {}) {
  const win = new EventTarget();
  const workers = new EventTarget();
  const log = { checks: 0, reloads: 0, opens: 0, registrations: [], draft: false };
  const nodes = {};
  const node = (id) => nodes[id] ??= new EventTarget();
  const click = (id) => node('update-' + id).dispatchEvent(new Event('click'));
  const dialog = node('update');
  const install = node('install');
  const reopen = node('update-open');
  reopen.hidden = true;
  dialog.showModal = () => {
    assert.ok(!install.open && !dialog.open);
    dialog.open = true;
    log.opens++;
  };
  for (const modal of [dialog, install]) {
    modal.close = () => {
      modal.open = false;
      modal.dispatchEvent(new Event('close'));
    };
  }
  node('update-cancel').focus = () => { log.focus = 'cancel'; };
  workers.controller = controlled ? worker() : null;
  const registration = { active: workers.controller, update: async () => { log.checks++; } };
  workers.register = async (url, options) => {
    log.registrations.push([url, options]);
    if (offline) throw new Error('offline');
    return registration;
  };
  win.navigator = { serviceWorker: workers, userAgent: ua, standalone: ios };
  const mode = Object.assign(new EventTarget(), { matches: standalone });
  win.matchMedia = (query) => {
    assert.equal(query, '(display-mode: standalone)');
    return mode;
  };
  win.document = new EventTarget();
  win.document.getElementById = node;
  win.location = { reload() { log.reloads++; } };
  win.setInterval = (tick, delay) => Object.assign(log, { tick, delay });
  setupUpdates(win, () => log.draft);
  return {
    win, log, workers, registration, dialog, install, reopen, node, click, mode,
    activate(next = worker()) {
      workers.controller = next;
      workers.dispatchEvent(new Event('controllerchange'));
    },
    reconnect() {
      offline = false;
      win.dispatchEvent(new Event('online'));
    },
  };
}

test('ordinary desktop, tablet and phone tabs check silently, even when already controlled', async () => {
  for (const ua of ['Windows', 'Android Tablet', 'Android Mobile', 'iPhone']) {
    const { win, log, activate, dialog, reopen, click } = fixture({ standalone: false, ua });
    await setImmediate();
    assert.equal(log.checks, 1);
    log.draft = true;
    win.confirm = () => assert.fail('native update prompt in a regular tab');
    if (ua === 'iPhone') dialog.showModal = undefined;
    const next = worker('activating');
    activate(next);
    next.state = 'activated';
    next.dispatchEvent(new Event('statechange'));
    activate();
    await log.tick();
    assert.equal(log.checks, 2);
    assert.equal(reopen.hidden, true);
    click('open');
    click('confirm');
    assert.equal(log.opens, 0);
    assert.equal(log.reloads, 0);
  }
});

test('iOS home screen apps can update without the CSS standalone signal', () => {
  const { activate, log, reopen } = fixture({ standalone: false, ios: true, ua: 'iPhone' });
  activate();
  assert.equal(log.opens, 1);
  assert.equal(reopen.hidden, false);
  assert.equal(log.reloads, 0);
});

test('moving an installed desktop window into a browser tab clears the offer', () => {
  const { mode, activate, log, dialog, reopen, click } = fixture();
  activate();
  assert.equal(dialog.open, true);
  mode.matches = false;
  mode.dispatchEvent(new Event('change'));
  assert.equal(dialog.open, false);
  assert.equal(reopen.hidden, true);
  click('open');
  click('apply');
  activate();
  assert.equal(log.opens, 1);
  assert.equal(log.reloads, 0);
});

test('first install, repeated events and losing control never prompt or reload', async () => {
  const { log, workers, activate, reopen } = fixture({ controlled: false });
  await setImmediate();
  assert.deepEqual(log.registrations, [['sw.js', { updateViaCache: 'none' }]]);
  assert.equal(log.checks, 0);
  activate();
  activate(workers.controller);
  activate(null);
  activate();
  assert.equal(log.opens, 0);
  assert.equal(reopen.hidden, true);
  assert.equal(log.reloads, 0);
});

test('waits for activation, ignores a superseded worker and reloads only once on request', () => {
  const { log, workers, activate, click, reopen } = fixture();
  const stale = worker('activating');
  const next = worker('activating');
  activate(stale);
  activate(next);
  stale.state = 'activated';
  stale.dispatchEvent(new Event('statechange'));
  assert.equal(log.opens, 0);
  assert.equal(reopen.hidden, true);
  next.state = 'activated';
  next.dispatchEvent(new Event('statechange'));
  activate(workers.controller);
  assert.equal(log.opens, 1);
  assert.equal(log.reloads, 0);
  click('apply');
  click('apply');
  activate();
  assert.equal(log.reloads, 1);
});

test('cancel keeps the editor open, reopening checks the current draft and allows backing out again', async () => {
  const { log, workers, activate, click, dialog, reopen, node } = fixture();
  activate();
  click('cancel');
  activate(workers.controller);
  await log.tick();
  assert.equal(log.opens, 1);
  assert.equal(dialog.open, false);
  assert.equal(reopen.hidden, false);
  log.draft = true;
  click('open');
  click('apply');
  assert.equal(node('update-message').textContent, S.updateWarning);
  assert.equal(node('update-confirm').hidden, false);
  assert.equal(log.focus, 'cancel');
  click('cancel');
  assert.equal(log.reloads, 0);
  click('open');
  assert.equal(node('update-confirm').hidden, true);
  assert.equal(node('update-message').textContent, S.updateLine);
  click('apply');
  assert.equal(log.reloads, 0);
  click('confirm');
  assert.equal(log.reloads, 1);
});

test('does not stack dialogs or interrupt the install guide before activation', () => {
  const { log, activate, install, dialog } = fixture();
  install.open = true;
  const next = worker('activating');
  activate(next);
  install.close();
  assert.equal(log.opens, 0);
  install.open = true;
  next.state = 'activated';
  next.dispatchEvent(new Event('statechange'));
  assert.equal(log.opens, 0);
  install.close();
  assert.equal(log.opens, 1);
  activate(null);
  assert.equal(dialog.open, false);
  assert.equal(log.reloads, 0);
});

test('checks every five minutes in foreground and catches missed changes on return and page restore', async () => {
  const { win, log, workers, activate, dialog } = fixture();
  await setImmediate();
  assert.equal(log.checks, 1);
  assert.equal(log.delay, 300_000);
  await log.tick();
  assert.equal(log.checks, 2);
  win.document.hidden = true;
  win.document.dispatchEvent(new Event('visibilitychange'));
  activate();
  await log.tick();
  assert.equal(log.checks, 2);
  assert.equal(log.opens, 0);
  win.document.hidden = false;
  win.document.dispatchEvent(new Event('visibilitychange'));
  await setImmediate();
  assert.equal(log.opens, 1);
  dialog.close(); // Escape
  workers.controller = worker();
  win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  await setImmediate();
  assert.equal(log.checks, 4);
  assert.equal(log.opens, 2);
  assert.equal(log.reloads, 0);
});

test('offline registration can recover, simultaneous triggers share a check', async () => {
  const { win, log, reconnect, registration } = fixture({ offline: true });
  await setImmediate();
  win.navigator.onLine = false;
  await log.tick();
  assert.equal(log.registrations.length, 1);
  win.navigator.onLine = true;
  reconnect();
  reconnect();
  await setImmediate();
  assert.equal(log.checks, 1);
  registration.installing = worker('installing');
  await log.tick();
  assert.equal(log.checks, 1);
  assert.equal(log.opens, 0);
  assert.equal(log.reloads, 0);
});

test('without modal support the native fallback still requires draft confirmation', () => {
  const { win, log, dialog, activate } = fixture();
  dialog.showModal = undefined;
  log.draft = true;
  const prompts = [];
  win.confirm = (text) => { prompts.push(text); return prompts.length === 1; };
  activate();
  assert.equal(prompts[1], S.updateWarning);
  assert.equal(log.reloads, 0);
});

test('no service worker support leaves the editor alone', () => {
  setupUpdates({ navigator: {} });
});
