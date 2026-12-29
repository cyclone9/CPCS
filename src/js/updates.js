import { S } from './strings.js';
import { standaloneMode } from './install.js';

// Only a replacement controller with a complete offline copy can offer a reload.
export function setupUpdates(win, hasDraft) {
  const workers = win.navigator.serviceWorker;
  if (!workers) return;
  const mode = standaloneMode(win);

  const { document } = win;
  const $ = (id) => document.getElementById(id);
  const install = $('install');
  const dialog = $('update');
  const reopen = $('update-open');
  const apply = $('update-apply');
  const cancel = $('update-cancel');
  const confirm = $('update-confirm');
  const message = $('update-message');
  let controller = workers.controller;
  let pending = false;
  let reloading = false;

  function show() {
    if (!mode.matches || !pending || reopen.hidden || document.hidden || install.open || dialog.open || reloading) return;
    pending = false;
    message.textContent = S.updateLine;
    apply.hidden = false;
    confirm.hidden = true;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else if (win.confirm(S.updateTitle + '\n' + S.updateLine) && (!hasDraft() || win.confirm(S.updateWarning))) {
      reload();
    }
  }

  function reload() {
    if (!mode.matches || reloading || reopen.hidden || controller !== workers.controller || controller.state !== 'activated') return;
    reloading = true;
    win.location.reload();
  }

  apply.addEventListener('click', () => {
    if (!hasDraft()) return reload();
    // Put cancel under the original button so a double tap cannot discard the draft.
    message.textContent = S.updateWarning;
    apply.hidden = true;
    confirm.hidden = false;
    cancel.focus();
  });
  confirm.addEventListener('click', reload);
  cancel.addEventListener('click', () => dialog.close());
  reopen.addEventListener('click', () => {
    pending = true;
    show();
  });
  install.addEventListener('close', show);

  function syncController() {
    const next = workers.controller;
    if (controller !== next || !mode.matches) {
      const previous = controller;
      controller = next;
      // Regular tabs pick up the new cache on their next navigation, without interrupting an edit.
      pending = Boolean(mode.matches && previous && next);
      reopen.hidden = true;
      if (dialog.open) dialog.close();
      // controllerchange may arrive while the worker is still activating.
      if (pending && next.state === 'activating') {
        next.addEventListener('statechange', syncController, { once: true });
      }
    }
    if (!pending || controller?.state !== 'activated') return;
    reopen.hidden = false;
    show();
  }
  workers.addEventListener('controllerchange', syncController);
  mode.addEventListener?.('change', syncController);

  // An installed app can stay open across many releases without another navigation.
  let checking = false;
  async function check() {
    syncController();
    if (checking || reloading || document.hidden || win.navigator.onLine === false) return;
    checking = true;
    try {
      const registration = await workers.register('sw.js', { updateViaCache: 'none' });
      if (registration.active && !registration.installing && !registration.waiting) await registration.update();
    } catch {
      // Offline or blocked. Keep the current build and retry on the next visit or reconnect.
    } finally {
      checking = false;
    }
  }
  win.addEventListener('online', check);
  win.addEventListener('pageshow', (event) => {
    if (event.persisted) check();
  });
  document.addEventListener('visibilitychange', check);
  win.setInterval(check, 5 * 60_000);
  check();
}
