<script>
  import { api, errorText } from '../lib/api.js';
  import { t } from '../../../shared/i18n.js';
  import { refreshSession } from '../lib/session.svelte.js';
  import { navigate } from '../lib/router.svelte.js';

  let code = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);


  async function submit(event) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      await api('POST', '/api/setup', { code, password });
      password = '';
      await refreshSession();
      navigate('training');
    } catch (e) {
      error = errorText(e, {}, 'setup.failed');
    } finally {
      busy = false;
    }
  }
</script>

<section>
  <h1>{t('setup.title')}</h1>
  <p class="small">
    {t('setup.hintBefore')}<code>REPLENS_SETUP_CODE</code>{t('setup.hintAfter')}
  </p>
  <form onsubmit={submit}>
    <label>{t('setup.code')}<input bind:value={code} autocomplete="off" autocapitalize="characters" required /></label>
    <label>
      {t('setup.password')}
      <input type="password" bind:value={password} autocomplete="new-password" minlength="10" required />
    </label>
    <button class="primary" disabled={busy}>{t('setup.submit')}</button>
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
