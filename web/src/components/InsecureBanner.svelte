<script>
  const insecure = location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(location.hostname);
</script>

{#if insecure}
  <p class="banner" role="alert">
    Diese Verbindung ist nicht verschlüsselt. Die Webcam funktioniert so nicht, und die Anmeldung ist ungeschützt.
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
