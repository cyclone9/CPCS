import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installHint, stillClosed, INSTALL_PAUSE_MS } from '../src/js/model.js';

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

test('iPhone and iPad browsers get the iOS hint', () => {
  assert.equal(installHint({ ua: UA.iphoneSafari, maxTouchPoints: 5, standalone: false }), 'ios');
  assert.equal(installHint({ ua: UA.iphoneChrome, maxTouchPoints: 5, standalone: false }), 'ios');
  assert.equal(installHint({ ua: UA.ipadDesktop, maxTouchPoints: 5, standalone: false }), 'ios');
});

test('Android phones get the Android guide', () => {
  assert.equal(installHint({ ua: UA.android, maxTouchPoints: 5, standalone: false }), 'android');
  assert.equal(installHint({ ua: UA.androidFirefox, maxTouchPoints: 5, standalone: false }), 'android');
});

test('desktops get no guide', () => {
  assert.equal(installHint({ ua: UA.ipadDesktop, maxTouchPoints: 0, standalone: false }), null);
  assert.equal(installHint({ ua: UA.windowsChrome, maxTouchPoints: 0, standalone: false }), null);
});

test('an installed app gets no guide', () => {
  assert.equal(installHint({ ua: UA.iphoneSafari, maxTouchPoints: 5, standalone: true }), null);
  assert.equal(installHint({ ua: UA.android, maxTouchPoints: 5, standalone: true }), null);
});

test('the install hint stays closed for 30 days', () => {
  const now = 1_800_000_000_000;
  assert.equal(stillClosed(String(now - INSTALL_PAUSE_MS + 1), now, INSTALL_PAUSE_MS), true);
  assert.equal(stillClosed(String(now - INSTALL_PAUSE_MS), now, INSTALL_PAUSE_MS), false);
  assert.equal(stillClosed(String(now + 1), now, INSTALL_PAUSE_MS), false);
});
