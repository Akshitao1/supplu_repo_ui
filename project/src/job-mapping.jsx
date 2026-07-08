// Job-mapping disambiguation: routes a free-text title or category pick into a
// specific (major_group, broad_occupation).
//
// Only category + location are used downstream, so that's all we ask:
// - Title mode: Industry (AI-filtered, helps the title→SOC match) + Location
// - Category mode: Location only (the occupation is already chosen)

const { useState: jmUseState, useMemo: jmUseMemo, useEffect: jmUseEffect } = React;

// ===== Industry catalog =====
const JOB_FAMILIES = [
  { v: "tech",      label: "Technology & Engineering",         hint: "Software, data, IT, hardware" },
  { v: "health",    label: "Healthcare",                        hint: "Clinical, nursing, allied health" },
  { v: "trades",    label: "Skilled trades & construction",     hint: "Electricians, drivers, mechanics" },
  { v: "ops",       label: "Operations & logistics",            hint: "Warehouse, supply chain, drivers" },
  { v: "office",    label: "Office, admin & finance",           hint: "Accounting, admin, HR, legal" },
  { v: "sales",     label: "Sales, marketing & customer",       hint: "Sales reps, support, marketing" },
  { v: "service",   label: "Food, hospitality & personal care", hint: "Restaurants, retail, beauty" },
  { v: "education", label: "Education & social services",       hint: "Teaching, counseling, community" },
  { v: "creative",  label: "Arts, design & media",              hint: "Design, content, entertainment" },
  { v: "leadership",label: "Executive & management",            hint: "VPs, directors, C-suite" },
];
window.JOB_FAMILIES = JOB_FAMILIES;

// Map family code → SOC major_group substrings
const FAMILY_TO_MAJOR_HINTS = {
  tech:      ["Computer", "Mathematical", "Engineering", "Architecture"],
  health:    ["Healthcare", "Practitioners", "Support"],
  trades:    ["Construction", "Installation", "Maintenance", "Repair", "Production", "Transportation"],
  ops:       ["Transportation", "Material Moving", "Production", "Office and Administrative"],
  office:    ["Office", "Administrative", "Business", "Financial", "Legal"],
  sales:     ["Sales"],
  service:   ["Food Preparation", "Serving", "Personal Care", "Building"],
  education: ["Education", "Training", "Library", "Community", "Social Service"],
  creative:  ["Arts", "Design", "Entertainment", "Sports", "Media"],
  leadership:["Management"],
};

function jmTokenize(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
}

function familyScoreForMajor(major, family) {
  if (!family) return 0;
  const hints = FAMILY_TO_MAJOR_HINTS[family] || [];
  const m = (major || "").toLowerCase();
  return hints.reduce((s, h) => s + (m.includes(h.toLowerCase()) ? 1 : 0), 0);
}

// ===== AI-powered industry pre-filter =====
// Asks Claude: "Given a job title, which of these 10 industries is it likely
// to belong to?" — returns relevant family codes. Falls back to all if API fails.
window.suggestRelevantFamilies = async function (jobTitle) {
  if (!jobTitle || !window.claude || !window.claude.complete) return null;
  const families = JOB_FAMILIES.map(f => `- ${f.v}: ${f.label} (${f.hint})`).join("\n");
  const prompt = `You are categorizing a job title into a job family. Pick the 1–4 most relevant families from this list.

Job title: "${jobTitle.replace(/"/g, '\\"')}"

Job families:
${families}

Respond with ONLY a JSON object: {"relevant": ["code1", "code2", ...], "note": "1-sentence rationale"}
Use the 'v' codes from the list. Order from most to least relevant.`;
  try {
    const txt = await window.claude.complete(prompt);
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const data = JSON.parse(m[0]);
    if (!Array.isArray(data.relevant)) return null;
    const valid = new Set(JOB_FAMILIES.map(f => f.v));
    return { relevant: data.relevant.filter(c => valid.has(c)), note: data.note || "" };
  } catch { return null; }
};

