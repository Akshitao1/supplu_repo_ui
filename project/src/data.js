// Supply Repository — data module
// Loads recommendations from JSON + brand tier lookup + ACS formula

// === ACS FORMULA (from ~/.claude/skills/acs-score/SKILL.md) ===
// Each input normalized to 0-1:
//   Login_n = 1 if Login=yes else 0
//   Pages_n = min(Pages, 6) / 6
//   Docs_n  = min(Docs,  4) / 4
//   Time_n  = min(Time, 15) / 15
// F     = 0.15·Login_n + 0.25·Pages_n + 0.25·Docs_n + 0.35·Time_n        (0-1)
// F_ea  = F · (1 − 0.7·EA)                                                (EA discount)
// ACS   = 1 + 4 · F_ea · (1 − 0.6·bp_norm)                                (1-5)
// bp_norm = (BrandTier − 1) / 4
window.computeACS = function (inputs) {
  const { login, pages, docs, timeMin, ea, brandTier } = inputs;
  const Login_n = login ? 1 : 0;
  const Pages_n = Math.max(0, Math.min(6, pages || 0)) / 6;
  const Docs_n  = Math.max(0, Math.min(4, docs || 0)) / 4;
  const Time_n  = Math.max(0, Math.min(15, timeMin || 0)) / 15;
  const F = 0.15 * Login_n + 0.25 * Pages_n + 0.25 * Docs_n + 0.35 * Time_n;
  const F_ea = F * (1 - 0.7 * (ea ? 1 : 0));
  const bp_norm = (Math.max(1, Math.min(5, brandTier || 2)) - 1) / 4;
  const acs = 1 + 4 * F_ea * (1 - 0.6 * bp_norm);
  return Math.max(1, Math.min(5, acs));
};

window.acsBand = function (acs) {
  if (acs < 2) return { name: "Low",      desc: "Smooth flow, monitor only",  tone: "good" };
  if (acs < 3) return { name: "Healthy",  desc: "Normal range",               tone: "ok"   };
  if (acs < 4) return { name: "At-risk",  desc: "Optimize the flow",          tone: "warn" };
  return            { name: "Critical", desc: "Redesign the flow",          tone: "bad"  };
};

// === BRAND TIERS (from ~/.claude/skills/acs-score/scripts/brand_tiers.json) ===
window.BRAND_TIERS = {
  5: ["Uber exchange","Uber eats exchange","Uber AI Solutions","Amazon - HGV Drivers UK","Wells Fargo",
      "Nordstrom","Lululemon","Domino's","Five Guys","Tesco","Mars","Bristol-Myers Squibb","Sky",
      "Barclays - Exchange","Fidelity","Costa Coffee","Memorial Sloan Kettering",
      "Johns Hopkins Health System","Michaels","Albertsons","Meijer",
      "ING Netherlands Euro exchange","Aviva"],
  4: ["Scale AI","Ashley Furniture","Just Eat Takeaway - Courier","Just Eat Takeaway - Corporate",
      "DWA - Northrop Grumman","Charter","Yale New Haven Health","Heartland Dental","Tenet",
      "Crash Champions","Amrize","Korn_Ferry-Honeywell","Flexential - Exchange","ScionHealth",
      "Houston Methodist","Tetrapak","Lonza","Lonza - NAM","Angi Services","Spring Health",
      "Jefferson Health","Carrier","ASPCA","Roadie","Jackson Healthcare","MetroHealth","IQVIA",
      "Goodyear","Werner Enterprises","Werner","Methodist Le Bonheur","Jazz Pharmaceuticals",
      "CAE","Liberty Global","Tempur-Sealy","Phoebe Putney Health System","Bausch and Lomb",
      "Mundipharma","Clayton Homes","Westlake Ace Hardware","Adecco World Wide Web DE",
      "Banner Bank","Catholic Health","USPI","Aveanna Healthcare - Exchange","Kuehne+Nagel",
      "Proximus","Roadmaster","David Lloyd"],
  3: ["Adecco - Switzerland - Opti","DIS AG-Exchange","DIS AG Central Campaigns Exchange",
      "LHH","LHH US","LHH Exchange","LHH Recruitment Solutions","Adecco Germany Logistics Exchange",
      "Adecco Personaldienstleistungen GmbH-Exchange","Adecco Central Campaigns Exchange",
      "TAG - Adecco - USA","TAG - LHH - USA","LHH - Switzerland - Opti","Publicis Sapient- Exchange",
      "Publicis Sapient - Exchange","Hoops HR - Exchange","Centers Healthcare - Exchange","MJHS",
      "Epic Healthcare","WorkWhile- Exchange","Touchmark","MetroPlus","Yacht","Maxion Research",
      "Reeledge","Mindfield Group","FLINT","XPO","Marten Transport",
      "Quest Defense Systems & Solutions","The UVM Health Network","Riverside Transport",
      "Cambridge Health Alliance","Prisma Health","Kenan Advantage Group","Brown Trucking",
      "Helena Agri","CWB","Pontoon - Switzerland","Smile Brands","PetVet","GreatWater",
      "BrandSafway Exchange","Inergroup - Exchange","Inergroup","Yellowshark CHF",
      "Centrus Energy Corp","Stegra","Skillit","SKILLIT","ARCA","Mariner","RLDG",
      "Ohio Living","G&D Integrated","Wuxi AppTec"]
};

window.TIER_EXPLANATION = {
  5: "Iconic — household global brand; users tolerate heavy apply friction",
  4: "Major — well-known in its segment; meaningful brand pull",
  3: "Recognizable — known to category insiders; modest brand pull",
  2: "Default — limited public recognition (assumed tier for untagged clients)",
  1: "Unknown — no brand pull; apply flow must do all the work"
};

// Build a lowercased lookup
window.BRAND_LOOKUP = (() => {
  const m = {};
  for (const tier of [5,4,3,2,1]) {
    for (const c of (window.BRAND_TIERS[tier] || [])) m[c.toLowerCase().trim()] = tier;
  }
  return m;
})();

