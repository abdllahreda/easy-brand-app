# Rules for anyone (human or AI) changing this app

Easy Brand pharmacies web app (Firebase Hosting, plain HTML/CSS/JS, Arabic, RTL). Every change goes through a pull request and is reviewed before it is published.

## How the data works (do not break this)
- `sales.html` and `inventory.html` read encrypted documents from Firestore collection `dash` (`current`, `arch_*`, `inv_index`, `inv_p*`, and `inv_live`: the items whose stock changed since the last full inventory upload, sent every ~5 minutes and shown on top of it).
- The data is encrypted on the management PC with AES-256-GCM, key = PBKDF2-SHA256 (250000 iterations) of a branch or management password. The page decrypts it in the browser with WebCrypto; inventory data is also gzip-compressed (DecompressionStream).
- Management password -> all branches, cost values included. Branch password -> that branch only, public prices only (cost fields are null).
- The remembered password is kept in `localStorage` key `eb_dash`, shared by both pages (old fallback).

- `count.html` («جرد الأصناف», management keys only) reads `dash/cnt_index` + `cnt_p*`: per item the daily sold / returned / net stock movement of the last 12 months and the current balance per pharmacy, built on the management PC from ICP's own stock view.

- Reports «التقارير» (`reports.html`): the developer writes `reports/<id>/query.sql` (one read-only SELECT) + `report.json` (see `reports/README.md`); after the owner merges them, the management PC runs them read-only every 30 minutes, encrypts the result per password (branch reports: each branch only its rows; cost reports: owner's management password only) and uploads `dash/rep_index` + `rep_p*`. Any change under `reports/` waits for the owner.

## Users and permissions (do not break this)
- `index.html` is the sign-in + home page. Branches and managers sign in with a username + password created by the owner in `users.html`; the owner signs in with username `admin` (his Google-verified account `dr.moh.saqr.gh@gmail.com` with a password).
- `auth.js` holds the session, the screens list (`MODS`) and permission checks; `session.js` hands the session to `sales.html` / `inventory.html`, which open with the data keys of that user (`keys/{uid}`).
- Firestore: `users/{uid}` (profile + `perm`), `keys/{uid}` (data passwords this user may use), `logins/{username}`, `secure/scopes` (data passwords, owner only), `activity`. Rules in `firestore.rules` enforce it on the server.
- Purchasing (`purchasing.html`): encrypted data in `dash/po_index` + `po_p*` (management password or the purchasing data password); working data in `po_rfq`, `po_offers`, `po_map`, `po_pay` (rules: purchasing permissions only).
- Branch transfers (`inventory.html?s=trans` + `transfers.js`): open to every active user (`OPEN` in `auth.js`). Requests live in `tr_req`; the asking branch (`from`) creates, edits its note, cancels while pending and confirms receipt; the giving branch (`to`) approves (quantity ≤ requested) or rejects and writes a reply; users whose `scope` is `all` act for any branch (rules in `firestore.rules`).
- Development requests (`devbox.js` floating «طلب تطوير» button + `dev.html`): the owner, and users with the developer permission (`perm.dev`, «مطوّر» in users.html) who see only their own requests. Owner requests are implemented by Claude; developer requests (`role: "dev"`) are turned by Claude's hourly task into GitHub issues labelled `jules` for Google's Jules, whose pull requests are reviewed like any other. Requests live in `dev_req` (owner-only rules): `text`, `screen`, `path`, `status` (new / doing / done / cancelled), `reply` (Claude's answer), `at`. Claude reads the open ones, implements each as a pull request, then sets `status` and `reply`.
- Suggestions «اقتراح تطوير» (`devbox.js` button for every user with the `suggest` permission, on unless the owner turns it off in users.html): saved in `suggest` (firestore.rules: a user writes and reads his own, the owner reads all, replies, sets the status). The owner reads them in `dev.html` («اقتراحات المستخدمين») and can turn one into a development request.
- Instant approval (owner's decision): pull requests from the approved developer `abdllahreda` are checked by `.github/workflows/dev-auto-approve.yml` (started by `dev-pr-signal.yml` through workflow_run, hourly as a safety net; it never runs the developer's code). Screen-only changes in `public/` (layout and styling of any screen, users.html and admin.html included) are merged and published at once; changes to the sign-in / session / key files (`auth.js`, `session.js`, `common.js`, `demo.js`, `firebase-config.js`), lines about passwords, data keys, encryption, sign-in, user permissions (`perm`), the protected collections (users, keys, logins, secure, dash, activity), cost / profit, sending data, or a new external site wait for the owner. The screens' own working data (e.g. branch transfers and their approval steps) is the developer's to change; `firestore.rules` (owner only) still enforces who may read or write what (label «يحتاج اعتماد المالك» + a comment that notifies him).
- Changes to `auth.js`, `session.js`, `users.html`, `firestore.rules`, or the sign-in / key handling in `sales.html`, `inventory.html`, `demo.js` need the owner's approval: never auto-merge them.

## Demo mode
- `public/demo.js` + `?demo=1` makes the pages read invented data from `public/demo/*.json` (passwords `demo`, `demo1`..`demo5`).
- `public/demo/` must only ever contain output of `tools/make_demo.mjs` (synthetic). If you change the data shape, update the generator too.

## Never
1. Send decrypted data, passwords or anything typed by the user to any server, URL, analytics, logging or third-party service.
2. Add scripts, fonts, images or libraries from a new external domain. Allowed today: `fonts.googleapis.com`, `fonts.gstatic.com`, `www.gstatic.com` (Firebase SDK), `cdn.jsdelivr.net/npm/xlsx@0.18.5` (Excel export), `firestore.googleapis.com`, `identitytoolkit.googleapis.com`. Libraries the app needs are copied into `public/vendor/` instead (today: `vendor/barcode`, the camera barcode reader for iPhone / Safari, loaded by `scan.js` only where the browser has no BarcodeDetector).
3. Show cost / profit / margin to a branch login, or show a branch data of another branch beyond what it shows today.
4. Weaken the encryption, the password check, or `firestore.rules`.
5. Commit passwords, keys, tokens, credential files or real exported data.

## Always
- Keep Arabic text and right-to-left layout; test on a phone-width screen (390px).
- Keep the service worker cache name in `public/sw.js` (`eb-vNN`) increasing by 1 when pages change, so phones get the new version.
- One focused change per pull request, with a short Arabic description of what the user should see.
- Look: every page loads `public/glass.css` last («زجاج سائل»: translucent cards, frosted bars, glossy icon bubbles). It changes colours, borders and shadows only, never layout. Keep new pages linking it before `</head>`, and keep big content cards without `backdrop-filter` (speed on phones).
- «المستحقات» (supplier payables) is its own home tile: `purchasing.html?v=pay`, managers only (permission `payables` and not a branch account); the purchasing screen no longer has that tab. Data: `P.trs` = the supplier ledger exactly as ICP's ageing report reads it (`GL.getSupplierDebits`, company 2; per supplier and day: credit − debit, unpaid credit), exported by `purchasing_export.ps1` (po_trs.csv); the page ages it for ANY date with ICP's own rule (`ageLedger`, checked equal to ICP on 261 of 264 supplier-dates, the rest changed between exports). Older data may have `P.ag` (fixed dates) instead; `P.terms` = the owner's supplier status from his ageing sheet (column H: term days, «ت» consignment, «م» problem), file `_نظام/supplier_terms.json` on the PC. In-app changes live in Firestore `po_pay` (`cfg_terms` = status overrides by supplier id, `ps_<supplier id>` = amount paid per month (yyyy-mm of the chosen date) + note). Due = ageing buckets whose start (0/30/60/90/120) ≥ the term; remaining = due − paid.
