"""Builds the German report (HTML with the SVG figures inline) and prints it to PDF with Edge."""
import json, os, sys
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'report')
PDF = sys.argv[1] if len(sys.argv) > 1 else os.path.join(OUT, 'koerperfett-validierung.pdf')
D = json.load(open(os.path.join(HERE, 'results.json'))); r = D['res']; cam = D['cam']; C = D['calib']; N = D['n']; CV = D['cv']
UP = json.load(open(os.path.join(HERE, 'upper_se.json')))
def de(x, d=1): return f'{x:,.{d}f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
def sg(x, d=1): return ('+' if x >= 0 else '−') + de(abs(x), d)
import base64
def svg(name):
    b = base64.b64encode(open(os.path.join(OUT, name.replace('.svg', '.png')), 'rb').read()).decode(); return f'<img src="data:image/png;base64,{b}" alt="">'
fis_n = N['fis_m'] + N['fis_f']; nh_n = N['nh_train'] + N['nh_test']; people = fis_n + nh_n + cam['accept']['subjects']
v1m, v1f = r['fis_m_app_controlled'], r['fis_f_app_controlled']
v1lm, v1lf, v2lm, v2lf = r['fis_m_v1_controlled_leveled'], r['fis_f_v1_controlled_leveled'], r['fis_m_v2_controlled_leveled'], r['fis_f_v2_controlled_leveled']
ev = {s: r[f'nh_{s}_v2_everyday'] for s in 'mf'}; co = {s: r[f'nh_{s}_v2_controlled'] for s in 'mf'}
cw = {k: cam[k] for k in ['controlled_m', 'controlled_f', 'everyday_m', 'everyday_f']}
half = {s: 0.674 * C[s]['sd']['full'] for s in 'mf'}

def row(label, a, b, fmt=lambda v: de(v)):
    return f'<tr><td>{label}</td><td>{fmt(a)}</td><td>{fmt(b)}</td></tr>'

CSS = """
@page { size: A4; margin: 18mm 18mm 18mm 18mm; }
* { box-sizing: border-box; }
body { font-family: Cambria, Georgia, serif; font-size: 10.4pt; line-height: 1.5; color: #191919; margin: 0; }
h1, h2, h3, .sans, table, figcaption, .tiles, .chain, .kicker, .abstract h3 { font-family: 'Segoe UI', system-ui, sans-serif; }
.kicker { font-size: 8.5pt; letter-spacing: .08em; text-transform: uppercase; color: #666; margin: 0 0 4mm; }
h1 { font-size: 21pt; line-height: 1.2; margin: 0 0 3mm; font-weight: 650; letter-spacing: -.01em; }
.sub { font-size: 11pt; color: #444; margin: 0 0 6mm; font-style: italic; }
.meta { font-family: 'Segoe UI', sans-serif; font-size: 8.5pt; color: #666; border-top: 1px solid #ddd; border-bottom: 1px solid #ddd; padding: 2mm 0; margin-bottom: 6mm; }
h2 { font-size: 13pt; margin: 7mm 0 2mm; font-weight: 650; break-after: avoid; }
h2 .n { color: #f47230; margin-right: 2mm; }
h3 { font-size: 10.5pt; margin: 4mm 0 1mm; font-weight: 650; break-after: avoid; }
p { margin: 0 0 2.6mm; }
li::marker { font-family: 'Segoe UI', sans-serif; color: #888; }
.abstract { background: #f6f5f2; border-left: 3px solid #f47230; padding: 4mm 5mm; margin: 0 0 5mm; }
.abstract h3 { margin-top: 0; font-size: 9pt; letter-spacing: .06em; text-transform: uppercase; color: #666; }
.abstract p { margin-bottom: 1.8mm; }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; margin: 4mm 0 5mm; break-inside: avoid; }
.tile { border: 1px solid #e2e2e2; border-radius: 3px; padding: 3mm 3.5mm; }
.tile .v { font-size: 17pt; font-weight: 650; line-height: 1.15; }
.tile .v small { font-size: 9pt; font-weight: 500; color: #666; }
.tile .l { font-size: 8.3pt; color: #555; line-height: 1.35; margin-top: 1mm; }
figure { margin: 4mm 0 5mm; break-inside: avoid; }
figure img { width: 100%; height: auto; display: block; }
figcaption { font-size: 8.4pt; color: #555; line-height: 1.4; margin-top: 1.5mm; }
figcaption b { color: #191919; }
table { border-collapse: collapse; width: 100%; font-size: 8.6pt; margin: 2mm 0 4mm; break-inside: avoid; }
th, td { text-align: left; padding: 1.3mm 2mm; border-bottom: 1px solid #e6e6e6; vertical-align: top; }
th { font-weight: 600; color: #444; border-bottom: 1.2px solid #999; }
td:not(:first-child), th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; }
table.left td, table.left th { text-align: left !important; }
.chain { display: flex; align-items: stretch; gap: 0; margin: 3mm 0 5mm; break-inside: avoid; }
.chain .box { flex: 1; border: 1px solid #d8d8d8; border-radius: 3px; padding: 2.5mm 3mm; font-size: 8.4pt; line-height: 1.35; }
.chain .box b { display: block; font-size: 9pt; margin-bottom: .8mm; }
.chain .box i { color: #666; font-style: normal; display: block; margin-top: 1mm; }
.chain .arr { width: 7mm; display: flex; align-items: center; justify-content: center; color: #f47230; font-size: 14pt; }
.chain .box.hl { border-color: #f47230; background: #fff8f4; }
.note { font-family: 'Segoe UI', sans-serif; font-size: 8.8pt; background: #f2f7fd; border-left: 3px solid #257de0; padding: 2.5mm 4mm; margin: 3mm 0 4mm; break-inside: avoid; }
ul, ol { margin: 0 0 3mm; padding-left: 5mm; } ul { list-style-type: '–  '; } li { margin-bottom: 1.2mm; }
.refs { font-size: 8.4pt; line-height: 1.4; } .refs li { margin-bottom: 1.5mm; text-align: left; }
a { color: #1a5fb4; text-decoration: none; word-break: break-all; }
.pb { break-before: page; }
.small { font-size: 8.6pt; color: #444; }
"""