window.lookupBrandTier = function (companyName) {
  if (!companyName) return null;
  const key = companyName.toLowerCase().trim();
  if (window.BRAND_LOOKUP[key]) {
    return { tier: window.BRAND_LOOKUP[key], source: "lookup", matched: companyName };
  }
  // fuzzy: any lookup key that is contained in or contains the query
  for (const k of Object.keys(window.BRAND_LOOKUP)) {
    if (k.length < 4) continue;
    if (key.includes(k) || k.includes(key)) {
      return { tier: window.BRAND_LOOKUP[k], source: "fuzzy", matched: k };
    }
  }
  return null;
};

// === Brand-tier auto-scorer — port of ~/.claude/skills/acs-score/scripts/score_brand.py ===
// Steps 1–2 of references/brand_tier_guide.md, applied programmatically.
const LINKEDIN_BUCKETS = [
  [50_000,     1],   // < 50K → 1
  [500_000,    2],   // 50K – 500K → 2
  [2_000_000,  3],   // 500K – 2M → 3
  [10_000_000, 4],   // 2M – 10M → 4
  [Infinity,   5],   // > 10M → 5
];
const TRENDS_BUCKETS = [
  [5,   1],   // 0–5
  [20,  2],   // 6–20
  [50,  3],   // 21–50
  [80,  4],   // 51–80
  [100, 5],   // 81–100
];

function bucketTier(value, buckets) {
  for (const [thr, tier] of buckets) if (value <= thr) return tier;
  return buckets[buckets.length - 1][1];
}

// Pure scorer — takes inputs, returns { tier, lines, signals }
window.scoreBrandTier = function (client, opts) {
  const o = opts || {};
  const lines = [];

  // Inherit-from short-circuit
  if (o.inheritFrom) {
    const parentKey = o.inheritFrom.toLowerCase().trim();
    const parentTier = window.BRAND_LOOKUP[parentKey];
    if (parentTier) {
      lines.push(`Inheriting from parent "${o.inheritFrom}" → tier ${parentTier}`);
      return { tier: parentTier, lines, signals: { inherited: o.inheritFrom } };
    }
  }
  if (o.newOrRebrand) {
    lines.push("Flagged as new/rebrand (<6 months) → default tier 2; recalibrate at 6 weeks");
    return { tier: 2, lines, signals: { newOrRebrand: true } };
  }

  // Step 1
  const tierSignals = [];
  if (o.linkedin != null) {
    const t = bucketTier(o.linkedin, LINKEDIN_BUCKETS);
    lines.push(`LinkedIn followers: ${o.linkedin.toLocaleString()} → tier ${t}`);
    tierSignals.push(t);
  }
  if (o.trends != null) {
    const t = bucketTier(o.trends, TRENDS_BUCKETS);
    lines.push(`Google Trends index: ${o.trends} → tier ${t}`);
    tierSignals.push(t);
  }
  if (tierSignals.length === 0) {
    return { tier: 2, lines: ["No public signals — defaulting to tier 2"], signals: {} };
  }
  let tier = Math.max(...tierSignals);
  lines.push(`Auto-score (max of signals): tier ${tier}`);

  // Step 2 — category adjustments
  if (o.outOfHomeMarket) {
    tier = Math.max(1, tier - 1);
    lines.push(`−1 tier (out-of-home-market) → tier ${tier}`);
  }
  if (o.b2bNiche && !o.fortune500) {
    if (tier > 3) { tier = 3; lines.push(`Capped at tier 3 (B2B-niche, not Fortune 500)`); }
    else lines.push(`B2B-niche cap not binding (tier already ${tier})`);
  }
  if (o.b2bNiche && o.fortune500) {
    lines.push("Fortune-500 carve-out → no B2B cap applied");
  }
  return { tier, lines, signals: o };
};

// === Claude-powered auto-tiering ===
// Asks the model to estimate the public signals + category adjustments for a
// company it doesn't already know. Then runs the deterministic scorer above.
window.autoTierFromName = async function (companyName) {
  if (!companyName || !window.claude || !window.claude.complete) return null;
  const prompt = `You are scoring a brand for a recruitment-marketing tool. Given a company name, estimate the public signals used to assign a brand tier:

1. linkedin: rough LinkedIn company-page followers count (integer).
2. trends: 12-month average Google Trends index 0–100 for the query "<company> careers".
3. outOfHomeMarket: true if this is a brand operating outside its primary home market (e.g., Tesco running US recruiting).
4. b2bNiche: true if the company is B2B-only / niche industrial / staffing.
5. fortune500: true if a US Fortune 500 company.
6. confidence: "high" | "medium" | "low" for how well-known you are with this company.
7. note: a 1-sentence summary justifying your estimate.

Company: "${companyName.replace(/"/g, '\\"')}"

Respond with ONLY a JSON object, no markdown:
{"linkedin": <number>, "trends": <0-100>, "outOfHomeMarket": <bool>, "b2bNiche": <bool>, "fortune500": <bool>, "confidence": "...", "note": "..."}`;

  let text;
  try {
    text = await window.claude.complete(prompt);
  } catch (e) {
    console.warn("[autoTier] claude.complete failed", e);
    return null;
  }
  // Extract JSON
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let data;
  try { data = JSON.parse(m[0]); }
  catch { return null; }

  const scored = window.scoreBrandTier(companyName, {
    linkedin: data.linkedin,
    trends: data.trends,
    outOfHomeMarket: !!data.outOfHomeMarket,
    b2bNiche: !!data.b2bNiche,
    fortune500: !!data.fortune500,
  });
  return { ...scored, signals: data, note: data.note, confidence: data.confidence };
};

// === ACS-influenced CPA projection ===
// SESSION_STATE: "Clicks & net spend are friction-invariant. Applies scale up by
//   mult(avg_acs) / mult(1); CPA scales down by the same factor."
// Locked heuristic: mult(acs) = 1 + (acs - 2.13) * 0.10
// To project from data-frictionless baseline (net_cpa_acs1_point) to *this* client:
//   cpa(c) = cpa_acs1_point · mult(c) / mult(1)
window.acsMult = function (acs) { return 1 + (acs - 2.13) * 0.10; };

