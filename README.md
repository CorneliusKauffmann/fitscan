# FitScan

**Free calorie & macro tracker – unlimited barcode scans, no paywall.**

FitScan is an installable web app (PWA) for tracking calories, macros and body weight. No account, no server, no subscription – all data stays on your device.

👉 **Live:** https://corneliuskauffmann.github.io/fitscan/

| Diary | Barcode scan | Weight trend | Food search |
|---|---|---|---|
| ![](screenshots/diary-en.png) | ![](screenshots/scan-result.png) | ![](screenshots/charts.png) | ![](screenshots/library.png) |

## Features
- **Guided onboarding:** goal, name, date of birth (age stays current automatically), height, weight, goal weight, activity and pace with a live calorie & macro preview
- **Profile card:** name, age, height, current weight, BMI, body fat, lean mass and distance to goal weight at a glance
- **Weekly check-in (MacroFactor-style):** recalculates your expenditure from intake and trend weight and suggests new calorie/macro targets – accept or keep
- **Unlimited barcode scanning** (EAN/UPC) via camera (native `BarcodeDetector`, bundled zxing-wasm fallback, e.g. on iPhone), photo or manual entry. Only the viewfinder area is read, check digits are verified and a code must be read twice, so lot and carton codes are ignored; continuous autofocus, zoom slider, low-light hint. **Continuous scan mode** adds products directly; beep + vibration, torch when supported; **scan history** works offline
- **Add menu:** the **+** in the middle of the tab bar logs weight, a glass of water, a workout or opens the food search for breakfast, lunch, dinner or snacks (barcode scanner right next to the search field)
- **Workouts:** 8 activity types with intensity and duration; burned kcal estimated from MET values and your weight (or typed from a watch), optionally added to the day's calorie goal
- **Fast logging:** quick add of kcal/macros (editable later), multi-select add, amounts always start in grams with portion presets (½/1/2 servings, "same as last time") one tap away, copy a meal or all of yesterday, per-meal scan button, **undo** for every add, copy and delete
- **Share a meal or recipe:** send it as a link (e.g. via iMessage) – the dish is packed into the link itself, nothing is uploaded. The receiver opens the link or taps *Foods → Paste shared dish* in the app, picks the amount (½× to 2×) and meal, and adds it to the diary or saves it as a recipe
- **Big food library:** Open Food Facts search with smarter ranking (exact/brand matches, German products, complete data, your recents & favorites), **1,000+ built-in foods offline** – basics plus 400+ typical dishes (German home cooking, bakery, Imbiss, Italian, Turkish, Greek, Asian, Indian, Mexican, American …), approximate values per 100 g – and a **Restaurants** tab with ~400 menu items from 18 chains (McDonald's, Burger King, KFC, Subway, Domino's, Five Guys, Hans im Glück, Peter Pane, Block House, dean&david, Taco Bell, IKEA, Nordsee, Starbucks, Backwerk, Ditsch, Kamps, Le Crobag), based on the chains' published German nutrition tables (portion weights partly estimated). Search ignores apostrophes, knows short names ("mcdonalds", "bk") and synonyms (ungekocht = roh, Pasta = Nudeln, Möhre = Karotte), tolerates typos and never stays empty – without an exact hit it shows the most similar foods; custom foods, recipes
- **Meal by photo (optional, your own Claude account):** photograph the plate with your hand lying flat beside it. On the device, MediaPipe's hand landmarker measures the hand (wrist to middle knuckle, index to little-finger knuckle, scaled by your height) and gives the scale in px per cm. Claude (`claude-opus-5-5`, structured output) names every component, marks it on the photo and judges its weight; FitScan then computes it bottom-up – marked area × height × shape factor (layer, heap, piece, bowl, loose, glass) = volume, × density = grams – and combines both (the geometry counts half with the hand, less with a scale judged from the plate, little where the two are far apart). Every ingredient shows its calculation, can be corrected or removed and goes into the diary on its own; matching built-in foods are used for their values. Each person connects their own Claude account once (API key from platform.claude.com – Max, Ultra and Team plans include monthly API credit; about 3–6 cents per photo). The key stays on the device and never goes into a backup; the photo goes straight from the phone to Anthropic's API (no chat, deleted there within 30 days), FitScan keeps none
- **Correct wrong product data:** a check flags entries whose energy doesn't fit the macros, impossible values or shop prices in the name; a form in the order of the EU label (with a live energy check that spots kJ typed as kcal) saves your correction on the device and can update earlier entries. Built-in carbohydrates follow the EU convention (fibre excluded)
- **Nutri-Score & NOVA** badges, **micronutrients** (vitamins, minerals, sodium, saturated fat… where OFF has data) per product and per day
- **Diary** with week strip, calorie ring, macro bars, logging streak, **water tracker** and **intermittent fasting timer** (both can be switched off)
- **Energy expenditure from your own data:** a regression through your weigh-ins plus logged intake (incomplete days left out) gives your real daily expenditure with a 90 % range; resting rate via Katch-McArdle when a body-fat value exists, otherwise Mifflin-St Jeor. Until 14 days are logged, a progress ring and the formula estimate
- **Body fat by camera:** four guided photos (front, side, back, side) with spoken instructions, live pose check and automatic countdown – phone standing, held by a helper, or in front of a mirror (front and both sides), with the whole body or **only the upper body** (head to mid-thigh; the scale then comes from the head-to-hip distance, with a correspondingly wider range). On-device MediaPipe pose segmentation measures the median width and depth of the waist band between ribs and pelvis (several frames per view), scaled by your height – far steadier from scan to scan than a single narrowest row; frames with hidden feet or a tilted phone (DeviceOrientation) are rejected; a model fitted directly to DEXA from age, height, weight and waist gives an estimate **with a 95 % range**. It was trained with realistic camera errors and tested on unseen people against 11,707 NHANES DEXA scans, 433 underwater weighings and 963 BodyM photo pairs with 3D scans ([report, German](docs/koerperfett-validierung.pdf), [scripts](docs/validierung/)). No photo is stored or uploaded; only the outline is shown in the result, with the measured band. A big jump against the previous scan is flagged, the mean of the last 14 days is shown, an optional tape-measured waist calibrates the camera to you (earlier scans are recomputed), and a switch for vigorous training ≥ 3×/week applies the offset found in NHANES. The model (~25 MB) loads on first use and is cached
- **Body-fat tracking:** body-fat card and chart in Progress (percentage with the camera's range band, or fat vs. lean mass); repeated camera scans get a **trend line and a change with its own range** (much narrower than a single scan's), so you see whether body fat has really dropped or is still within the measuring noise
- **Weight & body:** smoothed trend weight, weekly rate, adaptive TDEE, **body measurements** (waist, hips, chest, arm, thigh, neck, body fat %), **body-fat calculator**: tape measure (U.S. Navy formula, RFM and the DEXA-fitted camera model as cross-checks), skinfold calipers (Jackson-Pollock 3-site), visual self-assessment, or a value from a scale/DEXA – with fat mass, lean mass and FFMI
- **Insights:** weekly averages vs. last week, days on target (±10 %), protein goal hits
- **Charts:** weight + trend, calories vs. goal, macros, protein, weekly averages, expenditure over time, body measurements, water – 7D/30D/90D/1Y/All
- **Import from other apps:** weight history, body measurements and daily nutrition from MyFitnessPal (export ZIP/CSV, or – without Premium – the weight history via a bookmarklet that reads it through the MyFitnessPal website's own measurement API: **with a computer** (`pc.html`: drag a button to the bookmarks bar, click it on MyFitnessPal, scan the animated QR codes with FitScan – nothing passes through a server) or **iPhone only** via a step-by-step helper page in Safari (`mfp.html`)), Apple Health (`export.zip`/`export.xml`), Withings, Fitbit, Google Fit or any CSV/JSON with a date and weight column – units and date formats are detected, a preview shows what will be added, existing entries are kept, and the import can be undone
- **Backup** (JSON import/export), CSV export (diary; weight + water + measurements), delete all data – custom foods and recipes can be edited from their detail sheet
- **Clean, minimal design** in light, dark or automatic mode, with a short launch screen; **German & English UI** (auto-detected, switch in Profile); works offline – no account, no paywall, no tracking

## Install on iPhone
1. Open https://corneliuskauffmann.github.io/fitscan/ in **Safari**.
2. Tap **Share** – in the newer Safari layout it sits in the menu behind **≡** next to the address.
3. Choose **Add to Home Screen**, keep **Open as Web App** switched on, tap **Add**.
4. From now on, open FitScan from the home screen icon: it runs full-screen like a normal app, without the Safari bar.

Data entered in a Safari tab is kept apart from the home screen app – move it with *Export backup* / *Import backup*.

## Your data
Everything is stored only on your device – no upload, no account. **Deleting the home screen icon deletes your data**, and it may not carry over to a new phone. Export a backup regularly: **Profile → Export backup → Save to Files → iCloud Drive**, and restore it with **Import backup**.

## Run locally
Any static server works, e.g. `python3 -m http.server 8000` → http://localhost:8000. Camera scanning requires HTTPS or localhost.

## Deploy
Hosted on GitHub Pages (Settings → Pages → Deploy from branch `main`, folder `/ (root)`). All paths are relative, so it works under `/fitscan/`.

## Credits & license
Product data © Open Food Facts contributors (ODbL). Bundled: Chart.js (MIT), zxing-wasm (MIT, built on zxing-cpp, Apache-2.0), MediaPipe Tasks Vision + Pose and Hand Landmarker models (Apache-2.0, © Google), Anthropic TypeScript SDK (Apache-2.0, bundled as `vendor/anthropic-sdk.js`), QR Code Generator by Kazuhiko Arase (MIT). Basic food values are approximations based on public-domain USDA data.
FitScan is released under the MIT License.
