# FitScan → Open Food Facts worker

When someone scans a barcode that Open Food Facts doesn't know, FitScan lets them photograph the package or type the
values in. This worker then adds the product to Open Food Facts, so the next person who scans it finds it.

Open Food Facts doesn't accept anonymous writes, and people using FitScan shouldn't need an account of their own. So the
worker sends every product with **one FitScan app account**. Its password is a secret of the worker and never appears
in the app's public code.

What it does:
- creates products that are missing on Open Food Facts; it never changes a product that already exists
- checks every value first: the barcode check digit (no shop-internal codes), the ranges, sugar against carbs,
  saturated fat against fat, and the energy against the macros
- takes requests only from the app's own site, with at most 30 per address and hour
- sends a random id for each install (`app_uuid`), so Open Food Facts' moderators can block one person who misuses it
  without blocking FitScan
- uploads photos only for products that exist, and only when the person ticked *Include the photos*

## Setup (once, about 10 minutes)

1. **Create the app account on Open Food Facts:** sign up at https://world.openfoodfacts.org (Sign in → Create account).
   Use a name such as `fitscan-app` and a long random password. Optional but welcome: tell Open Food Facts about the app
   through their API usage form (linked from https://openfoodfacts.github.io/openfoodfacts-server/api/).
2. **Create a free Cloudflare account:** https://dash.cloudflare.com/sign-up
3. **Deploy the worker** from this folder (Node.js needed):
   ```
   cd worker
   npx wrangler login
   npx wrangler secret put OFF_USER     # the account name from step 1
   npx wrangler secret put OFF_PASS     # its password
   npx wrangler deploy
   ```
   `deploy` prints the address, e.g. `https://fitscan-off.<your-name>.workers.dev`.
4. **Point the app to it:** in `food.js` set `const OFF_SHARE = 'https://fitscan-off.<your-name>.workers.dev';`
   and publish the app as usual.

Until step 4 the app shows no share switch and keeps new products on the device only.

## Options (`wrangler.toml` → `[vars]`)
- `CONTACT` – the contact in the User-Agent that Open Food Facts asks apps to send (a URL is enough).
- `EXTRA_ORIGINS` – further sites allowed to use the worker, comma-separated (e.g. a second domain).
- `DEV = "1"` – also allows `http://localhost` and `http://127.0.0.1`, for testing. Leave it out in production.

## Endpoints
- `POST /product` – JSON `{ code, name, name_de?, brand?, qty?, unit?, n: { kcal, p, c, f, sug, fib?, salt, sat? }, src, uuid, ver, lang }`
- `POST /image` – form `{ code, field: front | nutrition | ingredients | other, file, uuid, ver }`

Both answer `{ ok: true }` or `{ ok: false, error, msg }`. `error` is `exists` (already there, nothing written),
`invalid` (a value was refused, status 400), `rate` (429), `off` (Open Food Facts didn't answer, 502) or `forbidden`
(403). The app retries `rate` and `off` later and drops `invalid`.
