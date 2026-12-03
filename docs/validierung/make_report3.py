"""Builds the German report for body-fat model v3 (HTML with the figures inline) and prints it to PDF with Edge.
Numbers come from results3.json (analysis3.py), the logs of fit_exact.py / noise_level.py and the BodyM runs."""
import json, os, sys, re, base64, math
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'report')
PDF = sys.argv[1] if len(sys.argv) > 1 else os.path.join(OUT, 'koerperfett-validierung.pdf')
D = json.load(open(os.path.join(HERE, 'results3.json'))); r = D['res']; CAL = D['cal']; N = D['n']
BM15 = json.load(open(os.path.join(HERE, 'res_bodym_v15.json')))
src = open(os.path.join(HERE, 'make_report.py'), encoding='utf-8').read(); CSS = src[src.index('CSS = """') + 9:src.index('"""', src.index('CSS = """') + 9)]
def de(x, d=1): return f'{x:,.{d}f}'.replace(',', 'X').replace('.', ',').replace('X', '.').replace('-', '−')
def sg(x, d=1): return ('+' if x >= 0 else '−') + de(abs(x), d)
def img(name): return '<img src="data:image/png;base64,' + base64.b64encode(open(os.path.join(OUT, name), 'rb').read()).decode() + '" alt="">'

# --- numbers
mae = {(s, v, c): r[f'{s}_{k}_{c}']['mae'] for s in 'mf' for v, k in (('old', 'v2all'), ('new', 'nwall')) for c in ('exact', 'controlled', 'everyday')}
w5 = {(s, v, c): r[f'{s}_{k}_{c}']['within5'] for s in 'mf' for v, k in (('old', 'v2all'), ('new', 'nwall')) for c in ('exact', 'controlled', 'everyday')}
cov = {(s, c): r[f'{s}_nw_{c}']['coverage'] for s in 'mf' for c in ('controlled', 'everyday', 'mixed')}
covold = {(s, c): r[f'{s}_v2_shipped_{c}']['coverage'] for s in 'mf' for c in ('controlled', 'everyday', 'mixed')}
half = {s: 1.96 * CAL[s]['sd'] for s in 'mf'}; half_old = {'m': 1.96 * 5.27, 'f': 1.96 * 3.79}
rep = r['repeat']; sens = {s: r[f'{s}_sens'] for s in 'mf'}
def waist_pool(key, sex, st):
    a = np.array([x[key]['waist'] / x['tWaist'] - 1 for x in BM15 if x['sex'] == sex and x['set'] == st and x.get('full', {}).get('waist') and x.get('fullNarrow', {}).get('waist')]) * 100
    return a.mean(), a.std()
wp = {(k, st): waist_pool(k, 'm', st) for k in ('full', 'fullNarrow') for st in ('testA', 'testB')}
# exploration logs
fe = open(os.path.join(HERE, 'fit_exact.log'), encoding='utf-8').read()
def fe_sd(sex, label):
    block = fe.split(f'=== {sex}')[1].split('===')[0]
    return float(re.search(re.escape(label) + r'\s+bias [^\n]*?sd\s+([\d.]+)', block).group(1))
FE = {s: {k: fe_sd(s, k) for k in ['app v2 (RFM+BMI)', 'base + h/W, BMI', '+ arm', 'CV11-16 +arm', 'CV11-16 +arm +SAD', 'CV17 base+h/W,BMI', 'CV17 base +hip']} for s in 'mf'}
nl = open(os.path.join(HERE, 'noise_level.log'), encoding='utf-8').read()
NL = {}
for s in 'mf':
    block = nl.split(f'=== {s}')[1].split('===')[0]
    for m in re.finditer(r'noise×\s*([\d.]+)\s+exac sd [\d.]+ mae ([\d.]+) \| cont sd [\d.]+ mae ([\d.]+) \| ever sd [\d.]+ mae ([\d.]+) \| \+5% waist → \+([\d.]+) pts \| slim bias ([+-][\d.]+)', block):
        NL[s, float(m.group(1))] = [float(m.group(i)) for i in range(2, 7)]