html = f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Wie genau ist die FitScan-Körperfettkamera?</title><style>{CSS}</style></head><body>
<p class="kicker">FitScan · Validierungsbericht · 3. Dezember 2026</p>
<h1>Wie genau ist die FitScan-Körperfettkamera?</h1>
<p class="sub">Eine Prüfung mit den Daten von rund {de(people / 1000, 1)} Tausend Menschen – und was wir daraufhin an der App geändert haben</p>
<div class="meta">Geprüft wird der Code der App selbst (Version fitscan-v15): dieselben Funktionen, die auf dem Handy laufen, in einem Browser auf dem PC. Alle Zahlen sind reproduzierbar (feste Zufallsstartwerte, Skripte im Anhang).</div>

<div class="abstract"><h3>Kurzfassung</h3>
<p><b>Die Frage.</b> Die Kamera schätzt aus vier Fotos Hals-, Taillen- und Hüftumfang und berechnet daraus mit drei bekannten Formeln den Körperfettanteil – samt einer Spanne, die „mit 95 % Sicherheit“ den wahren Wert enthalten soll. Stimmt das?</p>
<p><b>Das Vorgehen.</b> Einen öffentlichen Datensatz mit Handyfotos <i>und</i> DEXA-Scan derselben Personen gibt es nicht. Wir haben die Messkette deshalb in ihre Glieder zerlegt und jedes Glied mit den besten verfügbaren Daten geprüft: die Kamera an {cam['accept']['pairs']} Foto-Paaren mit 3D-Körperscan (Amazon BodyM), die Formeln an {de(nh_n, 0)} DEXA-Messungen (US-Gesundheitsstudie NHANES) und {fis_n} Unterwasserwiegungen. Danach haben wir beides zusammengesetzt: echte Personen, echte Kamerafehler, die Rechnung der App.</p>
<p><b>Das Ergebnis.</b> Die Kamera misst die Taille unter guten Bedingungen auf etwa ±4 % genau, bei Alltagsfotos auf etwa ±9 %. Den größeren Fehler machen aber die Formeln selbst. Die bisherige App hatte die Unsicherheit unterschätzt: Im Normalfall (mit Halsumfang) enthielt ihre Spanne den Referenzwert nur bei {de(v1lm['coverage'], 0)} % der Männer und {de(v1lf['coverage'], 0)} % der Frauen statt bei 95 %. Die überarbeitete Rechnung (v2) ist auf DEXA geeicht, gewichtet die Formeln nach ihrer gemessenen Genauigkeit und zeigt eine ehrliche Spanne. Sie trifft jetzt in {de(min(ev['m']['coverage'], ev['f']['coverage']), 0)}–{de(max(co['m']['coverage'], co['f']['coverage'], v2lm['coverage']), 0)} % der Fälle. Gegenüber DEXA liegt die Schätzung im Mittel {de(co['m']['mae'])}–{de(ev['f']['mae'])} Prozentpunkte daneben (geprüft ohne Hals, weil die DEXA-Daten keinen Halsumfang haben).</p>
</div>

<div class="tiles">
 <div class="tile"><div class="v">±{de((cw['controlled_m']['waist_rel']['sd'] + cw['controlled_f']['waist_rel']['sd']) / 2, 0)} %<small> · ±{de((cw['everyday_m']['waist_rel']['sd'] + cw['everyday_f']['waist_rel']['sd']) / 2, 0)} %</small></div><div class="l">Messfehler der Kamera beim Taillenumfang: gute Fotos · Alltagsfotos (Standardabweichung)</div></div>
 <div class="tile"><div class="v">{de(v1lm['coverage'], 0)} % → {de(v2lm['coverage'], 0)} %</div><div class="l">Männer: Anteil, bei dem der Referenzwert in der angezeigten Spanne liegt (Ziel 95 %); Frauen {de(v1lf['coverage'], 0)} % → {de(v2lf['coverage'], 0)} %</div></div>
 <div class="tile"><div class="v">{de(co['m']['mae'])}<small> Pkt.</small></div><div class="l">Mittlere Abweichung von DEXA bei guten Fotos (Männer; Frauen {de(co['f']['mae'])}, Alltagsfotos {de(ev['m']['mae'])} / {de(ev['f']['mae'])})</div></div>
</div>

