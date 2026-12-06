"""Builds the short German report on the KI-Blick (fitscan-v35): figures from v6_sim.json (v6_sim.js), the privacy
check on CC photos (anonymized outputs only), printed to PDF with Edge.
python make_report_ki.py [out.pdf]   (needs v6_sim.json; the anonymized contact sheet: env FITSCAN_ANON or report/anon-sheet.jpg)"""
import json, os, sys, base64
sys.stdout.reconfigure(encoding='utf-8')
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'report'); os.makedirs(OUT, exist_ok=True)
PDF = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'koerperfett-ki-blick.pdf')
R = json.load(open(os.path.join(HERE, 'v6_sim.json'), encoding='utf-8'))
src = open(os.path.join(HERE, 'make_report.py'), encoding='utf-8').read(); CSS = src[src.index('CSS = """') + 9:src.index('"""', src.index('CSS = """') + 9)]
def de(x, d=1): return f'{x:,.{d}f}'.replace(',', 'X').replace('.', ',').replace('X', '.').replace('-', '−')
def sg(x, d=1): return ('+' if x >= 0 else '−') + de(abs(x), d)
def img(name, mime='png'): return f'<img src="data:image/{mime};base64,' + base64.b64encode(open(os.path.join(OUT, name), 'rb').read()).decode() + '" alt="">'
S = {s['k']: s for s in R['scen']}
both = lambda k, f='sd': (S[k]['all']['m'][f] + S[k]['all']['f'][f]) / 2
G, TRUE, ASSUMED = R['grid']['G'], R['grid']['TRUE'], R['grid']['ASSUMED']
key = lambda a, t: f"{a:g}|{t:g}"
gsd = lambda a, t: (G[key(a, t)]['m'] + G[key(a, t)]['f']) / 2
cam = both('cam'); ai5 = both('s5'); ai3 = both('s3'); ai7 = both('s7')
gain = lambda x: (1 - x / cam) * 100

