# Bewegungsanalyse in RepLens

Stand des Feature-Branches für 0.5.0. Die folgenden Erweiterungen sind Ideen für spätere Versionen.

## Was heute gemessen wird

RepLens verwendet den Pose Landmarker von MediaPipe für eine Person. Ein Bewegungsprofil bestimmt, welche Körperpunkte auf welcher Seite relevant sind. Die Winkel stammen aus dem zweidimensionalen Kamerabild. Bei Curls bilden Schulter, Ellbogen und Handgelenk den Ellbogenwinkel.

Mit Größenkalibrierung entspricht der angezeigte Weg dem Unterschied zwischen höchster und tiefster Position des Referenzpunkts innerhalb der erfassten Wiederholung. Bei Curls ist das das Handgelenk, bei Kniebeugen die Hüfte. Ein Hub um 30 cm mit anschließender Rückkehr ergibt ungefähr 30 cm. Die Länge der gekrümmten Bahn, die Tiefe im Raum und die Position der Hantel selbst bleiben unbekannt. Das Gewicht stammt aus dem Plan oder einer Eingabe.

Die automatische Zuordnung nutzt Übungs-ID, Namen und Zielart aus openGym. Bei Unsicherheit entscheidet der Nutzer. Drei Wiederholungen oder drei Sekunden Halten passen die Grenzen des gewählten Profils an. Das Kamerabild allein bestimmt heute keine Übung.

## Übersicht

Sortiert nach Priorität, innerhalb einer Priorität nach Aufwand.

