<script>
  import { api, errorText } from '../lib/api.js';
  import { t } from '../../../shared/i18n.js';
  import { refreshSession } from '../lib/session.svelte.js';

  let password = $state('');
  let error = $state('');
  let busy = $state(false);


  async function submit(event) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      await api('POST', '/api/login', { password });
      password = '';
      await refreshSession();
    } catch (e) {
      error = errorText(e, {}, 'login.failed');
    } finally {
      busy = false;
    }
  }
</script>

<section>
  <h1>{t('login.title')}</h1>
  <form onsubmit={submit}>
    <label>{t('login.password')}<input type="password" bind:value={password} autocomplete="current-password" required /></label>
    <button class="primary" disabled={busy}>{t('login.submit')}</button>
    {#if error}<p role="alert">{error}</p>{/if}
  </form>
</section>

<style>
  form {
    display: grid;
    gap: 14px;
    max-width: 420px;
  }
</style>
