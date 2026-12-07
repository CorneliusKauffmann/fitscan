'use strict';
/* FitScan – gym data: the exercise catalog, muscles, plan templates and the numbers behind the training pages
   (estimated one-rep max, progression, weekly sets per muscle, strength levels). No UI here – that is gym.js. */

// Muscles: key, name, group. Sets count fully for the main muscle and half for helpers (the usual way to count
// weekly volume).
const GX_MU = [['chest', 'Brust', 'chest'], ['back', 'Latissimus', 'back'], ['traps', 'Nacken', 'back'], ['lowback', 'Unterer Rücken', 'back'],
  ['shoulders', 'Schultern', 'sh'], ['biceps', 'Bizeps', 'arms'], ['triceps', 'Trizeps', 'arms'], ['forearms', 'Unterarme', 'arms'],
  ['quads', 'Beinstrecker', 'legs'], ['hams', 'Beinbeuger', 'legs'], ['glutes', 'Po', 'legs'], ['calves', 'Waden', 'legs'], ['adductors', 'Adduktoren', 'legs'], ['abs', 'Bauchmuskeln', 'abs']];
const GX_GROUPS = [['chest', 'Brust'], ['back', 'Rücken'], ['sh', 'Schultern'], ['arms', 'Arme'], ['legs', 'Beine'], ['abs', 'Bauchmuskeln']];
const GX_EQ = { bar: 'Langhantel', db: 'Kurzhantel', machine: 'Maschine', plate: 'Hebel mit Scheiben', cable: 'Kabelzug', bw: 'Körpergewicht', smith: 'Multipresse', ez: 'SZ-Stange', kb: 'Kettlebell' };
// The smallest usual step up in weight: bar 2 × 1.25 kg, dumbbells 2 kg, stacks and plate-loaded machines 5 kg.
const GX_INC = { bar: 2.5, ez: 2.5, smith: 2.5, db: 2, kb: 4, machine: 5, plate: 5, cable: 2.5, bw: 2.5 };
const muName = k => t(GX_MU.find(m => m[0] === k)?.[1] || k);
const muGroup = k => GX_MU.find(m => m[0] === k)?.[2];

