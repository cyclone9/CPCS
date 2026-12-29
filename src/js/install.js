import { cameFromCpck, stillClosed, installHint, CPCK_PAUSE_MS, INSTALL_PAUSE_MS } from './model.js';

// A service worker may control both regular tabs and installed app windows.
export function standaloneMode(win) {
  if (win.navigator.standalone === true) return { matches: true };
  return win.matchMedia?.('(display-mode: standalone)') ?? { matches: false };
}

// Only the time the banner was closed and whether the visitor has the app are stored.
function setupCpck(win, $) {
  const banner = $('cpck');
  const fromApp = cameFromCpck(win.location.search);
  let hasApp = fromApp;
  let stored = null;
  try {
    if (fromApp) win.localStorage.setItem('cpcs-has-cpck', '1');
    else hasApp = win.localStorage.getItem('cpcs-has-cpck') === '1';
    stored = win.localStorage.getItem('cpcs-cpck-closed');
  } catch {
    // Storage blocked: show it, unless this URL came from the app.
  }
  if (!hasApp && !stillClosed(stored, Date.now(), CPCK_PAUSE_MS)) banner.hidden = false;
  $('cpck-close').addEventListener('click', () => {
    banner.hidden = true;
    try {
      win.localStorage.setItem('cpcs-cpck-closed', String(Date.now()));
    } catch {
      // Storage blocked: it stays closed for this page only.
    }
  });
}

export function setupInstall(win) {
  // Suppress Chromium's automatic offer even on desktops and during the dismissal period.
  win.addEventListener('beforeinstallprompt', (event) => event.preventDefault());
  const mode = standaloneMode(win);
  const hint = installHint({ ua: win.navigator.userAgent, standalone: mode.matches });
  if (!hint) return;

  const $ = (id) => win.document.getElementById(id);
  const dialog = $('install');
  const button = $('install-button');
  $('cpck-links').hidden = false;
  setupCpck(win, $);

  let deferred = null;
  let installed = false;
  function hideInstall() {
    installed = true;
    deferred = null;
    button.hidden = true;
    $('cpck').hidden = true;
    $('cpck-links').hidden = true;
    if (dialog.open) dialog.close();
  }
  win.addEventListener('appinstalled', hideInstall);
  mode.addEventListener?.('change', () => {
    if (mode.matches) hideInstall();
  });

  let stored = null;
  try {
    stored = win.localStorage.getItem('cpcs-install-closed');
  } catch {
    // Storage blocked: show it.
  }
  if (stillClosed(stored, Date.now(), INSTALL_PAUSE_MS) || typeof dialog.showModal !== 'function') return;

  // Android always gets the menu steps. Chromium may offer a native prompt later.
  if (hint === 'android') {
    win.addEventListener('beforeinstallprompt', (event) => {
      if (installed || mode.matches) return;
      deferred = event;
      button.hidden = false;
    });
  }
  button.addEventListener('click', () => {
    if (!deferred || mode.matches) return;
    deferred.prompt();
    deferred.userChoice.finally(() => dialog.close());
    deferred = null;
  });
  $('install-close').addEventListener('click', () => dialog.close());
  $('install-later').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (installed) return;
    try {
      win.localStorage.setItem('cpcs-install-closed', String(Date.now()));
    } catch {
      // Storage blocked: it stays closed for this page only.
    }
  });
  win.setTimeout(() => {
    if (installed || mode.matches || !$('update-open').hidden) return;
    $('install-ios').hidden = hint !== 'ios';
    $('install-android').hidden = hint !== 'android';
    dialog.showModal();
  }, 3000);
}