<h2><span class="n">1</span>Warum nicht einfach mit Jeff Nippards Video vergleichen?</h2>
<p>Die naheliegende Idee: Jeff Nippard zeigt im Video „What Every Body Fat % Actually Looks Like (50% to 5%)“ Menschen, deren Körperfett per DEXA gemessen wurde. Man könnte die Kamera auf diese Bilder richten und vergleichen. Das funktioniert aus drei Gründen nicht gut:</p>
<ul>
<li><b>Zu wenige Personen.</b> Im Video sind es eine Handvoll Menschen, je einer pro Körperfettstufe. Eine vollständige Liste mit Einzelwerten haben wir nicht gefunden. Mit so wenigen Personen ist die Unsicherheit des Tests selbst größer als der Fehler, den wir messen wollen. Für eine belastbare Aussage braucht man Hunderte.</li>
<li><b>Es fehlen die Eingaben.</b> Die App braucht Körpergröße, Gewicht und Alter sowie Fotos von vorn <i>und</i> von der Seite in einer festen Haltung. Videobilder liefern das nicht; schon die Körpergröße müsste geraten werden, und sie bestimmt den Maßstab jedes Umfangs.</li>
<li><b>Die Bilder gehören uns nicht.</b> Für eine reproduzierbare Prüfung muss man die Daten herunterladen und weitergeben dürfen.</li>
</ul>
<p>Wir haben deshalb nach offenen wissenschaftlichen Datensätzen gesucht. Einen Datensatz, der Handyfotos und DEXA-Scans derselben Personen enthält, gibt es nach unserer Recherche öffentlich nicht. Es gibt aber sehr gute Daten für jedes einzelne Glied der Kette.</p>

<h2><span class="n">2</span>Die Idee: die Messkette zerlegen</h2>
<p>Die Kamera-Schätzung entsteht in zwei Schritten. Jeder Schritt hat seinen eigenen Fehler, und beide Fehler addieren sich:</p>
<div class="chain">
 <div class="box"><b>4 Fotos</b>vorn, Seite, hinten, Seite<i>+ Größe, Gewicht, Alter</i></div><div class="arr">→</div>
 <div class="box hl"><b>Glied 1: Kamera</b>Umriss → Breite und Tiefe → Umfänge von Hals, Taille, Hüfte<i>geprüft mit BodyM (3D-Scan)</i></div><div class="arr">→</div>
 <div class="box hl"><b>Glied 2: Formeln</b>Navy, RFM und BMI-Formel → Körperfett in %<i>geprüft mit DEXA und Unterwasserwiegen</i></div><div class="arr">→</div>
 <div class="box"><b>Glied 3: Gesamtkette</b>echte Personen + echte Kamerafehler<i>trifft die Spanne?</i></div>
</div>
<p>Ein Bild dafür: Wer wissen will, wie genau eine Küchenwaage mit einem Rezept zusammen funktioniert, kann erst die Waage mit Eichgewichten prüfen und dann das Rezept mit genau abgewogenen Zutaten. Danach rechnet man durch, was passiert, wenn man das Rezept mit dieser Waage nachkocht. Genau so sind wir vorgegangen.</p>

<h3>Die Daten</h3>
<table class="left">
<tr><th>Datensatz</th><th>Was er enthält</th><th>Wofür</th></tr>
<tr><td><b>Amazon BodyM</b><br>(Ruiz u. a. 2022)</td><td>{cam['accept']['pairs']} Foto-Paare (vorn + Seite) von {cam['accept']['subjects']} Personen als Umriss-Masken, dazu Taille und Hüfte aus einem 3D-Körperscan. Test A: kontrollierte Aufnahmen, Test B: Fotos im Alltag.</td><td>Glied 1</td></tr>
<tr><td><b>NHANES 2011–2018</b><br>(US-Gesundheitsbehörde CDC)</td><td>{de(nh_n, 0)} Erwachsene mit DEXA-Ganzkörperscan, Größe, Gewicht, Alter, Taillenumfang (Maßband). Kein Halsumfang.</td><td>Glied 2: Eichung auf 2011–2016, Test nur auf 2017–2018 ({de(N['nh_test'], 0)} Personen)</td></tr>
<tr><td><b>Johnson-/Fisher-Datensatz</b><br>+ Erweiterung um Frauen</td><td>{N['fis_m']} Männer und {N['fis_f']} Frauen mit Unterwasserwiegen und Maßband-Umfängen von Hals, Taille, Hüfte.</td><td>Glied 2 für die Navy-Formel; Gewichtung</td></tr>
</table>
<p class="small">DEXA (Röntgen-Absorptiometrie) ist die Methode aus Nippards Video und gilt im Alltag als Goldstandard. Unterwasserwiegen ist die ältere Referenzmethode: Aus der Dichte des Körpers wird der Fettanteil errechnet. Beide sind genau, liefern aber nicht exakt dieselben Werte – dazu gleich mehr.</p>

