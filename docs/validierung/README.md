# Validierung der Körperfettkamera

Bericht: [../koerperfett-validierung.pdf](../koerperfett-validierung.pdf) (Modell v3), zum KI-Blick (fitscan-v35):
[../koerperfett-ki-blick.pdf](../koerperfett-ki-blick.pdf), siehe unten. Der Vorgängerbericht
zu fitscan-v15 liegt als [../koerperfett-validierung-v2.pdf](../koerperfett-validierung-v2.pdf) daneben.
Ergebnis-Konstanten: `calib3.json` (stehen als `CAL` in `bodyscan.js`; `calib.json` ist die alte Eichung v2).

Die Daten sind nicht im Repository. So entstehen sie neu (Python 3, `numpy`, `matplotlib`, `playwright` mit Edge):

1. Daten nach `data/` laden: NHANES 2011–2018 (`DXX`, `BMX`, `DEMO` als `.XPT`), `bodyfat.arff` (OpenML) und
   `BodyFat - Extended.csv` (Kaggle) → `prep_data.py`, dann `prep_nhanes2.py` (NHANES mit Hüfte und
   Bauchtiefe, Training 2011–16, Test 2017–18).
2. BodyM-Fotomasken laden und säubern → `dl_bodym.py`, `clean_masks.py`.
3. Kamera-Code der App auf die Masken anwenden → `run_bodym.py`, und zwar zweimal: einmal mit dem Stand
   fitscan-v15 (Ausgabe in `res_bodym_v15.json` umbenennen) und einmal mit dem aktuellen Code (`res_bodym.json`).
4. Welche Maße helfen, wie stark die Kamerafehler gewichtet werden → `fit_exact.py`, `fit_forms.py`,
   `noise_level.py`, `lean_check.py`, `neck_check.py` (Logs der Läufe liegen als `*.log` daneben).
5. Eichung und Auswertung → `analysis3.py` (schreibt `calib3.json`, `results3.json`). Kontrolle der App gegen
   die Auswertung → `verify_js3.py`; Ende-zu-Ende-Test in Edge (Mehrbild-Aufnahme, Ergebnis, Speichern,
   Verlauf mit Spanne) → `smoke_app.py`.
6. Abbildungen und PDF → `figures3.py`, `make_report3.py <ziel.pdf>`.

Die Skripte der Version v2 (`analysis.py`, `figures.py`, `make_report.py`, `verify_js.py`, `run_formulas.py`,
`athletic.py`) bleiben für den Vergleich erhalten; `make_report3.py` übernimmt das Layout aus `make_report.py`.

Alle Zufallsstartwerte sind fest; ein neuer Lauf ergibt dieselben Zahlen.

## Modell v4 (fitscan-v18): Taillenband, gemeinsamer Maßstab, Prüfungen

Anlass: zwei Scans derselben Person lagen im Alltag bis zu 9 Punkte auseinander. Ursache war nicht das DEXA-Modell,
sondern die Kamera-Taille. Das DEXA-Modell (Koeffizienten v3) bleibt unverändert. Neu ist, wie die Taille gemessen wird:

- `extract_profiles.py` – Breiten-/Tiefenprofile aller BodyM-Fotopaare mit dem App-Code (→ `profiles.json`).
- `improve.py`, `compact.py`, `fixed.py`, `endtoend.py` – Vergleich der Taillen-Schätzer (schmalste Zeile,
  gemittelt, gelernt, Median über ein Band, ohne Kamera) mit Kreuzvalidierung nach Person; `improve.log`.
  Gewählt wurde der Median über das Band t 0,45–0,85 (vorne) bzw. 0,45–0,95 (Seite) mit nur einem Faktor je
  Geschlecht: Er folgt einer echten Taillenänderung voll und braucht kein gelerntes Modell.
- `scale_check.py`, `diag_v4.py` – Seitenansichten mit abgeschnittenem Umriss bekamen einen viel zu großen Maßstab;
  jetzt gilt ein gemeinsamer Maßstab, wenn eine Ansicht mehr als 15 % abweicht.
