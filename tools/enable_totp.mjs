// Turns on the Google Authenticator code (TOTP second step) for «ملفي» in the project's sign-in service. Run once by the owner on his PC:
//   npx -y -p firebase-tools@latest node tools/enable_totp.mjs <project id>          only shows the current state
//   npx -y -p firebase-tools@latest node tools/enable_totp.mjs <project id> on|off   changes it (off undoes it)
// It uses the owner's existing firebase-tools sign-in (never printed). It changes only this setting: SMS stays off, and branch and manager
// accounts keep signing in as they do, because a code is asked only from an account that linked a phone.
import { createRequire } from "module"; import fs from "fs"; import path from "path";
const [, , project, act = ""] = process.argv;
if (!/^[a-z0-9-]+$/.test(project || "")) { console.log("Usage: enable_totp.mjs <project id> [on|off]"); process.exit(1); }
const root = (process.env.PATH || process.env.Path || "").split(path.delimiter).map(p => path.join(p, "..", "firebase-tools")).find(p => fs.existsSync(path.join(p, "package.json")));
if (!root) { console.log("firebase-tools was not found."); process.exit(1); }
const req = createRequire(path.join(root, "package.json")), { requireAuth } = req("./lib/requireAuth"), { getProjectDefaultAccount } = req("./lib/auth"), { Client } = req("./lib/apiv2");
const api = new Client({ urlPrefix: "https://identitytoolkit.googleapis.com", apiVersion: "admin/v2", auth: true }), url = `/projects/${project}/config`;
const state = c => ({ upgraded: c.subtype === "IDENTITY_PLATFORM", sms: (c.mfa || {}).state || "DISABLED", totp: (((c.mfa || {}).providerConfigs || []).find(p => p.totpProviderConfig) || {}).state || "DISABLED" });
try {
  await requireAuth({ project, ...getProjectDefaultAccount(process.cwd()) });   // the saved sign-in; requireAuth does not look it up itself
  let s = state((await api.get(url)).body); console.log("Now:", JSON.stringify(s));
  if (act === "on" && !s.upgraded) { console.log("STOP: the sign-in service is not upgraded yet (Firebase console > Authentication > Settings). Nothing was changed."); process.exit(2); }
  if (act === "on" || act === "off") {
    await api.patch(url, { mfa: { providerConfigs: [{ state: act === "on" ? "ENABLED" : "DISABLED", totpProviderConfig: { adjacentIntervals: 1 } }] } }, { queryParams: { updateMask: "mfa.providerConfigs" } });
    s = state((await api.get(url)).body); console.log("After:", JSON.stringify(s)); process.exit(s.totp === (act === "on" ? "ENABLED" : "DISABLED") ? 0 : 3);
  }
} catch (e) { console.log("Failed:", e.message); process.exit(1); }
