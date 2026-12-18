<script>
  import { session, refreshSession } from './lib/session.svelte.js';
  import { route, navigate } from './lib/router.svelte.js';
  import { api } from './lib/api.js';
  import { installServerPreferences } from './lib/preference-store.js';
  import InsecureBanner from './components/InsecureBanner.svelte';
  import Setup from './screens/Setup.svelte';
  import Login from './screens/Login.svelte';
  import Settings from './screens/Settings.svelte';
  import TrainingView from './training/TrainingView.svelte';

  // Recorded sets stay here, so they survive the training screen while a sign-in is renewed.
  const sets = $state([]);

  // After sign-in, preferences come from the server before the training screen reads them.
  let preferences = $state('idle'); // idle | loading | ready
  $effect(() => {
    if (!session.authenticated) {
      preferences = 'idle';
      return;
    }
    if (preferences !== 'idle') return;
    preferences = 'loading';
    installServerPreferences().finally(() => {
      if (session.authenticated) preferences = 'ready';
    });
  });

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
            : preferences === 'ready'
              ? 'training'
              : 'loading',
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

<!-- The app header. The training screen adds its links (nav) and buttons (tools). -->
{#snippet header(nav, tools)}
  <header>
    <a href="#/" class="logo" aria-label="RepLens Training">
      <svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
        <path d="M20 0A20 20 0 0 1 40 20H36A16 16 0 0 0 20 4ZM40 23A20 20 0 0 1 20 40V36A16 16 0 0 0 36 23ZM17 40A20 20 0 0 1 0 20H4A16 16 0 0 0 17 36ZM0 17A20 20 0 0 1 17 0V4A16 16 0 0 0 4 17Z" />
        <path fill-rule="evenodd" d="M14 10H23Q31 10 30 16Q29 21 24 22L29 29H22.5L18.5 23H17L15.5 29H10ZM18 18.5H22Q24.3 18.5 24.5 16.5Q24.8 14.5 22 14.5H19Z" />
      </svg>RepLens
    </a>
    {#if view === 'training' || view === 'settings'}
      <nav>
        <a href="#/">Training</a>{@render nav?.()}
        <a href="#/einstellungen">Einstellungen</a>
        <button type="button" onclick={logout}>Abmelden</button>
      </nav>
      {@render tools?.()}
    {/if}
  </header>
{/snippet}

<main>
  <InsecureBanner />
  {#if view === 'training'}
    <TrainingView {header} {sets} />
  {:else}
    {@render header()}
    {#if view === 'loading'}
      <p role="status">RepLens wird geladen.</p>
    {:else if view === 'setup'}
      <Setup />
    {:else if view === 'login'}
      <Login />
    {:else}
      <Settings />
    {/if}
  {/if}
</main>
