# Validierung der Körperfettkamera

Bericht: [../koerperfett-validierung.pdf](../koerperfett-validierung.pdf). Ergebnis-Konstanten: `calib.json` (stehen als `CAL` in `bodyscan.js`).

Die Daten sind nicht im Repository. So entstehen sie neu (Python 3, `numpy`, `matplotlib`, `playwright` mit Edge):

1. Daten nach `data/` laden: NHANES 2011–2018 (`DXX`, `BMX`, `DEMO` als `.XPT`), `bodyfat.arff` (OpenML) und
   `BodyFat - Extended.csv` (Kaggle) → `prep_data.py`.
2. BodyM-Fotomasken laden und säubern → `dl_bodym.py`, `clean_masks.py`.
3. Kamera-Code der App auf die Masken anwenden → `run_bodym.py`. Formeln der App auf alle Personen → `run_formulas.py`.
4. Eichung und Auswertung → `analysis.py` (schreibt `calib.json`, `results.json`), Kontrolle der App gegen die
   Auswertung → `verify_js.py`, Untergruppe „sportlich“ → `athletic.py`.
5. Abbildungen und PDF → `figures.py`, `make_report.py <ziel.pdf>`.

Alle Zufallsstartwerte sind fest; ein neuer Lauf ergibt dieselben Zahlen.
