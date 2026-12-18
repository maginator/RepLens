<script>
  import Icon from './Icon.svelte';
  let dialog;
  let texts = $state();
  export function show(current) {
    texts = current;
    dialog.showModal();
  }
</script>

<dialog bind:this={dialog} aria-labelledby="helpTitle">
  <div class="row">
    <h2 id="helpTitle">Hilfe</h2>
    <button aria-label="Schließen" onclick={() => dialog.close()}><Icon name="close" /></button>
  </div>
<details>
  <summary>Kamera aufstellen und Training starten</summary>
  {#if texts?.guide}<p id="guide">{texts.guide}</p>{/if}
  <p>
    Wähle „IP-Kamera“ für einen Netzwerkstream oder „Webcam“ für eine lokale Kamera. Unter
    „Live-Optionen“ wählst du Gerät, Bildformat und Körperseite.
  </p>
  <p>
    „Original“ zeigt den gesamten Stream. Für ein unbeschnittenes Hochformat die Kamera seitlich
    aufstellen und das Bild um 90° drehen. „9:16 · Zuschnitt“ entfernt dagegen die Seiten eines
    Querbilds.
  </p>
  <ol>
    <li>
      Kamera stabil aufstellen und den Bildausschnitt während des Satzes beibehalten. Nur eine
      Person im Bild. Übung wählen und Ausrichtung vor der Kalibrierung prüfen.
    </li>
    <li>
      Prüfe, ob die grünen Linien auf der richtigen Körperseite liegen. Links und rechts
      beziehen sich auf die trainierende Person. Bei einer falschen Zuordnung die Seite manuell
      wählen.
    </li>
    <li>
      Optional unter „Einstellungen → Konto“ die Körpergröße speichern. Im Training unter „Live-Optionen“ „Maßstab in cm“ drücken. In derselben Entfernung wie
      beim Training aufrecht stehen, vom Kopf bis zu den Füßen im Bild. Die App schätzt den
      Maßstab aus Augenhöhe und Fersenposition. Nach einem Kamerawechsel, Zoom oder
      Standortwechsel erneut kalibrieren.
    </li>
    <li>
      Unter „Bewegungsprofil · Kalibrieren“ kannst du drei Wiederholungen vormachen oder die
      Zielposition drei Sekunden halten. „Übernehmen“ speichert deine persönlichen Werte für
      diese Übung und Seitenwahl auf dem RepLens-Server.
    </li>
    <li>
      „Satz starten“ drücken, in Position gehen und die Startposition kurz halten. Mit „Satz
      beenden“ oder der Leertaste auswerten. RepLens speichert abgeschlossene Sätze als Entwurf.
      Warte vor dem Neuladen auf „Entwurf gespeichert“.
    </li>
  </ol>
</details>
<details>
  <summary>Was wird gemessen?</summary>
  {#if texts?.limits}<p id="limits">{texts.limits}</p>{/if}
  <p>
    Bei Planks, Seitstütz und statischem Seitheben wird die Zeit im Zielbereich summiert. Bei
    Liegestützen zeigt die gestrichelte Linie die Senkrechte im Bild. Die Auswertung misst den
    Unterarm am tiefsten erkannten Punkt jeder Wiederholung. Beim Crunch wird die Änderung der
    Rumpfneigung gegenüber der liegenden Position gezählt. Die Dauer der beiden Phasen reicht
    vom Verlassen des Startbereichs bis zum größten Ausschlag und von dort zurück in den
    Startbereich. Kurze Haltephasen können in die Zeiten einfließen. Die Kurve zeigt den
    geglätteten Gelenkwinkel in der Bildebene.
  </p>
  <p>
    Der Weg ist der geschätzte vertikale Ausschlag des angegebenen Körperpunkts. Perspektive,
    Verdeckung und Abstand zur Kamera beeinflussen alle Werte. Die App erkennt weder Gewicht
    noch Hantelposition. Die Zählschwellen sind technische Heuristiken und keine
    Bewegungsvorgaben oder Bewertung der Übungsausführung.
  </p>
  <p>
    Die Kamera bleibt während der Auswertung für den nächsten Satz an, bis du sie ausschaltest.
    RepLens verarbeitet das Bild lokal, ohne Ton oder Videoaufzeichnung. „Kamera aus“ beendet
    den Empfang. Die Aufnahmeeinstellungen der Kamera bleiben unverändert.
  </p>
</details>
  <details>
    <summary>Trainingsplan und openGym</summary>
    <p>Hinterlege den Zugang unter „Einstellungen → openGym“. Unter „Trainingsplan“ kannst du dann Routinen abrufen und Bewegungsprofile zuordnen. Wähle eine Übung, um sie im Training zu öffnen.</p>
    <p>Für den Fortschritt zählt jeder geplante Satz mit einem Wert über null, bei einseitigen Übungen je Seite. Unter „Abschluss“ kannst du Werte prüfen, eine CSV exportieren und das Training an openGym senden.</p>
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
