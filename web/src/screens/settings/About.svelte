<script>
  import { t } from '../../../../shared/i18n.js';
</script>

<section>
  <h2>{t('about.title')}</h2>
  <p>{t('about.version', { version: __REPLENS_VERSION__ })}</p>
  <h3>{t('about.tech')}</h3>
  <p><a href="https://github.com/maginator/RepLens" target="_blank" rel="noopener">{t('about.source')}</a> · GNU AGPL-3.0</p>
  <p>
    {t('about.inspiredBy')}
    <a href="https://arshmankhalid.com/claude-workout/" target="_blank" rel="noopener noreferrer"
      >{t('about.inspiration')}</a
    >{t('about.mediapipe')}
  </p>
  <p><a href="./vendor/LICENSE.txt" target="_blank" rel="noopener">{t('about.apache')}</a></p>
</section>
