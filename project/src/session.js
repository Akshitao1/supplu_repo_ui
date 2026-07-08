// Session persistence + last-refresh metadata + KB semantic search

// === Flow state — persist mid-flow so refreshes don't lose work ===
window.SESSION_KEY = "supplyrepo_flow_v1";
window.saveSession = function (state) {
  try {
    if (!state) localStorage.removeItem(window.SESSION_KEY);
    else localStorage.setItem(window.SESSION_KEY, JSON.stringify({ ...state, savedAt: Date.now() }));
  } catch {}
};
window.loadSession = function () {
  try { return JSON.parse(localStorage.getItem(window.SESSION_KEY)); } catch { return null; }
};

// === Supply repo refresh metadata ===
// In production, this would be set by the daily refresh pipeline.
// For the demo we synthesize a "last_refreshed" from the bundled JSON.
window.LAST_REFRESH = {
  // ISO timestamp — bumps every time the recommendations.json is rebuilt
  ts: "2026-06-02T17:32:34Z",
  source: "Supply_Repo_US_structured.xlsx · Recommendations + Full table + ACS Stratified + Client References",
  rows: 6614,
  pulled_from: "Joveo BI export · 12mo (Apr 2025 – Apr 2026), US",
};
window.fmtRefreshAgo = function (iso) {
  if (!iso) return "never";
  const ms = Date.now() - new Date(iso).getTime();
  const h = Math.round(ms / 36e5);
  if (h < 1) return "moments ago";
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return `${Math.round(d / 7)}w ago`;
};

// === KB semantic search via Claude ===
// Given a freeform question, assemble context from the whole dashboard —
// publisher profiles, the recommendations data per job category, AND captured
// learnings — then ask Claude to answer. This is the KB chat's brain.
window.askKB = async function (question, history) {
  if (!question || !window.claude || !window.claude.complete) {
    return { answer: "I can't reach the model right now. Try again in a moment.", matches: [], sources: [] };
  }
  const profiles = window.PUBLISHER_PROFILES || {};
  const summary = window.PUBLISHER_SUMMARY || {};
  const kb = window.loadKB().filter(e => e.source !== "publisher_profile");
  const qlow = question.toLowerCase();
  const sources = [];

  // 1) Publishers explicitly named in the question → full profile + aggregate stats
  const namedPubs = Object.keys(profiles).filter(p => qlow.includes(p.toLowerCase()));
  for (const p of Object.keys(summary)) {
    if (!namedPubs.includes(p) && p.length > 3 && qlow.includes(p.toLowerCase())) namedPubs.push(p);
  }
  const profileCtx = namedPubs.map(p => {
    const pf = profiles[p] || {};
    const sm = summary[p];
    sources.push({ kind: "profile", label: p });
    return {
      publisher: p, status: pf.status || (sm && sm.status), vertical: pf.vertical, pricing: pf.pricing,
      go_live: pf.go_live || (sm && sm.go_live), integration: pf.integration || (sm && sm.integration),
      coverage: pf.countries, categories: pf.categories_text || (pf.categories || []).join("; "),
      restrictions: pf.restrictions, best_categories: pf.best_categories,
      risk_flags: pf.risk_flags, value_prop: pf.value_prop,
      stats: sm ? {
        overall_us_rank: sm.rank, categories_served: sm.n_categories, times_ranked_1: sm.n_ranked1,
        avg_publisher_score: sm.avg_score, easyapply: sm.ea,
        net_spend_12mo: sm.net_spend && sm.net_spend["12"], blended_cpa_12mo: sm.cpa && sm.cpa["12"],
        blended_cpc_12mo: sm.cpc && sm.cpc["12"], margin_pct_12mo: sm.margin && sm.margin["12"],
        applies_12mo: sm.applies && sm.applies["12"],
      } : null,
    };
  });

  // 1b) "Top / best / biggest publishers overall" → include the ranked roster
  let topRoster = null;
  if (/\b(top|best|biggest|largest|leading|ranked|highest)\b/.test(qlow) && Object.keys(summary).length) {
    topRoster = Object.keys(summary)
      .filter(k => summary[k].rank != null && !summary[k].excluded)
      .sort((a, b) => summary[a].rank - summary[b].rank).slice(0, 15)
      .map(k => ({ publisher: k, rank: summary[k].rank,
        net_spend_12mo: summary[k].net_spend && summary[k].net_spend["12"],
        cpa_12mo: summary[k].cpa && summary[k].cpa["12"], categories: summary[k].n_categories, status: summary[k].status }));
    sources.push({ kind: "roster", label: "Top publishers (US)" });
  }

  // 2) Job category mentioned → include the SAME ranked publisher list the
  //    recommendations page shows (topPublishers: eligibility-filtered, ranked,
  //    bid-type-deduped), so the chat and the flow agree.
  let categoryCtx = null;
  const catMatches = window.matchJobTitle ? window.matchJobTitle(question) : [];
  if (catMatches.length && catMatches[0].score >= 3) {
    const { major, broad } = catMatches[0];
    let ranked = [];
    try { ranked = window.topPublishers(major, broad, "overall", 9999, 8, {}) || []; } catch (e) { ranked = []; }
    if (ranked.length) {
      sources.push({ kind: "category", label: broad });
      const benchmark = ranked.map(r => r.ccpa).find(v => v != null) || null;
      const pubs = ranked.slice(0, 25).map((r, i) => ({
        rank: i + 1, publisher: r.p, bid_type: r.b,
        cpa: r.cpa != null ? Math.round(r.cpa * 100) / 100 : null,
        cpc: r.cpc != null ? Math.round(r.cpc * 100) / 100 : null,
        net_spend_12mo: r.n12, easyapply: r.ea, clients_3mo: r.ncl,
        quality: r.qd, volume: r.vd,
        supply_note: (r.stn || "").slice(0, 160),
      }));
      categoryCtx = { major, broad, category_benchmark_cpa: benchmark, publisher_count: ranked.length, publishers: pubs };
    }
  }

  // 3) Relevant captured learnings (lean)
  const compact = kb.map(e => ({
    id: e.id, publisher: e.publisher, action: e.action, company: e.company,
    role: e.broad, confidence: e.confidence, comment: (e.comment || "").slice(0, 300),
    replacement: e.replacement || "", source: e.source || "cse",
  })).slice(0, 50);

  // If no profile named but question seems publisher-ish, give Claude the roster
  const roster = namedPubs.length ? null : Object.keys(profiles).sort();

  const histStr = (history && history.length)
    ? "Conversation so far:\n" + history.slice(-6).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`).join("\n") + "\n\n"
    : "";

  const prompt = `You are the Supply Repository assistant for Joveo's CSE team. Answer questions about job-ad PUBLISHERS and JOB CATEGORIES using ONLY the context below. Be concise, specific, and cite real numbers/restrictions. If the answer isn't in the context, say what you'd need.

IMPORTANT: When the question asks which publishers / CPA / best options for a JOB CATEGORY and the "Ranked publishers for the matched job category" section below is populated, ANSWER DIRECTLY by listing those publishers in rank order with their CPA (and net spend where useful) — this is the same ranked list the recommendations page would show. Do NOT say you lack data or tell the user to use another flow; the data is right here. All data is United States.

${histStr}== Publisher profiles named in the question ==
${profileCtx.length ? JSON.stringify(profileCtx, null, 1) : "(none named)"}

== Ranked publishers for the matched job category (rank order; cpa = expected net CPA, USD) ==
${categoryCtx ? JSON.stringify(categoryCtx, null, 1) : "(no category matched)"}

== Top publishers overall (US rank) ==
${topRoster ? JSON.stringify(topRoster, null, 1) : "(not requested)"}

== Captured learnings (CSE + supply-team notes) ==
${JSON.stringify(compact, null, 1)}

${roster ? "== All publishers we have profiles for ==\n" + roster.join(", ") + "\n" : ""}
User question: "${question.replace(/"/g, '\\"')}"

