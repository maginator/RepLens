<script>
  import { untrack } from 'svelte';
  import Icon from './components/Icon.svelte';
  import Help from './components/Help.svelte';
  import DraftBar from './training/DraftBar.svelte';
  import { Training, readDestination } from './lib/training.svelte.js';
  import { session, refreshSession } from './lib/session.svelte.js';
  import { route, navigate } from './lib/router.svelte.js';
  import { api } from './lib/api.js';
  import { installServerPreferences } from './lib/preference-store.js';
  import InsecureBanner from './components/InsecureBanner.svelte';
  import Setup from './screens/Setup.svelte';
  import Login from './screens/Login.svelte';
  import Settings from './screens/Settings.svelte';
  import TrainingView from './training/TrainingView.svelte';
  import { t } from '../../shared/i18n.js';
  import { ui, applyServerLanguage } from './lib/i18n.svelte.js';
  import ReviewDialog from './training/ReviewDialog.svelte';

  let workout = $state(new Training(null));
  let reviewOpen = $state(false);
  let training = $state();
  let help = $state();
  const planOpen = $derived(route.section === 'plan' && route.name === 'training');
  let loggingOut = $state(false);
  let logoutError = $state('');

  $effect(() => {
    if (!session.authenticated || workout.sent || !workout.sets.length) return;
    const snapshot = workout.snapshot();
    untrack(() => { void workout.save(snapshot); });
  });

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
    Promise.all([installServerPreferences(),readDestination().catch(()=>null)]).then(([,target])=>{
      applyServerLanguage();
      if(!workout.sets.length) workout.destination = target;
    }).finally(() => {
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
          : preferences !== 'ready'
            ? 'loading'
            : route.name === 'settings' ? 'settings' : 'training',
  );

  const relogin = $derived(view === 'training' && !session.authenticated);
  $effect(() => {
    view;
    reviewOpen = false;
  });

  async function logout() {
    if (loggingOut) return;
    loggingOut = true;
    logoutError = '';
    try {
      training?.endRunning();
      if (!(await workout.save())) {
        logoutError = t('app.logoutHeld');
        return;
      }
      await api('POST', '/api/logout');
      kept = false;
      session.authenticated = false;
      workout = new Training(null);
      navigate('training');
    } catch {
      logoutError = t('app.logoutFailed');
    } finally {
      loggingOut = false;
    }
  }
</script>

<main>
  <!-- Keep the workout and settings form state outside the translated shell. -->
  {#key ui.code}
  <InsecureBanner />
  <header class="appHeader">
    <a href="#/" class="logo" aria-label={t('app.home')}>
      <svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
        <path d="M20 0A20 20 0 0 1 40 20H36A16 16 0 0 0 20 4ZM40 23A20 20 0 0 1 20 40V36A16 16 0 0 0 36 23ZM17 40A20 20 0 0 1 0 20H4A16 16 0 0 0 17 36ZM0 17A20 20 0 0 1 17 0V4A16 16 0 0 0 4 17Z" />
        <path fill-rule="evenodd" d="M14 10H23Q31 10 30 16Q29 21 24 22L29 29H22.5L18.5 23H17L15.5 29H10ZM18 18.5H22Q24.3 18.5 24.5 16.5Q24.8 14.5 22 14.5H19Z" />
      </svg>RepLens
    </a>
    {#if view === 'training' || view === 'settings'}
      <nav aria-label={t('app.navigation')}>
        <a href="#/" aria-current={view === 'training' && !planOpen ? 'page' : undefined}>{t('app.training')}</a>
        <a href="#/plan" aria-disabled={workout.busy} onclick={(e) => workout.busy && e.preventDefault()} aria-current={planOpen ? 'page' : undefined}>{t('app.plan')}</a>
        <button id="reviewOpen" disabled={workout.busy || !workout.sets.length} onclick={() => (reviewOpen = true)}>
          {t('app.review')} <span id="setCount">{workout.sets.length}</span>
        </button>
        <a href="#/einstellungen" aria-current={view === 'settings' ? 'page' : undefined}>{t('app.settings')}</a>
      </nav>
      <div class="utilities">
        <button aria-label={t('app.help')} title={t('app.help')} aria-haspopup="dialog" onclick={() => help.show(training?.helpTexts())}>
          <Icon name="help" />
        </button>
        <button aria-label={t('app.logout')} title={t('app.logout')} disabled={loggingOut} onclick={logout}><Icon name="logout" /></button>
      </div>
    {/if}
  </header>
  {#if view === 'training' || view === 'settings'}
    <Help bind:this={help} />
    {#key workout}
      {#key view}
        <ReviewDialog bind:open={reviewOpen} sets={workout.sets} {workout} inSettings={view === 'settings'}
          onNew={target => {workout = new Training(target); reviewOpen = false; navigate('training');}} />
      {/key}
    {/key}
  {/if}
  {#if logoutError}<p role="alert">{logoutError}</p>{/if}
  {#if session.error}<p role="alert">{session.error} <button onclick={refreshSession}>{t('app.retry')}</button></p>{/if}
  {#if view === 'training'}
    {#key workout}
    <DraftBar {workout} onResume={item => workout = item} />
    <TrainingView
      bind:this={training}
      {planOpen}
      {workout} sets={workout.sets}
      finished={workout.sent}
      onReviewOpen={() => (reviewOpen = true)}
    />
    {/key}
    {#if relogin}
      <dialog id="relogin" aria-label={t('login.title')} oncancel={(e) => e.preventDefault()} {@attach (d) => d.showModal()}>
        <Login />
      </dialog>
    {/if}
  {:else}
    {#if view === 'loading'}
      {#if !session.error}<p role="status">{t('app.loading')}</p>{/if}
    {:else if view === 'setup'}
      <Setup />
    {:else if view === 'login'}
      <Login />
    {/if}
  {/if}
  {/key}
  {#if view === 'settings'}<Settings />{/if}
</main>
