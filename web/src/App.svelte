<script>
  import { session, refreshSession } from './lib/session.svelte.js';
  import { route, navigate } from './lib/router.svelte.js';
  import { api } from './lib/api.js';
  import { installServerPreferences } from './lib/preference-store.js';
  import { uuid } from './lib/uuid.js';
  import InsecureBanner from './components/InsecureBanner.svelte';
  import Setup from './screens/Setup.svelte';
  import Login from './screens/Login.svelte';
  import Settings from './screens/Settings.svelte';
  import TrainingView from './training/TrainingView.svelte';
  import ReviewDialog from './training/ReviewDialog.svelte';

  // Recorded sets stay here, so they survive the training screen while a sign-in is renewed.
  const sets = $state([]);
  // The training for openGym: its ID stays the same in this tab until „Neues Training“.
  const workout = $state({ id: 'replens-' + uuid(), sent: false });
  let reviewOpen = $state(false);
  let training = $state(); // the mounted TrainingView

  // When the session ends on the training screen, the screen stays and the login opens as a
  // dialog above it. kept: the training screen was shown with a valid session.
  let kept = $state(false);
  $effect(() => {
    if (route.name !== 'training') kept = false;
    else if (session.authenticated) kept = preferences === 'ready';
  });

  // After sign-in, preferences come from the server before the training screen reads them.
  let preferences = $state('idle'); // idle | loading | ready
  $effect(() => {
    if (!session.authenticated) {
      if (!kept) preferences = 'idle';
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
          ? kept && route.name === 'training'
            ? 'training'
            : 'login'
          : route.name === 'settings'
            ? 'settings'
            : preferences === 'ready'
              ? 'training'
              : 'loading',
  );

  const relogin = $derived(view === 'training' && !session.authenticated);
  $effect(() => {
    if (view !== 'training') reviewOpen = false;
  });

  async function logout() {
    kept = false;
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
    <TrainingView
      bind:this={training}
      {header}
      {sets}
      finished={workout.sent}
      onReviewOpen={() => (reviewOpen = true)}
    />
    <ReviewDialog bind:open={reviewOpen} {sets} {workout} onNew={() => training?.reset()} />
    {#if relogin}
      <dialog id="relogin" aria-label="Anmelden" oncancel={(e) => e.preventDefault()} {@attach (d) => d.showModal()}>
        <Login />
      </dialog>
    {/if}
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