// Map a 1–5 ACS value to its band (same thresholds the supply team uses).
window.acsToBand = function (acs) {
  if (acs == null) return null;
  return acs < 1.5 ? 1 : acs < 2.3 ? 2 : acs < 3.1 ? 3 : acs < 3.8 ? 4 : 5;
};

// Real ACS-band-matched CPA/CPC from the ACS Stratified sheet.
// Falls back to the nearest band that has data. Returns { cpa, cpc, band, exact, applies }.
window.acsBandCPA = function (publisher, broad, band) {
  const rec = window.ACS_STRAT && window.ACS_STRAT[publisher + "|||" + broad];
  if (!rec || band == null) return null;
  const valid = (b) => rec[b] && rec[b].a > 0 && rec[b].cpa != null && rec[b].cpa > 0;
  if (valid(band)) return { cpa: rec[band].cpa, cpc: rec[band].cpc, band, exact: true, applies: rec[band].a };
  for (let d = 1; d <= 4; d++) {
    for (const b of [band - d, band + d]) {
      if (b >= 1 && b <= 5 && valid(b)) return { cpa: rec[b].cpa, cpc: rec[b].cpc, band: b, exact: false, applies: rec[b].a };
    }
  }
  return null;
};

// Project a publisher's CPA for a client. When the client's ACS is known and we
// have real ACS-band data for this publisher+category, USE IT (band-matched to
// the client's actual friction level). Otherwise fall back to the heuristic
// projection from the frictionless baseline.
// Returns { cpa, mode: "band"|"heuristic"|"raw", band, exact }.
window.projectCPAInfo = function (row, clientACS) {
  if (clientACS == null) {
    const cpa = row.cpa != null ? row.cpa : (row.cpa1 != null ? row.cpa1 : null);
    return { cpa, mode: "raw", band: null, exact: null };
  }
  // 1) Real ACS-band-matched data (preferred)
  if (row.p && row._broad) {
    const band = window.acsToBand(clientACS);
    const bm = window.acsBandCPA(row.p, row._broad, band);
    if (bm) return { cpa: bm.cpa, mode: "band", band: bm.band, exact: bm.exact, applies: bm.applies };
  }
  // 2) Heuristic projection from frictionless baseline
  const m_c = window.acsMult(clientACS);
  let cpa;
  if (row.cpa1 != null) cpa = row.cpa1 * m_c / window.acsMult(1);
  else if (row.cpa != null && row.aca != null) cpa = row.cpa * m_c / window.acsMult(row.aca);
  else cpa = row.cpa;
  return { cpa, mode: "heuristic", band: window.acsToBand(clientACS), exact: null };
};

window.projectCPA = function (row, clientACS) {
  return window.projectCPAInfo(row, clientACS).cpa;
};

// Project the category benchmark (category_expected_net_cpa) for a client's ACS.
// The raw benchmark sits at the data-average ACS (2.13, where acsMult == 1), so
// it scales with the SAME heuristic multiplier as publisher CPA.
window.projectCategoryCPA = function (ccpa, clientACS) {
  if (ccpa == null) return null;
  if (clientACS == null) return ccpa;
  return ccpa * window.acsMult(clientACS);   // acsMult(2.13) === 1
};

// === Recommendations data: loaded lazily from JSON ===
window.RECS = null;       // broad-grain:  RECS[major][broad] = [rows]
window.DETAIL = null;     // detail-grain: DETAIL["major|||broad|||detail"] = [rows]
window.CLIENT_REFS = null;// CLIENT_REFS["publisher|||broad"] = [client refs]
window.ACS_STRAT = null;  // ACS_STRAT["publisher|||broad"] = { band: {a,cpa,cpc,nc} }
window.SUPPLY_NOTES = null;// SUPPLY_NOTES[publisher] = { note, major }
window.TAXONOMY = null;
// === Snowflake-backed data layer ===
// The six performance globals (RECS/DETAIL/ACS_STRAT/CLIENT_REFS/
// PUBLISHER_SUMMARY/SUPPLY_NOTES) now come from the Node/Express API over
// Snowflake (DS_SB.STAGING.*), parameterized by country. The taxonomy,
// publisher profiles, and glossary have no Snowflake source (they're the SOC
// tree, the .md dossiers, and a static glossary) and stay as bundled JSON.
window.API_BASE = window.API_BASE || "http://localhost:8787";
window.SUPPLY_STATE = window.SUPPLY_STATE || {
  country: null, countries: [], lastRefreshed: null, dataset: "internal",
};

// Country-independent static data — fetched once.
window._loadStatic = async function () {
  if (window.TAXONOMY) return;
  const grab = (p) => fetch(p).then(r => r.json()).catch(() => null);
  const [tax, gloss, profiles] = await Promise.all([
    grab('src/data/taxonomy.json'),
    grab('src/data/readme_glossary.json'),
    grab('src/data/publisher_profiles.json'),
  ]);
  window.TAXONOMY = tax;
  window.PUBLISHER_PROFILES = profiles || {};
  if (gloss) window.SHEET_GLOSSARY = gloss;
};

// Available internal countries + default + last refresh (for the selector).
window.loadMeta = async function () {
  const res = await fetch(window.API_BASE + "/api/meta?dataset=internal");
  if (!res.ok) throw new Error("meta fetch failed: " + res.status);
  const meta = await res.json();
  window.SUPPLY_STATE.countries = meta.countries || [];
  window.SUPPLY_STATE.lastRefreshed = meta.lastRefreshed || null;
  if (!window.SUPPLY_STATE.country) {
    window.SUPPLY_STATE.country = meta.defaultCountry || "United States";
  }
  return meta;
};