chg2 = {s: 1.96 * CAL[s]['rep'] * math.sqrt(2) for s in 'mf'}; chg33 = {s: 1.96 * CAL[s]['rep'] * math.sqrt(2 / 3) for s in 'mf'}
fis = {(s, v): r[f'{s}_fis_{v}_exact'] for s in 'mf' for v in ('v2', 'v3')}
grp = lambda s, g, k='nw': r[f'{s}_grp_{g}'][k]['bias']

def tr(label, *vals): return '<tr><td>' + label + '</td>' + ''.join(f'<td>{v}</td>' for v in vals) + '</tr>'
coef_rows = ''.join(tr(n, de(CAL['m']['b'][i], 4), de(CAL['f']['b'][i], 4)) for i, n in enumerate(['Konstante', 'Alter (Jahre)', 'ln Größe (cm)', 'ln Gewicht (kg)', 'ln Taille (cm)', 'Größe / Taille', 'BMI']))

html = f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>FitScan-Körperfettkamera, Version 3</title><style>{CSS}</style></head><body>
<p class="kicker">FitScan · Validierungsbericht · 3. Dezember 2026 · Modell v3</p>
<h1>Körperfett per Kamera, Version 3: direkt auf DEXA geeicht</h1>
<p class="sub">Was die neue Schätzung besser macht, wie wir das geprüft haben und wo ihre Grenzen liegen</p>
<div class="meta">Geprüft wird der Code der App selbst: dieselben Funktionen, die auf dem Handy laufen, in einem Browser auf dem PC. Alle Zahlen sind reproduzierbar (feste Zufallsstartwerte, Skripte in <i>docs/validierung</i>). Der Vorgängerbericht zur Version fitscan-v15 liegt als <i>koerperfett-validierung-v2.pdf</i> daneben.</div>

<div class="abstract"><h3>Kurzfassung</h3>
<p><b>Die Frage.</b> Wie wird die Körperfett-Schätzung der Kamera genauer, ohne zusätzliche Geräte und ohne Maßband, nur mit den Fotos?</p>
<p><b>Das Vorgehen.</b> Wir haben an {de(N['train'] + N['test'], 0)} DEXA-Messungen (NHANES) geprüft, welche Körpermaße überhaupt etwas zur Schätzung beitragen, und daraus ein eigenes Modell gebaut, das direkt auf DEXA geeicht ist. Es wurde mit den echten Messfehlern der Kamera trainiert (BodyM, {de(N['bodym_pairs'], 0)} Foto-Paare mit 3D-Scan) und an {de(N['test'], 0)} Personen geprüft, die beim Anpassen nicht verwendet wurden.</p>
<p><b>Das Ergebnis.</b> Bei guten Fotos liegt die Schätzung im Mittel {de(mae['m', 'new', 'controlled'], 1)} (Männer) bzw. {de(mae['f', 'new', 'controlled'], 1)} Punkte (Frauen) neben DEXA, bisher {de(mae['m', 'old', 'controlled'], 1)} bzw. {de(mae['f', 'old', 'controlled'], 1)}. Bei Alltagsfotos von Frauen sinkt die Abweichung von {de(mae['f', 'old', 'everyday'], 1)} auf {de(mae['f', 'new', 'everyday'], 1)} Punkte, bei Männern kaum ({de(mae['m', 'old', 'everyday'], 2)} → {de(mae['m', 'new', 'everyday'], 2)}). Die angezeigte 95-%-Spanne wird für Männer schmaler (±{de(half['m'])} statt ±{de(half_old['m'])} Punkte) und trifft weiterhin in rund 95 von 100 Fällen. Nebenbei fanden wir einen Fehler: Die App maß die Taille von Männern auf Nabelhöhe und damit 4–5 % zu groß. Neu zeigt die App außerdem, wie sicher eine Veränderung zwischen zwei Scans ist.</p></div>

