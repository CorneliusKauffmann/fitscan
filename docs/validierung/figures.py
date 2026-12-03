"""Figures for the report (SVG, light, print). Palette: reference categorical slots 1 (blue) and 2 (orange), greys for context."""
import json, os, sys
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'report'); os.makedirs(OUT, exist_ok=True)
D = json.load(open(os.path.join(HERE, 'results.json'))); r = D['res']; cam = D['cam']
BLUE, ORANGE, INK, INK2, GRID = '#257de0', '#f47230', '#191919', '#666666', '#e6e6e6'
plt.rcParams.update({'font.family': 'Segoe UI', 'font.size': 9, 'axes.edgecolor': '#bdbdbd', 'axes.labelcolor': INK2, 'xtick.color': INK2, 'ytick.color': INK2,
                     'axes.spines.top': False, 'axes.spines.right': False, 'axes.grid': True, 'grid.color': GRID, 'grid.linewidth': 0.6, 'axes.axisbelow': True,
                     'svg.fonttype': 'none', 'legend.frameon': False})
def save(fig, name): fig.savefig(os.path.join(OUT, name.replace('.svg', '.png')), bbox_inches='tight', dpi=220, facecolor='white'); plt.close(fig)

# 1 camera: measured vs tape (3D scan) waist, controlled vs everyday
fig, axs = plt.subplots(1, 2, figsize=(6.6, 3.0), sharey=True)
for ax, cond, title in zip(axs, ['controlled', 'everyday'], ['Kontrollierte Fotos (BodyM Test A)', 'Alltagsfotos (BodyM Test B)']):
    for sex, col, lab in (('m', BLUE, 'Männer'), ('f', ORANGE, 'Frauen')):
        p = np.array(cam[f'{cond}_{sex}']['pts_waist']); ax.scatter(p[:, 0], p[:, 1], s=10, color=col, alpha=0.75, linewidths=0.4, edgecolors='white', marker='o', label=lab)
    ax.plot([55, 145], [55, 145], color=INK2, lw=1, ls='--'); ax.set_xlim(55, 145); ax.set_ylim(55, 145); ax.set_aspect('equal')
    ax.set_title(title, fontsize=9, color=INK, loc='left'); ax.set_xlabel('Taille laut 3D-Scan (cm)')
    sd = (cam[f'{cond}_m']['waist_rel']['sd'] + cam[f'{cond}_f']['waist_rel']['sd']) / 2
    ax.text(58, 140, f'typische Abweichung ±{sd:.0f} %'.replace('.', ','), fontsize=8.5, color=INK, va='top')
axs[0].set_ylabel('Taille aus den Fotos (cm)'); axs[1].legend(loc='lower right', fontsize=8, handletextpad=0.2)
save(fig, 'fig1_camera.svg')

# 2 formulas vs reference: bias ± sd, DXA vs underwater weighing
fig, axs = plt.subplots(1, 2, figsize=(6.6, 2.4), sharex=True)
labels = {'navy': 'Navy (Hals/Taille/Hüfte)', 'rfm': 'RFM (Taille/Größe)', 'bmi': 'BMI-Formel (Gewicht/Größe/Alter)'}
for ax, sex, title in zip(axs, 'mf', ['Männer', 'Frauen']):
    for i, k in enumerate(['navy', 'rfm', 'bmi']):
        y = 2 - i
        f = r[f'fis_{sex}_{k}_raw']; ax.errorbar(f['bias'], y + 0.14, xerr=f['sd'], fmt='o', ms=5, color=ORANGE, ecolor=ORANGE, elinewidth=1.6, capsize=0, label='vs. Unterwasserwiegen' if i == 0 else None)
        if k != 'navy':
            n = r[f'nh_{sex}_{k}_raw']; ax.errorbar(n['bias'], y - 0.14, xerr=n['sd'], fmt='o', ms=5, color=BLUE, ecolor=BLUE, elinewidth=1.6, capsize=0, label='vs. DEXA' if i == 1 else None)
    ax.axvline(0, color=INK2, lw=1); ax.set_yticks([2, 1, 0]); ax.set_yticklabels([labels[k] for k in ['navy', 'rfm', 'bmi']] if sex == 'm' else []); ax.set_ylim(-0.6, 2.6)
    ax.set_title(title, fontsize=9, color=INK, loc='left'); ax.set_xlabel('Formel minus Referenz (Prozentpunkte)'); ax.grid(axis='y', visible=False)
