'use strict';
/* FitScan – gym data: the exercise catalog, muscles, plan templates and the numbers behind the training pages
   (estimated one-rep max, progression, weekly sets per muscle, strength levels). No UI here – that is gym.js. */

// Muscles: key, name, group. Sets count fully for the main muscle and half for helpers (the usual way to count
// weekly volume).
const GX_MU = [['chest', 'Brust', 'chest'], ['back', 'Latissimus', 'back'], ['traps', 'Nacken', 'back'], ['lowback', 'Unterer Rücken', 'back'],
  ['shoulders', 'Schultern', 'sh'], ['biceps', 'Bizeps', 'arms'], ['triceps', 'Trizeps', 'arms'], ['forearms', 'Unterarme', 'arms'],
  ['quads', 'Beinstrecker', 'legs'], ['hams', 'Beinbeuger', 'legs'], ['glutes', 'Po', 'legs'], ['calves', 'Waden', 'legs'], ['adductors', 'Adduktoren', 'legs'], ['abs', 'Bauchmuskeln', 'abs']];
const GX_GROUPS = [['chest', 'Brust'], ['back', 'Rücken'], ['sh', 'Schultern'], ['arms', 'Arme'], ['legs', 'Beine'], ['abs', 'Bauchmuskeln']];
const GX_EQ = { bar: 'Langhantel', db: 'Kurzhantel', machine: 'Maschine', plate: 'Hebel mit Scheiben', cable: 'Kabelzug', bw: 'Körpergewicht', smith: 'Multipresse', ez: 'SZ-Stange', kb: 'Kettlebell', sling: 'Schlingentrainer', rope: 'Battle Rope' };
// The smallest usual step up in weight: bar 2 × 1.25 kg, dumbbells 2 kg, stacks and plate-loaded machines 5 kg.
const GX_INC = { bar: 2.5, ez: 2.5, smith: 2.5, db: 2, kb: 4, machine: 5, plate: 5, cable: 2.5, bw: 2.5, sling: 2.5, rope: 2.5 };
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
  ['decline_db', 'Kurzhantel-Negativbankdrücken', 'Decline dumbbell press', 'chest', 'triceps', 'db', 'press_de'],
  ['decline_press_p', 'Negative Brustpresse mit Scheiben', 'Plate-loaded decline press', 'chest', 'triceps', 'plate', 'seatpress'],
  ['pushup_incline', 'Liegestütze erhöht (Hände auf der Bank)', 'Incline push-ups', 'chest', 'triceps shoulders', 'bw', 'pushup', 'bw'],
  ['pushup_decline', 'Liegestütze mit Füßen auf der Bank', 'Decline push-ups', 'chest', 'shoulders triceps', 'bw', 'pushup', 'bw'],
  ['pushup_knee', 'Liegestütze auf den Knien', 'Knee push-ups', 'chest', 'triceps shoulders', 'bw', 'pushup_k', 'bw'],
  ['pushup_trx', 'Liegestütze im Schlingentrainer', 'Suspension push-ups', 'chest', 'triceps shoulders abs', 'sling', 'pushup', 'bw'],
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
  ['pullup_neutral', 'Klimmzüge im Parallelgriff', 'Neutral-grip pull-ups', 'back', 'biceps', 'bw', 'pullup', 'bw'],
  ['invrow', 'Rudern unter der Stange (Australian Pull-ups)', 'Inverted row', 'back', 'biceps traps', 'bw', 'invrow', 'bw'],
  ['row_trx', 'Rudern im Schlingentrainer', 'Suspension row', 'back', 'biceps traps', 'sling', 'invrow_s', 'bw'],
  ['row_cable_1', 'Einarmiges Rudern am Kabel', 'One-arm cable row', 'back', 'biceps', 'cable', 'row'],
  ['row_db_chest', 'Brustgestütztes Kurzhantelrudern', 'Chest-supported dumbbell row', 'back', 'biceps traps', 'db', 'row_bent'],
  ['row_high_p', 'Rudern von oben mit Scheiben', 'Plate-loaded high row', 'back', 'biceps', 'plate', 'pulldown'],
  ['pullover_m', 'Pullover-Maschine', 'Pullover machine', 'back', 'chest', 'machine', 'straight'],
  ['straight_pd', 'Überzüge am Kabel', 'Straight-arm pulldown', 'back', 'triceps', 'cable', 'straight'],
  ['deadlift', 'Kreuzheben', 'Deadlift', 'lowback', 'glutes hams traps back', 'bar', 'dead'],
  ['hyper', 'Hyperextensions', 'Back extensions', 'lowback', 'glutes hams', 'bw', 'hyper', 'bw'],
  ['backext_m', 'Rückenstrecker-Maschine', 'Back extension machine', 'lowback', 'glutes', 'machine', 'hyper'],
  ['deadlift_sumo', 'Sumo-Kreuzheben', 'Sumo deadlift', 'glutes', 'quads adductors lowback', 'bar', 'dead'],
  ['kb_swing', 'Kettlebell Swings', 'Kettlebell swing', 'glutes', 'hams lowback shoulders', 'kb', 'swing'],
  ['shrug', 'Shrugs mit Langhantel', 'Barbell shrug', 'traps', 'forearms', 'bar', 'shrug'],
  ['shrug_db', 'Shrugs mit Kurzhanteln', 'Dumbbell shrug', 'traps', 'forearms', 'db', 'shrug'],
  ['shrug_smith', 'Shrugs an der Multipresse', 'Smith machine shrug', 'traps', 'forearms', 'smith', 'shrug'],
  // Shoulders
  ['ohp', 'Schulterdrücken stehend', 'Overhead press', 'shoulders', 'triceps', 'bar', 'ohp_st'],
  ['ohp_db', 'Kurzhantel-Schulterdrücken', 'Dumbbell shoulder press', 'shoulders', 'triceps', 'db', 'ohp'],
  ['ohp_m', 'Schulterpresse', 'Shoulder press machine', 'shoulders', 'triceps', 'machine', 'ohp'],
  ['ohp_smith', 'Schulterdrücken an der Multipresse', 'Smith machine shoulder press', 'shoulders', 'triceps', 'smith', 'ohp'],
  ['arnold', 'Arnold Press', 'Arnold press', 'shoulders', 'triceps', 'db', 'ohp'],
  ['ohp_p', 'Schulterpresse mit Scheiben', 'Plate-loaded shoulder press', 'shoulders', 'triceps', 'plate', 'ohp'],
  ['pike', 'Pike-Liegestütze', 'Pike push-ups', 'shoulders', 'triceps', 'bw', 'pike', 'bw'],
  ['lateral', 'Seitheben', 'Lateral raise', 'shoulders', 'traps', 'db', 'lateral'],
  ['lateral_cable', 'Seitheben am Kabel', 'Cable lateral raise', 'shoulders', 'traps', 'cable', 'lateral'],
  ['lateral_m', 'Seitheben an der Maschine', 'Lateral raise machine', 'shoulders', 'traps', 'machine', 'lateral'],
  ['frontraise', 'Frontheben', 'Front raise', 'shoulders', '', 'db', 'frontraise'],
  ['frontraise_cable', 'Frontheben am Kabel', 'Cable front raise', 'shoulders', '', 'cable', 'frontraise_c'],
  ['revfly', 'Reverse Flys', 'Reverse dumbbell fly', 'shoulders', 'traps back', 'db', 'revfly'],
  ['revfly_m', 'Reverse Butterfly', 'Reverse pec deck', 'shoulders', 'traps back', 'machine', 'revfly'],
  ['facepull', 'Face Pulls', 'Face pulls', 'shoulders', 'traps', 'cable', 'facepull'],
  ['upright', 'Aufrechtes Rudern', 'Upright row', 'shoulders', 'traps biceps', 'ez', 'upright'],
  ['upright_cable', 'Aufrechtes Rudern am Kabel', 'Cable upright row', 'shoulders', 'traps biceps', 'cable', 'upright_c'],
  ['ropes', 'Battle Ropes', 'Battle ropes', 'shoulders', 'abs forearms', 'rope', 'ropes', 'time'],

  // Arms
  ['curl_bar', 'Langhantel-Curls', 'Barbell curl', 'biceps', 'forearms', 'bar', 'curl'],
  ['curl_ez', 'SZ-Curls', 'EZ-bar curl', 'biceps', 'forearms', 'ez', 'curl'],
  ['curl_db', 'Kurzhantel-Curls', 'Dumbbell curl', 'biceps', 'forearms', 'db', 'curl'],
  ['hammer', 'Hammer-Curls', 'Hammer curl', 'biceps', 'forearms', 'db', 'curl'],
  ['curl_incline', 'Schrägbank-Curls', 'Incline dumbbell curl', 'biceps', '', 'db', 'curl_in'],
  ['preacher', 'Scott-Curls', 'Preacher curl', 'biceps', '', 'ez', 'preacher'],
  ['preacher_m', 'Bizeps-Maschine', 'Biceps curl machine', 'biceps', '', 'machine', 'preacher'],
  ['preacher_db', 'Scott-Curls mit Kurzhantel', 'Dumbbell preacher curl', 'biceps', '', 'db', 'preacher'],
  ['curl_rope', 'Hammer-Curls am Seil', 'Rope hammer curl', 'biceps', 'forearms', 'cable', 'curl_c'],
  ['curl_rev', 'Reverse Curls', 'Reverse curl', 'forearms', 'biceps', 'ez', 'curl'],
  ['curl_cable', 'Curls am Kabelzug', 'Cable curl', 'biceps', 'forearms', 'cable', 'curl_c'],
  ['conc_curl', 'Konzentrationscurls', 'Concentration curl', 'biceps', '', 'db', 'preacher'],
  ['pushdown', 'Trizepsdrücken am Kabel', 'Triceps pushdown', 'triceps', '', 'cable', 'pushdown'],
  ['pushdown_rope', 'Trizepsdrücken am Seil', 'Rope pushdown', 'triceps', '', 'cable', 'pushdown'],
  ['pushdown_v', 'Trizepsdrücken an der V-Stange', 'V-bar pushdown', 'triceps', '', 'cable', 'pushdown'],
  ['pushdown_1', 'Einarmiges Trizepsdrücken am Kabel', 'One-arm cable pushdown', 'triceps', '', 'cable', 'pushdown'],
  ['ohext_cable', 'Trizeps über Kopf am Kabel', 'Overhead cable extension', 'triceps', '', 'cable', 'ohext'],
  ['ohext_db', 'Trizeps über Kopf mit Kurzhantel', 'Overhead dumbbell extension', 'triceps', '', 'db', 'ohext_db'],
  ['ohext_ez', 'Trizeps über Kopf mit SZ-Stange', 'Overhead EZ-bar extension', 'triceps', '', 'ez', 'ohext_db'],
  ['skull_db', 'French Press mit Kurzhanteln', 'Dumbbell skull crusher', 'triceps', '', 'db', 'skull'],
  ['skull', 'French Press', 'Skull crusher', 'triceps', '', 'ez', 'skull'],
  ['cgbench', 'Enges Bankdrücken', 'Close-grip bench press', 'triceps', 'chest shoulders', 'bar', 'press'],
  ['dips', 'Dips', 'Dips', 'triceps', 'chest shoulders', 'bw', 'dip', 'bw'],
  ['benchdip', 'Bank-Dips', 'Bench dips', 'triceps', 'chest shoulders', 'bw', 'benchdip', 'bw'],
  ['pushup_diamond', 'Enge Liegestütze (Diamond)', 'Diamond push-ups', 'triceps', 'chest', 'bw', 'pushup', 'bw'],
  ['dip_m', 'Dip-Maschine', 'Dip machine', 'triceps', 'chest', 'machine', 'dip_m'],
  ['tri_m', 'Trizeps-Maschine', 'Triceps extension machine', 'triceps', '', 'machine', 'tri_m'],
  ['kickback', 'Trizeps-Kickbacks', 'Triceps kickback', 'triceps', '', 'db', 'kick'],
  ['kickback_cable', 'Trizeps-Kickbacks am Kabel', 'Cable triceps kickback', 'triceps', '', 'cable', 'kick_c'],
  ['wrist', 'Unterarm-Curls', 'Wrist curl', 'forearms', '', 'db', 'wrist'],
  ['wrist_rev', 'Unterarm-Curls im Obergriff', 'Reverse wrist curl', 'forearms', '', 'db', 'wrist'],
  ['farmer', 'Farmer’s Walk', 'Farmer’s walk', 'forearms', 'traps abs', 'db', 'farmer', 'time'],
  // Legs
  ['squat', 'Kniebeugen', 'Back squat', 'quads', 'glutes adductors lowback', 'bar', 'squat'],
  ['fsquat', 'Frontkniebeugen', 'Front squat', 'quads', 'glutes', 'bar', 'fsquat'],
  ['smith_squat', 'Kniebeugen an der Multipresse', 'Smith machine squat', 'quads', 'glutes', 'smith', 'squat'],
  ['goblet', 'Goblet Squats', 'Goblet squat', 'quads', 'glutes', 'db', 'goblet'],
  ['goblet_kb', 'Goblet Squats mit Kettlebell', 'Kettlebell goblet squat', 'quads', 'glutes', 'kb', 'goblet'],
  ['sumo_squat', 'Sumo-Kniebeugen', 'Sumo squat', 'adductors', 'quads glutes', 'db', 'goblet'],
  ['squat_bw', 'Kniebeugen ohne Gewicht', 'Air squats', 'quads', 'glutes', 'bw', 'goblet', 'bw'],
  ['jumpsquat', 'Sprungkniebeugen', 'Jump squats', 'quads', 'glutes calves', 'bw', 'goblet', 'bw'],
  ['boxjump', 'Box Jumps', 'Box jumps', 'quads', 'glutes calves', 'bw', 'boxjump', 'bw'],
  ['wallsit', 'Wandsitzen', 'Wall sit', 'quads', 'glutes', 'bw', 'wallsit', 'time'],
  ['hack', 'Hackenschmidt', 'Hack squat', 'quads', 'glutes', 'plate', 'hack'],
  ['pendulum', 'Pendel-Kniebeuge mit Scheiben', 'Pendulum squat', 'quads', 'glutes', 'plate', 'hack'],
  ['legpress', 'Beinpresse 45° mit Scheiben', '45° leg press', 'quads', 'glutes hams', 'plate', 'legpress'],
  ['legpress_m', 'Beinpresse (Maschine)', 'Seated leg press', 'quads', 'glutes hams', 'machine', 'legpress_s'],
  ['lunge', 'Ausfallschritte', 'Lunges', 'quads', 'glutes', 'db', 'lunge'],
  ['lunge_walk', 'Ausfallschritte gehend', 'Walking lunges', 'quads', 'glutes', 'db', 'lunge'],
  ['lunge_rev', 'Ausfallschritte rückwärts', 'Reverse lunges', 'glutes', 'quads', 'db', 'lunge'],
  ['lunge_bw', 'Ausfallschritte ohne Gewicht', 'Body-weight lunges', 'quads', 'glutes', 'bw', 'lunge', 'bw'],
  ['stepup', 'Step-ups auf die Bank', 'Step-ups', 'quads', 'glutes', 'db', 'stepup'],
  ['bulgarian', 'Bulgarian Split Squats', 'Bulgarian split squat', 'quads', 'glutes', 'db', 'bulgarian'],
  ['legext', 'Beinstrecker', 'Leg extension', 'quads', '', 'machine', 'legext'],
  ['legcurl', 'Beinbeuger liegend', 'Lying leg curl', 'hams', 'calves', 'machine', 'legcurl'],
  ['legcurl_s', 'Beinbeuger sitzend', 'Seated leg curl', 'hams', '', 'machine', 'legcurl_s'],
  ['rdl', 'Rumänisches Kreuzheben', 'Romanian deadlift', 'hams', 'glutes lowback', 'bar', 'rdl'],
  ['rdl_db', 'Rumänisches Kreuzheben mit Kurzhanteln', 'Dumbbell Romanian deadlift', 'hams', 'glutes lowback', 'db', 'rdl'],
  ['thrust', 'Hip Thrust', 'Hip thrust', 'glutes', 'hams', 'bar', 'thrust'],
  ['thrust_smith', 'Hip Thrust an der Multipresse', 'Smith machine hip thrust', 'glutes', 'hams', 'smith', 'thrust'],
  ['bridge', 'Glute Bridge', 'Glute bridge', 'glutes', 'hams', 'bw', 'bridge', 'bw'],
  ['thrust_m', 'Hip-Thrust-Maschine', 'Hip thrust machine', 'glutes', 'hams', 'machine', 'thrust'],
  ['gkick', 'Glute Kickback am Kabel', 'Cable glute kickback', 'glutes', 'hams', 'cable', 'gkick'],
  ['glute_m', 'Glute-Maschine (Po-Kickback)', 'Glute kickback machine', 'glutes', 'hams', 'machine', 'gkick'],
  ['abduct', 'Abduktoren-Maschine', 'Hip abduction', 'glutes', '', 'machine', 'abduct'],
  ['adduct', 'Adduktoren-Maschine', 'Hip adduction', 'adductors', '', 'machine', 'adduct'],
  ['calf', 'Wadenheben stehend', 'Standing calf raise', 'calves', '', 'machine', 'calf'],
  ['calf_smith', 'Wadenheben an der Multipresse', 'Smith machine calf raise', 'calves', '', 'smith', 'calf'],
  ['calf_bw', 'Wadenheben ohne Gewicht', 'Body-weight calf raise', 'calves', '', 'bw', 'calf', 'bw'],
  ['calf_s', 'Wadenheben sitzend', 'Seated calf raise', 'calves', '', 'machine', 'calf_s'],
  ['calf_lp', 'Wadenheben an der Beinpresse', 'Leg press calf raise', 'calves', '', 'plate', 'calf_lp'],
  // Abs
  ['crunch', 'Crunches', 'Crunches', 'abs', '', 'bw', 'crunch', 'bw'],
  ['crunch_m', 'Bauchmaschine', 'Ab crunch machine', 'abs', '', 'machine', 'crunch_m'],
  ['ccrunch', 'Kabel-Crunch', 'Cable crunch', 'abs', '', 'cable', 'ccrunch'],
  ['legraise', 'Beinheben hängend', 'Hanging leg raise', 'abs', 'forearms', 'bw', 'legraise', 'bw'],
  ['kneeraise', 'Knieheben am Dip-Stand', 'Captain’s chair knee raise', 'abs', '', 'bw', 'kneeraise', 'bw'],
  ['crunch_obl', 'Seitliche Crunches', 'Oblique crunches', 'abs', '', 'bw', 'crunch', 'bw'],
  ['crunch_bike', 'Fahrrad-Crunches', 'Bicycle crunches', 'abs', '', 'bw', 'crunch', 'bw'],
  ['russian', 'Russian Twists', 'Russian twists', 'abs', '', 'bw', 'crunch', 'bw'],
  ['legraise_ly', 'Beinheben liegend', 'Lying leg raise', 'abs', '', 'bw', 'lyleg', 'bw'],
  ['revcrunch', 'Reverse Crunches', 'Reverse crunches', 'abs', '', 'bw', 'lyleg', 'bw'],
  ['kneeraise_h', 'Knieheben hängend', 'Hanging knee raise', 'abs', 'forearms', 'bw', 'kneehang', 'bw'],
  ['woodchop', 'Holzhacker am Kabel', 'Cable woodchopper', 'abs', 'shoulders', 'cable', 'fly_low'],
  ['situp', 'Sit-ups', 'Sit-ups', 'abs', '', 'bw', 'crunch', 'bw'],
  ['rollout', 'Ab-Roller', 'Ab wheel rollout', 'abs', 'back', 'bw', 'rollout', 'bw'],
  ['sideplank', 'Seitstütz', 'Side plank', 'abs', 'shoulders', 'bw', 'plank', 'time'],
  ['climber', 'Mountain Climbers', 'Mountain climbers', 'abs', 'shoulders quads', 'bw', 'climber', 'time'],
  ['burpee', 'Burpees', 'Burpees', 'quads', 'chest shoulders abs', 'bw', 'burpee', 'bw'],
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
// Calories of a gym workout, net of what the body burns anyway: (MET − 1) × body weight × hours. The MET follows how
// dense the workout was – work sets per hour, from a calm 3.5 to a vigorous 6 – plus a little when most exercises went
// close to the limit. Duration capped at 3 hours (a workout left open).
function gxKcal(s) {
  const st = gxSessionStats(s), min = Math.min(180, st.min || 0), kg = gxBw(s.d);
  if (!min) return { kcal: 0, min: 0, dens: 0, met: 0, kg };
  const dens = st.sets / (min / 60), ef = s.ex.map(en => gxEffortOf(en.x, s.id)).filter(Boolean);
  const close = ef.length ? ef.filter(f => f.lv >= 2).length / ef.length : 0;
  const met = 3.5 + Math.min(2.5, Math.max(0, (dens - 10) * 0.15)) + (close >= 0.5 ? 0.4 : 0);
  return { kcal: Math.round((met - 1) * kg * min / 60), min, dens, met, kg };
}
const gxBw = (d = today()) => { const ws = Object.keys(S.weights).filter(k => k <= d).sort(); return ws.length ? S.weights[ws.at(-1)] : currentWeight() || S.profile?.weight || 75; };
// The weight that is moved: body-weight exercises add the body, assisted ones take the help off.
const gxLoad = (e, w, bw) => e.kind === 'bw' ? bw + (+w || 0) : e.kind === 'assist' ? Math.max(0, bw - (+w || 0)) : +w || 0;
// Estimated one-rep max (Epley). Above about 12 reps every formula gets rough, so reps count up to 15 at most.
const e1rm = (load, r) => !(load > 0) || !(r > 0) ? 0 : r === 1 ? load : load * (1 + Math.min(r, 15) / 30);
const isWork = s => s && s.done && !s.wu && (+s.r > 0);

