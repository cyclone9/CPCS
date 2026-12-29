import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';

const script = readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8');
const location = new URL('https://cpcs.invalid/studio/sw.js');

function requestPage({ path = './?utm_source=cpck', mode = 'navigate', openError, match, network } = {}) {
  const request = { url: new URL(path, location).href, mode, method: 'GET' };
  const events = {};
  const log = { requests: [] };
  const self = { addEventListener(type, fn) { events[type] = fn; } };
  runInNewContext(script, {
    self, location, URL,
    caches: { async open() {
      if (openError) throw openError;
      return { match(key, options) {
        log.key = key;
        log.options = options;
        return match();
      } };
    } },
    fetch(req) {
      log.requests.push(req);
      return network ? network() : Promise.resolve('online');
    },
    setTimeout(fn, ms) { log.timeout = fn; log.delay = ms; return 1; },
    clearTimeout() { log.timeout = null; },
  });
  events.fetch({ request, respondWith(promise) { log.result = promise; } });
  return { log, request };
}

test('cached launch including a referral query stays offline and cancels the fallback', async () => {
  const { log } = requestPage({ match: () => 'cached' });
  assert.equal(await log.result, 'cached');
  assert.equal(log.key, 'index.html');
  assert.equal(log.options.ignoreSearch, true);
  assert.equal(log.options.ignoreVary, true);
  assert.equal(log.requests.length, 0);
  assert.ok(!log.timeout);
});

test('missing or unreadable cache falls back to one fetch of the original request', async () => {
  for (const failure of [
    { openError: new Error('cache unavailable') },
    { match() { throw new Error('read failure'); } },
    { match: () => undefined },
  ]) {
    for (const options of [{}, { path: 'js/app.js', mode: 'cors' }]) {
      const { log, request } = requestPage({ ...options, ...failure });
      assert.equal(await log.result, 'online');
      assert.deepEqual(log.requests, [request]);
      assert.ok(!log.timeout);
    }
  }
});

test('a stalled launch cache cannot hold up an available network response', async () => {
  const read = Promise.withResolvers();
  const { log, request } = requestPage({ match: () => read.promise });
  await setImmediate();
  assert.equal(log.requests.length, 0);
  assert.equal(log.delay, 3000);
  log.timeout();
  assert.equal(await log.result, 'online');
  read.resolve(undefined);
  await setImmediate();
  assert.deepEqual(log.requests, [request]);
});

test('a late cache hit can still open the app with an unavailable network', async () => {
  const read = Promise.withResolvers();
  const { log } = requestPage({ match: () => read.promise, network: async () => { throw new Error('offline'); } });
  await setImmediate();
  log.timeout();
  await setImmediate();
  read.resolve('cached');
  assert.equal(await log.result, 'cached');
  assert.equal(log.requests.length, 1);
});