Respond with ONLY this JSON (no markdown fences around the JSON itself):
{
  "answer": "<the answer, formatted as MARKDOWN. FORMATTING RULES: (1) When listing 2+ publishers/items, ALWAYS use a real markdown list — each item on its OWN line starting with '- ' (bullets) or '1. ', '2. ' (numbered). NEVER cram a list inline like '1) X 2) Y' in one sentence. (2) Put a newline (\\n) between every list item and between paragraphs. (3) Use **bold** for publisher names and key figures. (4) Lead with a one-line summary sentence, then the list. Keep it tight — no fluff.>",
  "matchIds": ["<learning entry id>", ...],
  "followups": ["<2-3 short, specific follow-up questions the user is LIKELY to ask next, in continuation of this answer. Each must be answerable from this dashboard's data (publishers, categories, CPA/spend/coverage/restrictions/learnings). Phrase them as the user would type them, max ~9 words each.>"]
}

Example of a well-formatted answer value:
"The top publishers by US rank are:\\n\\n1. **Indeed** — $2.58M net spend, $17.97 CPA, 407 categories\\n2. **ZipRecruiter** — $510K net spend, $13.80 CPA\\n3. **Talroo** — $466K net spend, $15.86 CPA"`;

  try {
    const txt = await window.claude.complete(prompt);
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) return { answer: txt.trim() || "(No answer.)", matches: [], sources };
    const data = JSON.parse(m[0]);
    const lookup = {};
    for (const e of kb) lookup[e.id] = e;
    const matches = (data.matchIds || []).map(id => lookup[id]).filter(Boolean);
    const followups = Array.isArray(data.followups) ? data.followups.filter(Boolean).slice(0, 3) : [];
    return { answer: data.answer || "", matches, sources, followups };
  } catch (e) {
    console.warn("[askKB] failed", e);
    return { answer: "Search failed: " + String(e.message || e), matches: [], sources, followups: [] };
  }
};