// ---------- Effort: how close to the limit ----------
// Two signals from the logged sets. Reps in reserve of the day's best set: the reps that were possible at that weight
// (the best estimated 1RM of the 8 weeks before, Epley turned round) minus the reps done – a new best counts as the
// limit. And the drop in reps over the sets at (almost) the same weight: sets that fall off were taken to the limit.
// The stronger signal wins. Levels: 0 easy (5+ in reserve), 1 moderate (3–4), 2 close (1–2), 3 to the limit.
const GX_EFF = ['Locker', 'Moderat', 'Nah am Limit', 'Bis ans Limit'];
function gxEffort(e, h, i) {
  const x = h[i]; if (!x || e.kind === 'time' || !x.sets.length) return null;
  const load = s => gxLoad(e, s.w, x.bw), sc = s => e1rm(load(s), +s.r), from = addDays(x.d, -56);
  const prev = h.slice(0, i).filter(p => p.d >= from), ref = prev.length ? Math.max(...prev.map(p => p.best)) : 0;
  const bs = x.sets.reduce((a, s) => sc(s) > sc(a) ? s : a, x.sets[0]);
  const rir = ref > 0 && load(bs) > 0 && +bs.r <= 15 ? Math.max(0, Math.round(30 * (ref / load(bs) - 1) - +bs.r)) : null;
  const top = Math.max(...x.sets.map(load)), same = x.sets.filter(s => load(s) >= top * 0.95 && load(s) > 0);
  const drop = same.length >= 2 ? [+same[0].r, Math.min(...same.slice(1).map(s => +s.r))] : null, dp = drop && drop[0] > 0 ? 1 - drop[1] / drop[0] : null;
  const lr = rir == null ? -1 : rir <= 0 ? 3 : rir <= 2 ? 2 : rir <= 4 ? 1 : 0, ld = dp == null ? -1 : dp >= 0.25 ? 3 : dp >= 0.12 ? 2 : dp >= 0.05 ? 1 : -1;   // reps that hold say nothing alone
  const lv = Math.max(lr, ld); if (lv < 0) return null;
  return { lv, rir, drop: drop && drop[1] < drop[0] ? drop : null, pr: ref > 0 && x.best > ref + 1e-6 };
}
const gxEffortOf = (id, sid) => { const h = gxHist(id), i = h.findIndex(x => x.sid === sid); return i < 0 ? null : gxEffort(gx(id), h, i); };
const gxEffTxt = f => [f.rir == null ? '' : f.rir === 0 ? t(f.pr ? 'am Limit – neuer Bestwert' : 'am Limit') : f.rir >= 5 ? t('5+ Wdh. Reserve') : t(f.rir === 1 ? 'ca. 1 Wdh. Reserve' : 'ca. {n} Wdh. Reserve', { n: f.rir }),
  f.drop ? t('Wdh. fielen von {a} auf {b}', { a: f.drop[0], b: f.drop[1] }) : ''].filter(Boolean).join(' · ');