// ===== Data-driven industry prematch =====
// Always-on (no LLM needed): score the free-text title against the real supply
// taxonomy, roll the top SOC-major matches up to an industry family, and return
// the best guess + a rationale + a ranked fallback order. Used to pre-select the
// industry so the user just confirms (or overrides).
window.suggestIndustryFromTitle = function (query, recs) {
  const data = recs || window.RECS;
  if (!query || !query.trim() || !data) return null;
  const cands = (window.scoreCandidates(data, query, {}) || []).slice(0, 25);
  if (!cands.length) return null;

  const famScore = {};
  for (const c of cands) {
    const w = c.qScore || c.score || 1;
    for (const f of JOB_FAMILIES) {
      const s = familyScoreForMajor(c.major, f.v) * w;
      if (s > 0) famScore[f.v] = (famScore[f.v] || 0) + s;
    }
  }
  const ranked = Object.entries(famScore).sort((a, b) => b[1] - a[1]).map(([v]) => v);
  if (!ranked.length) return null;

  const family = ranked[0];
  const fam = JOB_FAMILIES.find(f => f.v === family);
  const topMajor = (cands.find(c => familyScoreForMajor(c.major, family) > 0) || cands[0]).major;
  return {
    family,
    label: fam ? fam.label : family,
    ranked,
    topMajor,
    rationale: `Matched “${query.trim()}” to ${fam ? fam.label : family} — closest supply area: ${topMajor}.`,
  };
};