<h2><span class="n">3</span>Glied 1: Wie gut misst die Kamera Umfänge?</h2>
<p>BodyM stellt für jede Person einen Umriss von vorn und einen von der Seite bereit, so wie ihn die App aus einem Foto ausschneidet. Wir haben diese Umrisse unverändert durch den Messcode der App geschickt: Die Körperpunkte (Schultern, Hüfte usw.) findet dasselbe Pose-Modell wie auf dem Handy, Breite und Tiefe werden auf derselben Höhe gemessen und mit derselben Ellipsen-Rechnung in Umfänge umgerechnet. Den Vergleich liefert der 3D-Scan.</p>
<figure>{svg('fig1_camera.svg')}<figcaption><b>Abbildung 1.</b> Taillenumfang aus den Fotos gegen den Wert aus dem 3D-Scan. Jeder Punkt ist ein Foto-Paar; auf der gestrichelten Linie wäre die Messung perfekt. Links kontrollierte Aufnahmen, rechts Alltagsfotos mit Kleidung, schlechterer Haltung und wechselnden Abständen.</figcaption></figure>
<table>
<tr><th>Kamera gegen 3D-Scan</th><th>Taille gute Fotos</th><th>Taille Alltag</th><th>Hüfte gute Fotos</th><th>Hüfte Alltag</th></tr>
<tr><td>Männer: mittlere Abweichung (cm)</td><td>{de(cw['controlled_m']['waist']['mae'])}</td><td>{de(cw['everyday_m']['waist']['mae'])}</td><td>{de(cw['controlled_m']['hip']['mae'])}</td><td>{de(cw['everyday_m']['hip']['mae'])}</td></tr>
<tr><td>Frauen: mittlere Abweichung (cm)</td><td>{de(cw['controlled_f']['waist']['mae'])}</td><td>{de(cw['everyday_f']['waist']['mae'])}</td><td>{de(cw['controlled_f']['hip']['mae'])}</td><td>{de(cw['everyday_f']['hip']['mae'])}</td></tr>
<tr><td>Systematischer Versatz (cm, Männer / Frauen)</td><td>{sg(cw['controlled_m']['waist']['bias'])} / {sg(cw['controlled_f']['waist']['bias'])}</td><td>{sg(cw['everyday_m']['waist']['bias'])} / {sg(cw['everyday_f']['waist']['bias'])}</td><td>{sg(cw['controlled_m']['hip']['bias'])} / {sg(cw['controlled_f']['hip']['bias'])}</td><td>{sg(cw['everyday_m']['hip']['bias'])} / {sg(cw['everyday_f']['hip']['bias'])}</td></tr>
</table>
<p><b>Was das heißt:</b> Die Kamera hat kaum einen systematischen Fehler; sie misst also nicht dauerhaft zu viel oder zu wenig. Die Streuung hängt stark von der Aufnahme ab. Bei guten Fotos liegt die Taille typischerweise 2–3 cm daneben – etwa so viel, wie zwei Menschen mit einem Maßband auch auseinanderliegen. Bei Alltagsfotos sind es rund 6 cm. Zwei Fotos derselben Person ergaben im Median eine um {de(cam['repeat']['median_diff_pct'])} % verschiedene Taille.</p>
<p><b>Oberkörper-Modus:</b> Ohne Füße im Bild schätzt die App den Maßstab aus dem Abstand vom Scheitel zur Hüfte. Bei guten Fotos streut die Taille damit etwas mehr (±{de(cw['controlled_m']['upper_waist_rel']['sd'], 0)} % statt ±{de(cw['controlled_m']['waist_rel']['sd'], 0)} %). Bei Alltagsfotos von Männern lag sie im Mittel um {sg(cw['everyday_m']['upper_waist_rel']['bias'])} % zu hoch. Das ist ein offener Punkt (Abschnitt 7).</p>

<h2><span class="n">4</span>Glied 2: Wie gut sind die Formeln?</h2>
<p>Die App rechnet mit drei veröffentlichten Formeln. Die <b>Navy-Formel</b> der US-Armee nutzt Hals, Taille (bei Frauen auch Hüfte) und Größe. Die <b>Relative Fat Mass (RFM)</b> braucht nur Taille und Größe. Die <b>BMI-Formel</b> nach Deurenberg nutzt Gewicht, Größe, Alter und Geschlecht und sieht die Kamera gar nicht. Hier haben wir sie mit Maßband-Werten gefüttert, also ohne jeden Kamerafehler.</p>
<figure>{svg('fig2_formulas.svg')}<figcaption><b>Abbildung 2.</b> Wie weit liegt jede Formel im Mittel vom Referenzwert entfernt (Punkt), und wie stark streut sie (Strich = ±1 Standardabweichung)? Blau: gegen DEXA (NHANES 2017–18, {de(N['nh_test'], 0)} Personen). Orange: gegen Unterwasserwiegen ({fis_n} Personen). Für die Navy-Formel gibt es keinen DEXA-Vergleich, weil NHANES den Hals nicht misst.</figcaption></figure>
<p><b>Erste Beobachtung: Jede Formel irrt sich bei jedem Menschen anders.</b> Selbst mit perfekt gemessenen Umfängen streuen die Formeln um ±3,4 bis ±6 Prozentpunkte. Das ist mehr als der Fehler, den die Kamera hinzufügt. Zwei Menschen mit gleicher Größe, gleichem Gewicht und gleicher Taille können eben verschieden viel Muskeln haben.</p>
<p><b>Zweite Beobachtung: Die Referenzmethoden sind sich nicht einig.</b> Gegen Unterwasserwiegen liegen alle drei Formeln 2–6 Punkte zu hoch, gegen DEXA kaum. Daran sind nicht die Formeln schuld. Das sieht man an der BMI-Formel: Sie nutzt keinerlei Umfänge, ist aber gegenüber den Unterwasser-Daten {sg(r['fis_m_bmi_raw']['bias'])} (Männer) bzw. {sg(r['fis_f_bmi_raw']['bias'])} Punkte (Frauen) verschoben und gegenüber DEXA nur {sg(r['nh_m_bmi_raw']['bias'])} bzw. {sg(r['nh_f_bmi_raw']['bias'])}. Hinter dem Versatz stecken also die Referenzmethode und die ältere Stichprobe, nicht die Messung. Wir richten die App deshalb auf DEXA aus, denn damit vergleichen sich Nutzer, auch in Nippards Video.</p>
<div class="note"><b>Der Trick mit der Brücke.</b> Die Navy-Formel lässt sich nicht direkt mit DEXA vergleichen, weil NHANES keinen Halsumfang hat. In den Unterwasser-Daten sehen wir aber für dieselben Menschen Navy- <i>und</i> BMI-Formel. Den Abstand der BMI-Formel zu DEXA kennen wir aus NHANES. Zusammen ergibt das den Abstand der Navy-Formel zu DEXA: bei Männern {sg(C['m']['bridge'])}, bei Frauen {sg(C['f']['bridge'])} Punkte. Eine Studie mit 609 US-Marines (Potter u. a. 2022), die Navy direkt mit DEXA verglichen hat, fand −2,6/−2,5 (Männer) und +2,3/+1,3 (Frauen). Die App nimmt den Mittelwert beider Wege und rechnet den verbleibenden Unterschied als zusätzliche Unsicherheit in die Spanne ein.</div>