const gxEffPill = f => f ? `<span class="gx-eff l${f.lv}" title="${esc(gxEffTxt(f))}"><span class="gx-eff-b"><i></i><i></i><i></i></span>${t(GX_EFF[f.lv])}</span>` : '';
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
  let sets = 0, vol = 0; const bw = gxBw(s.d), ps = [];
  for (const en of s.ex) { const e = gx(en.x); for (const x of en.sets) { if (x.p) ps.push(x.p); if (isWork(x)) { sets++; if (e.kind !== 'time') vol += gxLoad(e, x.w, bw) * +x.r; } } }
  // rest: the average time between logged sets (only sessions logged since rest tracking have it)
  return { sets, vol, min: s.t1 ? Math.max(1, Math.round((s.t1 - s.t0) / 60000)) : 0, rest: ps.length ? Math.round(ps.reduce((a, b) => a + b, 0) / ps.length) : 0 };
};

// Strength levels: the estimated 1RM as a multiple of body weight, five steps (Beginner, Novice, Intermediate,
// Advanced, Elite) from Strength Level (strengthlevel.com, "Entire Community" tables, read December 2026), which
// defines them as stronger than 5, 20, 50, 80 and 95 % of its lifters. Dumbbells: per dumbbell. Pull-ups, chin-ups and
// dips: body plus added weight (from the added-weight tables at 80 kg, women 60 kg). Close variants without their own
// table take the nearest one (GX_STD_LIKE). Only rough – technique, leverage and machines differ.
const GX_STD = { m: {}, f: {} };
[ ['bench', [.5, 1, 1.25, 1.5, 2], [.3, .5, .75, 1.1, 1.45]], ['bench_db', [.2, .35, .5, .7, .9], [.1, .2, .3, .45, .6]],
  ['incline', [.5, .75, 1, 1.5, 1.75], [.25, .4, .65, .95, 1.25]], ['incline_db', [.25, .35, .5, .65, .85], [.1, .2, .3, .45, .55]],
  ['decline', [.75, 1, 1.25, 1.75, 2.25], [.25, .5, .75, 1.25, 1.5]], ['decline_db', [.2, .3, .45, .65, .9], [.1, .2, .35, .5, .7]],
  ['smith_bench', [.5, .75, 1.25, 1.5, 2], [.25, .45, .7, 1, 1.4]], ['chest_press', [.5, .75, 1, 1.5, 2], [.15, .35, .55, .85, 1.2]],
  ['fly_db', [.1, .2, .3, .45, .6], [.05, .1, .2, .25, .35]], ['pec_deck', [.5, .75, 1, 1.5, 2], [.2, .35, .6, .9, 1.2]],
  ['cable_cross', [.1, .25, .45, .75, 1.1], [.05, .15, .3, .45, .7]], ['dips', [1.06, 1.33, 1.65, 2.01, 2.39], [.75, 1, 1.28, 1.62, 1.97]],
  ['pullover', [.15, .3, .45, .65, .85], [.1, .2, .3, .4, .55]],
  ['latpull', [.5, .75, 1, 1.5, 1.75], [.35, .5, .75, .95, 1.25]], ['latpull_close', [.75, 1, 1.25, 1.5, 1.75], [.4, .6, .8, 1.05, 1.3]],
  ['latpull_uh', [.5, .75, 1.25, 1.5, 2], [.4, .6, .8, 1.1, 1.35]], ['pullup', [.98, 1.18, 1.41, 1.68, 1.94], [.73, .93, 1.15, 1.38, 1.63]],
  ['chinup', [.99, 1.18, 1.4, 1.65, 1.91], [.83, .98, 1.15, 1.35, 1.55]], ['row_cable', [.5, .75, 1, 1.5, 1.75], [.35, .5, .75, 1, 1.3]],
  ['row_m', [.5, .75, 1.25, 1.75, 2.5], [.25, .5, .75, 1.25, 1.5]], ['row_bar', [.5, .75, 1, 1.5, 1.75], [.3, .45, .7, .95, 1.25]],
  ['row_db', [.2, .35, .55, .75, 1], [.15, .25, .35, .45, .6]], ['tbar', [.5, .75, 1, 1.5, 2], [.25, .4, .7, 1, 1.35]],
  ['straight_pd', [.25, .4, .65, 1, 1.35], [.15, .3, .45, .7, .95]], ['deadlift', [1, 1.5, 2, 2.5, 3.25], [.75, 1, 1.5, 2, 2.5]],
  ['deadlift_sumo', [1.25, 1.75, 2.25, 2.75, 3.5], [.75, 1, 1.5, 2, 2.5]], ['shrug', [.5, 1, 1.5, 2.25, 3], [.25, .5, 1, 1.5, 2.25]],
  ['shrug_db', [.2, .35, .55, .8, 1.1], [.1, .2, .4, .6, .85]],
  ['ohp', [.35, .55, .8, 1.05, 1.35], [.2, .35, .5, .7, .95]], ['ohp_db', [.15, .25, .4, .55, .7], [.1, .15, .25, .35, .45]],
  ['ohp_m', [.25, .5, 1, 1.5, 2], [.1, .25, .5, .75, 1.05]], ['arnold', [.1, .2, .3, .45, .55], [.1, .15, .2, .25, .35]],
  ['lateral', [.05, .1, .2, .3, .45], [.05, .1, .15, .2, .3]], ['lateral_cable', [.05, .1, .2, .35, .5], [.05, .1, .15, .25, .4]],
  ['lateral_m', [.3, .5, .75, 1.1, 1.45], [.15, .25, .4, .6, .85]], ['frontraise', [.05, .1, .2, .35, .5], [.05, .1, .15, .25, .3]],
  ['revfly', [.05, .1, .2, .35, .55], [.05, .1, .15, .25, .35]], ['revfly_m', [.25, .5, .75, 1.25, 1.5], [.15, .3, .45, .65, .9]],
  ['facepull', [.2, .35, .6, .9, 1.25], [.15, .3, .5, .75, 1.05]], ['upright', [.25, .45, .75, 1.05, 1.45], [.2, .3, .5, .7, .95]],
  ['curl_bar', [.25, .4, .6, .8, 1.05], [.1, .25, .4, .55, .75]], ['curl_ez', [.3, .4, .6, .8, 1], [.2, .3, .4, .55, .75]],
  ['curl_db', [.1, .15, .3, .4, .55], [.05, .1, .2, .3, .4]], ['hammer', [.1, .2, .3, .4, .55], [.1, .15, .2, .25, .35]],
  ['curl_incline', [.1, .15, .25, .35, .45], [.1, .1, .2, .25, .3]], ['preacher', [.25, .4, .55, .8, 1.05], [.15, .25, .4, .55, .75]],
  ['preacher_m', [.3, .5, .7, 1, 1.35], [.15, .25, .4, .6, .8]], ['curl_cable', [.25, .4, .65, .95, 1.3], [.1, .25, .4, .6, .85]],
  ['conc_curl', [.1, .2, .25, .4, .5], [.1, .15, .2, .25, .35]], ['curl_rev', [.15, .3, .5, .75, 1], [.1, .2, .35, .5, .65]],
  ['wrist', [.1, .2, .35, .55, .75], [.05, .1, .25, .4, .55]],
  ['pushdown', [.25, .45, .7, 1.05, 1.4], [.15, .25, .45, .7, .95]], ['pushdown_rope', [.2, .35, .6, .85, 1.15], [.15, .25, .4, .6, .8]],
  ['ohext_cable', [.15, .3, .55, .8, 1.15], [.1, .2, .35, .5, .7]], ['ohext_db', [.05, .15, .25, .45, .6], [.05, .1, .2, .3, .4]],
  ['skull', [.2, .35, .55, .75, 1], [.1, .2, .3, .5, .65]], ['cgbench', [.5, .75, 1.25, 1.5, 2], [.3, .5, .75, 1.05, 1.35]],
  ['dip_m', [.75, 1, 1.5, 2, 2.5], [.5, .5, 1, 1.25, 1.5]], ['tri_m', [.25, .5, 1, 1.25, 1.75], [.2, .4, .6, .9, 1.2]],
  ['kickback', [.05, .1, .25, .35, .5], [.05, .1, .15, .25, .3]],
  ['squat', [.75, 1.25, 1.75, 2.25, 2.75], [.5, .75, 1.25, 1.75, 2.25]], ['fsquat', [.75, 1, 1.25, 1.75, 2.25], [.5, .75, 1, 1.25, 1.5]],
  ['smith_squat', [.75, 1, 1.5, 2, 2.75], [.25, .5, 1, 1.5, 2]], ['goblet', [.2, .35, .55, .75, 1.05], [.15, .25, .4, .6, .8]],
  ['hack', [.75, 1.25, 2, 2.75, 3.75], [.5, .75, 1.5, 2.25, 3]], ['legpress', [1.25, 2, 2.75, 4, 5.25], [.75, 1.5, 2.25, 3.25, 4.5]],
  ['legpress_m', [.75, 1.5, 2.25, 3.25, 4.25], [.5, 1, 1.75, 2.5, 3.25]], ['lunge', [.1, .2, .4, .6, .8], [.1, .2, .3, .45, .65]],
  ['bulgarian', [.15, .25, .4, .6, .85], [.1, .2, .35, .5, .65]], ['legext', [.5, 1, 1.25, 1.75, 2.5], [.25, .5, 1, 1.25, 1.75]],
  ['legcurl', [.25, .5, .75, 1.25, 1.5], [.25, .4, .6, .85, 1.1]], ['legcurl_s', [.5, .75, 1, 1.5, 2], [.3, .5, .75, 1.05, 1.4]],
  ['rdl', [.75, 1, 1.5, 2, 2.75], [.5, .75, 1, 1.5, 2]], ['rdl_db', [.2, .35, .55, .8, 1.05], [.15, .3, .45, .65, .85]],
  ['thrust', [.5, 1.25, 1.75, 2.75, 3.75], [.5, 1, 1.75, 2.5, 3.25]], ['abduct', [.5, .75, 1.25, 1.75, 2.25], [.5, .75, 1, 1.5, 2]],
  ['adduct', [.5, .75, 1.25, 2, 2.5], [.25, .75, 1, 1.5, 2]], ['calf', [.5, 1, 1.75, 2.75, 3.75], [.25, .75, 1.25, 2.25, 3]],
  ['calf_smith', [.5, 1, 1.5, 2.25, 3.25], [.5, .75, 1.25, 1.75, 2.5]], ['calf_s', [.25, .75, 1.25, 1.75, 2.5], [.25, .5, 1, 1.75, 2.25]],
  ['calf_lp', [1, 1.5, 2.5, 3.75, 5], [.5, 1.25, 2, 3, 4.25]], ['ccrunch', [.25, .5, .75, 1.25, 1.75], [.25, .5, .75, 1.25, 1.5]],
].forEach(([id, m, f]) => { GX_STD.m[id] = m; GX_STD.f[id] = f; });
const GX_STD_LIKE = { smith_incline: 'incline', chest_press_p: 'chest_press', fly_incline: 'fly_db', cable_fly_low: 'cable_cross', dips_chest: 'dips',
  latpull_m: 'latpull', latpull_p: 'latpull', pullup_neutral: 'pullup', pullup_assist: 'pullup', row_cable_wide: 'row_cable', row_p: 'row_m', row_high_p: 'row_m',
  row_db_chest: 'row_db', shrug_smith: 'shrug', ohp_smith: 'ohp', ohp_p: 'ohp_m', pushdown_v: 'pushdown', ohext_ez: 'skull', preacher_db: 'conc_curl',
  curl_rope: 'curl_cable', pendulum: 'hack', goblet_kb: 'goblet', lunge_walk: 'lunge', lunge_rev: 'lunge', thrust_smith: 'thrust',
  incline_press_m: 'chest_press', incline_press_p: 'chest_press', decline_press_p: 'chest_press', row_cable_1: 'row_db', frontraise_cable: 'frontraise',
  upright_cable: 'upright', kickback_cable: 'kickback', thrust_m: 'thrust' };
