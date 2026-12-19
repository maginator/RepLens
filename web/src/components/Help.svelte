<script>
  import Icon from './Icon.svelte';
  import { t } from '../../../shared/i18n.js';
  let dialog;
  let texts = $state();
  export function show(current) {
    texts = current;
    dialog.showModal();
  }
</script>

<dialog bind:this={dialog} aria-labelledby="helpTitle">
  <div class="row">
    <h2 id="helpTitle">{t('help.title')}</h2>
    <button aria-label={t('common.close')} onclick={() => dialog.close()}><Icon name="close" /></button>
  </div>
<details>
  <summary>{t('help.setup.title')}</summary>
  {#if texts?.guide}<p id="guide">{texts.guide}</p>{/if}
  <p>{t('help.setup.sources')}</p>
  <p>{t('help.setup.framing')}</p>
  <ol>
    {#each ['camera', 'side', 'scale', 'profile', 'start'] as step (step)}<li>{t('help.setup.steps.' + step)}</li>{/each}
  </ol>
</details>
<details>
  <summary>{t('help.measured.title')}</summary>
  {#if texts?.limits}<p id="limits">{texts.limits}</p>{/if}
  <p>{t('help.measured.timing')}</p>
  <p>{t('help.measured.limits')}</p>
  <p>{t('help.measured.privacy')}</p>
</details>
  <details>
    <summary>{t('help.plan.title')}</summary>
    <p>{t('help.plan.access')}</p>
    <p>{t('help.plan.progress')}</p>
  </details>
</dialog>

<style>
  dialog {
    width: min(94%, 610px);
    max-height: 85dvh;
    padding: clamp(18px, 4vw, 30px);
    border-radius: 20px;
    background: var(--panel);
    border: 1px solid var(--line);
    color: var(--ink);
  }
  dialog::backdrop { background: #070910cf; backdrop-filter: blur(6px); }
  .row { margin-bottom: 16px; }
  button { display: grid; place-items: center; padding: 8px; min-height: 36px; }
  details:last-child { padding-bottom: 0; }
  ol { padding-left: 22px; }
</style>
