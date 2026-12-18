<script>
  import { session } from './lib/session.svelte.js';
  import { route, navigate } from './lib/router.svelte.js';
  import { api } from './lib/api.js';
  import { refreshSession } from './lib/session.svelte.js';
  import InsecureBanner from './components/InsecureBanner.svelte';
  import Setup from './screens/Setup.svelte';
  import Login from './screens/Login.svelte';
  import Settings from './screens/Settings.svelte';

  // Without an account the setup screen, without a session the login screen; otherwise the route.
  const view = $derived(
    !session.ready
      ? 'loading'
      : session.setup
        ? 'setup'
        : !session.authenticated
          ? 'login'
          : route.name === 'settings'
            ? 'settings'
            : 'training',
  );

  async function logout() {
    try {
      await api('POST', '/api/logout');
    } catch {
      // the session is gone either way
    }
    await refreshSession();
    navigate('training');
  }
</script>

<main>
  <InsecureBanner />
  <header>
    <a href="#/" class="logo" aria-label="RepLens Training">
      <svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
        <path d="M20 0A20 20 0 0 1 40 20H36A16 16 0 0 0 20 4ZM40 23A20 20 0 0 1 20 40V36A16 16 0 0 0 36 23ZM17 40A20 20 0 0 1 0 20H4A16 16 0 0 0 17 36ZM0 17A20 20 0 0 1 17 0V4A16 16 0 0 0 4 17Z" />
        <path fill-rule="evenodd" d="M14 10H23Q31 10 30 16Q29 21 24 22L29 29H22.5L18.5 23H17L15.5 29H10ZM18 18.5H22Q24.3 18.5 24.5 16.5Q24.8 14.5 22 14.5H19Z" />
      </svg>RepLens
    </a>
    {#if view === 'training' || view === 'settings'}
      <nav>
        <a href="#/">Training</a>
        <a href="#/einstellungen">Einstellungen</a>
        <button type="button" onclick={logout}>Abmelden</button>
      </nav>
    {/if}
  </header>

  {#if view === 'loading'}
    <p role="status">RepLens wird geladen.</p>
  {:else if view === 'setup'}
    <Setup />
  {:else if view === 'login'}
    <Login />
  {:else if view === 'settings'}
    <Settings />
  {:else}
    <section>
      <h1>Training</h1>
    </section>
  {/if}
</main>