h, l = axs[0].get_legend_handles_labels(); fig.legend(h, l, loc='upper right', ncol=2, fontsize=8, bbox_to_anchor=(0.98, 1.08))
save(fig, 'fig2_formulas.svg')

# 3 coverage of the 95 % range, before / after
rows = [('Männer · DEXA · Alltagsfotos', 'nh_m_{}_everyday'), ('Frauen · DEXA · Alltagsfotos', 'nh_f_{}_everyday'), ('Männer · DEXA · gute Fotos', 'nh_m_{}_controlled'),
        ('Frauen · DEXA · gute Fotos', 'nh_f_{}_controlled'), ('Männer · Unterwasser · mit Hals', 'fis_m_{}_controlled_leveled'), ('Frauen · Unterwasser · mit Hals', 'fis_f_{}_controlled_leveled')]
fig, ax = plt.subplots(figsize=(6.6, 2.9)); y = np.arange(len(rows))[::-1]
for j, (ver, col, lab) in enumerate((('v1', '#b8b8b8', 'bisher (v1)'), ('v2', ORANGE, 'neu (v2)'))):
    vals = [r[k.format(ver)]['coverage'] for _, k in rows]
    ax.barh(y + (0.19 if j == 0 else -0.19), vals, height=0.34, color=col, label=lab)
    for yy, v in zip(y, vals): ax.text(100.5, yy + (0.19 if j == 0 else -0.19), f'{v:.0f} %', va='center', ha='left', fontsize=7.5, color=INK)
ax.axvline(95, color=INK, lw=1, ls='--'); ax.text(95.5, len(rows) - 0.45, 'Ziel 95 %', fontsize=8, color=INK, va='bottom')
ax.set_yticks(y); ax.set_yticklabels([a for a, _ in rows]); ax.set_xlim(50, 106); ax.set_xlabel('Anteil der Personen, deren Referenzwert in der angezeigten Spanne liegt'); ax.grid(axis='y', visible=False)
ax.legend(loc='lower left', fontsize=8, ncol=2, bbox_to_anchor=(0, 1.0))
save(fig, 'fig3_coverage.svg')

# 4 estimate vs DXA (v2, everyday camera error, NHANES 2017–18 test set)
fig, axs = plt.subplots(1, 2, figsize=(6.6, 3.1), sharey=True)
for ax, sex, col, title in zip(axs, 'mf', (BLUE, ORANGE), ('Männer', 'Frauen')):
    p = np.array(r[f'nh_{sex}_v2_everyday']['pts']); ax.scatter(p[:, 0], p[:, 1], s=6, color=col, alpha=0.5, linewidths=0, marker='o')
    ax.plot([3, 60], [3, 60], color=INK2, lw=1, ls='--'); ax.fill_between([3, 60], [3 - 5, 60 - 5], [3 + 5, 60 + 5], color='#000000', alpha=0.05, lw=0)
    ax.set_xlim(5, 58); ax.set_ylim(5, 58); ax.set_aspect('equal'); ax.set_xlabel('Körperfett laut DEXA (%)'); ax.set_title(title, fontsize=9, color=INK, loc='left')
    s = r[f'nh_{sex}_v2_everyday']; ax.text(56, 7, (f'{s["within5"]:.0f} % innerhalb ±5 Punkte\nmittlere Abweichung {s["mae"]:.1f} Punkte').replace('.', ','), fontsize=8.5, color=INK, va='bottom', ha='right')
axs[0].set_ylabel('FitScan-Schätzung (%)')
save(fig, 'fig4_scatter.svg')
print('figures written to', OUT)
