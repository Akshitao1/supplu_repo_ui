/**
 * Snowflake → app JSON transforms.
 *
 * The front-end (data.js) consumes six globals with very specific shapes that
 * were originally produced from the supply workbook. These pure functions
 * reproduce those exact shapes from the DS_SB.STAGING.* tables so nothing in the
 * front-end has to change.
 *
 *   RECS[major][broad]                 = [row, ...]        (recommendations)
 *   DETAIL["major|||broad|||detail"]   = [row, ...]        (full table)
 *   ACS_STRAT["publisher|||broad"]     = { band: {a,cpa,cpc,nc} }
 *   CLIENT_REFS["publisher|||broad"]   = [{cn,acs,ab,fm,lm,P,note}]
 *   PUBLISHER_SUMMARY[publisher]       = { rank, ... , net_spend:{3,6,12,24}, ... }
 *   SUPPLY_NOTES[publisher]            = { note, major, excluded }
 */

// --- helpers ---------------------------------------------------------------

// Coerce to a number or null. External (_EXT) tables store some numerics as
// VARCHAR, so we normalize defensively everywhere.
function num(x) {
  if (x == null || x === "") return null;
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}
function str(x) {
  return x == null ? null : String(x);
}
const yes = (x) => String(x || "").trim().toLowerCase() === "yes";

// Locked ACS multiplier from the app (data.js): mult(acs) = 1 + (acs-2.13)*0.10.
// Used to back out the frictionless ACS-1 baseline `cpa1` from the realized
// `cpa` (which is measured at the publisher's avg client ACS `aca`).
const ACS_ANCHOR = 2.13;
function acsMult(acs) {
  return 1 + (acs - ACS_ANCHOR) * 0.1;
}
function deriveCpa1(cpa, aca) {
  if (cpa == null || aca == null) return null;
  const denom = acsMult(aca);
  if (!denom) return null;
  return +(cpa * (acsMult(1) / denom)).toFixed(2);
}

// --- country normalization (mainly for the messy _EXT tables) --------------

const COUNTRY_ALIASES = {
  "united states": "United States",
  us: "United States",
  usa: "United States",
  "u.s.": "United States",
  "u.s.a.": "United States",
  america: "United States",
  "united states of america": "United States",
  "united kingdom": "United Kingdom",
  uk: "United Kingdom",
  "u.k.": "United Kingdom",
  england: "United Kingdom",
  scotland: "United Kingdom",
  wales: "United Kingdom",
  "northern ireland": "United Kingdom",
  "great britain": "United Kingdom",
  "united kingdom of great britain and northern ireland": "United Kingdom",
  holland: "Netherlands",
  netherland: "Netherlands",
  netherlands: "Netherlands",
  uae: "United Arab Emirates",
  "united arab emirates": "United Arab Emirates",
  "kingdom of saudi arabia": "Saudi Arabia",
  "saudi arabia": "Saudi Arabia",
  ksa: "Saudi Arabia",
  "türkiye": "Turkey",
  turkiye: "Turkey",
  turkey: "Turkey",
  czechia: "Czech Republic",
  "czech republic": "Czech Republic",
  "south korea": "South Korea",
  korea: "South Korea",
  "republic of ireland": "Ireland",
  ireland: "Ireland",
};