- `app_consts.py` – Faktoren, Streuung von Scan zu Scan; `tilt_sim.py` – Fehler durch ein gekipptes Handy;
  `lean_active.py` – Abweichung bei schlanken und sportlichen Menschen und der Sport-Ausgleich (NHANES `PAQ_*.XPT`
  zusätzlich laden); `nn_check.py` – ein neuronales Netz bringt gegenüber dem linearen Modell kaum etwas.
- `run_bodym4.py` (→ `res_bodym_v4.json`), `check_v4.py`, `check_v4b.py` – der neue App-Code auf allen BodyM-Paaren,
  alt gegen neu; `smoke4.py` – Ende-zu-Ende in Edge (Band, Warnung, Maßband-Abgleich, Sport, Neigung, Füße).
- `grid.py`, `my_guess.json`, `grid_compare.py` – Plausibilitätsprüfung per Augenmaß an acht Umrissen (vorher
  geschätzt, dann verglichen). Ergebnisse aller Läufe: `v4_results.log`.

BodyM steht unter CC BY-NC 4.0: Daraus abgeleitet sind hier nur die Prüfungen und zwei Faktoren (Taille ≈ Ellipse × k),
kein trainiertes Modell.

## Neigungsausgleich (fitscan-v19)

Jedes Foto speichert beim Auslösen die Richtung „oben“ aus dem Bewegungssensor. Vor dem Messen dreht `BS.rectify()`
Umriss und Körperpunkte zurück in das Bild, das ein senkrecht gehaltenes Handy an derselben Stelle gemacht hätte
(Drehung um das Kamerazentrum, Brennweite angenommen 0,75 × lange Bildseite). Die Live-Prüfung lässt deshalb
15° (Spiegel) bzw. 20° (hingestellt) statt 7° bzw. 16° zu.

- `tilt_rect_sim.py`: Lochkamera-Rechnung. Oberkörper vor dem Spiegel, 15° gekippt: Taille ohne Ausgleich −4 bis −10 %,
  mit Ausgleich 0 %. Brennweite 20 % daneben: ±1,6 % bei 15°; Sensor 3° daneben: etwa ±1 %.
- `tilt_e2e.py`: mit dem App-Code. 40 BodyM-Umrisse, mit einer gekippten virtuellen Kamera aufgenommen, MediaPipe auf dem
  gekippten Bild. Taillenbreite gegenüber dem ungekippten Handy (Median):

  | Neigung | ohne Ausgleich | mit Ausgleich | Brennweite 20 % zu kurz / zu lang |
  |---|---|---|---|
  | Spiegel, Oberkörper, 15° | −1,6 % | +0,2 % | +1,8 % / −0,2 % |
  | Spiegel, Oberkörper, 25° | −6,8 % | +1,3 % | +5,3 % / −1,7 % |
  | Ganzer Körper, 20° | −3,0 % | 0,0 % | +3,6 % / −1,4 % |

  Ein nach unten gekipptes Handy lässt die Taille im Oberkörper-Modus also eher kleiner wirken, nicht größer.

- `crop_check.py`: Abgeschnittene Beine verschieben die erkannte Hüfte kaum: auf 240 Umrissen +3 % beim Abstand
  Scheitel–Hüfte. Die Taille wird dadurch eher etwas kleiner gemessen.
- `arm_check.py`: Der Oberarmumfang verbessert das DEXA-Modell nicht (NHANES-Männer, Test-MAE 2,50 → 2,50).

## Modell v5 (fitscan-v26): ein Schätzer statt Einzelscans

Anlass: Mehrere Scans derselben Person am selben Tag lagen mehrere Punkte auseinander. Die Skripte dieser Runde heißen
`v5_*`. Sie erwarten die Daten in `data/` (oder im Ordner aus `FITSCAN_DATA`); `v5_data.py` lädt alles Nötige neu
(BodyM-Tabellen und -Umrisse, NHANES 2011–2018 mit `PAQ`).