| Funktion | Priorität | Aufwand |
| --- | --- | --- |
| [Tracking-Qualität](#tracking-qualität) | Voraussetzung | Gering |
| [Geschwindigkeitsverlust innerhalb eines Satzes](#geschwindigkeitsverlust-innerhalb-eines-satzes) | Hoch | Gering |
| [Konstanz des Bewegungsumfangs](#konstanz-des-bewegungsumfangs) | Hoch | Gering |
| [Bewegungssymmetrie links/rechts](#bewegungssymmetrie-linksrechts) | Hoch | Gering |
| [Erkennung von Ausweichbewegungen](#erkennung-von-ausweichbewegungen) | Hoch | Mittel |
| [Individuelle RIR-Schätzung](#individuelle-rir-schätzung) | Experimentell | Hoch |
| [Hantelbahn in 3D](#hantelbahn-in-3d) | Optional | Hoch |
| [Automatische Übungserkennung](#automatische-übungserkennung) | Optional | Hoch |
| [Weitere Gelenkwinkel](#weitere-gelenkwinkel) | Offen | Gering |
| [Konzentrische und exzentrische Phase](#konzentrische-und-exzentrische-phase) | Offen | Gering |
| [Ruhige Abschnitte in dynamischen Übungen](#ruhige-abschnitte-in-dynamischen-übungen) | Offen | Mittel |

„Voraussetzung“ heißt: Die Funktionen mit hoher Priorität brauchen diese Angabe, um unsichere Sätze zu erkennen. „Offen“ heißt: noch nicht priorisiert.

## Voraussetzung

### Tracking-Qualität

- **Heute:** Die Sichtbarkeit der benötigten Gelenke steuert Zählung und Unterbrechungen.
- **Nächster Schritt:** Zeitanteil mit verwertbaren Gelenkpunkten und längste Unterbrechung je Satz ausweisen. Unterbrochene Bewegungen von Teilwiederholungen unterscheiden.
- **Prüfen:** Mit verdeckten Gelenken und wechselnder Bildrate testen. Die Sichtbarkeit ist keine Wahrscheinlichkeit für eine richtige Ausführung.

## Priorität hoch

### Geschwindigkeitsverlust innerhalb eines Satzes

- **Heute:** Vergleich der Dauer der ersten und letzten Wiederholung.
- **Nächster Schritt:** Mittlere Winkelgeschwindigkeit der konzentrischen Phase in Grad pro Sekunde mit den ersten vergleichbaren Wiederholungen vergleichen.
- **Prüfen:** Bei kürzerem Bewegungsumfang, Verdeckung oder nur einer Wiederholung keinen Trend melden. Der Wert allein belegt keine Ermüdung.

### Konstanz des Bewegungsumfangs

- **Heute:** Minima, Maxima und mittlerer Umfang der gezählten Wiederholungen.
- **Nächster Schritt:** Streuung des Umfangs über den Satz ausweisen, Teilbewegungen separat markieren und mit der persönlichen Kalibrierung vergleichen.
- **Prüfen:** Vollständige, bewusst verkürzte und unterbrochene Wiederholungen getrennt testen.

### Bewegungssymmetrie links/rechts

- **Heute:** Eine gewählte Seite wird ausgewertet.
- **Nächster Schritt:** Bei beidseitigen Übungen Winkelverlauf und Zeitversatz zwischen links und rechts vergleichen.
- **Prüfen:** Nur bei gut sichtbaren Seiten und geeigneter Perspektive auswerten. Einarmiges Rudern ausnehmen.

### Erkennung von Ausweichbewegungen

- **Heute:** Rumpfneigung bei Crunches und Gelenkvergleich beim Kalibrieren.
- **Nächster Schritt:** Bewegungen erfassen, die nicht zur Übung gehören: Verschiebung des Ellbogens, Schwung aus dem Oberkörper, Mitziehen der Schulter. Jeweils als Änderung gegenüber der Startposition anzeigen.
- **Prüfen:** Kamera stabil halten. Kontrollierte Neigung und Perspektivwechsel getrennt prüfen.

### Beispiel: Hammercurls

Zusätzlich zum Ellbogenwinkel könnten wir bei Hammercurls Folgendes erfassen:

| Messgröße | Gehört zu |
| --- | --- |
| Verschiebung des Ellbogens | Ausweichbewegungen |
| Bewegung des Oberkörpers | Ausweichbewegungen |
| Schulterbewegung | Ausweichbewegungen |
| Maximale und minimale Gelenkwinkel | Konstanz des Bewegungsumfangs |
| Geschwindigkeit der Beugung | Geschwindigkeitsverlust |

## Experimentell

### Individuelle RIR-Schätzung

- **Heute:** Nicht vorhanden.
- **Nächster Schritt:** Aus Geschwindigkeitsverlust und Umfang eine Schätzung der Wiederholungen in Reserve ableiten und pro Person und Übung an eigene Angaben anpassen.
- **Prüfen:** Schätzung mit selbst eingetragenem RIR vergleichen. Nur als Hinweis anzeigen, nie als Messwert. Ohne genügend eigene Vergleichssätze keine Schätzung zeigen.

## Optional

### Hantelbahn in 3D

- **Heute:** Gemessen wird das Handgelenk, nicht die Hantel.
- **Nächster Schritt:** Für eine direkte Messung wäre ein zusätzlicher Detektor oder ein gut sichtbarer Marker an der Hantel nötig. Als Vorstufe eine getrennte 2D-Bahn in der Bildebene prototypisieren. Erkennungsausfälle kennzeichnen. Für metrische Angaben eine Referenz auf derselben Tiefenebene verwenden.
- **Prüfen:** Die bisherige Handgelenkmessung bleibt separat beschriftet.

### Automatische Übungserkennung

- **Heute:** Die Übung kommt aus dem Plan oder der Auswahl.
- **Nächster Schritt:** Die aktuelle Routine kann die Kandidaten einschränken. Aus mehreren Bewegungszyklen ließen sich Gelenke, Richtung, Rumpflage und Tempo vergleichen.
- **Prüfen:** Bei ähnlichen Varianten wie Hammer- und Bizepscurl die Auswahl offenlassen. Ein Vorschlag darf ohne Bestätigung weder eine Übung wechseln noch Sätze unter einer anderen openGym-ID verbuchen.

## Noch nicht priorisiert

### Weitere Gelenkwinkel

- **Heute:** Aktiver Winkel und Winkelkurve, bei Liegestützen auch Unterarm zur Senkrechten.
- **Nächster Schritt:** Weitere profilabhängige Winkel mit Referenzlinien einblenden.
- **Prüfen:** Mit manuell markierten Einzelbildern in mehreren Kameraansichten vergleichen.

### Konzentrische und exzentrische Phase

- **Heute:** Dauer beider Bewegungsphasen bis zum Umkehrpunkt und zurück.
- **Nächster Schritt:** Pro Profil benennen, welche Phase der konzentrischen bzw. exzentrischen Bewegung entspricht. Pausen getrennt ausweisen.
- **Prüfen:** Curls beginnen beim Heben, Kniebeugen beim Senken. Beides mit annotierten Zeitpunkten testen.

### Ruhige Abschnitte in dynamischen Übungen

- **Heute:** Planks, Seitstütz und statisches Seitheben zählen die Zeit im Zielbereich.
- **Nächster Schritt:** Bei dynamischen Übungen ruhige Abschnitte am Umkehrpunkt separat messen.
- **Prüfen:** Kurze Richtungswechsel, echte Pausen und fehlende Bilder unterscheiden. Die Kamera kann Muskelspannung oder Absicht nicht feststellen.

## Reihenfolge für einen ersten Versuch

1. Tracking-Qualität sichtbar machen.
2. Geschwindigkeitsverlust, Konstanz des Bewegungsumfangs und Symmetrie mit denselben Testsequenzen auswerten. Symmetrie nur für geeignete Profile und Kameraperspektiven freischalten.
3. Ausweichbewegungen am Beispiel Hammercurls umsetzen.
4. RIR-Schätzung auf Basis von Schritt 2 als Experiment.
5. Hantelbahn und Übungserkennung getrennt evaluieren.

Für alle Ideen gilt, dass die Bildauswertung lokal bleiben soll. Zum Testen bevorzugt synthetische Gelenkfolgen und ausdrücklich freigegebene Aufnahmen verwenden.
