const ROUTES = { '': 'training', '/': 'training', '/einstellungen': 'settings', '/anmelden': 'login', '/einrichten': 'setup' };
const HASHES = { training: '#/', settings: '#/einstellungen', login: '#/anmelden', setup: '#/einrichten' };

function parse() {
  return ROUTES[location.hash.replace(/^#/, '')] ?? 'training';
}

export const route = $state({ name: parse() });

addEventListener('hashchange', () => {
  route.name = parse();
});

export function navigate(name) {
  location.hash = HASHES[name] ?? HASHES.training;
}