// The catalog: id, German name, English name, main muscle, helpers, equipment, figure, kind (bw: body weight plus
// added weight, assist: the machine takes weight off, time: seconds instead of reps).
const GX_LIST = [
  // Chest
  ['bench', 'Bankdrücken', 'Bench press', 'chest', 'triceps shoulders', 'bar', 'press'],
  ['bench_db', 'Kurzhantel-Bankdrücken', 'Dumbbell bench press', 'chest', 'triceps shoulders', 'db', 'press'],
  ['incline', 'Schrägbankdrücken', 'Incline bench press', 'chest', 'shoulders triceps', 'bar', 'press_in'],
  ['incline_db', 'Kurzhantel-Schrägbankdrücken', 'Incline dumbbell press', 'chest', 'shoulders triceps', 'db', 'press_in'],
  ['decline', 'Negativ-Bankdrücken', 'Decline bench press', 'chest', 'triceps', 'bar', 'press_de'],
  ['smith_bench', 'Bankdrücken an der Multipresse', 'Smith machine bench press', 'chest', 'triceps shoulders', 'smith', 'press'],
  ['smith_incline', 'Schrägbankdrücken an der Multipresse', 'Smith machine incline press', 'chest', 'shoulders triceps', 'smith', 'press_in'],
  ['chest_press', 'Brustpresse', 'Chest press machine', 'chest', 'triceps shoulders', 'machine', 'seatpress'],
  ['chest_press_p', 'Brustpresse mit Scheiben', 'Plate-loaded chest press', 'chest', 'triceps shoulders', 'plate', 'seatpress'],
  ['incline_press_m', 'Schräge Brustpresse', 'Incline chest press machine', 'chest', 'shoulders triceps', 'machine', 'seatpress_in'],
  ['incline_press_p', 'Schräge Brustpresse mit Scheiben', 'Plate-loaded incline press', 'chest', 'shoulders triceps', 'plate', 'seatpress_in'],
  ['fly_db', 'Kurzhantel-Fliegende', 'Dumbbell fly', 'chest', 'shoulders', 'db', 'dbfly'],
  ['fly_incline', 'Schrägbank-Fliegende', 'Incline dumbbell fly', 'chest', 'shoulders', 'db', 'dbfly'],
  ['pec_deck', 'Butterfly', 'Pec deck', 'chest', 'shoulders', 'machine', 'fly_seat'],
  ['cable_cross', 'Cable Crossover', 'Cable crossover', 'chest', 'shoulders', 'cable', 'fly'],
  ['cable_fly_low', 'Kabel-Fliegende von unten', 'Low-to-high cable fly', 'chest', 'shoulders', 'cable', 'fly_low'],
  ['dips_chest', 'Dips für die Brust', 'Chest dips', 'chest', 'triceps shoulders', 'bw', 'dip', 'bw'],
  ['pushup', 'Liegestütze', 'Push-ups', 'chest', 'triceps shoulders', 'bw', 'pushup', 'bw'],
  ['pullover', 'Kurzhantel-Pullover', 'Dumbbell pullover', 'chest', 'back triceps', 'db', 'pullover'],
  // Back
  ['latpull', 'Latzug', 'Lat pulldown', 'back', 'biceps shoulders', 'cable', 'pulldown'],
  ['latpull_close', 'Latzug eng (V-Griff)', 'Close-grip lat pulldown', 'back', 'biceps', 'cable', 'pulldown'],
  ['latpull_uh', 'Latzug im Untergriff', 'Underhand lat pulldown', 'back', 'biceps', 'cable', 'pulldown'],
  ['latpull_m', 'Latzug-Maschine', 'Lat pulldown machine', 'back', 'biceps', 'machine', 'pulldown'],
  ['latpull_p', 'Latzug mit Scheiben', 'Plate-loaded pulldown', 'back', 'biceps', 'plate', 'pulldown'],
  ['pullup', 'Klimmzüge', 'Pull-ups', 'back', 'biceps shoulders', 'bw', 'pullup', 'bw'],
  ['chinup', 'Klimmzüge im Untergriff', 'Chin-ups', 'back', 'biceps', 'bw', 'pullup', 'bw'],
  ['pullup_assist', 'Klimmzüge mit Unterstützung', 'Assisted pull-ups', 'back', 'biceps', 'machine', 'pullup', 'assist'],
  ['row_cable', 'Rudern am Kabelzug', 'Seated cable row', 'back', 'biceps traps', 'cable', 'row'],
  ['row_cable_wide', 'Rudern am Kabelzug, breit', 'Wide-grip cable row', 'back', 'traps shoulders', 'cable', 'row'],
  ['row_m', 'Rudermaschine', 'Seated row machine', 'back', 'biceps traps', 'machine', 'row_mach'],
  ['row_p', 'Rudern mit Scheiben', 'Plate-loaded row', 'back', 'biceps traps', 'plate', 'row_mach'],
  ['row_bar', 'Langhantelrudern', 'Barbell row', 'back', 'biceps traps lowback', 'bar', 'row_bent'],
  ['row_db', 'Einarmiges Kurzhantelrudern', 'One-arm dumbbell row', 'back', 'biceps', 'db', 'row_db'],
  ['tbar', 'T-Bar-Rudern', 'T-bar row', 'back', 'biceps traps', 'plate', 'row_bent'],
  ['straight_pd', 'Überzüge am Kabel', 'Straight-arm pulldown', 'back', 'triceps', 'cable', 'straight'],
  ['deadlift', 'Kreuzheben', 'Deadlift', 'lowback', 'glutes hams traps back', 'bar', 'dead'],
  ['hyper', 'Hyperextensions', 'Back extensions', 'lowback', 'glutes hams', 'bw', 'hyper', 'bw'],
  ['backext_m', 'Rückenstrecker-Maschine', 'Back extension machine', 'lowback', 'glutes', 'machine', 'hyper'],
  ['shrug', 'Shrugs mit Langhantel', 'Barbell shrug', 'traps', 'forearms', 'bar', 'shrug'],
  ['shrug_db', 'Shrugs mit Kurzhanteln', 'Dumbbell shrug', 'traps', 'forearms', 'db', 'shrug'],
  // Shoulders
  ['ohp', 'Schulterdrücken stehend', 'Overhead press', 'shoulders', 'triceps', 'bar', 'ohp_st'],
  ['ohp_db', 'Kurzhantel-Schulterdrücken', 'Dumbbell shoulder press', 'shoulders', 'triceps', 'db', 'ohp'],
  ['ohp_m', 'Schulterpresse', 'Shoulder press machine', 'shoulders', 'triceps', 'machine', 'ohp'],
  ['ohp_smith', 'Schulterdrücken an der Multipresse', 'Smith machine shoulder press', 'shoulders', 'triceps', 'smith', 'ohp'],
  ['arnold', 'Arnold Press', 'Arnold press', 'shoulders', 'triceps', 'db', 'ohp'],
  ['lateral', 'Seitheben', 'Lateral raise', 'shoulders', 'traps', 'db', 'lateral'],
  ['lateral_cable', 'Seitheben am Kabel', 'Cable lateral raise', 'shoulders', 'traps', 'cable', 'lateral'],
  ['lateral_m', 'Seitheben an der Maschine', 'Lateral raise machine', 'shoulders', 'traps', 'machine', 'lateral'],
  ['frontraise', 'Frontheben', 'Front raise', 'shoulders', '', 'db', 'frontraise'],
  ['revfly', 'Reverse Flys', 'Reverse dumbbell fly', 'shoulders', 'traps back', 'db', 'revfly'],
  ['revfly_m', 'Reverse Butterfly', 'Reverse pec deck', 'shoulders', 'traps back', 'machine', 'revfly'],
  ['facepull', 'Face Pulls', 'Face pulls', 'shoulders', 'traps', 'cable', 'facepull'],
  ['upright', 'Aufrechtes Rudern', 'Upright row', 'shoulders', 'traps biceps', 'ez', 'upright'],
  // Arms
  ['curl_bar', 'Langhantel-Curls', 'Barbell curl', 'biceps', 'forearms', 'bar', 'curl'],
  ['curl_ez', 'SZ-Curls', 'EZ-bar curl', 'biceps', 'forearms', 'ez', 'curl'],
  ['curl_db', 'Kurzhantel-Curls', 'Dumbbell curl', 'biceps', 'forearms', 'db', 'curl'],
  ['hammer', 'Hammer-Curls', 'Hammer curl', 'biceps', 'forearms', 'db', 'curl'],
  ['curl_incline', 'Schrägbank-Curls', 'Incline dumbbell curl', 'biceps', '', 'db', 'curl_in'],
  ['preacher', 'Scott-Curls', 'Preacher curl', 'biceps', '', 'ez', 'preacher'],
  ['preacher_m', 'Bizeps-Maschine', 'Biceps curl machine', 'biceps', '', 'machine', 'preacher'],
  ['curl_cable', 'Curls am Kabelzug', 'Cable curl', 'biceps', 'forearms', 'cable', 'curl_c'],
  ['conc_curl', 'Konzentrationscurls', 'Concentration curl', 'biceps', '', 'db', 'preacher'],
  ['pushdown', 'Trizepsdrücken am Kabel', 'Triceps pushdown', 'triceps', '', 'cable', 'pushdown'],
  ['pushdown_rope', 'Trizepsdrücken am Seil', 'Rope pushdown', 'triceps', '', 'cable', 'pushdown'],
  ['ohext_cable', 'Trizeps über Kopf am Kabel', 'Overhead cable extension', 'triceps', '', 'cable', 'ohext'],
  ['ohext_db', 'Trizeps über Kopf mit Kurzhantel', 'Overhead dumbbell extension', 'triceps', '', 'db', 'ohext_db'],
  ['skull', 'French Press', 'Skull crusher', 'triceps', '', 'ez', 'skull'],
  ['cgbench', 'Enges Bankdrücken', 'Close-grip bench press', 'triceps', 'chest shoulders', 'bar', 'press'],
  ['dips', 'Dips', 'Dips', 'triceps', 'chest shoulders', 'bw', 'dip', 'bw'],
  ['dip_m', 'Dip-Maschine', 'Dip machine', 'triceps', 'chest', 'machine', 'dip_m'],
  ['tri_m', 'Trizeps-Maschine', 'Triceps extension machine', 'triceps', '', 'machine', 'tri_m'],
  ['kickback', 'Trizeps-Kickbacks', 'Triceps kickback', 'triceps', '', 'db', 'kick'],
  ['wrist', 'Unterarm-Curls', 'Wrist curl', 'forearms', '', 'db', 'wrist'],
  // Legs
  ['squat', 'Kniebeugen', 'Back squat', 'quads', 'glutes adductors lowback', 'bar', 'squat'],
  ['fsquat', 'Frontkniebeugen', 'Front squat', 'quads', 'glutes', 'bar', 'fsquat'],
  ['smith_squat', 'Kniebeugen an der Multipresse', 'Smith machine squat', 'quads', 'glutes', 'smith', 'squat'],
  ['goblet', 'Goblet Squats', 'Goblet squat', 'quads', 'glutes', 'db', 'goblet'],
  ['hack', 'Hackenschmidt', 'Hack squat', 'quads', 'glutes', 'plate', 'hack'],
  ['legpress', 'Beinpresse 45° mit Scheiben', '45° leg press', 'quads', 'glutes hams', 'plate', 'legpress'],
  ['legpress_m', 'Beinpresse (Maschine)', 'Seated leg press', 'quads', 'glutes hams', 'machine', 'legpress_s'],
  ['lunge', 'Ausfallschritte', 'Lunges', 'quads', 'glutes', 'db', 'lunge'],
  ['bulgarian', 'Bulgarian Split Squats', 'Bulgarian split squat', 'quads', 'glutes', 'db', 'bulgarian'],
  ['legext', 'Beinstrecker', 'Leg extension', 'quads', '', 'machine', 'legext'],
  ['legcurl', 'Beinbeuger liegend', 'Lying leg curl', 'hams', 'calves', 'machine', 'legcurl'],
  ['legcurl_s', 'Beinbeuger sitzend', 'Seated leg curl', 'hams', '', 'machine', 'legcurl_s'],
  ['rdl', 'Rumänisches Kreuzheben', 'Romanian deadlift', 'hams', 'glutes lowback', 'bar', 'rdl'],
  ['rdl_db', 'Rumänisches Kreuzheben mit Kurzhanteln', 'Dumbbell Romanian deadlift', 'hams', 'glutes lowback', 'db', 'rdl'],
  ['thrust', 'Hip Thrust', 'Hip thrust', 'glutes', 'hams', 'bar', 'thrust'],
  ['thrust_m', 'Hip-Thrust-Maschine', 'Hip thrust machine', 'glutes', 'hams', 'machine', 'thrust'],
  ['gkick', 'Glute Kickback am Kabel', 'Cable glute kickback', 'glutes', 'hams', 'cable', 'gkick'],
  ['abduct', 'Abduktoren-Maschine', 'Hip abduction', 'glutes', '', 'machine', 'abduct'],
  ['adduct', 'Adduktoren-Maschine', 'Hip adduction', 'adductors', '', 'machine', 'adduct'],
  ['calf', 'Wadenheben stehend', 'Standing calf raise', 'calves', '', 'machine', 'calf'],
  ['calf_s', 'Wadenheben sitzend', 'Seated calf raise', 'calves', '', 'machine', 'calf_s'],
  ['calf_lp', 'Wadenheben an der Beinpresse', 'Leg press calf raise', 'calves', '', 'plate', 'calf_lp'],
  // Abs
  ['crunch', 'Crunches', 'Crunches', 'abs', '', 'bw', 'crunch', 'bw'],
  ['crunch_m', 'Bauchmaschine', 'Ab crunch machine', 'abs', '', 'machine', 'crunch_m'],
  ['ccrunch', 'Kabel-Crunch', 'Cable crunch', 'abs', '', 'cable', 'ccrunch'],
  ['legraise', 'Beinheben hängend', 'Hanging leg raise', 'abs', 'forearms', 'bw', 'legraise', 'bw'],
  ['kneeraise', 'Knieheben am Dip-Stand', 'Captain’s chair knee raise', 'abs', '', 'bw', 'kneeraise', 'bw'],
  ['situp', 'Sit-ups', 'Sit-ups', 'abs', '', 'bw', 'crunch', 'bw'],
  ['rollout', 'Ab-Roller', 'Ab wheel rollout', 'abs', 'back', 'bw', 'rollout', 'bw'],
  ['plank', 'Unterarmstütz', 'Plank', 'abs', 'shoulders', 'bw', 'plank', 'time'],
];
const GX = Object.fromEntries(GX_LIST.map(([id, de_, en, mu, sec, eq, pat, kind]) => [id, { id, de: de_, en, mu, sec: sec ? sec.split(' ') : [], eq, pat, kind: kind || '' }]));