// Load the six performance globals for a given country from Snowflake.
window.loadRecs = async function (country) {
  await window._loadStatic();
  if (!window.SUPPLY_STATE.countries.length) {
    try { await window.loadMeta(); } catch (e) { console.warn("[loadMeta]", e); }
  }
  const c = country || window.SUPPLY_STATE.country || "United States";
  window.SUPPLY_STATE.country = c;

  const res = await fetch(
    `${window.API_BASE}/api/data?dataset=internal&country=${encodeURIComponent(c)}`
  );
  if (!res.ok) throw new Error("data fetch failed: " + res.status);
  const d = await res.json();

  window.RECS = d.RECS || {};
  window.DETAIL = d.DETAIL || {};
  window.CLIENT_REFS = d.CLIENT_REFS || {};
  window.ACS_STRAT = d.ACS_STRAT || {};
  window.PUBLISHER_SUMMARY = d.PUBLISHER_SUMMARY || {};
  window.SUPPLY_NOTES = d.SUPPLY_NOTES || {};

  // Reflect the live source in the sidebar refresh banner.
  if (d.meta) {
    window.LAST_REFRESH = {
      ts: d.meta.lastRefreshed
        ? new Date(d.meta.lastRefreshed + "T12:00:00Z").toISOString()
        : (window.LAST_REFRESH && window.LAST_REFRESH.ts),
      source: "DS_SB.STAGING.SUPPLY_REPO_* (Snowflake)",
      rows: (d.meta.counts && d.meta.counts.recs) || 0,
      pulled_from: "Snowflake · DS_SB.STAGING · " + c,
    };
  }
  return window.RECS;
};

// External publishers (names only) Joveo has used in a job's major + country.
window.loadExternalPublishers = async function (major, country) {
  const c = country || window.SUPPLY_STATE.country || "United States";
  if (!major) return { publishers: [], count: 0, country: c, major };
  const res = await fetch(
    `${window.API_BASE}/api/external-publishers?country=${encodeURIComponent(c)}&major=${encodeURIComponent(major)}`
  );
  if (!res.ok) throw new Error("external fetch failed: " + res.status);
  return res.json();
};

// === Publisher summary lookup (overall rank + aggregate spend/CPA stats) ===
window.publisherSummary = function (publisher) {
  if (!publisher || !window.PUBLISHER_SUMMARY) return null;
  return window.PUBLISHER_SUMMARY[publisher] || null;
};

// === Publisher profile lookup (knowledge docs) ===
window.publisherProfile = function (publisher) {
  if (!publisher || !window.PUBLISHER_PROFILES) return null;
  return window.PUBLISHER_PROFILES[publisher] || null;
};
// Highest-severity restriction signal a profile carries (🔴 hard > 🟡 soft).
window.profileSeverity = function (profile) {
  if (!profile || !profile.risk_flags) return null;
  if (profile.risk_flags.some(f => /🔴/.test(f))) return "hard";
  if (profile.risk_flags.some(f => /🟡/.test(f))) return "soft";
  return null;
};

// === Detail-grain rows for a specific detail occupation (Full table) ===
window.detailRows = function (major, broad, detail) {
  if (!major || !broad || !detail || !window.DETAIL) return null;
  const rows = window.DETAIL[major + '|||' + broad + '|||' + detail];
  return rows && rows.length ? rows : null;
};

// === Client references (trust panel) for a publisher in a broad occupation ===
// Each ref now carries 4 reporting periods. P[period] = array, index order:
//   [net_spend, gross_spend, margin, applies, clicks, cpc, cpa]
window.CLIENT_REF_FIELDS = ["ns", "gs", "mg", "ap", "ck", "cpc", "cpa"];
window.clientRefPeriod = function (ref, period) {
  const arr = ref && ref.P && ref.P[String(period)];
  if (!arr) return {};
  const out = {};
  window.CLIENT_REF_FIELDS.forEach((k, i) => { out[k] = arr[i]; });
  return out;
};
// A ref is "active" in a period if it has any applies or net spend recorded.
window.clientActiveIn = function (ref, period) {
  const p = window.clientRefPeriod(ref, period);
  return (p.ap != null && p.ap > 0) || (p.ns != null && p.ns > 0);
};
window.clientRefsFor = function (publisher, broad, period) {
  if (!publisher || !broad || !window.CLIENT_REFS) return [];
  let rows = window.CLIENT_REFS[publisher + '|||' + broad] || [];
  if (period) rows = rows.filter(r => window.clientActiveIn(r, period));
  // Sort by applies in the selected period (or 12mo) desc — biggest refs first
  const per = period || "12";
  return rows.slice().sort((a, b) =>
    (window.clientRefPeriod(b, per).ap || 0) - (window.clientRefPeriod(a, per).ap || 0));
};

// Resolve a taxonomy entry → (major, broad) for the Recommendations sheet.
// detail rolls up to its broad; major picks the first broad with data (rare path).
window.resolveTaxEntry = function (entry) {
  if (!entry) return null;
  if (entry.kind === "broad") return { major: entry.major, broad: entry.broad };
  if (entry.kind === "detail") return { major: entry.major, broad: entry.broad };
  if (entry.kind === "major") {
    // Pick the first broad with rec data
    const broads = window.allBroads(entry.major);
    if (broads.length) return { major: entry.major, broad: broads[0] };
  }
  return null;
};

// All major groups + broad occupations
window.allMajors = function () {
  return Object.keys(window.RECS || {}).sort();
};
window.allBroads = function (major) {
  if (!major || !window.RECS || !window.RECS[major]) return [];
  return Object.keys(window.RECS[major]).sort();
};
window.allBroadsFlat = function () {
  if (!window.RECS) return [];
  const out = [];
  for (const mg of Object.keys(window.RECS)) {
    for (const bo of Object.keys(window.RECS[mg])) {
      out.push({ major: mg, broad: bo });
    }
  }
  return out;
};

// === Job title → broad_occupation fuzzy match ===
// Token-overlap with simple stemming. Good enough for first-pass; user confirms.
function tokenize(s) {
  return (s || "").toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(t => t.length > 2 && !STOP.has(t))
    .map(t => t.replace(/(ies|es|s)$/, "").replace(/ing$/, ""));
}
const STOP = new Set(["the","and","for","with","occupations","occupation","other","all","not","etc","level","worker","workers","staff"]);

