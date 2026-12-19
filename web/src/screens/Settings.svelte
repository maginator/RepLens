<script>
  import { route } from '../lib/router.svelte.js';
  import Icon from '../components/Icon.svelte';
  import OpenGymSettings from './settings/OpenGymSettings.svelte';
  import CameraSettings from './settings/CameraSettings.svelte';
  import AccountSettings from './settings/AccountSettings.svelte';
  import About from './settings/About.svelte';
  import { ui } from '../lib/i18n.svelte.js';
  import { t } from '../../../shared/i18n.js';

  const pages = [
    { id: 'konto', label: 'settings.account', component: AccountSettings },
    { id: 'kameras', label: 'settings.cameras', component: CameraSettings },
    { id: 'opengym', label: 'settings.opengym', component: OpenGymSettings },
    { id: 'info', label: 'settings.about', component: About },
  ];
  const current = $derived(pages.find((p) => p.id === route.section) ?? pages[0]);
</script>

<div class="pageShell">
  {#key ui.code}
    <h1 class="pageTitle">{t('settings.title')}</h1>
  {/key}
  <div class="settingsLayout">
    {#key ui.code}
      <div role="navigation" aria-label={t('settings.sections')}>
        {#each pages as page (page.id)}
          <a href={'#/einstellungen/' + page.id} aria-current={page === current ? 'page' : undefined}>
            <Icon name={page.id} size={19} />{t(page.label)}
          </a>
        {/each}
      </div>
    {/key}
    <div class="panel">
      <current.component />
    </div>
  </div>
</div>

<style>
  .settingsLayout {
    display: grid;
    grid-template-columns: minmax(185px, 24%) minmax(0, 1fr);
    gap: clamp(20px, 3vw, 42px);
    align-items: start;
  }
  [role=navigation] { display: grid; gap: 5px; }
  [role=navigation] a {
    display: flex;
    gap: 12px;
    align-items: center;
    color: var(--soft);
    font-weight: 580;
    text-decoration: none;
    padding: 14px 16px;
    border-radius: 12px;
  }
  [role=navigation] a:hover { background: var(--panel); color: var(--ink); }
  [role=navigation] a[aria-current] { color: var(--lime); background: #30221e; }
  .panel {
    background: var(--panel);
    border-radius: 18px;
    border: 1px solid var(--line);
    padding: clamp(18px, 3vw, 34px);
  }
  .panel :global(h2) { font-size: 23px; margin-bottom: 6px; }
  .panel :global(h3) { border-top: 1px solid var(--line); padding-top: 24px; margin: 28px 0 16px; }
  .panel :global(p) { color: var(--soft); font-size: 14px; line-height: 1.6; margin-bottom: 12px; }
  .panel :global(form) { display: grid; gap: 16px; margin-top: 18px; }
  .panel :global(label), .panel :global(input), .panel :global(select) { min-width: 0; width: 100%; }
  .panel :global(.row label) { flex: 1 1 180px; }
  .panel :global(.actions button) { font-size: 14px; min-height: 42px; }
  .panel :global([role=status]) { color: var(--cyan); margin: 0; }
  .panel :global([role=alert]), .panel :global([role=note]) { color: #ffba97; margin: 0; }
  @media (max-width: 740px) {
    .settingsLayout { grid-template-columns: minmax(0, 1fr); gap: 16px; }
    [role=navigation] { grid-template-columns: repeat(4, 1fr); }
    [role=navigation] a { flex-direction: column; font-size: clamp(11px, 3vw, 14px); gap: 6px; padding: 10px 0; text-align: center; }
  }
</style>