// An exercise by id, the user's own included. Unknown ids (an exercise deleted after it was logged) still give a name.
function gx(id) {
  const c = S.gym?.custom?.[id];
  if (c) return { id, de: c.name, en: c.name, mu: c.mu, sec: c.sec || [], eq: c.eq, pat: c.pat || gxPat(c.mu, c.eq), kind: c.kind || (c.eq === 'bw' ? 'bw' : ''), custom: true };
  return GX[id] || { id, de: id, en: id, mu: 'chest', sec: [], eq: 'machine', pat: 'curl', kind: '' };
}
const gxName = x => { const e = typeof x === 'string' ? gx(x) : x; return LANG === 'en' ? e.en : e.de; };
const gxSub = e => `${muName(e.mu)} · ${t(GX_EQ[e.eq] || '')}`;
// A sensible figure for an exercise of the user's own: the usual movement for that muscle and equipment.
function gxPat(mu, eq) {
  const m = { chest: eq === 'machine' || eq === 'plate' ? 'seatpress' : eq === 'cable' ? 'fly' : 'press', back: eq === 'bar' || eq === 'db' ? 'row_bent' : eq === 'bw' ? 'pullup' : 'row', traps: 'shrug', lowback: 'hyper',
    shoulders: eq === 'cable' ? 'lateral' : 'ohp', biceps: eq === 'machine' ? 'preacher' : 'curl', triceps: eq === 'cable' ? 'pushdown' : eq === 'bw' ? 'dip' : 'skull', forearms: 'wrist',
    quads: eq === 'machine' ? 'legext' : eq === 'plate' ? 'legpress' : 'squat', hams: eq === 'machine' ? 'legcurl' : 'rdl', glutes: 'thrust', calves: 'calf', adductors: 'adduct', abs: eq === 'machine' ? 'crunch_m' : 'crunch' };
  return m[mu] || 'curl';
}
const gxInc = e => S.gym?.inc?.[e.id] || GX_INC[e.eq] || 2.5;