for (const [id, like] of Object.entries(GX_STD_LIKE)) { GX_STD.m[id] = GX_STD.m[like]; GX_STD.f[id] = GX_STD.f[like]; }
// the key lifts: the training level and the muscle it usually takes (gxProfile) look at these only
const GX_KEY = ['bench', 'bench_db', 'smith_bench', 'squat', 'deadlift', 'ohp', 'row_bar', 'pullup', 'chinup'];
const GX_LEVELS = ['Anfänger', 'Einsteiger', 'Fortgeschritten', 'Erfahren', 'Sehr stark'];
// level as a number: 0 = below beginner … 4 = elite, fractional in between
function gxLevel(id, e1, bw, sex = 'm') {
  const st = GX_STD[sex === 'f' ? 'f' : 'm'][id]; if (!st || !(e1 > 0) || !(bw > 0)) return null;
  const x = e1 / bw; if (x <= st[0]) return Math.max(0, x / st[0] * 0.5); if (x >= st[4]) return 4;
  for (let i = 0; i < 4; i++) if (x < st[i + 1]) return i + (x - st[i]) / (st[i + 1] - st[i]);
  return 4;
}
// Where a 1RM stands among people who lift (percentile, 0–100): the five steps of the strength standards are the
// 5th, 20th, 50th, 80th and 95th percentile of lifters of that sex (the convention of the common standards); linear in
// between, below beginner down to 0, beyond elite slowly up to 99.5.
const GX_PCT = [5, 20, 50, 80, 95];
function gxPercentile(id, e1, bw, sex = 'm') {
  const st = GX_STD[sex === 'f' ? 'f' : 'm'][id]; if (!st || !(e1 > 0) || !(bw > 0)) return null;
  const x = e1 / bw; if (x <= st[0]) return Math.max(0.5, x / st[0] * GX_PCT[0]);
  for (let i = 0; i < 4; i++) if (x < st[i + 1]) return GX_PCT[i] + (x - st[i]) / (st[i + 1] - st[i]) * (GX_PCT[i + 1] - GX_PCT[i]);
  return 95 + 4.5 * (1 - Math.exp(-(x - st[4]) / (st[4] - st[3])));
}
const gxTop = p => Math.max(1, Math.round(100 - p));
// Among all adults, not only those who lift – an estimate, as nobody measures everyone's bench press. About 3 in 10
// adults do muscle-strengthening work regularly (RKI GEDA: about a quarter meet the twice-a-week advice); they are
// spread as above. The other 7 in 10 are untrained and assumed around the beginner level (what someone manages in
// the first weeks), log-normal with a wide spread (σ 0.35, so about ±40 %).
const GX_LIFT_SHARE = 0.3;
// the inverse of the normal distribution (for averaging percentiles on the z scale)
const gxNormInv = p => { let lo = -6, hi = 6; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (gxNormCdf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
const gxNormCdf = z => { const k = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), e = 1 - k * (0.254829592 + k * (-0.284496736 + k * (1.421413741 + k * (-1.453152027 + k * 1.061405429)))) * Math.exp(-z * z / 2); return z < 0 ? (1 - e) / 2 : (1 + e) / 2; };
function gxPercentileAll(id, e1, bw, sex = 'm') {
  const pl = gxPercentile(id, e1, bw, sex); if (pl == null) return null;
  const st = GX_STD[sex === 'f' ? 'f' : 'm'][id], un = gxNormCdf(Math.log(e1 / bw / st[0]) / 0.35) * 100;
  return Math.max(pl, Math.min(99.5, (1 - GX_LIFT_SHARE) * un + GX_LIFT_SHARE * pl));   // never below the rank among lifters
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
  for (const id of GX_KEY) {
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