window.matchJobTitle = function (query, opts) {
  if (!query || !window.RECS) return [];
  const qTok = tokenize(query);
  if (qTok.length === 0) return [];
  const all = window.allBroadsFlat();
  const scored = all.map(({major, broad}) => {
    const bTok = tokenize(broad);
    const mTok = tokenize(major);
    let s = 0;
    for (const q of qTok) {
      for (const b of bTok) {
        if (b === q) s += 3;
        else if (b.startsWith(q) || q.startsWith(b)) s += 2;
        else if (b.includes(q) || q.includes(b)) s += 1;
      }
      for (const m of mTok) {
        if (m === q) s += 1;
      }
    }
    // Boost if the user passed a major filter
    if (opts && opts.majorFilter && major === opts.majorFilter) s += 5;
    return { major, broad, score: s };
  }).filter(x => x.score > 0);
  scored.sort((a,b) => b.score - a.score);
  return scored.slice(0, 8);
};

// === Supply-team-note rules engine ===
// supply_team_notes are the supply team's policy layer. They override rank:
// some publishers are excluded outright, some are scoped to specific role types,
// some are kept but flagged. Classification is driven off the note text.
window.classifySupplyNote = function (note) {
  if (!note) return null;
  const s = note.toLowerCase();
  // --- hard, global exclusions ---
  if (s.includes("out of network"))   return { kind: "exclude", tone: "bad",  short: "Out of network",   label: "Out of network — do not recommend" };
  if (s.includes("discontinued"))      return { kind: "exclude", tone: "bad",  short: "Discontinued",     label: "Has discontinued their job board" };
  if (s.includes("apac"))              return { kind: "exclude", tone: "bad",  short: "APAC only",         label: "Now only active in APAC — not for US supply" };
  if (s.includes("avoid"))             return { kind: "avoid",   tone: "bad",  short: "Avoid",             label: "Avoid if possible" };
  // --- scoped restrictions ---
  if (s.includes("delivery driver") || (s.includes("driver") && s.includes("only")))
                                        return { kind: "restrict", scope: "drivers",     tone: "warn", short: "Drivers only",       label: "Only for delivery-driver roles (USA)" };
  if (s.includes("white collar"))      return { kind: "restrict", scope: "whitecollar", tone: "warn", short: "White-collar only",  label: "Only for white-collar roles" };
  // --- soft cautions (kept, flagged) ---
  if (s.includes("struggling"))        return { kind: "caution", tone: "warn", short: "Low capacity",     label: "Currently struggling to take new campaigns" };
  if (s.includes("recon"))             return { kind: "caution", tone: "warn", short: "Recon issues",     label: "Has click-reconciliation issues" };
  if (s.includes("min budget") || s.includes(">30 days") || s.includes("budget"))
                                        return { kind: "caution", tone: "warn", short: "Budget floor",     label: note };
  // --- informational notes (kept, neutral) ---
  return { kind: "note", tone: "info", short: "Note", label: note };
};

const BLUE_COLLAR_MAJORS = [
  "transportation and material moving", "production occupations",
  "construction and extraction", "installation, maintenance",
  "food preparation", "building and grounds", "farming, fishing",
  "healthcare support", "personal care", "protective service",
];
function supplyScopeMatches(scope, ctx) {
  const c = ctx || {};
  const hay = ((c.major || "") + " " + (c.broad || "") + " " + (c.detail || "")).toLowerCase();
  if (scope === "drivers")     return /driver|delivery|courier/.test(hay);
  if (scope === "whitecollar") return !BLUE_COLLAR_MAJORS.some(b => (c.major || "").toLowerCase().includes(b));
  return true;
}

// Resolve the effective rule for a publisher in a given category context.
// Returns null when no note; otherwise { kind, tone, short, label, note, excluded, reason }.
window.supplyNoteRule = function (publisher, ctx) {
  const rec = window.SUPPLY_NOTES && window.SUPPLY_NOTES[publisher];
  if (!rec) return null;

  // Hard exclusion is now authoritative from Snowflake (KB_EXCLUDED). When the
  // record carries an explicit `excluded` flag we trust it directly rather than
  // keyword-parsing the (long, rich) supply note — which would risk mis-scoping.
  if (rec.excluded) {
    const short = rec.status === "Excluded" ? "Excluded" : "Out of network";
    return {
      kind: "exclude", tone: "bad", short,
      label: "Excluded by supply team (KB)",
      note: rec.note, excluded: true,
      reason: "Excluded by supply team (KB)",
    };
  }

  // Non-excluded publishers: classify the note for a display pill only. Do NOT
  // let keyword-derived exclude/restrict flip eligibility for these rich notes.
  const cls = window.classifySupplyNote(rec.note);
  if (!cls) return null;
  const kind = (cls.kind === "exclude" || cls.kind === "avoid") ? "caution" : cls.kind;
  return {
    ...cls, kind, note: rec.note, excluded: false,
    reason: cls.label, inScope: cls.kind === "restrict",
  };
};

// === LLM job-title ↔ supply-note scope check ===
// The keyword scope test (broad name contains "driver") is coarse: a warehouse
// role can map to a broad like "Driver/Sales Workers" and wrongly pass. So for
// publishers whose note RESTRICTS them to a role type, ask the model whether the
// actual job title matches the restriction. Mismatches get deferred.
// Returns { [publisher]: { outOfScope: bool, reason: string } }.
window.checkRestrictionLLM = async function (items, jobCtx) {
  if (!items || !items.length || !window.claude || !window.claude.complete) return {};
  const list = items.map((it, i) => `${i + 1}. ${it.publisher} — restriction: "${it.note}"`).join("\n");
  const prompt = `A supply team restricts certain job-ad publishers to specific kinds of roles. Decide, for the SPECIFIC job below, whether each publisher's restriction means it should NOT be used (out of scope).

Job title / query: "${(jobCtx.title || "").replace(/"/g, '\\"')}"
Mapped occupation: "${jobCtx.broad}" in "${jobCtx.major}"

Publishers and their restriction notes:
${list}

Think about what the job actually is. Example: a publisher restricted to "delivery driver roles" is OUT OF SCOPE for a warehouse, picker, or stocker job even if the occupation category mentions drivers.

Respond with ONLY JSON, no markdown:
{"results":[{"publisher":"<name>","outOfScope":true|false,"reason":"<short reason>"}]}`;
  try {
    const txt = await window.claude.complete(prompt);
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) return {};
    const data = JSON.parse(m[0]);
    const out = {};
    for (const r of (data.results || [])) {
      if (r && r.publisher) out[r.publisher] = { outOfScope: !!r.outOfScope, reason: r.reason || "" };
    }
    return out;
  } catch (e) {
    console.warn("[checkRestrictionLLM] failed", e);
    return {};
  }
};

