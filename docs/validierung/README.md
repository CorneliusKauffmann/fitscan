# Validierung der Körperfettkamera

Bericht: [../koerperfett-validierung.pdf](../koerperfett-validierung.pdf) (Modell v3). Der Vorgängerbericht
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
