import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installHint, stillClosed, INSTALL_PAUSE_MS } from '../src/js/model.js';
import { setupInstall } from '../src/js/install.js';

const UA = {
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

test('iPhone browsers get the iOS hint', () => {
  assert.equal(installHint({ ua: UA.iphoneSafari, standalone: false }), 'ios');
  assert.equal(installHint({ ua: UA.iphoneChrome, standalone: false }), 'ios');
});

test('Android phones get the Android guide', () => {
  assert.equal(installHint({ ua: UA.android, standalone: false }), 'android');
  assert.equal(installHint({ ua: UA.androidFirefox, standalone: false }), 'android');
});

test('desktops and tablets get no guide', () => {
  assert.equal(installHint({ ua: UA.ipad, standalone: false }), null);
  assert.equal(installHint({ ua: UA.androidTablet, standalone: false }), null);
  assert.equal(installHint({ ua: 'Linux; Android 14; K; Chrome/131 Safari/537.36', standalone: false }), null);
  assert.equal(installHint({ ua: 'Android 14; Tablet; Mobile', standalone: false }), null);
  assert.equal(installHint({ ua: UA.ipadDesktop, standalone: false }), null);
  assert.equal(installHint({ ua: UA.windowsChrome, standalone: false }), null);
});

test('an installed app gets no guide', () => {
  assert.equal(installHint({ ua: UA.iphoneSafari, standalone: true }), null);
  assert.equal(installHint({ ua: UA.android, standalone: true }), null);
});

test('the install hint stays closed for 30 days', () => {
  const now = 1_800_000_000_000;
  assert.equal(stillClosed(String(now - INSTALL_PAUSE_MS + 1), now, INSTALL_PAUSE_MS), true);
  assert.equal(stillClosed(String(now - INSTALL_PAUSE_MS), now, INSTALL_PAUSE_MS), false);
  assert.equal(stillClosed(String(now + 1), now, INSTALL_PAUSE_MS), false);
});

function fixture(ua, { standalone = false, ios = false, dismissed = false } = {}) {
  const win = new EventTarget();
  const mode = Object.assign(new EventTarget(), { matches: standalone });
  const nodes = {};
  const node = (id) => nodes[id] ??= Object.assign(new EventTarget(), { hidden: true });
  const dialog = node('install');
  dialog.open = false;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => {
    dialog.open = false;
    dialog.dispatchEvent(new Event('close'));
  };
  win.document = { getElementById: node };
  win.navigator = { userAgent: ua, standalone: ios };
  win.matchMedia = () => mode;
  win.location = { search: '' };
  const storage = new Map();
  if (dismissed) storage.set('cpcs-install-closed', String(Date.now()));
  win.localStorage = { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  let timer;
  win.setTimeout = (fn, delay) => {
    assert.equal(delay, 3000);
    timer = fn;
  };
  setupInstall(win);
  return {
    win, node, dialog, mode, storage,
    tick: () => timer?.(),
    offer(prompt = () => assert.fail('unexpected install prompt')) {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      win.dispatchEvent(Object.assign(event, { prompt, userChoice: Promise.resolve() }));
      assert.equal(event.defaultPrevented, true);
    },
  };
}

test('desktops, tablets and standalone windows suppress automatic offers and all install links', () => {
  for (const [ua, options] of [
    [UA.windowsChrome], [UA.ipadDesktop], [UA.ipad], [UA.androidTablet],
    [UA.windowsChrome, { standalone: true }], [UA.android, { standalone: true }], [UA.iphoneSafari, { ios: true }],
  ]) {
    const { node, dialog, tick, offer } = fixture(ua, options);
    offer();
    tick();
    assert.equal(dialog.open, false);
    for (const id of ['cpck', 'cpck-links', 'install-button']) assert.equal(node(id).hidden, true);
  }
});

test('phone browser shows its own guide and store links, with a deferred native button on Android', async () => {
  for (const [ua, hint] of [[UA.iphoneSafari, 'ios'], [UA.android, 'android']]) {
    const { node, dialog, tick, offer } = fixture(ua);
    tick();
    assert.equal(dialog.open, true);
    assert.equal(node('cpck').hidden, false);
    assert.equal(node('cpck-links').hidden, false);
    assert.equal(node('install-ios').hidden, hint !== 'ios');
    assert.equal(node('install-android').hidden, hint !== 'android');
    assert.equal(node('install-button').hidden, true);
    if (hint !== 'android') continue;
    let prompts = 0;
    offer(() => prompts++);
    assert.equal(node('install-button').hidden, false);
    assert.equal(prompts, 0);
    node('install-button').dispatchEvent(new Event('click'));
    await Promise.resolve();
    assert.equal(prompts, 1);
    assert.equal(dialog.open, false);
  }
});

test('installing before the delay or changing display mode hides the guide and store links', () => {
  for (const beforeDelay of [true, false]) {
    const { win, mode, node, dialog, tick, offer, storage } = fixture(UA.android);
    offer();
    if (beforeDelay) {
      win.dispatchEvent(new Event('appinstalled'));
      tick();
    } else {
      tick();
      mode.matches = true;
      mode.dispatchEvent(new Event('change'));
    }
    offer();
    assert.equal(dialog.open, false);
    assert.equal(node('install-button').hidden, true);
    assert.equal(node('cpck').hidden, true);
    assert.equal(node('cpck-links').hidden, true);
    assert.equal(storage.has('cpcs-install-closed'), false);
  }
});

test('a dismissed guide also suppresses automatic browser prompts', () => {
  const { tick, offer, dialog } = fixture(UA.android, { dismissed: true });
  offer();
  tick();
  assert.equal(dialog.open, false);
});