// === Sorting publishers ===
// If the chosen broad has fewer than `minOut` ranked publishers, widen to
// all broads in the same major group. Each returned row is annotated with
// `_src` = "broad" | "major" | "detail" so the UI can label fallback picks.
// `opts.detail` → when the mapped role is a detail occupation, source the
// finer-grain rows from the Full table instead of rolling up to broad.
// supply_team_notes that exclude/avoid/out-of-scope-restrict a publisher are
// filtered out here (they surface under "other publishers" with the reason).
window.topPublishers = function (major, broad, mode, limit, minOut, opts) {
  if (!window.RECS || !window.RECS[major]) return [];
  const want = limit || 10;
  const floor = minOut || want;
  const key = mode === "specialised" ? "sr" : "or";
  const o = opts || {};
  const ruleCtx = { major, broad, detail: o.detail || null };

  // Excluded by a supply-team-note policy for THIS category?
  const isExcluded = (pub) => {
    const rule = window.supplyNoteRule(pub, ruleCtx);
    return rule && rule.excluded;
  };
  const withRule = (row) => {
    const rule = window.supplyNoteRule(row.p, ruleCtx);
    return rule ? { ...row, _rule: rule } : row;
  };

  function take(rows, src) {
    const r = rows.slice();
    r.sort((a, b) => {
      const ra = a[key] == null ? 999 : a[key];
      const rb = b[key] == null ? 999 : b[key];
      if (ra !== rb) return ra - rb;
      return (b.ps || 0) - (a.ps || 0);
    });
    return r.filter(x => x[key] != null).map(x => ({ ...x, _src: src }));
  }

  // Detail-grain source when a detail occupation was mapped and we have rows.
  const detailRows = o.detail ? window.detailRows(major, broad, o.detail) : null;
  const primaryRows = detailRows || (window.RECS[major][broad] || []);
  const primarySrc  = detailRows ? "detail" : "broad";
  const ranked = take(primaryRows, primarySrc);

  // Dedup by publisher_family, keep best (first) row, but COLLECT all bid types
  const seen = new Set();
  const out = [];
  for (const r of ranked) {
    if (seen.has(r.p)) continue;
    seen.add(r.p);
    if (isExcluded(r.p)) continue;   // supply-note policy override
    const variants = [...new Set(primaryRows.filter(x => x.p === r.p).map(x => x.b).filter(Boolean))];
    out.push(withRule({ ...r, _bidTypes: variants, _broad: broad }));
    if (out.length >= want) return out;
  }

  // Fallback: widen to other broads in the same major group
  if (out.length < floor) {
    const sibRows = [];
    for (const bo of Object.keys(window.RECS[major])) {
      if (bo === broad) continue;
      for (const row of window.RECS[major][bo]) {
        sibRows.push({ ...row, _fromBroad: bo });
      }
    }
    const sibRanked = take(sibRows, "major");
    for (const r of sibRanked) {
      if (seen.has(r.p)) continue;
      seen.add(r.p);
      if (isExcluded(r.p)) continue;
      const variants = [...new Set(sibRows.filter(x => x.p === r.p).map(x => x.b).filter(Boolean))];
      out.push(withRule({ ...r, _bidTypes: variants, _src: "major", _broad: r._fromBroad || broad }));
      if (out.length >= floor) break;   // fallback only tops thin categories up to `floor`
    }
  }
  return out;
};

// === Confidence color ===
window.confidenceTone = function (c) {
  if (c === "high")   return "good";
  if (c === "medium") return "ok";
  if (c === "low")    return "warn";
  return "neutral";
};

// === Feedback persistence (mock RAG layer) ===
// Stored in localStorage; surfaced in the Knowledge Base view.
window.KB_KEY = "supplyrepo_kb_v1";
window.loadKB = function () {
  try { return JSON.parse(localStorage.getItem(window.KB_KEY)) || []; }
  catch { return []; }
};
window.saveKB = function (kb) {
  localStorage.setItem(window.KB_KEY, JSON.stringify(kb));
};

// === Supply-team notes → Knowledge Base entries ===
// The supply team's policy notes ARE knowledge. Surface each as a KB entry so it
// shows in the vector space, the "Ask the KB" search, and RAG retrieval. Entries
// have stable ids (sn_<publisher>) so they upsert idempotently across reloads.
window.supplyNoteKBSeeds = function () {
  if (!window.SUPPLY_NOTES) return [];
  const out = [];
  for (const [pub, rec] of Object.entries(window.SUPPLY_NOTES)) {
    const cls = window.classifySupplyNote(rec.note);
    if (!cls) continue;
    const action = (cls.kind === "exclude" || cls.kind === "avoid") ? "reject"
                 : (cls.kind === "restrict" || cls.kind === "caution") ? "modify"
                 : "accept";
    const major = rec.major;
    let broad = "";
    if (window.RECS && window.RECS[major]) broad = Object.keys(window.RECS[major])[0] || "";
    const tail = cls.kind === "restrict" ? " — auto-recommended only for matching roles; excluded elsewhere."
               : (cls.kind === "exclude" || cls.kind === "avoid") ? " — auto-excluded from recommendations."
               : "";
    out.push({
      id: "sn_" + pub.replace(/\s+/g, "_"),
      ts: "2026-06-02T17:32:34Z",
      source: "supply_team",
      author: "supply-team@joveo.com", authorName: "Supply team",
      company: "Supply policy", brandTier: null, acs: null,
      major, broad, location: { country: "USA" },
      publisher: pub, action,
      reasons: [cls.short],
      comment: rec.note + tail,
      replacement: "", cpaAdjust: "",
      confidence: cls.kind === "exclude" || cls.kind === "avoid" ? 5 : 3,
      policy: true,
    });
  }
  return out;
};