<h2><span class="n">5</span>Glied 3: Die ganze Kette</h2>
<p>Jetzt setzen wir alles zusammen. Für jede Person aus NHANES und dem Unterwasser-Datensatz nehmen wir die echten Maßband-Werte und verfälschen sie mit einem <i>echten</i> Kamerafehler: einem zufällig gezogenen Messfehler aus BodyM, mal von einem guten, mal von einem Alltagsfoto. Das geht durch die Rechnung der App. Dann prüfen wir, wie weit die Schätzung vom Referenzwert entfernt liegt und ob der Referenzwert in der angezeigten Spanne liegt.</p>
<h3>Was in der bisherigen App (v1) nicht stimmte</h3>
<ul>
<li><b>Die Spanne war zu schmal.</b> Die App zeigte ±6–7 Punkte und versprach „95 % Sicherheit“. Bei Messungen mit Hals (dem Normalfall der Kamera) lag der Referenzwert aber nur bei {de(v1lm['coverage'], 0)} % der Männer und {de(v1lf['coverage'], 0)} % der Frauen darin, selbst nach Abzug des Niveauunterschieds der Unterwasser-Methode. Die Formelfehler waren zu optimistisch angesetzt.</li>
<li><b>Keine Eichung.</b> Die RFM-Formel liegt bei Frauen {sg(r['nh_f_rfm_raw']['bias'])} Punkte über DEXA, die Navy-Formel bei Männern rund 3 Punkte darunter. Die App rechnete mit den Rohwerten.</li>
<li><b>Gewichtung nach Lehrbuch statt nach Messung.</b> Die Formeln wurden mit festen, angenommenen Fehlern gemischt. Dass die Navy-Formel am empfindlichsten auf Kamerafehler reagiert, weil sie von der <i>Differenz</i> Taille minus Hals lebt, spielte keine Rolle.</li>
</ul>
<h3>Was v2 anders macht</h3>
<ol>
<li><b>Eichung auf DEXA:</b> Von jeder Formel wird ihr gemessener Versatz abgezogen (Tabelle im Anhang).</li>
<li><b>Gewichte aus den Daten:</b> Die Formeln werden so gemischt, dass der Fehler <i>mit realistischen Kamerafehlern</i> am kleinsten wird. Die Gewichte sind nie negativ und wurden mit 5-facher Kreuzvalidierung geprüft: in jedem Durchgang an 80 % der Personen bestimmt und an den übrigen 20 % getestet. Ergebnis: Navy {de(C['m']['w']['full']['navy'] * 100, 0)} % / BMI {de(C['m']['w']['full']['bmi'] * 100, 0)} % bei Männern, {de(C['f']['w']['full']['navy'] * 100, 0)} % / {de(C['f']['w']['full']['bmi'] * 100, 0)} % bei Frauen. Ohne erkannten Hals: RFM {de(C['m']['w']['nonavy']['rfm'] * 100, 0)} % / BMI {de(C['m']['w']['nonavy']['bmi'] * 100, 0)} % (Männer).</li>
<li><b>Ehrliche Spanne:</b> Die Breite ist die tatsächlich gemessene Streuung der ganzen Kette plus die Unsicherheit der Navy-Eichung. Nur wenn die Fotos eines Scans untereinander schlecht übereinstimmen oder der Oberkörper-Modus genutzt wird, wird sie zusätzlich breiter.</li>
<li><b>Muskel-Regel:</b> Wer für seine Größe schwer ist (BMI ≥ 27), aber eine schmale Taille hat (Taille &lt; halbe Körpergröße), bei dem überschätzt die BMI-Formel das Fett. Ihr Anteil geht dann an die Taillen-Formel. In NHANES sank der Versatz dieser Gruppe damit von {sg(r['nh_m_v1_athletic']['bias'])} auf {sg(r['nh_m_v2_athletic']['bias'])} Punkte. Es waren allerdings nur {r['nh_m_v2_athletic']['n']} Männer.</li>
</ol>
<figure>{svg('fig3_coverage.svg')}<figcaption><b>Abbildung 3.</b> Wie oft liegt der Referenzwert in der Spanne, die die App anzeigt? Grau: bisherige App, orange: v2. Gestrichelt: das Versprechen von 95 %. Die DEXA-Zeilen gelten für Messungen ohne Hals (NHANES hat keinen); die Unterwasser-Zeilen für den Normalfall mit Hals, nach Abzug des Niveauunterschieds der Methode.</figcaption></figure>
<figure>{svg('fig4_scatter.svg')}<figcaption><b>Abbildung 4.</b> v2-Schätzung gegen DEXA für die {de(N['nh_test'], 0)} Personen des Testjahrgangs 2017–18, mit Kamerafehlern von Alltagsfotos. Diese Personen wurden für keine Eichung verwendet. Grau hinterlegt: ±5 Prozentpunkte um die perfekte Linie.</figcaption></figure>
<table>
<tr><th>Ergebnis gegen DEXA (Testjahrgang)</th><th>v1 Männer</th><th>v2 Männer</th><th>v1 Frauen</th><th>v2 Frauen</th></tr>
<tr><td>Versatz, gute Fotos (Punkte)</td><td>{sg(r['nh_m_v1_controlled']['bias'])}</td><td>{sg(r['nh_m_v2_controlled']['bias'])}</td><td>{sg(r['nh_f_v1_controlled']['bias'])}</td><td>{sg(r['nh_f_v2_controlled']['bias'])}</td></tr>
<tr><td>Mittlere Abweichung, gute Fotos</td><td>{de(r['nh_m_v1_controlled']['mae'])}</td><td>{de(r['nh_m_v2_controlled']['mae'])}</td><td>{de(r['nh_f_v1_controlled']['mae'])}</td><td>{de(r['nh_f_v2_controlled']['mae'])}</td></tr>
<tr><td>Mittlere Abweichung, Alltagsfotos</td><td>{de(r['nh_m_v1_everyday']['mae'])}</td><td>{de(r['nh_m_v2_everyday']['mae'])}</td><td>{de(r['nh_f_v1_everyday']['mae'])}</td><td>{de(r['nh_f_v2_everyday']['mae'])}</td></tr>
<tr><td>Innerhalb ±5 Punkte, gute Fotos</td><td>{de(r['nh_m_v1_controlled']['within5'], 0)} %</td><td>{de(r['nh_m_v2_controlled']['within5'], 0)} %</td><td>{de(r['nh_f_v1_controlled']['within5'], 0)} %</td><td>{de(r['nh_f_v2_controlled']['within5'], 0)} %</td></tr>
<tr><td>Referenz in der 95-%-Spanne, Alltagsfotos</td><td>{de(r['nh_m_v1_everyday']['coverage'], 0)} %</td><td>{de(r['nh_m_v2_everyday']['coverage'], 0)} %</td><td>{de(r['nh_f_v1_everyday']['coverage'], 0)} %</td><td>{de(r['nh_f_v2_everyday']['coverage'], 0)} %</td></tr>
</table>
<p>Ohne Hals war die alte App gegen DEXA schon ordentlich. v2 verbessert hier vor allem den Versatz bei Frauen und die Genauigkeit bei guten Fotos; bei Alltagsfotos bleibt sie etwa gleich. Der große Unterschied liegt bei der Spanne im Normalfall mit Hals (Abbildung 3): Dort hat die alte App deutlich zu viel versprochen.</p>
<p>Ehrlich heißt auch: Die Spanne ist breiter geworden. Für Männer zeigt die App jetzt im Normalfall etwa ±{de(1.96 * C['m']['sd']['full'], 0)} Punkte, für Frauen etwa ±{de(1.96 * C['f']['sd']['full'], 0)}. Das klingt viel. Es ist aber das, was eine Schätzung aus Umfängen tatsächlich leisten kann, und es passt zu den Literaturwerten der Navy-Formel gegen DEXA (±3,7 bis ±4,8 Punkte Standardabweichung bei Potter u. a.). Bei Männern ist die Spanne vermutlich etwas zu vorsichtig: Sie wurde gegen Unterwasserwiegen bestimmt, und diese Methode hat selbst eine Messunsicherheit.</p>

