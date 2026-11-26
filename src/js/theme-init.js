// navigator.standalone exists only on iOS and is true in the installed app: show the in-page launch screen there
// (iOS ignores apple-touch-startup-image on iOS 27; Android draws its own from the manifest).
if (navigator.standalone === true) document.documentElement.classList.add('launch-on');

// Runs before first paint so a stored light theme doesn't flash dark. Only the theme is read here.
try {
  if (localStorage.getItem('cpcs-theme') === 'light') document.documentElement.dataset.theme = 'light';
} catch {
  // Storage blocked: stay on the dark default.
}