// Upsert the supply-note entries into the KB by stable id (safe for returning users).
window.ensureSupplyNoteSeeds = function () {
  const seeds = window.supplyNoteKBSeeds();
  if (!seeds.length) return;
  const kb = window.loadKB();
  const byId = new Map(kb.map(e => [e.id, e]));
  for (const s of seeds) byId.set(s.id, { ...byId.get(s.id), ...s });
  window.saveKB([...byId.values()]);
};

// === Publisher profiles ARE knowledge too ===
// Each parsed publisher profile becomes a lean KB entry (id pp_<publisher>,
// source "publisher_profile"). The rich, structured profile is NOT duplicated
// into the entry — the UI looks it up via window.publisherProfile(publisher).
window.profileKBSeeds = function () {
  if (!window.PUBLISHER_PROFILES) return [];
  const out = [];
  for (const [pub, pf] of Object.entries(window.PUBLISHER_PROFILES)) {
    const sev = window.profileSeverity(pf);
    // Build a concise, faithful summary from the profile's own text.
    const bits = [];
    if (pf.value_prop) bits.push(pf.value_prop);
    if (pf.countries && !/not mentioned/i.test(pf.countries)) bits.push("Coverage: " + pf.countries.replace(/\s+/g, " ").trim());
    if (pf.restrictions && !/not mentioned/i.test(pf.restrictions)) bits.push("Restrictions: " + pf.restrictions.replace(/\s+/g, " ").trim());
    const comment = bits.join("  ·  ").slice(0, 900);
    const reasons = [
      pf.status ? pf.status : null,
      pf.pricing && /cpa/i.test(pf.pricing) ? "CPA" : pf.pricing && /cpc/i.test(pf.pricing) ? "CPC" : null,
      sev === "hard" ? "Has hard restriction" : sev === "soft" ? "Has soft caution" : null,
    ].filter(Boolean);
    out.push({
      id: "pp_" + pub.replace(/\s+/g, "_"),
      ts: pf.updated ? new Date(pf.updated + "T12:00:00Z").toISOString() : "2026-06-05T12:00:00Z",
      source: "publisher_profile",
      author: "supply-repo@joveo.com", authorName: "Publisher profile",
      company: "Publisher KB", brandTier: null, acs: null,
      major: "", broad: "", location: { country: "USA" },
      publisher: pub, action: sev === "hard" ? "modify" : "accept",
      reasons, comment,
      replacement: "", cpaAdjust: "",
      confidence: 4, profile: true,
    });
  }
  return out;
};

// Upsert profile entries by stable id (idempotent for returning users).
window.ensureProfileSeeds = function () {
  const seeds = window.profileKBSeeds();
  if (!seeds.length) return;
  const kb = window.loadKB();
  const byId = new Map(kb.map(e => [e.id, e]));
  for (const s of seeds) byId.set(s.id, { ...byId.get(s.id), ...s });
  window.saveKB([...byId.values()]);
};
// === Remote KB writer ===
// Apps Script Web App endpoint — accepts POST {company, brandTier, …} and appends
// a row to the learnings sheet. Sent as text/plain to skip CORS preflight.
window.KB_REMOTE_URL = "https://script.google.com/a/macros/joveo.com/s/AKfycbzd-5l_pKd90Ky4cutqw3GLZ6d9K2dgWABrwAwcGGTE5wbDiTod7D22kM0i6RB-Z16ztQ/exec";

window.pushKBToRemote = async function (entry) {
  if (!window.KB_REMOTE_URL) return { ok: false, reason: "no url" };
  try {
    const res = await fetch(window.KB_REMOTE_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(entry),
      // Note: Apps Script web apps respond with text/plain — no preflight needed
    });
    if (!res.ok) return { ok: false, reason: `http ${res.status}` };
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      return { ok: !!j.ok, raw: j };
    } catch {
      return { ok: true, raw: text };
    }
  } catch (e) {
    return { ok: false, reason: String(e.message || e) };
  }
};

window.appendKB = function (entry) {
  const kb = window.loadKB();
  const full = { ...entry, ts: new Date().toISOString(), id: "kb_" + Date.now() };
  kb.unshift(full);
  window.saveKB(kb);
  // Fire-and-forget push to remote sheet. The local cache stays authoritative
  // for the UI; the sheet is the persistent log.
  if (window.KB_REMOTE_URL) {
    window.pushKBToRemote(full).then(r => {
      if (r.ok) {
        // Mark the entry as synced
        const all = window.loadKB();
        const idx = all.findIndex(x => x.id === full.id);
        if (idx >= 0) { all[idx].synced = true; window.saveKB(all); }
        window.dispatchEvent(new CustomEvent("kb-sync", { detail: { id: full.id, ok: true } }));
      } else {
        console.warn("[KB] remote sync failed:", r.reason);
        window.dispatchEvent(new CustomEvent("kb-sync", { detail: { id: full.id, ok: false, reason: r.reason } }));
      }
    });
  }
  return kb;
};

// === Trust intervals on CPA ===
// Reliability + applies_12mo_used drive a CI width. Heuristic, not statistical.
window.cpaTrustWidth = function (row) {
  const a = row.a12 != null ? row.a12 : 0;
  const r = row.rs != null ? row.rs / 100 : 0.5;
  let w;
  if (a < 50)        w = 0.35;
  else if (a < 200)  w = 0.25;
  else if (a < 500)  w = 0.18;
  else if (a < 1500) w = 0.12;
  else               w = 0.08;
  w = w * (1.4 - 0.6 * r);
  return Math.max(0.05, Math.min(0.5, w));
};
window.trustTone = function (w) {
  if (w == null) return "na";
  if (w < 0.15) return "tight";
  if (w < 0.25) return "mid";
  return "wide";
};