<div class="tiles">
<div class="tile"><div class="v">{de(mae['m', 'old', 'controlled'], 1)} → {de(mae['m', 'new', 'controlled'], 1)}</div><div class="l">Männer, gute Fotos: mittlere Abweichung von DEXA in Prozentpunkten (Frauen {de(mae['f', 'old', 'controlled'], 1)} → {de(mae['f', 'new', 'controlled'], 1)})</div></div>
<div class="tile"><div class="v">±{de(half_old['m'])} → ±{de(half['m'])}</div><div class="l">Männer: Breite der 95-%-Spanne in Punkten; sie enthält DEXA weiter in {de(cov['m', 'mixed'], 0)} % der Fälle (Frauen {de(cov['f', 'mixed'], 0)} %)</div></div>
<div class="tile"><div class="v">±{de(chg2['m'])} <small>/ ±{de(chg2['f'])}</small></div><div class="l">95-%-Spanne der Veränderung zwischen zwei Scans, Männer / Frauen (mit je drei Scans ±{de(chg33['m'])} / ±{de(chg33['f'])})</div></div>
</div>

<h2><span class="n">1</span>Was sich geändert hat</h2>
<ol>
<li><b>Die Taille wird bei allen an der schmalsten Stelle gemessen.</b> Bisher maß die App bei Männern auf Nabelhöhe. Dort lag die Kamera {sg(wp['full', 'testA'][0])} % (gute Fotos) bzw. {sg(wp['full', 'testB'][0])} % (Alltag) über dem Taillenumfang des 3D-Scans, an der schmalsten Stelle nur {sg(wp['fullNarrow', 'testA'][0])} % bzw. {sg(wp['fullNarrow', 'testB'][0])} %, bei kleinerer Streuung. Die Eichung von v2 hatte die schmalste Stelle angenommen; Männer wurden dadurch bei guten Fotos im Mittel um {de(r['m_v2_shipped_controlled']['bias'] - r['m_v2_assumed_controlled']['bias'])} Punkte höher geschätzt als vorgesehen. Auch der zu große Wert im Oberkörper-Modus, ein offener Punkt des Vorgängerberichts, ging zum größten Teil darauf zurück.</li>
<li><b>Ein eigenes Modell, direkt auf DEXA geeicht.</b> Statt drei veröffentlichte Formeln (Navy, RFM, BMI-Formel) zu mischen, schätzt ein lineares Modell je Geschlecht den Körperfettanteil aus Größe, Gewicht, Alter und Taille. Es ist an {de(N['train'], 0)} Erwachsenen aus NHANES 2011–2016 angepasst. Hals und Hüfte gehen nicht mehr ein (Abschnitt 2).</li>
<li><b>Mehrere Bilder pro Ansicht.</b> Nach dem Countdown nimmt die App vier Bilder in etwa einer Sekunde auf, misst jedes einzeln und nimmt den Median. Das gleicht Atmung und einen unruhigen Umriss aus. Fehlt der Hals im Bild, bricht der Scan nicht mehr ab.</li>
<li><b>Verlauf mit eigener Spanne.</b> Die App vergleicht neue Scans nur mit Scans desselben Modells und zeigt, ob eine Veränderung größer ist als die Messschwankung (Abschnitt 5).</li>
</ol>