1. `v5_data.py`, dann `v5_profiles.py` (Umrisse säubern, Zeilenprofile mit dem App-Code in Edge → `data/v5_prof.json`).
2. `v5_depth.py` (Log: `v5_depth.log`) – woher der Unterschied zwischen zwei Aufnahmen kommt.
3. `v5_consts.py` (Log: `v5_consts.log`) – Konstanten des Modells (stehen als `CAL` und `TR` in `bodyscan.js`) und die
   Eingabe der Simulation (`data/v5_sim_in.json`).
4. `node v5_sim.js > v5_sim.log` – Simulation mit dem App-Code selbst (der Teil von `bodyscan.js` vor der Aufnahme läuft
   in node).
5. `v5_smoke.py` – Ende-zu-Ende in Edge: Ergebnis aus mehreren Scans, Verwerfen, Speichern, alte v4-Scans werden
   mitgezogen, Maßband, Referenzabgleich, Umriss des letzten Scans in der Kamera, Spiegel/Oberkörper, Warnungen, Englisch.

### Befund (BodyM, 504 Fotosätze, 151 Personen mit zwei Fotosätzen)

Zwischen zwei Fotosätzen derselben Person, Alltagsfotos, Messung wie in v4:

| | Median | jedes zehnte Paar über |
|---|---|---|
| Taillenumfang, Männer / Frauen | 4,4 % / 5,3 % | 16 % / 15 % |
| Breite von vorne | 4,3 % / 3,9 % | 9 % / 12 % |
| Tiefe von der Seite | 6,8 % / 6,7 % | 30 % / 34 % |

Die Seitenaufnahme ist die Hauptquelle. Bei den 41 von 101 Paaren, deren Tiefe um mehr als 8 % auseinanderlag, lag
die Aufnahme mit der größeren Tiefe im Umfang im Mittel 8,6 % zu hoch, die andere 4,2 % zu niedrig. In den Bildern
sieht man: nicht ganz seitlich gedreht, ein Arm vor oder hinter dem Bauch, lockere Kleidung, abgeschnittene Umrisse.
Bei guten Fotos (testA) liegt die Tiefe nur 2–3 % auseinander.

Für Männer bedeutet 1 % Taille etwa einen halben Punkt Körperfett, für Frauen ein Fünftel.

Zweiter Befund (NHANES 2017–18, 2.426 Erwachsene mit DXA): Die Taille bringt dem Modell weniger, als die Streuung der
Kamera kostet. Mit der wahren Taille liegt das Modell bei Männern 3,2 Punkte (Standardabweichung) neben DXA, ganz ohne
Taille 4,1; bei Frauen 3,6 gegen 3,8. Gewicht, Größe und Alter allein sagen die Taille auf 4,7 % (Männer) bzw. 5,6 %
(Frauen) genau voraus – etwa so gut wie ein einzelner Alltags-Scan (6–7 %).

### Was sich geändert hat

- **Tiefe begrenzt** (`BS.camWaist`): Sie darf vom Verhältnis Tiefe/Breite, das Breite und BMI erwarten lassen
  (ln(T/B) = a + b·ln BMI, an den guten Fotos bestimmt), höchstens 8 % abweichen. Gute Fotos bleiben gleich;
  Alltagspaare der Männer: jedes zehnte über 13 % → 10 %, Fehler gegen die wahre Taille 7,0 % → 6,0 % (Frauen 7,1 → 6,4).