function normalizeCountry(raw) {
  if (raw == null) return null;
  const key = String(raw).trim().toLowerCase();
  if (!key) return null;
  if (COUNTRY_ALIASES[key]) return COUNTRY_ALIASES[key];
  // Title-case a plausible country: letters/spaces/hyphens only, <= 4 words.
  if (/^[a-z .'-]+$/.test(key) && key.split(/\s+/).length <= 4) {
    return key.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return null; // junk (typos, university names, fragments) → dropped
}

// --- row builder (shared by RECS + DETAIL) ---------------------------------
// Maps a recommendations/full Snowflake row to the app's short-key row.
function buildRow(r, clientNames) {
  const cpa = num(r.EXPECTED_NET_CPA);
  const aca = num(r.AVG_CLIENT_ACS);
  const n12 = num(r.NET_SPEND_12MO);
  const row = {
    p: str(r.PUBLISHER_FAMILY),
    b: str(r.PUBLISHER_BID_TYPE),
    ea: yes(r.EASYAPPLY_AVAILABLE),
    qd: str(r.QUALITY_DATA),
    vd: str(r.VOLUME_DATA),
    cd: str(r.CPA_DATA),
    cpc: num(r.EXPECTED_NET_CPC),
    cpa,
    cpa1: deriveCpa1(cpa, aca),
    aca,
    cf: str(r.CONFIDENCE),
    da: num(r.DAILY_AVG_APPLIES),
    a12: num(r.APPLIES_12MO),
    ns: n12,
    n12,
    rs: num(r.RELIABILITY_SCORE),
    ps: num(r.PUBLISHER_SCORE),
    or: num(r.OVERALL_RANK_IN_CATEGORY),
    sr: null, // specialised rank removed upstream; kept null for shape parity
    fb: null, // native per-broad row; runtime tags major/detail fallback via _src
    tgo: str(r.TIME_TO_GO_LIVE),
    tin: str(r.TYPE_OF_INTEGRATION),
    act: str(r.HOW_TO_ACTIVATE),
    ncl: num(r.N_CLIENTS_IN_USE_3MO),
    exp: str(r.EXPANSION_STRATEGY),
    mar: str(r.MARGIN_STRATEGY),
    com: str(r.COMMUNICATION_MODE),
    stn: str(r.SUPPLY_TEAM_NOTES),
  };
  const ccpa = num(r.CATEGORY_EXPECTED_NET_CPA);
  if (ccpa != null) row.ccpa = ccpa;
  if (clientNames && clientNames.length) row.cl = clientNames.join(" | ");
  return row;
}

// --- CLIENT_REFS -----------------------------------------------------------
const PERIODS = ["3", "6", "12", "24"];
function periodArray(r, p) {
  // Order matches CLIENT_REF_FIELDS: [ns, gs, mg, ap, ck, cpc, cpa]
  return [
    num(r[`NET_SPEND_${p}MO`]),
    num(r[`GROSS_SPEND_${p}MO`]),
    num(r[`MARGIN_${p}MO`]),
    num(r[`APPLIES_${p}MO`]),
    num(r[`CLICKS_${p}MO`]),
    num(r[`CPC_${p}MO`]),
    num(r[`CPA_${p}MO`]),
  ];
}
function buildClientRefs(rows) {
  const out = {};
  for (const r of rows) {
    const pub = str(r.PUBLISHER_FAMILY);
    const broad = str(r.BROAD_OCCUPATION);
    if (!pub || !broad) continue;
    const key = pub + "|||" + broad;
    const P = {};
    for (const p of PERIODS) P[p] = periodArray(r, p);
    (out[key] || (out[key] = [])).push({
      cn: str(r.CLIENT_NAME),
      acs: num(r.CLIENT_ACS),
      ab: num(r.CLIENT_ACS_BAND),
      fm: str(r.FIRST_ACTIVE_MONTH),
      lm: str(r.LAST_ACTIVE_MONTH),
      P,
      note: str(r.SUPPLY_TEAM_NOTES),
    });
  }
  return out;
}
// Names of clients active (any 3mo applies or net spend) — feeds row.cl.
function activeClientNames(refs) {
  return (refs || [])
    .filter((r) => (r.P["3"][3] || 0) > 0 || (r.P["3"][0] || 0) > 0)
    .map((r) => r.cn)
    .filter(Boolean);
}

// --- RECS / DETAIL ---------------------------------------------------------
function buildRecs(rows, clientRefs) {
  const out = {};
  for (const r of rows) {
    const major = str(r.MAJOR_GROUP);
    const broad = str(r.BROAD_OCCUPATION);
    const pub = str(r.PUBLISHER_FAMILY);
    if (!major || !broad) continue;
    const names = activeClientNames(clientRefs[pub + "|||" + broad]);
    ((out[major] || (out[major] = {}))[broad] || (out[major][broad] = [])).push(
      buildRow(r, names)
    );
  }
  return out;
}
function buildDetail(rows, clientRefs) {
  const out = {};
  for (const r of rows) {
    const major = str(r.MAJOR_GROUP);
    const broad = str(r.BROAD_OCCUPATION);
    const detail = str(r.DETAIL_OCCUPATION);
    const pub = str(r.PUBLISHER_FAMILY);
    if (!major || !broad || !detail) continue;
    const names = activeClientNames(clientRefs[pub + "|||" + broad]);
    const key = major + "|||" + broad + "|||" + detail;
    (out[key] || (out[key] = [])).push(buildRow(r, names));
  }
  return out;
}

// --- ACS_STRAT -------------------------------------------------------------
function buildAcsStrat(rows) {
  const out = {};
  for (const r of rows) {
    const pub = str(r.PUBLISHER_FAMILY);
    const broad = str(r.BROAD_OCCUPATION);
    const band = num(r.ACS_BAND);
    if (!pub || !broad || band == null) continue;
    const key = pub + "|||" + broad;
    (out[key] || (out[key] = {}))[String(band)] = {
      a: num(r.APPLIES_12MO),
      cpa: num(r.CPA_12MO),
      cpc: num(r.CPC_12MO),
      nc: num(r.N_CLIENTS),
    };
  }
  return out;
}

// --- PUBLISHER_SUMMARY -----------------------------------------------------
function periodObj(r, prefix) {
  const o = {};
  for (const p of PERIODS) o[p] = num(r[`${prefix}_${p}MO`]);
  return o;
}
function buildPublisherSummary(rows) {
  const out = {};
  for (const r of rows) {
    const pub = str(r.PUBLISHER_FAMILY);
    if (!pub) continue;
    out[pub] = {
      rank: num(r.OVERALL_RANK_IN_COUNTRY),
      status: str(r.KB_RELATIONSHIP_STATUS) || "",
      excluded: !!r.KB_EXCLUDED,
      ea: yes(r.EASYAPPLY_AVAILABLE),
      n_categories: num(r.N_CATEGORIES),
      n_ranked1: num(r.N_CATEGORIES_RANKED_1),
      avg_score: num(r.AVG_PUBLISHER_SCORE),
      integration: str(r.TYPE_OF_INTEGRATION) || "",
      go_live: str(r.TIME_TO_GO_LIVE) || "",
      net_spend: periodObj(r, "NET_SPEND"),
      gross_spend: periodObj(r, "GROSS_SPEND"),
      margin: periodObj(r, "MARGIN"),
      applies: periodObj(r, "APPLIES"),
      clicks: periodObj(r, "CLICKS"),
      cpc: periodObj(r, "CPC"),
      cpa: periodObj(r, "CPA"),
      supply_notes: str(r.SUPPLY_TEAM_NOTES) || "",
    };
  }
  return out;
}

// --- SUPPLY_NOTES ----------------------------------------------------------
// Publisher-level policy layer. We drive hard exclusions off KB_EXCLUDED and
// carry the publisher's rich supply note + dominant major for KB seeding.
// The front-end's supplyNoteRule respects the explicit `excluded` flag.
function buildSupplyNotes(rankingRows, recsRows) {
  // Dominant major per publisher (by row count) from the recs rows.
  const majorCount = {};
  for (const r of recsRows) {
    const pub = str(r.PUBLISHER_FAMILY);
    const major = str(r.MAJOR_GROUP);
    if (!pub || !major) continue;
    (majorCount[pub] || (majorCount[pub] = {}))[major] =
      (majorCount[pub]?.[major] || 0) + 1;
  }
  const dominantMajor = (pub) => {
    const m = majorCount[pub];
    if (!m) return "";
    return Object.entries(m).sort((a, b) => b[1] - a[1])[0][0];
  };

  const out = {};
  for (const r of rankingRows) {
    const pub = str(r.PUBLISHER_FAMILY);
    if (!pub) continue;
    const excluded = !!r.KB_EXCLUDED;
    const note = str(r.SUPPLY_TEAM_NOTES);
    // Only record publishers that carry signal (a note or an exclusion).
    if (!excluded && !note) continue;
    out[pub] = {
      note: note || (excluded ? "Out of network — excluded by supply team." : ""),
      major: dominantMajor(pub),
      excluded,
      status: str(r.KB_RELATIONSHIP_STATUS) || "",
    };
  }
  return out;
}

// --- top-level assembly ----------------------------------------------------
/**
 * @param {{recs:object[], full:object[], acs:object[], refs:object[], ranking:object[]}} sf
 * @returns {{RECS,DETAIL,ACS_STRAT,CLIENT_REFS,PUBLISHER_SUMMARY,SUPPLY_NOTES}}
 */
function buildAll(sf) {
  const CLIENT_REFS = buildClientRefs(sf.refs || []);
  return {
    RECS: buildRecs(sf.recs || [], CLIENT_REFS),
    DETAIL: buildDetail(sf.full || [], CLIENT_REFS),
    ACS_STRAT: buildAcsStrat(sf.acs || []),
    CLIENT_REFS,
    PUBLISHER_SUMMARY: buildPublisherSummary(sf.ranking || []),
    SUPPLY_NOTES: buildSupplyNotes(sf.ranking || [], sf.recs || []),
  };
}

module.exports = {
  buildAll,
  buildRecs,
  buildDetail,
  buildAcsStrat,
  buildClientRefs,
  buildPublisherSummary,
  buildSupplyNotes,
  normalizeCountry,
  acsMult,
  deriveCpa1,
  num,
};
