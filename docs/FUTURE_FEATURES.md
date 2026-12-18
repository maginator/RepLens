# Bewegungsanalyse in RepLens

Stand des Feature-Branches für 0.5.0. Die folgenden Erweiterungen sind Ideen für spätere Versionen.

## Was heute gemessen wird

RepLens verwendet den Pose Landmarker von MediaPipe für eine Person. Ein Bewegungsprofil bestimmt, welche Körperpunkte auf welcher Seite relevant sind. Die Winkel stammen aus dem zweidimensionalen Kamerabild. Bei Curls bilden Schulter, Ellbogen und Handgelenk den Ellbogenwinkel.

Mit Größenkalibrierung entspricht der angezeigte Weg dem Unterschied zwischen höchster und tiefster Position des Referenzpunkts innerhalb der erfassten Wiederholung. Bei Curls ist das das Handgelenk, bei Kniebeugen die Hüfte. Ein Hub um 30 cm mit anschließender Rückkehr ergibt ungefähr 30 cm. Die Länge der gekrümmten Bahn, die Tiefe im Raum und die Position der Hantel selbst bleiben unbekannt. Das Gewicht stammt aus dem Plan oder einer Eingabe.

Die automatische Zuordnung nutzt Übungs-ID, Namen und Zielart aus openGym. Bei Unsicherheit entscheidet der Nutzer. Drei Wiederholungen oder drei Sekunden Halten passen die Grenzen des gewählten Profils an. Das Kamerabild allein bestimmt heute keine Übung.

## Ideen für die nächsten Versionen

| Funktion | Heute | Möglicher nächster Schritt | Wie wir das überprüfen können |
| --- | --- | --- | --- |
| Gelenkwinkel | Aktiver Winkel und Winkelkurve, bei Liegestützen auch Unterarm zur Senkrechten | Weitere profilabhängige Winkel mit Referenzlinien einblenden | Mit manuell markierten Einzelbildern in mehreren Kameraansichten vergleichen |
| Konzentrische und exzentrische Dauer | Dauer beider Bewegungsphasen bis zum Umkehrpunkt und zurück | Pro Profil benennen, welche Phase der konzentrischen bzw. exzentrischen Bewegung entspricht. Pausen getrennt ausweisen | Curls beginnen beim Heben, Kniebeugen beim Senken. Beides mit annotierten Zeitpunkten testen |
| Geschwindigkeitsverlust | Vergleich der Dauer der ersten und letzten Wiederholung | Mittlere Winkelgeschwindigkeit der konzentrischen Phase in Grad pro Sekunde mit den ersten vergleichbaren Wiederholungen vergleichen | Bei kürzerem Bewegungsumfang, Verdeckung oder nur einer Wiederholung keinen Trend melden. Der Wert allein belegt keine Ermüdung |
| Bewegungsumfang (ROM) | Minima, Maxima und mittlerer Umfang der gezählten Wiederholungen | Teilbewegungen separat markieren und mit der persönlichen Kalibrierung vergleichen | Vollständige, bewusst verkürzte und unterbrochene Wiederholungen getrennt testen |
| Bewegungssymmetrie | Eine gewählte Seite wird ausgewertet | Bei beidseitigen Übungen Winkelverlauf und Zeitversatz zwischen links und rechts vergleichen | Nur bei gut sichtbaren Seiten und geeigneter Perspektive auswerten. Einarmiges Rudern ausnehmen |
| Oberkörperbewegung | Rumpfneigung bei Crunches und Gelenkvergleich beim Kalibrieren | Bei Curls die Änderung der Rumpfneigung gegenüber der Startposition anzeigen | Kamera stabil halten, kontrollierte Neigung und Perspektivwechsel getrennt prüfen |
| Isometrische Haltezeiten | Planks, Seitstütz und statisches Seitheben zählen die Zeit im Zielbereich | Bei dynamischen Übungen ruhige Abschnitte am Umkehrpunkt separat messen | Kurze Richtungswechsel, echte Pausen und fehlende Bilder unterscheiden. Die Kamera kann Muskelspannung oder Absicht nicht feststellen |
| Tracking-Konfidenz | Sichtbarkeit der benötigten Gelenke steuert Zählung und Unterbrechungen | Zeitanteil mit verwertbaren Gelenkpunkten und längste Unterbrechung je Satz ausweisen | Mit verdeckten Gelenken und wechselnder Bildrate testen. Die Sichtbarkeit ist keine Wahrscheinlichkeit für eine richtige Ausführung |

## Zwei eigenständige Erweiterungen

**Hantelbahn.** Für eine direkte Messung wäre ein zusätzlicher Detektor oder ein gut sichtbarer Marker an der Hantel nötig. Zuerst eine getrennte 2D-Bahn in der Bildebene prototypisieren. Erkennungsausfälle kennzeichnen. Für metrische Angaben eine Referenz auf derselben Tiefenebene verwenden. Die bisherige Handgelenkmessung bleibt separat beschriftet.

**Übungsvorschläge aus dem Video.** Die aktuelle Routine kann die Kandidaten einschränken. Aus mehreren Bewegungszyklen ließen sich Gelenke, Richtung, Rumpflage und Tempo vergleichen. Bei ähnlichen Varianten wie Hammer- und Bizepscurl die Auswahl offenlassen. Ein Vorschlag darf ohne Bestätigung weder eine Übung wechseln noch Sätze unter einer anderen openGym-ID verbuchen.

## Reihenfolge für einen ersten Versuch

1. Messqualität sichtbar machen und unterbrochene Bewegungen von Teilwiederholungen unterscheiden.
2. Bewegungsphasen, Pausen und Geschwindigkeitsverlauf mit denselben Testsequenzen auswerten.
3. Symmetrie und Rumpfbewegung nur für geeignete Profile und Kameraperspektiven freischalten.
4. Übungsvorschläge und direkte Hantelverfolgung getrennt evaluieren.

Für alle Ideen gilt, dass die Bildauswertung lokal bleiben soll. Zum Testen bevorzugt synthetische Gelenkfolgen und ausdrücklich freigegebene Aufnahmen verwenden.