// ---------- Numbers ----------
const gxBw = (d = today()) => { const ws = Object.keys(S.weights).filter(k => k <= d).sort(); return ws.length ? S.weights[ws.at(-1)] : currentWeight() || S.profile?.weight || 75; };
// The weight that is moved: body-weight exercises add the body, assisted ones take the help off.
const gxLoad = (e, w, bw) => e.kind === 'bw' ? bw + (+w || 0) : e.kind === 'assist' ? Math.max(0, bw - (+w || 0)) : +w || 0;
// Estimated one-rep max (Epley). Above about 12 reps every formula gets rough, so reps count up to 15 at most.
const e1rm = (load, r) => !(load > 0) || !(r > 0) ? 0 : r === 1 ? load : load * (1 + Math.min(r, 15) / 30);
const isWork = s => s && s.done && !s.wu && (+s.r > 0);
// The first working set: after warm-ups the freshest set, so the best measure of strength from one workout to the next.
const topSet = en => en?.sets?.find(isWork) || null;
const gxSessions = () => (S.gym?.sessions || []).slice().sort((a, b) => a.t0 - b.t0);
// Every workout with this exercise, oldest first: its top set, the estimated 1RM from it, the best set and the volume.
function gxHist(id, sessions = gxSessions()) {
  const e = gx(id), out = [];
  for (const s of sessions) for (const en of s.ex) {
    if (en.x !== id) continue;
    const ws = en.sets.filter(isWork); if (!ws.length) continue;
    const bw = gxBw(s.d), top = ws[0], score = x => e.kind === 'time' ? +x.r : e1rm(gxLoad(e, x.w, bw), +x.r);
    out.push({ d: s.d, sid: s.id, t0: s.t0, sets: ws, top, e1: score(top), best: Math.max(...ws.map(score)), vol: ws.reduce((a, x) => a + gxLoad(e, x.w, bw) * (+x.r || 0), 0), maxW: Math.max(...ws.map(x => +x.w || 0)), bw });
    break;
  }
  return out;
}
// Double progression: the same weight until the top of the rep range is reached, then the next step up – with as
// many reps as just beat the estimated 1RM (at least the bottom of the range). Time exercises: 5 seconds more.
function gxNext(e, last, lo = 8, hi = 12) {
  if (!last) return null;
  const { w, r } = last;
  if (e.kind === 'time') return { w: +w || 0, r: (+r || 30) + 5, why: 'time' };
  if (e.kind === 'assist') return +r >= hi ? { w: Math.max(0, (+w || 0) - gxInc(e)), r: lo, why: 'up' } : { w: +w || 0, r: Math.max(lo, +r + 1), why: 'rep' };
  if (+r >= hi) {
    const nw = Math.round(((+w || 0) + gxInc(e)) * 100) / 100, bw = gxBw(), l0 = gxLoad(e, w, bw), l1 = gxLoad(e, nw, bw);
    const keep = l1 > 0 ? Math.ceil(30 * (e1rm(l0, +r) / l1 - 1) - 1e-6) : lo;   // just above last time's 1RM
    return { w: nw, r: Math.max(lo, Math.min(hi - 1, keep)), why: 'up' };
  }
  return { w: +w || 0, r: Math.max(lo, (+r || 0) + 1), why: 'rep' };
}
// Hard sets per muscle in the days [from, to]: main muscle 1, helpers ½.
function gxMuscleSets(from, to = today()) {
  const o = Object.fromEntries(GX_MU.map(([k]) => [k, 0]));
  for (const s of S.gym?.sessions || []) {
    if (s.d < from || s.d > to) continue;
    for (const en of s.ex) { const e = gx(en.x), n = en.sets.filter(isWork).length; if (!n) continue; o[e.mu] += n; for (const m of e.sec) if (m in o) o[m] += n / 2; }
  }
  return o;
}
const gxSessionStats = s => {
  let sets = 0, vol = 0; const bw = gxBw(s.d);
  for (const en of s.ex) { const e = gx(en.x); for (const x of en.sets) if (isWork(x)) { sets++; if (e.kind !== 'time') vol += gxLoad(e, x.w, bw) * +x.r; } }
  return { sets, vol, min: s.t1 ? Math.max(1, Math.round((s.t1 - s.t0) / 60000)) : 0 };
};