<h2><span class="n">6</span>Was heißt das für dich?</h2>
<ul>
<li><b>Ein einzelner Scan ist eine Schätzung, keine Messung.</b> In der Hälfte der Fälle liegt DEXA innerhalb von etwa ±{de(half['m'], 1)} Punkten (Männer) bzw. ±{de(half['f'], 1)} Punkten (Frauen) um den angezeigten Wert, in 95 % der Fälle innerhalb der angezeigten Spanne.</li>
<li><b>Der Verlauf ist viel genauer als der Einzelwert.</b> Der größte Fehler ist persönlich und gleich bleibend: Die Formel irrt sich bei dir jedes Mal in dieselbe Richtung, weil dein Körperbau derselbe bleibt. Bei einer <i>Veränderung</i> hebt sich dieser Fehler weitgehend auf. Übrig bleibt die Schwankung von Scan zu Scan, rund 1–1,5 Punkte. Die mittelt sich weg, wenn du regelmäßig misst und auf den Trend schaust.</li>
<li><b>Gute Fotos lohnen sich.</b> Eng anliegende Kleidung, aufrecht stehen, ganzer Körper im Bild: Damit halbiert sich der Kamerafehler ungefähr (±4 % statt ±9 %).</li>
<li><b>Den Ganzkörper-Modus nehmen, wenn es geht.</b> Der Oberkörper-Modus ist bequemer, aber weniger geprüft (Abschnitt 7).</li>
<li><b>Sehr muskulös oder sehr schlank?</b> Dann sind alle drei Formeln unsicherer als hier angegeben. Diese Gruppen sind in den Daten kaum vertreten.</li>
</ul>