- **Ein Schätzer für die Taille** (`BS.track`, Kalman-Filter mit Rückwärtslauf): Zustand ist die Abweichung der wahren
  Taille von der Erwartung aus Gewicht, Größe und Alter, dazu je Aufnahmeart (hingestellt / Spiegel / mit Hilfe ×
  ganzer Körper / Oberkörper) ein fester Versatz der Kamera. Beobachtungen sind alle Scans (Streuung 5 %, ohne Füße
  und bei widersprüchlichen Fotos mehr) und alle Maßband-Werte (1,5 %). Ein Maßband-Wert legt die Taille fest und lehrt
  dadurch den Versatz der Kamera; der Rückwärtslauf korrigiert damit auch frühere Tage. Ein Scan, der mehr als zwei
  Streuungen neben dem Erwarteten liegt, zählt entsprechend weniger. Streuen die eigenen Scans stärker als üblich, wird
  jedem weniger getraut.
- **Körperfett-Modell an Maßband-Taillen gefittet** (statt an verrauschten wie v3/v4), weil die verrechnete Taille schon
  die beste Schätzung der wahren ist. Test 2017–18 mit wahrer Taille: Männer SD 3,17 / mittlerer Fehler 2,50 Punkte,
  Frauen 3,63 / 2,83. Sport-Ausgleich neu bestimmt: 0,4 (Männer) und 0,9 (Frauen).
- **Spanne**: Streuung des Modells mit wahrer Taille und, über die Steigung des Modells, die verbleibende Unsicherheit
  der Taille. In der Simulation enthält sie den DXA-Wert in 94–95 % der Fälle.
- **App**: Jeder Tag speichert alle seine Scans (`bfcam.obs`) mit der Aufnahmeart; „Nochmal aufnehmen“ behält den
  Scan und verrechnet den nächsten dazu; der Umriss des letzten Scans derselben Aufnahmeart liegt schwach über dem
  Kamerabild; Warnungen bei zu tiefem Seitenfoto und bei einem Scan weit neben dem Erwarteten; Abgleich mit einer
  DEXA- oder Caliper-Messung als fester Versatz in Punkten. Scans des Modells v4 gehen mit ihrer Kamera-Taille als
  eigene Aufnahmeart ein und werden beim ersten neuen Scan neu berechnet.

### Ergebnis der Simulation für fitscan-v26 (Körperfett-Punkte; `v5_sim.log` enthält inzwischen die Rechnung für v27, siehe unten)

Kamerafehler aus BodyM (halb gute, halb Alltagsfotos): ein Anteil, der für die Person gleich bleibt, und ein Anteil
je Scan, gezogen aus den Unterschieden zwischen zwei Fotosätzen einer Person.

| | Männer | Frauen |
|---|---|---|
| Fehler gegen DXA, v3/v4, ein Scan (SD) | 3,79 | 3,71 |
| Fehler gegen DXA, v5, erster Scan / nach 5 Scans | 3,68 / 3,58 | 3,72 / 3,70 |
| Fehler gegen DXA, v5 mit einem Maßband-Wert | 3,27 | 3,64 |
| Zweiter Scan gleich danach verschiebt das Ergebnis, v3/v4: Median / 90 % / 99 % | 0,74 / 3,51 / 7,35 | 0,15 / 0,88 / 2,32 |
| … v5, Scan 1→2 | 0,30 / 0,87 / 1,57 | 0,08 / 0,31 / 0,74 |
| … v5, Scan 2→3 | 0,18 / 0,53 / 0,99 | 0,05 / 0,21 / 0,48 |
| … v5, Scan nach einem Maßband-Wert | 0,05 / 0,14 / 0,23 | 0,01 / 0,05 / 0,10 |
| 12 Wochen ohne Änderung, ein Scan pro Woche: Sprung von Woche zu Woche, Median / 90 % | 0,13 / 0,50 | 0,03 / 0,15 |

Die Genauigkeit gegen DXA ändert sich kaum: Sie hängt am Modell, nicht an der Kamera. Besser wird, wie wenig ein
weiterer Scan das Ergebnis verschiebt.