// Strength levels: the estimated 1RM as a multiple of body weight, from common strength standards (beginner →
// elite, five steps). Only rough – but enough to say where someone stands, and how much muscle that usually takes.
const GX_STD = {
  m: { bench: [0.5, 0.75, 1.0, 1.5, 2.0], squat: [0.75, 1.25, 1.5, 2.25, 2.75], deadlift: [1.0, 1.5, 2.0, 2.5, 3.0], ohp: [0.35, 0.55, 0.75, 1.0, 1.3], row_bar: [0.5, 0.75, 1.0, 1.5, 1.75], pullup: [0.9, 1.05, 1.25, 1.5, 1.75] },
  f: { bench: [0.25, 0.5, 0.75, 1.0, 1.5], squat: [0.5, 0.75, 1.25, 1.5, 2.0], deadlift: [0.5, 1.0, 1.25, 1.75, 2.5], ohp: [0.2, 0.35, 0.5, 0.75, 1.0], row_bar: [0.25, 0.4, 0.65, 0.9, 1.2], pullup: [0.75, 0.9, 1.05, 1.25, 1.5] },
};
GX_STD.m.bench_db = GX_STD.m.bench.map(x => x * 0.38); GX_STD.f.bench_db = GX_STD.f.bench.map(x => x * 0.38);   // per dumbbell
GX_STD.m.smith_bench = GX_STD.m.bench; GX_STD.f.smith_bench = GX_STD.f.bench; GX_STD.m.chinup = GX_STD.m.pullup; GX_STD.f.chinup = GX_STD.f.pullup;
const GX_LEVELS = ['Anfänger', 'Einsteiger', 'Fortgeschritten', 'Erfahren', 'Sehr stark'];
// level as a number: 0 = below beginner … 4 = elite, fractional in between
function gxLevel(id, e1, bw, sex = 'm') {
  const st = GX_STD[sex === 'f' ? 'f' : 'm'][id]; if (!st || !(e1 > 0) || !(bw > 0)) return null;
  const x = e1 / bw; if (x <= st[0]) return Math.max(0, x / st[0] * 0.5); if (x >= st[4]) return 4;
  for (let i = 0; i < 4; i++) if (x < st[i + 1]) return i + (x - st[i]) / (st[i + 1] - st[i]);
  return 4;
}
// Fat-free mass index that usually goes with a strength level (natural lifters): from untrained to close to the
// natural limit. Men 18 → 24, women 14.5 → 19.5.
const gxFfmiFor = (lv, sex) => sex === 'f' ? 14.5 + lv * 1.25 : 18 + lv * 1.5;
const ffmiOf = (lean, h) => { const m = h / 100; return lean / (m * m) + 6.1 * (1.8 - m); };