# --- figures (light, print)
plt.rcParams.update({'font.family': 'Segoe UI', 'font.size': 9, 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#999', 'axes.labelcolor': '#333', 'xtick.color': '#555', 'ytick.color': '#555'})
ORA, GRY, BLU = '#f47230', '#8a8a8a', '#257de0'
fig, ax = plt.subplots(figsize=(6.6, 2.9), dpi=200)
ax.axhline(cam, color=GRY, lw=1.6, ls='--'); ax.text(6.0, cam + 0.07, 'nur Kamera', va='bottom', color=GRY, fontsize=8.5)
ax.plot(TRUE, [gsd(5, t) for t in TRUE], color=ORA, lw=2.2, marker='o', ms=4, label='Kamera + KI-Blick (App: Annahme ±5)')
ax.plot(TRUE, [gsd(3, t) for t in TRUE], color=BLU, lw=1.2, ls=':', marker='o', ms=3, label='zum Vergleich: Annahme ±3 (zu optimistisch)')
ax.plot(TRUE, TRUE, color='#bbb', lw=1, label='KI allein')
ax.set_xlabel('Wahrer Fehler der KI gegen DEXA (Standardabweichung, Punkte)'); ax.set_ylabel('Fehler des Ergebnisses (SD, Punkte)')
ax.set_ylim(2.4, 5.4); ax.set_xlim(2.8, 8.9); ax.legend(frameon=False, fontsize=8, loc='upper left'); ax.grid(axis='y', color='#eee')
fig.tight_layout(); fig.savefig(os.path.join(OUT, 'ki_fig1.png')); plt.close(fig)

fig, ax = plt.subplots(figsize=(6.6, 2.5), dpi=200)
grp = [('low', 'wenig Muskeln'), ('mid', 'mittel'), ('musc', 'viel Muskeln')]
xs, labels = [], []
for i, sex in enumerate('mf'):
    for j, (g, lab) in enumerate(grp):
        x = i * 4 + j; xs.append(x); labels.append(f"{'Männer' if sex == 'm' else 'Frauen'}\n{lab}")
        a, b = S['cam']['grp'][f'{sex}|{g}']['bias'], S['s5']['grp'][f'{sex}|{g}']['bias']
        ax.bar(x - 0.18, a, 0.34, color=GRY); ax.bar(x + 0.18, b, 0.34, color=ORA)
ax.axhline(0, color='#555', lw=0.8); ax.set_xticks(xs); ax.set_xticklabels(labels, fontsize=7.6)
from matplotlib.patches import Patch
ax.set_ylabel('mittlerer Fehler (Punkte)'); ax.set_axisbelow(True)
ax.legend(handles=[Patch(color=GRY, label='nur Kamera'), Patch(color=ORA, label='mit KI-Blick (KI-Fehler ±5)')], frameon=False, fontsize=8, loc='lower right'); ax.grid(axis='y', color='#eee')
fig.tight_layout(); fig.savefig(os.path.join(OUT, 'ki_fig2.png')); plt.close(fig)

sheet = os.environ.get('FITSCAN_ANON') or os.path.join(OUT, 'anon-sheet.jpg')
if os.path.exists(sheet) and sheet != os.path.join(OUT, 'anon-sheet.jpg'):
    import shutil; shutil.copy(sheet, os.path.join(OUT, 'anon-sheet.jpg'))
sheet2 = os.environ.get('FITSCAN_ANON_CHEST')
if sheet2: import shutil; shutil.copy(sheet2, os.path.join(OUT, 'anon-sheet-chest.jpg'))

def tr(*c): return '<tr>' + ''.join(f'<td>{x}</td>' for x in c) + '</tr>'
rows = ''.join(tr(S[k]['name'], de(S[k]['all']['m']['sd'], 2), de(S[k]['all']['f']['sd'], 2), de(both(k, 'mae'), 2), de((S[k]['all']['m']['cov'] + S[k]['all']['f']['cov']) / 2, 0) + ' %')
               for k in ['cam', 's3', 's4', 's5', 's6', 's7', 's5r6', 's5sh', 's5b3', 's5mb'])
grid_rows = ''.join(tr(f'±{de(a, 1 if a % 1 else 0)}' + (' (App)' if a == 5 else ''), *[de(gsd(a, t), 2) for t in TRUE], de(R['grid']['regret'][f'{a:g}'], 2)) for a in ASSUMED)
GT = R['groups']
ref = R['ref']; rep = R['repeat']
NN = {x['n']: x for x in R['n']}

html = f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>{CSS}
.pics img {{ width: 100%; border: 1px solid #ddd; }}
</style></head><body>
<p class="kicker">FitScan · Körperfett per Kamera · Bericht 3</p>
<h1>KI-Blick: Kamera-Maße plus KI-Einschätzung</h1>
<p class="sub">Wie viel genauer wird das Körperfett, und was verlässt dabei das Handy?</p>
<div class="meta">Stand 6. Dezember 2026 · App-Version fitscan-v35 · Simulation mit dem Code der App an {de(R['meta']['people']['m'] + R['meta']['people']['f'], 0)} Erwachsenen mit DEXA-Messung (NHANES 2017–18) · Skripte in docs/validierung</div>

<div class="abstract"><h3>Kurz gesagt</h3>
<p><b>Das Problem:</b> Die Kamera misst die Taille. Was darunter steckt, Muskeln oder Fett, sieht sie nicht. Bei Menschen mit wenig Muskeln schätzt sie deshalb im Mittel rund 2 Punkte zu niedrig, bei sehr muskulösen knapp 1 Punkt zu hoch.</p>
<p><b>Der Ansatz:</b> Auf Wunsch schaut eine KI (Gemini oder Claude) auf anonymisierte Fotos und schätzt das Körperfett selbst. FitScan verrechnet beide Schätzungen danach, wie verlässlich jede ist. Liegen sie weiter auseinander, als ihre Fehler erklären, wird die angezeigte Spanne breiter.</p>
<p><b>Ergebnis:</b> Wie genau eine allgemeine KI Körperfett auf Fotos schätzt, hat noch keine Studie mit DEXA gemessen. Wir haben deshalb mehrere Annahmen durchgerechnet. Bei der Annahme der App (Fehler ±5 Punkte) sinkt der typische Fehler von {de(cam, 2)} auf {de(ai5, 2)} Punkte ({de(gain(ai5), 0)} % genauer). Schätzt die KI so gut wie spezialisierte Foto-Apps, sinkt er auf {de(ai3, 2)} ({de(gain(ai3), 0)} %). Schätzt sie deutlich schlechter (±7), bleibt das Ergebnis praktisch gleich ({de(ai7, 2)}).</p>
<p><b>Datenschutz:</b> Vor dem Senden schneidet FitScan alles oberhalb des Halses ab, ersetzt den Hintergrund durch Grau und deckt den Intimbereich ab, auf Wunsch auch die Brust. Bei allen sieben Testbildern blieb oberhalb der Schnittlinie kein einziges Bildpixel übrig. Pro Scan geht genau eine Anfrage raus, und zwar erst, wenn du auf „Senden“ tippst.</p>
</div>

<div class="tiles">
<div class="tile"><div class="v">{de(cam, 2)} <small>→ {de(ai5, 2)}</small></div><div class="l">Typischer Fehler gegen DEXA (SD, Punkte), nur Kamera → mit KI-Blick, Annahme der App</div></div>
<div class="tile"><div class="v">{de(ai3, 2)}</div><div class="l">wenn die KI so gut schätzt wie spezialisierte Foto-Apps (±3)</div></div>
<div class="tile"><div class="v">1 <small>Anfrage</small></div><div class="l">pro Scan. Drei Anfragen brächten {de(NN[1]['sd'] - NN[3]['sd'], 2)} Punkte, verbrauchten aber das Dreifache des Kontingents.</div></div>
</div>

<h2><span class="n">1</span>Was der Kamera fehlt</h2>
<p>Das Kameramodell rechnet aus Gewicht, Größe, Alter und der gemessenen Taille. Selbst wenn es die Taille exakt kennt, liegt es im Einzelfall daneben, und zwar systematisch je nach Muskelmasse (fettfreie Masse je m², aus der DEXA-Messung; Fünftel je Geschlecht):</p>
<table><tr><th>Mittlerer Fehler, wahre Taille</th><th>wenig Muskeln (unterstes Fünftel)</th><th>Mitte</th><th>viel Muskeln (oberstes Fünftel)</th></tr>
{tr('Männer', sg(GT['true|m|low']['bias']), sg(GT['true|m|mid']['bias']), sg(GT['true|m|musc']['bias']))}
{tr('Frauen', sg(GT['true|f|low']['bias']), sg(GT['true|f|mid']['bias']), sg(GT['true|f|musc']['bias']))}</table>
<p>Negativ heißt: zu niedrig geschätzt. Den größten Fehler macht die Kamera also nicht bei Muskulösen, sondern bei Menschen, die bei normalen Maßen wenig Muskeln und viel Fett haben. Genau diesen Unterschied sieht man auf Fotos: wie definiert Bauch, Flanken, Arme und Rücken sind.</p>

<h2><span class="n">2</span>So arbeitet der KI-Blick</h2>
<div class="chain">
<div class="box"><b>1 · Auf dem Handy</b>Kopf ab, Hintergrund grau, Intimbereich abgedeckt, auf den Körper zugeschnitten, höchstens 1024 px, neu als JPEG gespeichert (ohne Ort und Gerätedaten).</div><div class="arr">→</div>
<div class="box"><b>2 · Du siehst es</b>Genau die Bilder, die gesendet würden. Erst ein Tipp auf „Senden“ schickt sie, mit Geschlecht, Alter, Größe und Gewicht.</div><div class="arr">→</div>
<div class="box"><b>3 · Die KI</b>Bekommt das Kamera-Ergebnis nicht, damit ihre Einschätzung unabhängig bleibt. Beschreibt Körperregion für Region, bewertet die Muskulatur und gibt einen Wert auf DEXA-Skala.</div><div class="arr">→</div>
<div class="box hl"><b>4 · Verrechnen</b>Beide Werte werden nach ihrer Verlässlichkeit gewichtet; dabei ist berücksichtigt, dass ihre Fehler teils zusammenhängen. Widersprechen sie sich zu stark, wird die Spanne breiter.</div>
</div>
<p><b>Gewichtung.</b> Die Kamera irrt um ±{de(cam, 1)} Punkte, für die KI nimmt die App ±{de(R['meta']['err']['sys'], 0)} an. Beide wissen Gewicht und Größe, deshalb hängen ihre Fehler etwas zusammen (angenommen: 0,3). Daraus folgt ein Gewicht von etwa {de(S['s5']['all']['m']['w'] * 100, 0)} % für die KI und {de(100 - S['s5']['all']['m']['w'] * 100, 0)} % für die Kamera.</p>
<p><b>Nicht übernommen:</b> Wir hatten erwogen, die Muskel-Bewertung der KI (1–5) zusätzlich als Korrektur einzurechnen. Bei gleichem Gewicht und gleicher Größe ist die Muskelmasse aber nur die Kehrseite des Fettanteils. Die Bewertung steckt also schon im Wert der KI und würde doppelt zählen.</p>

<h2><span class="n">3</span>Ergebnisse der Simulation</h2>
<p>Für jede der {de(R['meta']['people']['m'] + R['meta']['people']['f'], 0)} Personen wurde ein Kamera-Scan mit echten Kamerafehlern aus dem BodyM-Datensatz simuliert, genau wie in Bericht 2, durch den Code der App selbst (bodyscan.js, bodyai.js). Den Fehler der KI kennt niemand. Er wurde deshalb als Szenario angenommen: ein fester Teil je Person, ein Teil je Foto und einer je Antwort, ganze Zahlen wie bei einer echten KI. Gezeigt wird die Abweichung des Ergebnisses von der DEXA-Messung.</p>
<figure>{img('ki_fig1.png')}<figcaption><b>Abbildung 1.</b> Fehler des Ergebnisses abhängig davon, wie gut die KI wirklich ist. Bei einer guten KI ist das Ergebnis deutlich genauer, bei einer schlechten kaum schlechter als mit der Kamera allein. Hätte die App die KI zu optimistisch eingeschätzt (±3, gepunktet), würde eine schwache KI das Ergebnis deutlich verschlechtern.</figcaption></figure>
<table><tr><th>Szenario für die KI</th><th>SD Männer</th><th>SD Frauen</th><th>mittl. |Fehler|</th><th>Spanne trifft DEXA</th></tr>{rows}</table>
<p class="small">SD = Standardabweichung des Fehlers in Prozentpunkten; „Spanne trifft“ = Anteil, in dem die angezeigte 95-%-Spanne den DEXA-Wert enthält (Ziel 95 %).</p>
<p><b>Wo es nicht hilft.</b> Zieht die KI alle zur Mitte (schlanke zu fett, runde zu schlank) oder hängen ihre Fehler stärker mit denen der Kamera zusammen (0,6), bringt sie fast nichts. Die Spanne stimmt dann etwas weniger gut ({de((S['s5r6']['all']['m']['cov'] + S['s5r6']['all']['f']['cov']) / 2, 0)} statt 95 %). Liest die KI alle 3 Punkte zu hoch, gleicht das die Gewichtung weitgehend aus.</p>
<figure>{img('ki_fig2.png')}<figcaption><b>Abbildung 2.</b> Mittlerer Fehler je Muskelgruppe (Fünftel der fettfreien Masse je m²). Der KI-Blick verkleinert den systematischen Fehler bei wenig Muskeln von {sg(S['cam']['grp']['m|low']['bias'])} auf {sg(S['s5']['grp']['m|low']['bias'])} (Männer) und von {sg(S['cam']['grp']['f|low']['bias'])} auf {sg(S['s5']['grp']['f|low']['bias'])} Punkte (Frauen). Ganz verschwinden kann er nicht, weil die KI nur etwa ein Viertel des Gewichts bekommt.</figcaption></figure>

<h2><span class="n">4</span>Warum die App mit ±5 rechnet</h2>
<p>Spezialisierte, an DEXA trainierte Foto-Apps liegen im Mittel 1,5–2,8 Punkte daneben [2–5]. Eine Schätzung nur aus Alter, Geschlecht, Größe und Gewicht liegt bei 3,4 [5]. Für allgemeine KI-Modelle gibt es keine solche Messung. Die Tabelle zeigt für jede mögliche Annahme der App (Zeilen) und jeden möglichen wahren KI-Fehler (Spalten), wie genau das Ergebnis wird:</p>
<table><tr><th>App nimmt an</th>{''.join(f'<th>wahr ±{t}</th>' for t in TRUE)}<th>größter Nachteil</th></tr>{grid_rows}</table>
<p>Der Wert ±5 schneidet im ungünstigsten Fall am besten ab: Höchstens {de(R['grid']['regret']['5'], 2)} Punkte schlechter als die jeweils beste Annahme, egal wie gut die KI wirklich ist. Mit der Kamera allein liegt der Fehler bei {de(cam, 2)}.</p>

<h2><span class="n">5</span>Eine Anfrage pro Scan, und nach einem DEXA-Abgleich keine</h2>
<p><b>Eine Anfrage.</b> Der Fehler der KI liegt vor allem in ihrem Blick auf diese Person. Weitere Antworten zu denselben Fotos ändern daran wenig. Mit 1, 3 oder 5 Antworten liegt der Fehler bei {de(NN[1]['sd'], 2)}, {de(NN[3]['sd'], 2)} und {de(NN[5]['sd'], 2)} Punkten. FitScan fragt deshalb einmal pro Scan. Im kostenlosen Gemini-Tarif verbraucht das eine Anfrage, bei Claude kostet es etwa 5–10 Cent. Ein Doppeltipp auf „Senden“ schickt nur eine Anfrage.</p>
<p><b>Nach einem DEXA-Abgleich</b> verschiebt FitScan die Kamera um deine persönliche Abweichung. Danach liegt der Fehler auf demselben Körper nur noch bei {de(ref['cam|m']['sd'], 2)} (Männer) bzw. {de(ref['cam|f']['sd'], 2)} Punkten (Frauen). Rechnet man die KI dann noch ein, wird es schlechter ({de(ref['s5|m|mix']['sd'], 2)} bzw. {de(ref['s5|f|mix']['sd'], 2)}), weil eine einzelne KI-Antwort stärker streut als die Kamera. Die App bietet den KI-Blick nach einem Abgleich deshalb nicht mehr an und sagt das auch.</p>
<p><b>Schwankung von Scan zu Scan.</b> Zwei Scans hintereinander unterscheiden sich mit KI-Blick um {de(rep['s5|m']['sd'], 2)} (Männer) bzw. {de(rep['s5|f']['sd'], 2)} Punkte, ohne um {de(rep['cam|m']['sd'], 2)} bzw. {de(rep['cam|f']['sd'], 2)}. Beim Vergleich über die Zeit stellt die App deshalb nur Scans derselben Art gegenüber und rechnet mit der größeren Schwankung.</p>

<h2><span class="n">6</span>Datenschutz: geprüft an echten Fotos</h2>
<p>Acht frei lizenzierte Fotos (Wikimedia Commons, siehe unten) liefen durch die Anonymisierung der App: MediaPipe findet Körper und Gelenkpunkte, und BA.anonymize erzeugt das Bild, das gesendet würde. Gezeigt sind nur diese Ergebnisse:</p>
<figure class="pics">{img('anon-sheet.jpg', 'jpeg')}<figcaption><b>Abbildung 3.</b> Genau so würden die Bilder gesendet: ohne Kopf, grauer Hintergrund, Balken über dem Intimbereich. Beim Rückenbild deckt der Balken das ganze Gesäß ab.</figcaption></figure>
{f'<figure class="pics">{img("anon-sheet-chest.jpg", "jpeg")}<figcaption><b>Abbildung 4.</b> Mit der Option „Brust zusätzlich abdecken“.</figcaption></figure>' if os.path.exists(os.path.join(OUT, 'anon-sheet-chest.jpg')) else ''}
<table class="left"><tr><th>Prüfung (8 Fotos, je mit und ohne Brustbalken)</th><th>Ergebnis</th></tr>
<tr><td>Bildpixel oberhalb der Halslinie</td><td>keine; alle Zeilen darüber exakt grau (größte Abweichung 0)</td></tr>
<tr><td>Hintergrund</td><td>alle vier Ecken exakt grau (217/221/227)</td></tr>
<tr><td>Metadaten</td><td>keine (das Bild wird neu gezeichnet und als JPEG gespeichert, ohne EXIF und GPS)</td></tr>
<tr><td>Größe</td><td>höchstens 1024 px, 17–49 KB</td></tr>
<tr><td>Kein Körper erkannt (1 Foto: Arme über dem Kopf, von hinten)</td><td>es wird nichts gesendet</td></tr></table>
<p><b>Was mit den Bildern passiert.</b> Sie gehen direkt vom Handy an Google bzw. Anthropic, nicht über einen FitScan-Server. FitScan speichert sie nicht, auch nicht im Backup. Der Umriss des letzten Scans (eine Positionierhilfe) wird ebenfalls nicht mehr ins Backup geschrieben. Über die Programmierschnittstelle (API) erscheinen die Anfragen nicht im Gemini- oder Claude-Chatverlauf. Wer sich in dein Google-Konto einloggt, sieht die Bilder also nicht. Google nutzt Inhalte aus der EU auch im kostenlosen Tarif nicht zum Training und speichert sie nur begrenzte Zeit, um Missbrauch zu erkennen [6]. Anthropic nutzt API-Inhalte nicht zum Training und löscht sie nach spätestens 30 Tagen [7].</p>

<h2><span class="n">7</span>Getestet in der App</h2>
<p>26 automatische Prüfungen im echten App-Code, mit nachgebildeter Gemini-Antwort (keine echte Anfrage, kein Kontingent verbraucht). Geprüft wurde: Vorschau vor dem Senden, nichts geht ohne Tipp raus, genau eine Anfrage auch bei Doppeltipp, die Anfrage enthält Bilder und die vier Angaben, aber weder das Kamera-Ergebnis noch Bild-Metadaten, das Verrechnen und Speichern, die Neuberechnung, der DEXA-Abgleich (danach Kamera allein und kein Angebot mehr), das Entfernen des Abgleichs, ein aufgebrauchtes Kontingent, unbrauchbare Fotos, das Backup ohne Umriss und die englischen Texte. Alle 26 bestanden.</p>

<h2><span class="n">8</span>Grenzen, und wie du selbst prüfen kannst</h2>
<ol>
<li><b>Der Fehler der KI ist angenommen, nicht gemessen.</b> Keine veröffentlichte Studie hat Gemini, Claude oder andere allgemeine KI-Modelle beim Körperfett gegen DEXA geprüft. Die Simulation zeigt, was je nach KI-Qualität herauskommt, und die App ist so eingestellt, dass sie auch bei einer schwachen KI kaum verliert.</li>
<li><b>Keine echten Scans mit DEXA.</b> Kamera- und KI-Fehler sind getrennt modelliert. Der wichtigste nächste Schritt bleibt ein Feldtest: 20–30 Personen scannen sich kurz vor einem DEXA-Termin.</li>
<li><b>Abdeckung und Qualität.</b> Die Balken verdecken Teile von Hüfte und Oberschenkel, mit Brustbalken auch die Brust. Das ist bei der Annahme ±5 schon berücksichtigt; ob die KI dadurch messbar schlechter wird, ist nicht geprüft.</li>
<li><b>Selbst prüfen:</b> Mach am Tag einer DEXA-Messung einen Scan mit KI-Blick und notiere Kamera-Wert, KI-Wert und Ergebnis, bevor du den DEXA-Wert einträgst. Liegt das Ergebnis näher am DEXA-Wert als die Kamera allein, hat der KI-Blick bei dir geholfen. Danach trägst du den DEXA-Wert als Abgleich ein. Ab dann misst die Kamera allein, und zwar am genauesten.</li>
</ol>

<h2>Quellen</h2>
<ol class="refs">
<li>CDC/NCHS: National Health and Nutrition Examination Survey 2011–2018 (DXX, BMX, DEMO). <a href="https://wwwn.cdc.gov/nchs/nhanes/">wwwn.cdc.gov/nchs/nhanes</a> · Kamerafehler: BodyM, Ruiz N. u. a. (2022), <a href="https://arxiv.org/abs/2210.05667">arxiv.org/abs/2210.05667</a></li>
<li>Majmudar M. D. u. a. (2022): Smartphone camera based assessment of adiposity: a validation study. npj Digital Medicine 5:79. <a href="https://doi.org/10.1038/s41746-022-00628-3">doi.org/10.1038/s41746-022-00628-3</a></li>
<li>Ferreira u. a. (2025): npj Digital Medicine 8:43. <a href="https://doi.org/10.1038/s41746-024-01380-6">doi.org/10.1038/s41746-024-01380-6</a></li>
<li>Reynolds u. a. (2026): medRxiv-Preprint (Autoren mit Interessenkonflikt). <a href="https://doi.org/10.64898/2026.06.15.26355736">doi.org/10.64898/2026.06.15.26355736</a></li>
<li>Zhou u. a. (2026): arXiv:2603.27017 (Foto-Modell MAE 2,15; nur Alter, Geschlecht, Größe, Gewicht: 3,44). <a href="https://arxiv.org/abs/2603.27017">arxiv.org/abs/2603.27017</a></li>
<li>Google: Gemini API Additional Terms of Service (gültig ab 23.3.2026). <a href="https://ai.google.dev/gemini-api/terms">ai.google.dev/gemini-api/terms</a></li>
<li>Anthropic: Datenaufbewahrung der API. <a href="https://privacy.claude.com">privacy.claude.com</a></li>
</ol>
<p class="small"><b>Fotos</b> (Wikimedia Commons; gezeigt nur anonymisiert): Eugen Sandow, D. Bernard &amp; Co (gemeinfrei, Restaurierung A. Cuerden) · Wellcome Collection L0034521, L0038400, L0039140 (CC BY 4.0) · „Beach Volleyball Bikini2“, beachcandidguy (CC BY-SA 2.0) · „Elite American bodybuilder posing in yellow shorts“, Yko91 (CC BY-SA 4.0) · „Red bikini, beach“, Dawn Hass (CC BY 2.0) · „Serhii Dukhota posing in a gym“, Олександр Єрмоленко (CC BY-SA 4.0). Verändert (zugeschnitten, Kopf und Hintergrund entfernt, abgedeckt).</p>
<p class="small"><b>Skripte</b> (docs/validierung): v6_sim.js (Simulation, Ausgabe v6_sim.log / v6_sim.json), make_report_ki.py (dieser Bericht). Die Datei v5_sim_in.json erzeugt v5_consts.py aus den NHANES- und BodyM-Daten.</p>
</body></html>"""
open(os.path.join(OUT, 'report_ki.html'), 'w', encoding='utf-8').write(html)
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge'); p = b.new_page(); p.goto('file:///' + os.path.join(OUT, 'report_ki.html').replace('\\', '/')); p.wait_for_timeout(500)
    p.pdf(path=PDF, format='A4', print_background=True, margin={'top': '18mm', 'bottom': '18mm', 'left': '18mm', 'right': '18mm'},
          display_header_footer=True, header_template='<span></span>',
          footer_template='<div style="font-family:Segoe UI;font-size:7.5pt;color:#888;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>')
    b.close()
print('PDF:', os.path.abspath(PDF))
