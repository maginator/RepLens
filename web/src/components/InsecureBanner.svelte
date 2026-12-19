<script>
  import { t } from '../../../shared/i18n.js';
  const insecure = location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(location.hostname);
</script>

{#if insecure}
  <p class="banner" role="alert">
    {t('app.insecure')}
  </p>
{/if}

<style>
  .banner {
    margin: 12px 0 0;
    padding: 10px 14px;
    border: 1px solid var(--lime);
    border-radius: 10px;
    color: var(--ink);
  }
</style>