// The training picture for one day: workouts per week over the last 8 weeks and the best key lifts. Used by the
// AI body-fat estimate (more muscle at the same weight means less fat) and by the strength-and-muscle insight.
function gxProfile(d = today()) {
  const from = addDays(d, -56), ss = (S.gym?.sessions || []).filter(s => s.d > from && s.d <= d);
  if (!ss.length) return null;
  const sex = S.profile?.sex || 'm', bw = gxBw(d), first = gxSessions()[0]?.d, lifts = [];
  for (const id of Object.keys(GX_STD.m)) {
    const h = gxHist(id).filter(x => x.d <= d && x.d > addDays(d, -90)); if (!h.length) continue;
    const best = h.reduce((a, x) => x.best > a.best ? x : a); const lv = gxLevel(id, best.best, bw, sex);
    lifts.push({ id, e1: best.best, top: best.top, lv, n: h.length });
  }
  const lv = lifts.length ? lifts.reduce((a, x) => a + x.lv * Math.min(4, x.n), 0) / lifts.reduce((a, x) => a + Math.min(4, x.n), 0) : null;
  return { perWeek: ss.length / 8 * (first && daysBetween(first, d) < 56 ? 56 / Math.max(7, daysBetween(first, d) + 1) : 1), weeks: first ? Math.max(1, Math.round(daysBetween(first, d) / 7)) : 0, lifts, lv, bw };
}

