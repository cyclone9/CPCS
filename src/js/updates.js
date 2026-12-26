// A worker takes control only after the whole offline copy has been installed.
// Never reload the first install or discard an in-progress card to show an update.
export function setupUpdates(win, hasDraft) {
  const workers = win.navigator.serviceWorker;
  if (!workers) return;

  let controller = workers.controller;
  let reloading = false;
  function applyUpdate() {
    const previous = controller;
    controller = workers.controller;
    if (!previous || !controller || previous === controller || reloading || hasDraft()) return;
    reloading = true;
    win.location.reload();
  }
  workers.addEventListener('controllerchange', applyUpdate);

  // An installed app can stay open across many releases without another navigation.
  const { document } = win;
  let checking = false;
  async function check() {
    if (checking) return;
    checking = true;
    try {
      const registration = await workers.register('sw.js', { updateViaCache: 'none' });
      if (registration.active && !registration.installing) await registration.update();
    } catch {
      // Offline or blocked. Keep the current build and retry on the next visit or reconnect.
    } finally {
      checking = false;
    }
  }
  win.addEventListener('online', check);
  win.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      applyUpdate();
      check();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
  });
  check();
}