<h2><span class="n">7</span>Grenzen dieser Prüfung</h2>
<ol>
<li><b>Keine Fotos mit DEXA.</b> Die Kette wurde zerlegt. Wir nehmen an, dass Kamera- und Formelfehler unabhängig sind, etwa dass die Kamera bei Menschen mit viel Bauchfett nicht anders misst. Gezeigt ist das nicht.</li>
<li><b>Umrisse statt Fotos.</b> BodyM liefert fertige Umriss-Masken. Das Ausschneiden der Person aus dem Hintergrund, das auf dem Handy die KI erledigt, wurde nicht mitgeprüft. Lockere Kleidung oder ein unruhiger Hintergrund können zusätzliche Fehler bringen.</li>
<li><b>Seitenansicht vereinfacht.</b> Auf den Seiten-Umrissen findet das Pose-Modell keine Körperpunkte, weil Gesicht und Gliedmaßen keine Struktur haben. Ihre Höhen wurden aus der Vorderansicht übertragen. Auf echten Fotos ist das nicht nötig.</li>
<li><b>Der Hals ist nicht in BodyM.</b> Für ihn wurde derselbe relative Messfehler wie für die Taille angenommen. Ist die Kamera am Hals ungenauer, wäre die Navy-Formel unsicherer als berechnet.</li>
<li><b>Navy gegen DEXA nur indirekt.</b> Über die Brücke und die Marines-Studie, mit einem Rest-Unterschied von {de(abs(C['m']['bridge'] - (-2.55)), 1)} (Männer) bzw. {de(abs(C['f']['bridge'] - 1.8), 1)} Punkten (Frauen). Dieser ist als Unsicherheit in der Spanne enthalten.</li>
<li><b>Stichproben.</b> NHANES bildet die US-Bevölkerung ab, der Unterwasser-Datensatz ist älter und kleiner. Sportler, Kraftsportler und sehr schlanke Menschen sind selten.</li>
<li><b>Oberkörper-Modus.</b> Bei Alltagsfotos von Männern lag die Taille im Mittel um {sg(cw['everyday_m']['upper_waist_rel']['bias'])} % zu hoch (gute Fotos: {sg(cw['controlled_m']['upper_waist_rel']['bias'])} %, Frauen: {sg(cw['controlled_f']['upper_waist_rel']['bias'])} % / {sg(cw['everyday_f']['upper_waist_rel']['bias'])} %). Das kann an der übertragenen Seitenansicht liegen und wurde deshalb noch nicht korrigiert. Die App weitet die Spanne in diesem Modus nur um den bekannten Maßstabsfehler (±3 %); im Mittel wird sie dadurch kaum breiter (z. B. Männer ±{de(1.96 * UP['m_full']['se'], 1)} → ±{de(1.96 * UP['m_full']['se_upper'], 1)}).</li>
<li><b>Auch DEXA ist eine Schätzung.</b> Geräte verschiedener Hersteller weichen um einige Punkte voneinander ab. Nippard selbst nennt DEXA-Werte „eine Schätzung“.</li>
<li><b>Simulation, kein Feldversuch.</b> Geprüft wurde der echte App-Code im Browser, aber nicht mit echten Menschen vor dem Handy. Der nächste Schritt wäre ein kleiner Vergleich: 20–30 Personen mit DEXA-Termin scannen sich vorher mit der App.</li>
</ol>

<h2 class="pb"><span class="n">A</span>Anhang: Rechnung und Konstanten</h2>
<p class="small"><b>Formeln</b> (Umfänge in cm, Größe h in cm): Navy Männer 495 / (1,0324 − 0,19077·log₁₀(Taille − Hals) + 0,15456·log₁₀ h) − 450; Navy Frauen 495 / (1,29579 − 0,35004·log₁₀(Taille + Hüfte − Hals) + 0,221·log₁₀ h) − 450; RFM 64 (Frauen 76) − 20·h / Taille; BMI-Formel 1,2·BMI + 0,23·Alter − 10,8·(Mann) − 5,4. Alle Werte werden auf 3–60 % begrenzt. Die Python-Nachbauten wurden gegen die Funktionen der App geprüft: Abweichung &lt; 10⁻⁶ bei allen Personen; die neue App-Schätzung stimmt bei {de(N['nh_test'] + fis_n, 0)} Personen bis auf 10⁻¹³ mit der Auswertung überein.</p>
<table>
<tr><th>Konstante (v2)</th><th>Männer</th><th>Frauen</th></tr>
{row('Versatz Navy gegen DEXA (wird abgezogen)', C['m']['bias']['navy'], C['f']['bias']['navy'], sg)}
{row('Versatz RFM gegen DEXA', C['m']['bias']['rfm'], C['f']['bias']['rfm'], sg)}
{row('Versatz BMI-Formel gegen DEXA', C['m']['bias']['bmi'], C['f']['bias']['bmi'], sg)}
<tr><td>Gewichte mit Hals (Navy / RFM / BMI)</td><td>{' / '.join(de(C['m']['w']['full'][k], 2) for k in ['navy', 'rfm', 'bmi'])}</td><td>{' / '.join(de(C['f']['w']['full'][k], 2) for k in ['navy', 'rfm', 'bmi'])}</td></tr>
<tr><td>Gewichte ohne Hals (RFM / BMI)</td><td>{' / '.join(de(C['m']['w']['nonavy'][k], 2) for k in ['rfm', 'bmi'])}</td><td>{' / '.join(de(C['f']['w']['nonavy'][k], 2) for k in ['rfm', 'bmi'])}</td></tr>
{row('Standardabweichung mit Hals (Punkte)', C['m']['sd']['full'], C['f']['sd']['full'], lambda v: de(v, 2))}
{row('Standardabweichung ohne Hals (Punkte)', C['m']['sd']['nonavy'], C['f']['sd']['nonavy'], lambda v: de(v, 2))}
{row('Unsicherheit der Navy-Eichung (Punkte)', C['m']['navyUnc'], C['f']['navyUnc'], lambda v: de(v, 2))}
</table>
<p class="small"><b>Gewichte.</b> Gesucht wurde auf einem Raster aller nicht-negativen Gewichte, die sich zu 1 addieren, das mit der kleinsten Fehlerstreuung. Die Fehler enthalten Kamerafehler, die aus den BodyM-Ergebnissen gezogen wurden, je zur Hälfte von guten und von Alltagsfotos. In der Kreuzvalidierung schwankten die Gewichte kaum (Männer Navy 0,34–0,39, Frauen 0,14–0,22); die Streuung auf den jeweils ungesehenen Personen betrug {de(CV['m']['cv_sd'], 2)} bzw. {de(CV['f']['cv_sd'], 2)} Punkte. Eine frühere, unbeschränkte Schätzung (verallgemeinerte kleinste Quadrate) ergab negative, instabile Gewichte, weil Navy- und RFM-Fehler zu 0,93 korrelieren – beide hängen an der Taille.</p>
<p class="small"><b>Kamera-Prüfung.</b> Von {cam['accept']['pairs']} Foto-Paaren erkannte das Pose-Modell bei {cam['accept']['pose_found']} die Person. {cam['accept']['full']} lieferten im Ganzkörper-Modus vollständige Maße, {cam['accept']['upper']} im Oberkörper-Modus. Die Ausfälle waren überwiegend Seitenansichten, bei denen Kopf oder Füße abgeschnitten sind. Die Taille wurde für beide Geschlechter an der schmalsten Stelle gemessen; die Nabelhöhe, die die Navy-Regel für Männer vorsieht, ergab gegenüber der BodyM-Taille im Mittel 3,6 cm mehr, was zur anderen Definition passt.</p>
<p class="small"><b>Gesamtkette.</b> NHANES: 2 Wiederholungen pro Person und Bedingung; Unterwasser-Datensatz: 6. „Gute Fotos“ zieht Fehler aus BodyM Test A, „Alltagsfotos“ aus Test B. Die Fehler von Taille und Hüfte stammen jeweils aus demselben Foto-Paar, damit ihre Kopplung erhalten bleibt.</p>