<h2><span class="n">2</span>Welche Maße helfen überhaupt?</h2>
<p>Bevor wir etwas in die App einbauen, haben wir an DEXA geprüft, was ein Maß mit perfekten Maßband-Werten bringt. NHANES enthält außer der Taille auch den Oberarmumfang (alle Jahrgänge), die Bauchtiefe im Liegen (2011–2016) und den Hüftumfang (nur 2017–18). Tabelle 1 zeigt die Streuung der Abweichung von DEXA; kleiner ist besser.</p>
<table><tr><th>Maßband-genaue Werte, Streuung gegen DEXA (Punkte)</th><th>Männer</th><th>Frauen</th></tr>
{tr('Bisherige Mischung ohne Hals (RFM + BMI-Formel)', de(FE['m']['app v2 (RFM+BMI)'], 2), de(FE['f']['app v2 (RFM+BMI)'], 2))}
{tr('Eigenes Modell: Größe, Gewicht, Alter, Taille', de(FE['m']['base + h/W, BMI'], 2), de(FE['f']['base + h/W, BMI'], 2))}
{tr('… plus Oberarm', de(FE['m']['+ arm'], 2), de(FE['f']['+ arm'], 2))}
{tr('… plus Oberarm und Bauchtiefe (Kreuzvalidierung 2011–16)', de(FE['m']['CV11-16 +arm +SAD'], 2) + f" <span class='small'>statt {de(FE['m']['CV11-16 +arm'], 2)}</span>", de(FE['f']['CV11-16 +arm +SAD'], 2) + f" <span class='small'>statt {de(FE['f']['CV11-16 +arm'], 2)}</span>")}
{tr('… plus Hüfte (Kreuzvalidierung 2017–18)', de(FE['m']['CV17 base +hip'], 2) + f" <span class='small'>statt {de(FE['m']['CV17 base+h/W,BMI'], 2)}</span>", de(FE['f']['CV17 base +hip'], 2) + f" <span class='small'>statt {de(FE['f']['CV17 base+h/W,BMI'], 2)}</span>")}
</table>
<p><b>Was das heißt:</b> Schon mit denselben Eingaben ist ein direkt geeichtes Modell besser als die Mischung bekannter Formeln. Oberarm und Bauchtiefe bringen nichts. Unsere Vermutung, der Oberarm helfe, Muskeln von Fett zu unterscheiden, hat sich nicht bestätigt. Die Hüfte hilft mit Maßband-Werten, besonders bei Frauen. Mit den Messfehlern der Kamera kehrt sich das aber um: Die Kamera misst die Hüfte ungenauer als die Taille, und das Modell mit Hüfte schnitt bei Männern gleich, bei Frauen schlechter ab (Streuung {de(r['f_wh_mixed']['sd'], 2)} statt {de(r['f_nw_mixed']['sd'], 2)} Punkte). Den Hals kennt NHANES nicht; an den 433 Unterwasserwiegungen trug er zum neuen Modell nichts bei (Abschnitt 7).</p>

<h2><span class="n">3</span>Wie stark soll das Modell der Kamera misstrauen?</h2>
<p>Ein Modell, das mit verrauschten Taillenwerten trainiert wird, lernt, der Taille weniger zu glauben. Das macht es robust gegen schlechte Fotos, hat aber zwei Nachteile: Es zieht sehr schlanke Menschen zur Mitte, und es reagiert schwächer auf eine echte Veränderung der Taille. Tabelle 2 zeigt diesen Zielkonflikt für Männer.</p>
<table><tr><th>Männer: Anteil des Kamerafehlers im Training</th><th>keiner</th><th>halb</th><th>voll</th></tr>
{tr('Mittlere Abweichung, Maßband-genau', *[de(NL['m', k][0], 2) for k in (0.0, 0.5, 1.0)])}
{tr('Mittlere Abweichung, gute Fotos', *[de(NL['m', k][1], 2) for k in (0.0, 0.5, 1.0)])}
{tr('Mittlere Abweichung, Alltagsfotos', *[de(NL['m', k][2], 2) for k in (0.0, 0.5, 1.0)])}
{tr('Taille +5 % → Körperfett (Punkte)', *[sg(NL['m', k][3], 2) for k in (0.0, 0.5, 1.0)])}
{tr('Versatz bei schlanker Taille (Taille < 47 % der Größe)', *[sg(NL['m', k][4], 2) for k in (0.0, 0.5, 1.0)])}
</table>
<p>Wir haben die Mitte gewählt: das Training mit dem halben Kamerafehler. Es ist bei guten Fotos am genauesten, bei Alltagsfotos immer noch besser als v15 und reagiert auf die Taille fast so stark wie die bewährte RFM-Formel (+1,7 Punkte je 5 % Taille). Weil die App jetzt mehrere Bilder pro Ansicht mittelt, ist ihr Fehler zudem kleiner als bei den Einzelfotos von BodyM. <b>Die angezeigte Spanne rechnet trotzdem mit dem vollen Kamerafehler.</b></p>
<div class="note"><b>Frauen:</b> Bei Frauen sagt die Taille in den DEXA-Daten auch mit Maßband-Werten wenig über das Gewicht hinaus: +5 % Taille entsprechen bei gleichem Gewicht nur {sg(NL['f', 0.0][3], 1)} Punkten (mit halbem Kamerafehler {sg(sens['f']['nw'], 1)}). Die Schätzung für Frauen folgt deshalb vor allem Gewicht, Größe und Alter. Das ist ein Befund der Daten, kein Rechenfehler, hat aber eine Folge: Wer bei gleichem Gewicht Fett ab- und Muskeln aufbaut, sieht das in der Kamera-Schätzung kaum.</div>

