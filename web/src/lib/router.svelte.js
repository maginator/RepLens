const HASHES = { training: '#/', plan: '#/plan', settings: '#/einstellungen', login: '#/anmelden', setup: '#/einrichten' };

function parse() {
  const [, page, section] = location.hash.split('/');
  if (page === 'einstellungen') return { name: 'settings', section: section || 'konto' };
  const name = page === 'anmelden' ? 'login' : page === 'einrichten' ? 'setup' : 'training';
  // The plan shares the training view so changing exercises does not restart the camera.
  return { name, section: page === 'plan' || location.hash === '#planbox' ? 'plan' : '' };
}

export const route = $state(parse());

addEventListener('hashchange', () => {
  Object.assign(route, parse());
  window.scrollTo(0, 0);
});

export function navigate(name) {
  location.hash = HASHES[name] ?? HASHES.training;
}