// === All publishers in category (with exclusion reasons) ===
window.allInCategory = function (major, broad, topShown, opts) {
  if (!window.RECS || !window.RECS[major]) return [];
  const o = opts || {};
  const detailRows = o.detail ? window.detailRows(major, broad, o.detail) : null;
  const broadRows = detailRows || window.RECS[major][broad] || [];
  const ruleCtx = { major, broad, detail: o.detail || null };
  const seen = new Set((topShown || []).map(r => r.p));
  const others = [];
  const seenLocal = new Set();
  for (const r of broadRows) {
    if (seen.has(r.p) || seenLocal.has(r.p)) continue;
    seenLocal.add(r.p);
    let reason, policy = null;
    const rule = window.supplyNoteRule(r.p, ruleCtx);
    if (rule && rule.excluded) {
      // Supply-team policy is the controlling reason — show it prominently.
      reason = rule.reason;
      policy = rule;
    }
    else if (r.or == null && r.sr == null)        reason = "unranked";
    else if (r.cf === "low")                  reason = "low confidence";
    else if ((r.or || 999) > 10 && (r.sr || 999) > 10) reason = "rank #" + Math.min(r.or || 999, r.sr || 999);
    else if (r.fb && r.fb !== "broad" && r.fb !== "detail") reason = "fallback: " + r.fb;
    else                                      reason = "lower-tier";
    others.push({ ...r, _reason: reason, _rule: rule || policy, _policyExcluded: !!policy });
  }
  // Policy exclusions float to the top so CSEs see them first.
  others.sort((a, b) => {
    if (a._policyExcluded !== b._policyExcluded) return a._policyExcluded ? -1 : 1;
    return (a.or || a.sr || 999) - (b.or || b.sr || 999);
  });
  return others;
};

// === Conflict detection — group learnings by publisher, count splits ===
window.detectConflicts = function (learnings) {
  const m = {};
  for (const l of learnings || []) {
    if (!m[l.publisher]) m[l.publisher] = { rejects: 0, modifies: 0, accepts: 0, rWeight: 0, aWeight: 0 };
    const c = (l.confidence || 1);
    if (l.action === "reject")      { m[l.publisher].rejects++;  m[l.publisher].rWeight += c; }
    else if (l.action === "modify") { m[l.publisher].modifies++; m[l.publisher].rWeight += c * 0.5; }
    else if (l.action === "accept") { m[l.publisher].accepts++;  m[l.publisher].aWeight += c; }
  }
  for (const p of Object.keys(m)) {
    const x = m[p];
    x.conflict = x.rWeight >= 2 && x.aWeight >= 2;
  }
  return m;
};

// === Glossary terms ===
window.GLOSSARY = {
  "ACS": "Apply Conversion Score. A 1–5 measure of apply-flow friction. Lower = smoother. Drives the CPA projection: higher ACS → fewer applies per click → higher effective CPA.",
  "broad occupation": "The SOC 'broad occupation' grain. Publishers are ranked here (e.g. Registered Nurses). Roles roll up from 'detail' (e.g. Pediatric RN) to broad to major.",
  "major group": "The top SOC level — 23 in the dataset. e.g. Healthcare Practitioners & Technical Occupations. Used as a fallback when a broad has thin data.",
  "fallback level": "How specific the CPA estimate is. detail → broad → major → family. Lower in the chain = wider trust interval.",
  "confidence": "high/medium/low — how trustworthy this row is. High = ≥200 applies, reliability ≥60 AND category-specific. Low = thin or borrowed.",
  "EasyApply": "When ON, the publisher uses Joveo's frictionless apply. Multiplies apply-flow friction by 0.3 in the ACS calculation.",
  "specialised rank": "Best-fit for the role's specific behaviour (concentration + scale). Relaxed eligibility — surfaces niche publishers strict ranking misses.",
  "overall rank": "General fit using publisher_score under strict eligibility (≥30 applies, ≥2 months, reliability ≥50).",
  "cat avg": "Category-average CPA across all eligible publishers in this broad occupation.",
  "Brand tier": "1–5. How recognizable the brand is to a job seeker — 5 iconic, 1 unknown. Dampens ACS friction by up to 60%.",
  "feedback_score": "Cumulative human signal: +confidence on accept, −confidence on reject/modify. Updated daily from the learnings sheet.",
};

// === RAG retrieval ===
// Given the current recommendation context, score every KB entry by relevance.
// Score weights (tuned by hand — calibrate against accept/reject signal later):
//   exact publisher  + 8
//   same broad       + 5
//   same major       + 2
//   same brand tier  + 1
//   same location    + 2  (city > state > country)
//   confidence boost + (confidence - 1) * 0.5
// Returns entries with score ≥ 3, newest first as tiebreak.
window.retrieveLearnings = function (ctx) {
  const kb = window.loadKB();
  if (!kb.length || !ctx) return [];
  const out = [];
  const ctxLoc = ctx.location || {};
  for (const e of kb) {
    let s = 0;
    if (ctx.publisher && e.publisher === ctx.publisher) s += 8;
    if (ctx.broad && e.broad === ctx.broad) s += 5;
    else if (ctx.major && e.major === ctx.major) s += 2;
    if (ctx.brandTier != null && e.brandTier === ctx.brandTier) s += 1;
    const eLoc = e.location || {};
    if (ctxLoc.city && eLoc.city && ctxLoc.city.toLowerCase() === eLoc.city.toLowerCase()) s += 2;
    else if (ctxLoc.state && eLoc.state && ctxLoc.state.toLowerCase() === eLoc.state.toLowerCase()) s += 1.5;
    else if (ctxLoc.country && eLoc.country && ctxLoc.country.toLowerCase() === eLoc.country.toLowerCase()) s += 0.5;
    if (ctxLoc.remote && eLoc.remote) s += 1.5;
    if (ctxLoc.anywhere && eLoc.anywhere) s += 1.5;
    s += ((e.confidence || 1) - 1) * 0.5;
    if (s >= 3) out.push({ ...e, _score: s });
  }
  out.sort((a, b) => b._score - a._score || (a.ts < b.ts ? 1 : -1));
  return out;
};

// For a specific publisher, get the most relevant learnings (rejections + mods)
window.retrieveLearningsForPublisher = function (publisher, ctx) {
  return window.retrieveLearnings({ ...ctx, publisher });
};

console.log("[data] loaded");
