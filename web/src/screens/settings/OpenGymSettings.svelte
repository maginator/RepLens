<script>
  import { api, errorText } from '../../lib/api.js';
  import { t } from '../../../../shared/i18n.js';

  let configured = $state(false);
  let saved = $state({ base: '', insecure: false });
  let base = $state('');
  let token = $state('');
  let message = $state('');
  let failed = $state(false);
  let busy = $state(false);

  const insecure = $derived(/^http:/i.test(base.trim()) || (configured && saved.insecure && base === saved.base));

  const MESSAGES = {
    invalid: 'opengym.invalid',
    unauthorized: 'opengym.unauthorized',
    forbidden: 'opengym.forbidden',
    'not-found': 'opengym.notFound',
    'secret-unreadable': 'opengym.unreadable',
    'not-configured': 'opengym.notConfigured',
  };

  function describe(e) {
    return errorText(e, MESSAGES, 'opengym.unreachable');
  }

  function apply(data) {
    configured = data.configured === true;
    saved = { base: data.base ?? '', insecure: data.insecure === true };
    base = saved.base;
  }

  async function run(action, success) {
    busy = true;
    message = '';
    failed = false;
    try {
      const done = await action();
      message = success(done);
    } catch (e) {
      failed = true;
      message = describe(e);
    } finally {
      busy = false;
    }
  }

  $effect(() => {
    api('GET', '/api/opengym').then(apply, () => {});
  });

  const save = (event) => {
    event.preventDefault();
    return run(
      async () => {
        const data = await api('PUT', '/api/opengym', { base: base.trim(), token: token.trim() });
        token = '';
        apply(data);
      },
      () => t('opengym.saved'),
    );
  };
  const test = () => run(() => api('POST', '/api/opengym/test'), () => t('opengym.tested'));
  const remove = () =>
    run(
      async () => {
        apply(await api('DELETE', '/api/opengym'));
        token = '';
      },
      () => t('opengym.removed'),
    );
</script>

<section>
  <h2>openGym</h2>
  <p>{t(configured ? 'opengym.configured' : 'opengym.intro')}</p>
  <form onsubmit={save}>
    <label>
      {t('opengym.base')}
      <input bind:value={base} placeholder="https://opengym.example.org" autocomplete="off" required />
    </label>
    <label>
      {t('opengym.token')}
      <input
        type="password"
        bind:value={token}
        placeholder={configured ? t('opengym.tokenStored') : 'ogt_…'}
        autocomplete="off"
        required
      />
    </label>
    {#if insecure}
      <p class="small" role="note">
        {t('opengym.insecure')}
      </p>
    {/if}
    <div class="actions">
      <button class="primary" disabled={busy}>{t('opengym.save')}</button>
      {#if configured}
        <button type="button" onclick={test} disabled={busy}>{t('opengym.test')}</button>
        <button type="button" onclick={remove} disabled={busy}>{t('opengym.disconnect')}</button>
      {/if}
    </div>
    {#if message}<p role={failed ? 'alert' : 'status'}>{message}</p>{/if}
  </form>
</section>
