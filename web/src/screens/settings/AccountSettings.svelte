<script>
  import { api, errorText } from '../../lib/api.js';
  import { t, languages } from '../../../../shared/i18n.js';
  import { ui, chooseLanguage } from '../../lib/i18n.svelte.js';

  import { accountHeight, saveHeight } from '../../../../shared/preferences.js';

  let height = $state(accountHeight());
  let saving = $state(false);
  let result = $state('');
  let stored = $state(false);

  async function save(event) {
    event.preventDefault();
    saving = true;
    const value = height ?? null;
    stored = await saveHeight(value);
    result = t(stored ? (value === null ? 'account.heightRemoved' : 'account.heightSaved') : 'account.heightFailed');
    saving = false;
  }

  const MESSAGES = { 'wrong-password': 'account.wrongPassword', 'weak-password': 'account.weakPassword' };

  let languageError = $state('');
  let languageBusy = $state(false);
  async function pickLanguage(event) {
    const select = event.currentTarget;
    languageBusy = true;
    languageError = '';
    message = '';
    result = '';
    if (!(await chooseLanguage(select.value))) {
      select.value = ui.code;
      languageError = t('account.languageFailed');
    }
    languageBusy = false;
  }

  let current = $state('');
  let next = $state('');
  let message = $state('');
  let failed = $state(false);
  let busy = $state(false);

  async function change(event) {
    event.preventDefault();
    busy = true;
    try {
      await api('POST', '/api/password', { current, next });
      current = '';
      next = '';
      failed = false;
      message = t('account.passwordChanged');
    } catch (e) {
      failed = true;
      message = errorText(e, MESSAGES, 'account.passwordFailed');
    } finally {
      busy = false;
    }
  }
</script>

<!-- Recreate the translated controls while retaining the unsaved form values. -->
{#key ui.code}
  <section>
    <h2>{t('account.title')}</h2>
    <label class="language">{t('account.language')}
      <select value={ui.code} disabled={languageBusy || busy || saving} onchange={pickLanguage}>
        {#each languages() as language (language.code)}<option value={language.code} lang={language.code}>{language.name}</option>{/each}
      </select>
    </label>
    {#if languageError}<p role="alert">{languageError}</p>{/if}
    <p>{t('account.heightHint')}</p>
    <form onsubmit={save}>
      <div class="heightRow">
        <label>{t('account.height')}
          <input id="height" type="number" min="90" max="240" step="1" inputmode="numeric" placeholder={t('account.optional')}
            disabled={saving} bind:value={height} oninput={() => result = ''} />
        </label>
        <button class="primary" disabled={saving}>{t('account.saveHeight')}</button>
      </div>
      {#if result}<p role={stored ? 'status' : 'alert'}>{result}</p>{/if}
    </form>
    <h3>{t('account.passwordTitle')}</h3>
    <form onsubmit={change}>
      <label>{t('account.currentPassword')}<input type="password" bind:value={current} autocomplete="current-password" required /></label>
      <label>
        {t('account.newPassword')}
        <input type="password" bind:value={next} autocomplete="new-password" minlength="10" required />
      </label>
      <div class="actions"><button class="primary" disabled={busy}>{t('account.changePassword')}</button></div>
      {#if message}<p role={failed ? 'alert' : 'status'}>{message}</p>{/if}
    </form>

  </section>
{/key}

<style>
  .language { max-width: 260px; margin-bottom: 8px; }
  .heightRow { display: flex; flex-wrap: wrap; align-items: end; gap: 12px; }
  #height { width: 100%; }
  .heightRow label { flex: 1 1 140px; }
</style>
