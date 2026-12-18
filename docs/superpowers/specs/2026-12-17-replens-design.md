# RepLens · Training mit Livebild

Beim Öffnen zeigt RepLens die aktuelle Übung, den Plan und die Möglichkeit, eine Kamera zu verbinden. Die animierte Demo entfällt. Das Kameraformat bleibt vollständig erhalten, auch bei einer Drehung. Die Einstellungen lassen sich ausblenden.

## Während des Trainings

Das große Livebild steht neben der Zahl der Wiederholungen und dem eingestellten Gewicht. Bei Halteübungen zählt die Zeit. Satznummer und Ziel bleiben im Blick. Die Gewichtsvorgabe kommt aus dem Plan und lässt sich vor dem Satz ändern. Eine einzelne Kamera kann die Hantellast nicht messen. Winkel, Tempo und Bewegungsverlauf bleiben verfügbar. Nach dem Satz zeigt eine Pausenuhr die vergangene Zeit.

## Abschluss

Eine gemeinsame Übersicht zeigt die erfassten Sätze. Wiederholungen, Sekunden und Gewichte sind korrigierbar. Testläufe können abgewählt werden. Die Auswahl ist vor dem Senden sichtbar. Übungen ohne sichere Zuordnung werden gekennzeichnet. Die App überträgt erst nach einem Klick auf „An openGym senden“. Der CSV-Export bleibt verfügbar.

## Übertragung

Die lokale Node-Anwendung ruft das aktuelle Profil mit dem Token ab. Für Pläne reichen Leserechte, für Workouts wird „Direkt ändern“ benötigt. Der Server ergänzt nur den Trainingsverlauf, übernimmt die Einheiten und ordnet die Seiten bei einarmigen Sätzen zu. Videos, Kameradaten und Gelenkpunkte verlassen die Anwendung nicht. Das Token bleibt höchstens im Arbeitsspeicher der Seite.

Eine feste Trainings-ID schützt vor doppelten Einträgen. Der Server prüft die Revision und liest bei Konflikten erneut. Bei einem Fehler bleiben die Sätze zur Korrektur oder zum erneuten Versuch verfügbar. Ein erfolgreicher Abschluss zeigt eine Bestätigung und bietet ein neues Training an.

## Prüfung

Geprüft werden Kamera und Drehung, der Ablauf vom Plan zum Satz, korrigierte Werte, einseitige Übungen, Haltezeit, fehlende Rechte, parallele Änderungen, Wiederholung einer Übertragung und die Anzeige auf kleinen Bildschirmen. Für Schreibtests dient ein lokaler Testserver mit Beispieldaten.