// ---------- Plan templates ----------
const GX_TPL = [
  ['push', 'Push', 'Brust, Schultern, Trizeps', [['bench', 4, 6, 10], ['incline_db', 3, 8, 12], ['ohp_db', 3, 8, 12], ['lateral', 3, 12, 20], ['pec_deck', 3, 10, 15], ['pushdown', 3, 10, 15]]],
  ['pull', 'Pull', 'Rücken, Bizeps', [['pullup', 3, 6, 10], ['row_cable', 3, 8, 12], ['latpull', 3, 8, 12], ['row_m', 3, 10, 12], ['facepull', 3, 12, 20], ['curl_ez', 3, 8, 12], ['hammer', 2, 10, 15]]],
  ['legs', 'Beine', 'Beine, Po, Bauch', [['squat', 4, 6, 10], ['legpress', 3, 10, 15], ['rdl', 3, 8, 12], ['legcurl_s', 3, 10, 15], ['legext', 3, 12, 15], ['calf', 3, 10, 15], ['crunch_m', 3, 10, 15]]],
  ['upper', 'Oberkörper', 'Brust, Rücken, Schultern, Arme', [['bench', 3, 6, 10], ['row_cable', 3, 8, 12], ['incline_db', 3, 8, 12], ['latpull', 3, 8, 12], ['lateral', 3, 12, 20], ['curl_db', 2, 10, 12], ['pushdown', 2, 10, 15]]],
  ['lower', 'Unterkörper', 'Beine, Po, Bauch', [['legpress', 4, 8, 12], ['rdl', 3, 8, 12], ['lunge', 3, 10, 12], ['legcurl', 3, 10, 15], ['calf_s', 3, 12, 15], ['ccrunch', 3, 10, 15]]],
  ['full', 'Ganzkörper', 'Alles in einem Training', [['squat', 3, 6, 10], ['bench', 3, 6, 10], ['row_cable', 3, 8, 12], ['ohp_db', 2, 8, 12], ['legcurl_s', 2, 10, 15], ['curl_db', 2, 10, 12], ['plank', 2, 30, 60]]],
];