<h2><span class="n">4</span>Das Ergebnis</h2>
<p>Geprüft wird wie im Vorgängerbericht die ganze Kette: echte Personen aus NHANES 2017–18 (DEXA), deren Maßband-Taille mit einem zufällig gezogenen echten Kamerafehler aus BodyM verfälscht wird – von einem guten Foto (Test A) oder einem Alltagsfoto (Test B). Diese {de(N['test'], 0)} Personen wurden für keine Anpassung verwendet.</p>
<figure>{img('fig5_compare.png')}<figcaption><b>Abbildung 1.</b> Mittlere Abweichung von DEXA, bisher (v15, so wie die App tatsächlich maß) und neu (v3). „Maßband-genau“: ohne Kamerafehler.</figcaption></figure>
<table><tr><th>Gegen DEXA (NHANES 2017–18)</th><th>v15 Männer</th><th>v3 Männer</th><th>v15 Frauen</th><th>v3 Frauen</th></tr>
{tr('Mittlere Abweichung, gute Fotos', de(mae['m', 'old', 'controlled'], 2), de(mae['m', 'new', 'controlled'], 2), de(mae['f', 'old', 'controlled'], 2), de(mae['f', 'new', 'controlled'], 2))}
{tr('Mittlere Abweichung, Alltagsfotos', de(mae['m', 'old', 'everyday'], 2), de(mae['m', 'new', 'everyday'], 2), de(mae['f', 'old', 'everyday'], 2), de(mae['f', 'new', 'everyday'], 2))}
{tr('Innerhalb ±5 Punkte, gute Fotos', de(w5['m', 'old', 'controlled'], 0) + ' %', de(w5['m', 'new', 'controlled'], 0) + ' %', de(w5['f', 'old', 'controlled'], 0) + ' %', de(w5['f', 'new', 'controlled'], 0) + ' %')}
{tr('Innerhalb ±5 Punkte, Alltagsfotos', de(w5['m', 'old', 'everyday'], 0) + ' %', de(w5['m', 'new', 'everyday'], 0) + ' %', de(w5['f', 'old', 'everyday'], 0) + ' %', de(w5['f', 'new', 'everyday'], 0) + ' %')}
{tr('Systematischer Versatz, gute Fotos', sg(r['m_v2all_controlled']['bias'], 1), sg(r['m_nwall_controlled']['bias'], 1), sg(r['f_v2all_controlled']['bias'], 1), sg(r['f_nwall_controlled']['bias'], 1))}
{tr('Systematischer Versatz, Alltagsfotos', sg(r['m_v2all_everyday']['bias'], 1), sg(r['m_nwall_everyday']['bias'], 1), sg(r['f_v2all_everyday']['bias'], 1), sg(r['f_nwall_everyday']['bias'], 1))}
{tr('DEXA in der 95-%-Spanne, gute / Alltagsfotos', f"{de(covold['m', 'controlled'], 0)} / {de(covold['m', 'everyday'], 0)} %", f"{de(cov['m', 'controlled'], 0)} / {de(cov['m', 'everyday'], 0)} %", f"{de(covold['f', 'controlled'], 0)} / {de(covold['f', 'everyday'], 0)} %", f"{de(cov['f', 'controlled'], 0)} / {de(cov['f', 'everyday'], 0)} %")}
</table>
<p class="small">Tabelle 3. v15 ohne Hals, weil NHANES den Hals nicht misst; im Normalfall mit Hals zeigte v15 eine Spanne von ±{de(half_old['m'])} (Männer) bzw. ±{de(half_old['f'])} Punkten (Frauen), v3 zeigt ±{de(half['m'])} bzw. ±{de(half['f'])}. Spannen-Treffer gemessen an den Personen mit Hüftwert (Männer {de(r['m_nw_mixed']['n'] // 3, 0)}, Frauen {de(r['f_nw_mixed']['n'] // 3, 0)}).</p>
<figure>{img('fig7_scatter.png')}<figcaption><b>Abbildung 2.</b> v3 gegen DEXA mit Kamerafehlern von Alltagsfotos (jede zweite Person des Testjahrgangs). Grau hinterlegt: ±5 Punkte.</figcaption></figure>
<h3>Gleichmäßiger über Alter und Gewicht</h3>
<p>v15 schätzte junge Männer und schlanke Männer um fast 2 Punkte zu niedrig und Frauen mit starkem Übergewicht um 2 Punkte zu hoch. v3 liegt in fast allen Gruppen innerhalb von ±{de(max(abs(grp(s, g)) for s, g in [('m', x) for x in ['18–25 J.', '26–40 J.', '41–59 J.', 'BMI < 22', 'BMI 22–25', 'BMI 25–30', 'BMI ≥ 30', 'schlanke Taille']] + [('f', x) for x in ['18–25 J.', '26–40 J.', '41–59 J.', 'BMI 22–25', 'BMI 25–30', 'BMI ≥ 30']]))} Punkten (Abbildung 3). Die Ausnahme sind schlanke Frauen: Bei einem BMI unter 22 schätzt v3 im Mittel {sg(grp('f', 'BMI < 22'), 1)}, bei schlanker Taille {sg(grp('f', 'schlanke Taille'), 1)} Punkte zu hoch (v15: {sg(grp('f', 'BMI < 22', 'v2'), 1)} bzw. {sg(grp('f', 'schlanke Taille', 'v2'), 1)}). Weitere Rechenformen (BMI², 1/BMI) änderten daran nichts.</p>
<figure>{img('fig6_groups.png')}<figcaption><b>Abbildung 3.</b> Systematische Abweichung von DEXA je Gruppe, mit Maßband-genauen Werten. Gruppen nach dem, was die App kennt (Alter, BMI, Taille im Verhältnis zur Größe), nicht nach dem DEXA-Wert.</figcaption></figure>

<h2><span class="n">5</span>Der Verlauf: wie sicher ist eine Veränderung?</h2>
<p>Liegt die Schätzung bei einem Menschen daneben, dann meist jedes Mal in dieselbe Richtung: Körperbau und Muskelmasse bleiben ja gleich. Für eine Veränderung zählt deshalb nur, wie stark zwei Scans derselben Person voneinander abweichen. In BodyM gibt es von {de(rep['m']['n'] + rep['f']['n'], 0)} Personen zwei Foto-Paare. Mit v3 lag ein einzelner Scan typischerweise {de(rep['m']['robust_single'])} (Männer) bzw. {de(rep['f']['robust_single'])} Punkte (Frauen) neben dem anderen; robust gerechnet, weil einige Paare in ganz anderer Kleidung und Haltung entstanden (einfache Standardabweichung {de(rep['m']['sd_single'])} bzw. {de(rep['f']['sd_single'])}).</p>
<p>Daraus rechnet die App die Spanne einer Veränderung: zwischen zwei einzelnen Scans etwa ±{de(chg2['m'])} Punkte (Männer) bzw. ±{de(chg2['f'])} (Frauen), zwischen den Mittelwerten von je drei Scans ±{de(chg33['m'])} bzw. ±{de(chg33['f'])}. Ab vier Scans prüft die App, wie stark die eigenen Scans von Mal zu Mal schwanken; ist das mehr als in BodyM, nimmt sie den größeren Wert. Ältere Scans (v15) vergleicht sie nicht mit neuen, weil sie anders gemessen wurden.</p>

<h2><span class="n">6</span>Was heißt das für dich?</h2>
<ul>
<li><b>Der Einzelwert ist genauer, aber eine Schätzung.</b> In 95 von 100 Fällen liegt DEXA innerhalb der angezeigten Spanne, für Männer etwa ±{de(half['m'], 0)}, für Frauen etwa ±{de(half['f'], 0)} Punkte.</li>
<li><b>Für Fortschritt zählt der Verlauf.</b> Miss unter gleichen Bedingungen, etwa einmal pro Woche. Die App sagt dir, ob eine Veränderung schon sicher ist oder noch in der Messschwankung liegt.</li>
<li><b>Gute Fotos lohnen sich weiterhin:</b> eng anliegende Kleidung, ruhiger Hintergrund, ganzer Körper im Bild.</li>
<li><b>Schlanke Frauen</b> werden im Mittel um etwa einen Punkt zu hoch geschätzt. Und weil die Schätzung bei Frauen vor allem dem Gewicht folgt, zeigt sie Muskelaufbau bei gleichem Gewicht kaum.</li>
</ul>

<h2><span class="n">7</span>Grenzen dieser Prüfung</h2>
<ol>
<li><b>Weiterhin keine Fotos mit DEXA.</b> Kamera und Modell wurden getrennt geprüft und rechnerisch zusammengesetzt. Ein Feldtest mit 20–30 Personen, die sich vor einem DEXA-Termin scannen, bleibt der wichtigste nächste Schritt.</li>
<li><b>Mehrere Bilder pro Ansicht sind nicht eigens geprüft.</b> BodyM enthält nur Einzelbilder. Der Fehler der App dürfte dadurch kleiner sein als hier angenommen; die Spanne haben wir bewusst nicht verkleinert.</li>
<li><b>Unterwasserwiegen.</b> Gegen die 433 Unterwasserwiegungen liegt v3 bei Männern {sg(fis['m', 'v3']['bias'])} Punkte über dem Referenzwert (v15 mit Hals {sg(fis['m', 'v2']['bias'])}; erwartet sind wegen des Methodenunterschieds etwa +6), streut aber etwas stärker (Standardabweichung {de(fis['m', 'v3']['sd'])} statt {de(fis['m', 'v2']['sd'])}). Die Gewichte von v15 waren an genau diesen Personen angepasst, das begünstigt v15; der Hals erklärt den Unterschied nicht. Bei den Frauen dieses Datensatzes (Mittel 20 Jahre, BMI 21,6, Taille an der schmalsten Stelle mit dem Maßband) liegt v3 {sg(fis['f', 'v3']['bias'])} Punkte darüber, etwa 3–4 Punkte mehr als erwartet. Diese Gruppe liegt am Rand der NHANES-Daten; das passt zur Überschätzung schlanker Frauen in Abschnitt 4.</li>
<li><b>Alter.</b> Geeicht ist das Modell an 18- bis 59-Jährigen. Für Ältere sagt die App, dass es weniger geprüft ist.</li>
<li><b>Alltagsfotos von Männern:</b> Hier enthält die Spanne DEXA in {de(cov['m', 'everyday'], 0)} statt 95 von 100 Fällen, bei einem Versatz von {sg(r['m_nwall_everyday']['bias'])} Punkten.</li>
<li><b>Die Taille im Vergleich der Datensätze.</b> Bei gleicher Größe und gleichem Gewicht stimmt die Taille in BodyM auf etwa ±3 % mit der in NHANES (Beckenkamm) überein. Kleine Unterschiede in der Definition stecken im Fehler, den wir als Kamerafehler zählen.</li>
<li><b>Stichprobe.</b> NHANES bildet die US-Bevölkerung ab. Sehr muskulöse und sehr schlanke Menschen sind selten.</li>
</ol>

<h2 class="pb">A Anhang: Modell und Konstanten</h2>
<p class="small">Körperfett (%) = Summe aus Konstante und Koeffizient × Merkmal, begrenzt auf 3–60 %. Umfänge in cm, Größe in cm, Gewicht in kg, ln = natürlicher Logarithmus. Spanne = Schätzung ± 1,96 × Streuung; die App verbreitert sie, wenn die Fotos eines Scans schlecht übereinstimmen und im Oberkörper-Modus (Maßstab ±3 %). Die App-Funktion stimmt bei allen {de(N['test'], 0)} Testpersonen bis auf 10⁻¹³ mit der Auswertung überein.</p>
<table><tr><th>Merkmal</th><th>Männer</th><th>Frauen</th></tr>{coef_rows}
{tr('Streuung gegen DEXA mit vollem Kamerafehler (Punkte)', de(CAL['m']['sd'], 2), de(CAL['f']['sd'], 2))}
{tr('Streuung eines Scans gegen den nächsten (Punkte)', de(CAL['m']['rep'], 2), de(CAL['f']['rep'], 2))}</table>
<p class="small"><b>Skripte</b> (in <i>docs/validierung</i>): prep_nhanes2.py (Daten), fit_exact.py und fit_forms.py (welche Maße, welche Form), noise_level.py und lean_check.py (Kamerafehler im Training, schlanke Menschen), neck_check.py (Hals), analysis3.py (Eichung und Auswertung, schreibt calib3.json und results3.json), verify_js3.py (App gleich Auswertung), smoke_app.py (Durchlauf in der App), figures3.py und make_report3.py (Bericht). Die Kamera-Messungen stammen aus run_bodym.py, einmal mit dem Code von v15 (res_bodym_v15.json) und einmal mit dem neuen Code (res_bodym.json).</p>
<h2>Quellen</h2>
<ol class="refs">
<li>CDC/NCHS: National Health and Nutrition Examination Survey, Zyklen 2011–2018, Dateien DXX (DEXA), BMX (Körpermaße), DEMO. <a href="https://wwwn.cdc.gov/nchs/nhanes/">wwwn.cdc.gov/nchs/nhanes</a></li>
<li>Ruiz N. u. a. (2022): Human Body Measurement Estimation with Adversarial Augmentation. 3DV 2022. <a href="https://arxiv.org/abs/2210.05667">arxiv.org/abs/2210.05667</a> · Daten: <a href="https://registry.opendata.aws/bodym/">registry.opendata.aws/bodym</a> (CC BY-NC 4.0)</li>
<li>Johnson R. W. (1996): Fitting Percentage of Body Fat to Simple Body Measurements. Journal of Statistics Education 4(1). Daten: <a href="https://www.openml.org/data/download/52738/bodyfat.arff">openml.org/data/download/52738/bodyfat.arff</a>; Frauen: <a href="https://www.kaggle.com/datasets/simonezappatini/body-fat-extended-dataset">kaggle.com/datasets/simonezappatini/body-fat-extended-dataset</a></li>
<li>Woolcott O. O., Bergman R. N. (2018): Relative fat mass (RFM) as a new estimator of whole-body fat percentage. Scientific Reports 8, 10980. <a href="https://doi.org/10.1038/s41598-018-29362-1">doi.org/10.1038/s41598-018-29362-1</a></li>
<li>Google MediaPipe Pose Landmarker (Pose-Modell der App). <a href="https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker">ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker</a></li>
</ol>
</body></html>"""
open(os.path.join(OUT, 'report3.html'), 'w', encoding='utf-8').write(html)
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); p = b.new_page(); p.goto('file:///' + os.path.join(OUT, 'report3.html').replace('\\', '/')); p.wait_for_timeout(500)
    p.pdf(path=PDF, format='A4', print_background=True, margin={'top': '18mm', 'bottom': '18mm', 'left': '18mm', 'right': '18mm'},
          display_header_footer=True, header_template='<span></span>',
          footer_template='<div style="font-family:Segoe UI;font-size:7.5pt;color:#888;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>')
    b.close()
print('PDF:', PDF)