// ===== Candidate scoring =====
window.scoreCandidates = function (recs, query, answers) {
  if (!recs) return [];
  const qTok = jmTokenize(query);
  const out = [];
  for (const mg of Object.keys(recs)) {
    for (const bo of Object.keys(recs[mg])) {
      const mTok = jmTokenize(mg);
      const bTok = jmTokenize(bo);
      let s = 0;
      let qScore = 0;   // contribution from the free-text query only
      for (const q of qTok) {
        if (q.length < 3) continue;
        for (const b of bTok) {
          if (b === q) qScore += 4;
          else if (b.startsWith(q) || q.startsWith(b)) qScore += 2.5;
          else if (b.includes(q) || q.includes(b)) qScore += 1.2;
        }
        for (const m of mTok) if (m === q) qScore += 1.5;
      }
      s += qScore;
      if (answers && answers.family) {
        s += familyScoreForMajor(mg, answers.family) * 2.5;
      }
      if (answers && answers.seniority) {
        const wantMgmt = answers.seniority === "exec" || answers.seniority === "manager";
        const isMgmt = /Management/i.test(mg);
        if (wantMgmt && isMgmt) s += 3;
        if (!wantMgmt && isMgmt) s -= 1.5;
      }
      // Location's "remote-friendliness" leans toward office majors
      if (answers && answers.location && (answers.location.remote || answers.location.anywhere)) {
        const remoteMajors = ["Computer", "Mathematical", "Business", "Financial", "Office", "Legal"];
        if (remoteMajors.some(h => mg.includes(h))) s += 1.5;
      }
      if (answers && answers.skill) {
        if (answers.skill === "credential" && /Healthcare|Legal|Engineering/i.test(mg)) s += 1;
        if (answers.skill === "trained" && /Construction|Installation|Production/i.test(mg)) s += 1;
      }
      if (s > 0) out.push({ major: mg, broad: bo, score: s, qScore });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out;
};

// ===== The flow =====
function JobMappingFlow({ recs, initialQuery, initialCategory, onComplete, onBack }) {
  const [step, setStep] = jmUseState(0);
  const [query, setQuery] = jmUseState(initialQuery || "");
  const [answers, setAnswers] = jmUseState({
    family: null,
    seniority: null,
    location: { city: "", state: "", country: "", remote: false, anywhere: false },
    skill: null,
  });
  const [aiFamilies, setAiFamilies] = jmUseState(null);
  const [aiNote, setAiNote] = jmUseState("");
  const [aiLoading, setAiLoading] = jmUseState(false);
  const [suggestion, setSuggestion] = jmUseState(null);  // data-driven industry prematch
  const [showAllFamilies, setShowAllFamilies] = jmUseState(false);
  const [warn, setWarn] = jmUseState(null);   // low/no-data mapping warning
  const [broadSearch, setBroadSearch] = jmUseState("");

  // Confidence gate: a token-overlap score below this means we have little or no
  // real data to anchor the mapping → warn before proceeding.
  const MIN_CONFIDENT_SCORE = 3;

  // Seed family from category pick (works for any kind — major/broad/detail)
  jmUseEffect(() => {
    const seedMajor = initialCategory ? initialCategory.major : null;
    if (seedMajor && !answers.family) {
      let best = null, bestScore = 0;
      for (const f of JOB_FAMILIES) {
        const sc = familyScoreForMajor(seedMajor, f.v);
        if (sc > bestScore) { best = f.v; bestScore = sc; }
      }
      if (best) setAnswers(a => ({ ...a, family: best }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Data-driven industry prematch on mount (title mode): compute the best-guess
  // industry from the title and pre-select it so the user just confirms.
  jmUseEffect(() => {
    if (!query.trim() || initialCategory) return;
    const sug = window.suggestIndustryFromTitle(query, recs);
    if (sug) {
      setSuggestion(sug);
      setAnswers(a => (a.family ? a : { ...a, family: sug.family }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // AI-filter industries on mount when we have a job title (not a category pick)
  jmUseEffect(() => {
    if (!query.trim() || initialCategory) return;
    setAiLoading(true);
    window.suggestRelevantFamilies(query).then(r => {
      if (r && r.relevant.length > 0) {
        setAiFamilies(r.relevant);
        setAiNote(r.note || "");
      } else {
        setAiFamilies([]);
        setShowAllFamilies(true);
      }
    }).finally(() => setAiLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only category + location flow downstream into recommendations, so that's all
  // we ask. Industry helps disambiguate a free-text title → SOC occupation, so it
  // appears in title mode only; when a category was picked directly we skip
  // straight to location.
  const familyQ = {
    id: "family",
    num: "Industry",
    prompt: "Which industry does this role belong to?",
    hint: aiLoading
      ? "Analyzing the title…"
      : suggestion
      ? `${suggestion.rationale} Confirm below, or pick another industry.`
      : aiNote
      ? aiNote
      : "Pick the one that best describes the role.",
  };
  const locationQ = {
    id: "location",
    num: "Location",
    prompt: "What is the location of the job?",
    hint: "City, state, or country — any combination. Or pick Remote / Work from anywhere.",
    kind: "location",
  };
  const broadQ = {
    id: "broad",
    num: "Category",
    prompt: "Which supply category best matches this role?",
    hint: "We mapped your title to these categories — pick the closest. Search to browse all.",
    kind: "broad",
  };
  // Ask the broad category whenever it isn't already pinned (title mode, or a
  // major was picked at entry but not a specific broad/detail).
  const needBroad = !initialCategory || initialCategory.kind === "major";
  const questions = initialCategory
    ? (initialCategory.kind === "major" ? [broadQ, locationQ] : [locationQ])
    : [familyQ, broadQ, locationQ];

  const q = questions[step];

  // === Compute broad-category options for the broad step ===
  const familyMajors = (fam) => {
    const hints = (FAMILY_TO_MAJOR_HINTS[fam] || []).map(h => h.toLowerCase());
    return window.allMajors().filter(mg => hints.some(h => mg.toLowerCase().includes(h)));
  };
  const broadOptions = jmUseMemo(() => {
    let scored = (window.scoreCandidates(recs, query, answers) || []);
    if (initialCategory && initialCategory.kind === "major") {
      scored = scored.filter(c => c.major === initialCategory.major);
    }
    const seen = new Set(); const out = [];
    for (const c of scored) {
      const k = c.major + "|||" + c.broad;
      if (seen.has(k)) continue; seen.add(k);
      out.push(c);
      if (out.length >= 8) break;
    }
    if (out.length === 0) {
      const majors = (initialCategory && initialCategory.kind === "major")
        ? [initialCategory.major]
        : (answers.family ? familyMajors(answers.family) : window.allMajors());
      for (const mg of (majors.length ? majors : window.allMajors())) {
        for (const bo of window.allBroads(mg)) { out.push({ major: mg, broad: bo, score: 0 }); if (out.length >= 12) break; }
        if (out.length >= 12) break;
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, answers.family, initialCategory]);

  const allBroadsFiltered = jmUseMemo(() => {
    const s = broadSearch.trim().toLowerCase();
    if (!s) return [];
    return window.allBroadsFlat()
      .filter(({ major, broad }) => (broad + " " + major).toLowerCase().includes(s))
      .slice(0, 30);
  }, [broadSearch]);

  // === Compute options for the family question ===
  const familyOptions = jmUseMemo(() => {
    let list;
    if (showAllFamilies || !aiFamilies || aiFamilies.length === 0) {
      list = JOB_FAMILIES.slice();
    } else {
      const order = new Map(aiFamilies.map((v, i) => [v, i]));
      list = JOB_FAMILIES.filter(f => order.has(f.v))
        .sort((a, b) => order.get(a.v) - order.get(b.v));
    }
    // Always float the prematched industry to the top.
    if (suggestion) {
      const sug = JOB_FAMILIES.find(f => f.v === suggestion.family);
      if (sug) list = [sug, ...list.filter(f => f.v !== suggestion.family)];
    }
    return list;
  }, [aiFamilies, showAllFamilies, suggestion]);

  // === Step finished — use the explicitly chosen broad category ===
  const handleFinish = () => {
    // If the user already picked a broad/detail category at entry, use it directly.
    if (initialCategory && (initialCategory.kind === "broad" || initialCategory.kind === "detail")) {
      const resolved = window.resolveTaxEntry(initialCategory);
      if (resolved) {
        onComplete({ major: resolved.major, broad: resolved.broad, query, answers, score: 999, pinnedFrom: initialCategory.kind, detail: initialCategory.kind === "detail" ? initialCategory.detail : null });
        return;
      }
    }
    // User explicitly picked a broad category in the broad step → trust it.
    if (answers.broad && answers.broad.major && answers.broad.broad) {
      onComplete({ major: answers.broad.major, broad: answers.broad.broad, query, answers, score: 999, pinnedFrom: "broad-pick" });
      return;
    }
    // Fallback: auto-pick the top scored candidate (warn if the title didn't match).
    const candidates = window.scoreCandidates(recs, query, answers);
    const best = candidates[0] || null;
    const maxQ = candidates.reduce((mx, c) => Math.max(mx, c.qScore || 0), 0);
    if (!best || maxQ < MIN_CONFIDENT_SCORE) {
      setWarn({ best });
      return;
    }
    onComplete({ ...best, query, answers });
  };

  // Proceed past the warning with our best guess (or a sensible default).
  const proceedAnyway = () => {
    const best = warn && warn.best;
    setWarn(null);
    if (best) { onComplete({ ...best, query, answers, lowConfidence: true }); return; }
    onComplete({ major: "Office and Administrative Support Occupations", broad: "First-Line Supervisors of Office and Administrative Support Workers", query, answers, score: 0, lowConfidence: true });
  };

  const setAns = (v) => setAnswers(a => ({ ...a, [q.id]: v }));
  // "None of the above" → no usable category; downstream shows top US publishers.
  const pickNone = () => onComplete({ noMatch: true, query, answers, major: null, broad: null });
  const isLocation = q.kind === "location";
  const locationValid = (a) => {
    const l = a.location || {};
    return l.remote || l.anywhere || l.city.trim() || l.state.trim() || l.country.trim();
  };
  const canNext = isLocation ? locationValid(answers) : !!answers[q.id];

  return (
    <div className="q-card fade-in">
      <div className="q-progress">
        {questions.map((_, i) => (
          <div key={i} className={`dot ${i < step ? "done" : i === step ? "cur" : ""}`} />
        ))}
      </div>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div>
          <div className="q-num">Question {step + 1} of {questions.length} · {q.num}</div>
          <h2 className="q-text">{q.prompt}</h2>
          <p className="q-hint">{q.hint}</p>
        </div>
      </div>

      {/* ---- Industry (Q1) ---- */}
      {q.id === "family" && (
        <>
          {aiLoading ? (
            <div className="q-options">
              {[1,2,3].map(i => <div key={i} className="q-option skel" style={{ height: 50 }} />)}
            </div>
          ) : (
            <>
              <div className="q-options">
                {familyOptions.map(opt => {
                  const on = answers.family === opt.v;
                  const isSuggested = suggestion && opt.v === suggestion.family;
                  return (
                    <button key={opt.v} className={`q-option ${on ? "on" : ""} ${isSuggested ? "ai-suggested" : ""}`}
                      onClick={() => {
                        setAns(opt.v);
                        setTimeout(() => setStep(step + 1), 140);
                      }}>
                      <div>
                        <div>{opt.label}{isSuggested ? <span className="broad-best">✨ AI match</span> : null}</div>
                        <div className="tiny muted" style={{ marginTop: 2 }}>{opt.hint}</div>
                      </div>
                      <div className="check">{on && <UI.Icon.Check />}</div>
                    </button>
                  );
                })}
              </div>
              {aiFamilies && aiFamilies.length > 0 && !showAllFamilies && familyOptions.length < JOB_FAMILIES.length && (
                <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => setShowAllFamilies(true)}>
                  <UI.Icon.Plus /> Show all {JOB_FAMILIES.length} industries
                </button>
              )}
            </>
          )}
          <button className="q-option none-opt" onClick={pickNone}>
            <div>
              <div>None of the above</div>
              <div className="tiny muted" style={{ marginTop: 2 }}>We don't have category data — show me the top publishers in the US</div>
            </div>
          </button>
        </>
      )}

      {/* ---- Broad category pick ---- */}
      {q.id === "broad" && (
        <>
          <div className="broad-search">
            <span className="broad-search-icon"><UI.Icon.Search /></span>
            <input value={broadSearch} onChange={e => setBroadSearch(e.target.value)}
              placeholder="Search all categories…" />
            {broadSearch && <button className="broad-search-clear" onClick={() => setBroadSearch("")}>✕</button>}
          </div>
          <div className="q-options broad-options">
            {(broadSearch ? allBroadsFiltered : broadOptions).map((opt, i) => {
              const on = answers.broad && answers.broad.broad === opt.broad && answers.broad.major === opt.major;
              const suggested = !broadSearch && opt.score > 0;
              return (
                <button key={opt.major + "|||" + opt.broad + i} className={`q-option ${on ? "on" : ""}`}
                  onClick={() => setAnswers(a => ({ ...a, broad: { major: opt.major, broad: opt.broad } }))}>
                  <div style={{ minWidth: 0 }}>
                    <div>{opt.broad}{i === 0 && suggested ? <span className="broad-best">best match</span> : null}</div>
                    <div className="tiny muted" style={{ marginTop: 2 }}>{opt.major}</div>
                  </div>
                  <div className="check">{on && <UI.Icon.Check />}</div>
                </button>
              );
            })}
            {broadSearch && allBroadsFiltered.length === 0 && (
              <div className="tiny muted" style={{ padding: "8px 2px" }}>No categories match “{broadSearch}”.</div>
            )}
          </div>
          <button className="q-option none-opt" style={{ marginTop: 8 }} onClick={pickNone}>
            <div>
              <div>None of the above</div>
              <div className="tiny muted" style={{ marginTop: 2 }}>None of these categories fit — show me the top publishers in the US</div>
            </div>
          </button>
        </>
      )}

      {/* ---- Seniority / Skill (multi-choice) ---- */}
      {(q.id === "seniority" || q.id === "skill") && (
        <div className="q-options">
          {q.options.map(opt => {
            const on = answers[q.id] === opt.value;
            return (
              <button key={opt.value} className={`q-option ${on ? "on" : ""}`}
                onClick={() => {
                  setAns(opt.value);
                  setTimeout(() => {
                    if (step < questions.length - 1) setStep(step + 1);
                    else handleFinish();
                  }, 140);
                }}>
                <div>
                  <div>{opt.label}</div>
                  {opt.hint && <div className="tiny muted" style={{ marginTop: 2 }}>{opt.hint}</div>}
                </div>
                <div className="check">{on && <UI.Icon.Check />}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* ---- Location (Q3) ---- */}
      {isLocation && (
        <LocationInput
          value={answers.location}
          onChange={(loc) => setAnswers(a => ({ ...a, location: loc }))}
        />
      )}

      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn ghost" onClick={() => {
          if (step === 0) onBack();
          else setStep(step - 1);
        }}>
          <UI.Icon.Back /> Back
        </button>
        <div className="spacer" />
        <button className="btn primary" disabled={!canNext} onClick={() => {
          if (step < questions.length - 1) setStep(step + 1);
          else handleFinish();
        }}>
          {step < questions.length - 1 ? "Next" : "See publishers"} <UI.Icon.Arrow />
        </button>
      </div>

      {warn && (
        <div className="modal-scrim" onClick={() => setWarn(null)}>
          <div className="warn-modal" onClick={e => e.stopPropagation()}>
            <div className="warn-modal-icon">⚠</div>
            <h3 className="warn-modal-title">Limited data for this role</h3>
            <p className="warn-modal-body">
              Joveo has <b>little to no performance data</b> to confidently map
              {query ? <> “<b>{query}</b>”</> : " this role"} to a supply category.
              {warn.best
                ? <> Our closest guess is <b>{warn.best.broad}</b>, but the match is weak.</>
                : <> We couldn't find a category that fits.</>}
            </p>
            <p className="warn-modal-body">
              You can still go ahead and map the category yourself, but
              <b> we can't guarantee the accuracy</b> of the recommendations.
            </p>
            <div className="warn-modal-actions">
              <button className="btn ghost" onClick={() => { setWarn(null); onBack(); }}>
                Map the category myself
              </button>
              <button className="btn primary" onClick={proceedAnyway}>
                {warn.best ? "Use the closest guess anyway" : "Proceed anyway"} <UI.Icon.Arrow />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// === Location input ===
function LocationInput({ value, onChange }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  const isLocked = value.remote || value.anywhere;

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="grid grid-3" style={{ gap: 12 }}>
        <div className="field">
          <label className="field-label">City</label>
          <input className="input" placeholder="e.g. Chicago" value={value.city}
            disabled={isLocked} onChange={e => set("city", e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label">State</label>
          <input className="input" placeholder="e.g. IL" value={value.state}
            disabled={isLocked} onChange={e => set("state", e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label">Country</label>
          <input className="input" placeholder="e.g. USA" value={value.country}
            disabled={isLocked} onChange={e => set("country", e.target.value)} />
        </div>
      </div>

      <div className="row" style={{ gap: 8 }}>
        <div className="muted tiny" style={{ marginRight: 4 }}>or</div>
        <button className={`chip ${value.remote ? "on" : ""}`}
          onClick={() => onChange({ city: "", state: "", country: "", remote: !value.remote, anywhere: false })}>
          🏠 Remote
        </button>
        <button className={`chip ${value.anywhere ? "on" : ""}`}
          onClick={() => onChange({ city: "", state: "", country: "", remote: false, anywhere: !value.anywhere })}>
          🌐 Work from anywhere
        </button>
      </div>

      <div className="callout" style={{ marginTop: 4, fontSize: 12.5 }}>
        <div className="callout-icon"><UI.Icon.Info /></div>
        <div>
          We'll use the most-specific field with sufficient publisher data:
          <b> city → state → country</b>. Today's supply repo is country-level (US), so location is captured as context for the learning loop and future region-aware recommendations.
        </div>
      </div>
    </div>
  );
}

window.JobMappingFlow = JobMappingFlow;