Der Preis: Eine echte Änderung der Taille bei gleichem Gewicht zeigt sich langsamer. Taille −6 % in 12 Wochen, ein
Scan pro Woche (wahre Änderung bei Männern −3,3 Punkte): Der Verlauf zeigt ohne Maßband −1,5, mit einem Maßband-Wert am
Anfang und am Ende −2,7. Änderungen des Gewichts wirken dagegen sofort, weil die Erwartung für die Taille dem Gewicht
folgt. Der erste Maßband-Wert verschiebt das Ergebnis einmalig (Männer: Median 1,1, jedes zehnte Mal über 2,8 Punkte).

Nicht an Daten geprüft, sondern gesetzt: die größere Unsicherheit für Spiegel- und Oberkörper-Aufnahmen (ein
bekannter Fall lag 20 % daneben), die Geschwindigkeit, mit der sich die Taille vom Gewicht lösen darf (2,5 % in 30
Tagen), und die Streuung nach einem Referenzabgleich (2 Punkte). BodyM enthält nur hingestellte Ganzkörper-Aufnahmen
mit sauber getrennten Umrissen; wie stark MediaPipes eigene Umrisse auf echten Fotos zusätzlich streuen, ist damit
nicht gemessen.

Außerdem: MediaPipe bleibt nach einem fehlgeschlagenen Bild dauerhaft stehen (gesehen bei einem Kamerabild, das beim
Start noch 2 px klein war). Solche Bilder werden nicht mehr übergeben, und nach einem Fehler wird die Erkennung neu
aufgebaut (`BS.revive`).

## fitscan-v27: jeder Scan für sich

In v26 flossen in jedes Ergebnis alle früheren Scans und Maßband-Werte ein, und ein neuer Scan schrieb die Werte
früherer Tage um. Das ist gewollt nicht mehr so: Frühere Scans können selbst falsch sein, und wer die App lange nicht
genutzt hat, hat sich vielleicht stark verändert. Seit v27 bekommt `BS.track` nur noch, was zu **einem** Scan gehört:

- die Aufnahmen dieses Scans („Nochmal aufnehmen“ gleich danach verrechnet weiter, `bfcam.obs`),
- einen Maßband-Wert vom selben Tag, falls eingetragen,
- die Erwartung aus dem Gewicht dieses Tages, Größe und Alter (keine frühere Messung).

Ein neuer Scan am selben Tag ersetzt den gespeicherten, statt sich mit ihm zu verrechnen. Ein Maßband-Wert gilt nur für
seinen Tag. Beim ersten Start von v27 werden alle gespeicherten Kamera-Tage einmal aus ihren eigenen Aufnahmen neu
berechnet (`settings.bsSolo`). Geblieben sind: die Begrenzung der Tiefe, das Körperfett-Modell, der Umriss des letzten
Scans in der Kamera (nur eine Hilfe zum Hinstellen, er fließt nicht ein) und der Abgleich mit einer DEXA-Messung (ein
fester Versatz, den die Person selbst einträgt und entfernen kann).

Simulation (`v5_sim.js`, Log `v5_sim.log`), zwei getrennte Scans derselben Person am selben Tag:

| | Männer | Frauen |
|---|---|---|
| Fehler gegen DXA, ein Scan aus 1 / 3 Aufnahmen (SD) | 3,71 / 3,64 | 3,73 / 3,70 |
| Fehler gegen DXA, mit Maßband am selben Tag | 3,26 | 3,64 |
| Unterschied zweier Scans, v3/v4: Median / 90 % / 99 % | 0,74 / 3,51 / 7,35 | 0,15 / 0,88 / 2,32 |
| … v26 (alles verrechnet), Scan 1→2 | 0,30 / 0,87 / 1,57 | 0,08 / 0,31 / 0,74 |
| … v27, je 1 Aufnahme | 0,34 / 1,22 / 2,25 | 0,10 / 0,51 / 1,24 |
| … v27, je 3 Aufnahmen | 0,29 / 1,03 / 1,92 | 0,08 / 0,41 / 1,04 |
| … v27, beide mit Maßband am selben Tag | 0,05 / 0,18 / 0,32 | 0,01 / 0,06 / 0,15 |
| … v27, Spiegel + Oberkörper, je 1 Aufnahme | 0,45 / 1,14 / 1,82 | 0,13 / 0,54 / 1,04 |