<h2>Quellen</h2>
<ol class="refs">
<li>Ruiz N. u. a. (2022): Human Body Measurement Estimation with Adversarial Augmentation. 3DV 2022. <a href="https://arxiv.org/abs/2210.05667">arxiv.org/abs/2210.05667</a> · Daten: <a href="https://registry.opendata.aws/bodym/">registry.opendata.aws/bodym</a> (CC BY-NC 4.0)</li>
<li>CDC/NCHS: National Health and Nutrition Examination Survey, Zyklen 2011–2018, Dateien DXX (DEXA), BMX (Körpermaße), DEMO. <a href="https://wwwn.cdc.gov/nchs/nhanes/">wwwn.cdc.gov/nchs/nhanes</a></li>
<li>Johnson R. W. (1996): Fitting Percentage of Body Fat to Simple Body Measurements. Journal of Statistics Education 4(1). Daten (252 Männer): <a href="https://www.openml.org/data/download/52738/bodyfat.arff">openml.org/data/download/52738/bodyfat.arff</a></li>
<li>Body-Fat-Extended-Datensatz (Männer + 184 Frauen, Unterwasserwiegen): <a href="https://www.kaggle.com/datasets/simonezappatini/body-fat-extended-dataset">kaggle.com/datasets/simonezappatini/body-fat-extended-dataset</a>; Frauendaten nach <a href="https://doi.org/10.1080/26939169.2021.1971585">doi.org/10.1080/26939169.2021.1971585</a></li>
<li>Potter A. W. u. a. (2022): Circumference-Based Predictions of Body Fat Revisited: Preliminary Results From a US Marine Corps Body Composition Survey. Frontiers in Physiology. <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9008774/">ncbi.nlm.nih.gov/pmc/articles/PMC9008774</a></li>
<li>Hodgdon J. A., Beckett M. B. (1984): Prediction of percent body fat for U.S. Navy men and women from body circumferences and height. Naval Health Research Center, Reports 84-11 und 84-29.</li>
<li>Woolcott O. O., Bergman R. N. (2018): Relative fat mass (RFM) as a new estimator of whole-body fat percentage. Scientific Reports 8, 10980. <a href="https://doi.org/10.1038/s41598-018-29362-1">doi.org/10.1038/s41598-018-29362-1</a></li>
<li>Deurenberg P., Weststrate J. A., Seidell J. C. (1991): Body mass index as a measure of body fatness: age- and sex-specific prediction formulas. British Journal of Nutrition 65, 105–114.</li>
<li>Nippard J.: What Every Body Fat % Actually Looks Like (50% to 5%). YouTube. Zusammenfassung: <a href="https://rosetta.to/u/jeffnippard/what-every-body-fat-actually-looks-like-50-to-5">rosetta.to/u/jeffnippard/what-every-body-fat-actually-looks-like-50-to-5</a></li>
<li>Google MediaPipe Pose Landmarker (Pose-Modell der App). <a href="https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker">ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker</a></li>
</ol>
</body></html>"""
open(os.path.join(OUT, 'report.html'), 'w', encoding='utf-8').write(html)
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); p = b.new_page(); p.goto('file:///' + os.path.join(OUT, 'report.html').replace('\\', '/')); p.wait_for_timeout(500)
    p.pdf(path=PDF, format='A4', print_background=True, margin={'top': '18mm', 'bottom': '18mm', 'left': '18mm', 'right': '18mm'},
          display_header_footer=True, header_template='<span></span>',
          footer_template='<div style="font-family:Segoe UI;font-size:7.5pt;color:#888;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>')
    # page images for a visual check
    p.set_viewport_size({'width': 794, 'height': 1123}); p.emulate_media(media='print')
    p.screenshot(path=os.path.join(OUT, 'preview.png'), full_page=True)
    b.close()
print('PDF:', PDF)
