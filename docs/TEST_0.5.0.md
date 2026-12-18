# RepLens 0.5.0 selbst testen

Die folgenden Schritte funktionieren ohne Versand an openGym. Zum Testen der Kamera und der Entwürfe genügt der Standardplan.

## Start

**Vor dem ersten Start mit bestehenden Daten** RepLens beenden und den gesamten Ordner `data` sichern. Beim Start wird die Datenbank auf Schema 2 aktualisiert. Für einen frischen Test legt RepLens den Ordner selbst an.

1. Im Ordner des Branches `replens-selfhost` auf dem Mac `Start.command` öffnen. Das Terminal offen lassen. Beim ersten Start stehen der Einrichtungscode im Terminal und die Einrichtung im Browser bereit.
2. Unter „Einstellungen“ → „Über RepLens“ die Version **0.5.0** prüfen.
3. Optional Kamera und openGym einrichten. Für den Planimport reichen Leserechte. Wer bereits einen eigenen Plan hat, lädt ihn über „Trainingsplan“ → „Plan aus openGym“ und wählt „Plan übernehmen“.

## Navigation und Kalibrierung

- [ ] Unter „Einstellungen“ → „Konto“ die Körpergröße speichern und nach dem Neuladen prüfen. Unter „Training“ → „Live-Optionen“ sollte die Größe neben dem Maßstab erscheinen.
- [ ] Im Training das Fragezeichen öffnen. Den Hinweis zur aktuellen Übung prüfen und die Hilfe mit Escape schließen.
- [ ] Bei verbundener Kamera „Trainingsplan“ öffnen. „Kamera aktiv“ sollte sichtbar sein. Eine Übung wählen und prüfen, ob die Vorschau ohne erneutes Verbinden erscheint.

## Ein Probesatz

- [ ] Eine Übung wählen, Gewicht einstellen und die Kamera verbinden. Einen Satz starten, einige Wiederholungen machen und beenden.
- [ ] „Entwurf gespeichert“ abwarten. Über die Navigation zu „Einstellungen“ und zurück zu „Training“ wechseln. Plan, Übung, Gewicht, Sätze und Auswertung sollten erhalten bleiben. Die Kamera erneut verbinden, wenn du weitertrainieren möchtest.
- [ ] „Abschluss“ öffnen, Gewicht und Wiederholungen ändern, Dialog schließen und auf „Entwurf gespeichert“ warten.
- [ ] Die Seite neu laden und „Fortsetzen“ wählen. Im Abschluss prüfen, ob die korrigierten Werte übernommen wurden. Die automatisch erkannten Werte bleiben in der Auswertung separat sichtbar.
- [ ] Die Seite erneut laden, den Testentwurf über „Verwerfen“ löschen und prüfen, ob er nach dem nächsten Neuladen verschwunden bleibt.

## Optional mit einem separaten openGym-Testkonto

- [ ] Mit einem abgeschlossenen Satz den Abschlussdialog öffnen. Die vollständige Zieladresse prüfen.
- [ ] In einem zweiten Tab den openGym-Zugang erneut speichern. Im ersten Tab den Versand versuchen. RepLens muss vor der Übertragung eine neue Bestätigung verlangen. Auch ein neues Token für dieselbe Adresse gilt als Änderung.
- [ ] Nur wenn das Training wirklich im Testkonto landen soll, das neue Ziel bestätigen und erneut senden. Danach genau einen Eintrag in openGym und keinen offenen Entwurf in RepLens erwarten.

Bei Problemen helfen die Version, der zuletzt ausgeführte Schritt und die angezeigte Fehlermeldung. Zugangsdaten, Einrichtungscodes und Stream-Links aus Screenshots entfernen.
