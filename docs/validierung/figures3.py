"""Figures for the v3 report (PNG, light, print). Same palette as figures.py: grey = before (v15), orange = v3."""
import json, os, sys
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'report'); os.makedirs(OUT, exist_ok=True)
r = json.load(open(os.path.join(HERE, 'results3.json')))['res']
BLUE, ORANGE, INK, INK2, GRID, GREY = '#257de0', '#f47230', '#191919', '#666666', '#e6e6e6', '#b8b8b8'
plt.rcParams.update({'font.family': 'Segoe UI', 'font.size': 9, 'axes.edgecolor': '#bdbdbd', 'axes.labelcolor': INK2, 'xtick.color': INK2, 'ytick.color': INK2,
                     'axes.spines.top': False, 'axes.spines.right': False, 'axes.grid': True, 'grid.color': GRID, 'grid.linewidth': 0.6, 'axes.axisbelow': True, 'legend.frameon': False})
from matplotlib.ticker import FuncFormatter
COMMA = FuncFormatter(lambda v, _: f'{v:g}'.replace('.', ',').replace('-', '−'))
def save(fig, name, ynum=False):
    for ax in fig.axes:
        ax.xaxis.set_major_formatter(COMMA)
        if ynum: ax.yaxis.set_major_formatter(COMMA)
    fig.savefig(os.path.join(OUT, name), bbox_inches='tight', dpi=220, facecolor='white'); plt.close(fig)
de = lambda x, d=1: f'{x:.{d}f}'.replace('.', ',')

# 5 mean absolute error against DXA, v15 vs v3 (NHANES 2017–18, unseen people)
rows = [('Männer · Maßband-genau', 'm', 'exact'), ('Männer · gute Fotos', 'm', 'controlled'), ('Männer · Alltagsfotos', 'm', 'everyday'),
        ('Frauen · Maßband-genau', 'f', 'exact'), ('Frauen · gute Fotos', 'f', 'controlled'), ('Frauen · Alltagsfotos', 'f', 'everyday')]
fig, ax = plt.subplots(figsize=(6.6, 2.9)); y = np.arange(len(rows))[::-1]
for j, (key, col, lab) in enumerate((('v2all', GREY, 'bisher (v15)'), ('nwall', ORANGE, 'neu (v3)'))):
    vals = [r[f'{s}_{key}_{c}']['mae'] for _, s, c in rows]; off = 0.19 if j == 0 else -0.19
    ax.barh(y + off, vals, height=0.34, color=col, label=lab)
    for yy, v in zip(y, vals): ax.text(v + 0.05, yy + off, de(v, 2), va='center', ha='left', fontsize=7.5, color=INK)
ax.set_yticks(y); ax.set_yticklabels([a for a, _, _ in rows]); ax.set_xlim(0, 4.4); ax.set_xlabel('Mittlere Abweichung von DEXA (Prozentpunkte)'); ax.grid(axis='y', visible=False)
ax.legend(loc='lower left', fontsize=8, ncol=2, bbox_to_anchor=(0, 1.0))
save(fig, 'fig5_compare.png')

# 6 systematic error by group (exact values): v15 vs v3
groups = ['18–25 J.', '26–40 J.', '41–59 J.', 'BMI < 22', 'BMI 22–25', 'BMI 25–30', 'BMI ≥ 30', 'schlanke Taille']
fig, axs = plt.subplots(1, 2, figsize=(6.6, 2.9), sharey=True)
for ax, sex, title in zip(axs, 'mf', ['Männer', 'Frauen']):
    yy = np.arange(len(groups))[::-1]
    for k, col, lab, dy in (('v2', GREY, 'bisher (v15)', 0.13), ('nw', ORANGE, 'neu (v3)', -0.13)):
        ax.scatter([r[f'{sex}_grp_{g}'][k]['bias'] for g in groups], yy + dy, s=26, color=col, label=lab, zorder=3)
    ax.axvline(0, color=INK2, lw=1); ax.set_xlim(-3, 3); ax.set_title(title, fontsize=9, color=INK, loc='left'); ax.grid(axis='y', visible=False)
    ax.set_xlabel('Schätzung minus DEXA (Prozentpunkte)')
axs[0].set_yticks(np.arange(len(groups))[::-1]); axs[0].set_yticklabels(groups)
h, l = axs[0].get_legend_handles_labels(); fig.legend(h, l, loc='upper right', ncol=2, fontsize=8, bbox_to_anchor=(0.98, 1.06))
save(fig, 'fig6_groups.png')

# 7 v3 estimate against DXA, everyday camera errors
fig, axs = plt.subplots(1, 2, figsize=(6.6, 3.1), sharey=True)
for ax, sex, col, title in zip(axs, 'mf', (BLUE, ORANGE), ('Männer', 'Frauen')):
    p = np.array(r[f'{sex}_pts_everyday']); ax.scatter(p[:, 0], p[:, 1], s=6, color=col, alpha=0.5, linewidths=0)
    ax.plot([3, 60], [3, 60], color=INK2, lw=1, ls='--'); ax.fill_between([3, 60], [-2, 55], [8, 65], color='#000000', alpha=0.05, lw=0)
    ax.set_xlim(5, 58); ax.set_ylim(5, 58); ax.set_aspect('equal'); ax.set_xlabel('Körperfett laut DEXA (%)'); ax.set_title(title, fontsize=9, color=INK, loc='left')
    s = r[f'{sex}_nwall_everyday']; ax.text(56, 7, f'{s["within5"]:.0f} % innerhalb ±5 Punkte\nmittlere Abweichung {de(s["mae"])} Punkte', fontsize=8.5, color=INK, va='bottom', ha='right')
axs[0].set_ylabel('FitScan-Schätzung (%)')
save(fig, 'fig7_scatter.png', ynum=True)
print('figures written to', OUT)