Die Spanne enthält den DXA-Wert in 94–95 % der Fälle. Die Streuung eines einzelnen Ergebnisses um den Wert der Person
(Unterschied zweier Scans / √2) liegt bei 0,51 Punkten (Männer) und 0,23 (Frauen); das ist `rep` in `bodyscan.js`,
mit dem der Fortschritt-Tab entscheidet, ob eine Veränderung sicher ist.

Der Preis bleibt: Die Erwartung aus Gewicht, Größe und Alter zieht jedes Ergebnis ein Stück zu sich. Schrumpft die Taille
bei gleichem Gewicht um 6 % (Männer: −3,3 Punkte), zeigen ein Scan vorher und einer nachher im Mittel −1,1; mit je einem
Maßband-Wert am selben Tag −3,0 (Frauen: −0,3 bzw. −0,8 von −0,9). Ändert sich das Gewicht, folgt die Erwartung sofort.

## KI-Blick (fitscan-v35): Kamera-Maße plus KI-Einschätzung

`bodyai.js`: Nach einem Scan kann eine KI (Gemini oder Claude, dieselbe Verbindung wie „Mahlzeit per Foto“) die
anonymisierten Fotos ansehen und das Körperfett selbst schätzen; `BA.combine` verrechnet es mit dem Kameramodell
(beste lineare Kombination zweier korrelierter Schätzungen, ρ = 0,3; widersprechen sie sich, wird die Spanne breiter).
Bericht: [../koerperfett-ki-blick.pdf](../koerperfett-ki-blick.pdf).

Gegen DEXA gemessen hat bisher niemand eine allgemeine KI; ihr Fehler ist deshalb ein Szenario. Simulation mit dem Code der
App (`v6_sim.js`, Log `v6_sim.log`, Zahlen `v6_sim.json`; braucht `data/v5_sim_in.json` aus `v5_consts.py`):

| SD des Fehlers gegen DXA (Punkte) | Männer | Frauen | Spanne trifft |
|---|---|---|---|
| Nur Kamera (wie bisher) | 3,69 | 3,68 | 95 % |
| KI-Fehler 3 (so gut wie spezialisierte Foto-Apps) | 3,03 | 3,08 | 98 % |
| KI-Fehler 5 (unsere Annahme) | 3,34 | 3,36 | 97 % |
| KI-Fehler 7 (schlechter als angenommen) | 3,62 | 3,74 | 96 % |
| KI-Fehler 5, stärker mit der Kamera verknüpft (rho 0,6) | 3,59 | 3,71 | 94 % |
| KI-Fehler 5, zieht zur Mitte (schlanke zu hoch, runde zu niedrig) | 3,59 | 3,65 | 95 % |

- Die App nimmt für die KI ±5 an (`BA.ERR.sys`): Über wahre KI-Fehler von 3 bis 8 verliert diese Annahme höchstens
  0,30 Punkte gegenüber der jeweils besten (Teil 3 des Logs).
- Eine Anfrage pro Scan: 1 / 3 / 5 Antworten ergeben 3,34 / 3,31 / 3,34 (Teil 4); mehr Antworten verbrauchen nur Kontingent.
- Nach einem DEXA-Abgleich zählt die Kamera allein (SD 1,24 / 1,06); die KI zusätzlich
  verschlechtert es (1,29 / 1,20), Teil 5.
- Datenschutz-Prüfung der Anonymisierung (`BA.anonymize`) an CC-lizenzierten Fotos und Ende-zu-Ende-Test mit
  nachgebildeter Gemini-Antwort (26 Prüfungen): im Bericht, Abschnitte 6 und 7. PDF: `make_report_ki.py <ziel.pdf>`
  (Kontaktbögen der anonymisierten Bilder über `FITSCAN_ANON` / `FITSCAN_ANON_CHEST`).
