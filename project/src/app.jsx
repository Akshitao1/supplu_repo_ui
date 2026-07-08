// Main App — shell + navigation + Step 1 (Client setup with live ACS)

const { useState: appUseState, useEffect: appUseEffect, useMemo: appUseMemo } = React;

// ===== STEP 2: Client setup =====
function ClientSetup({ initial, mapping, onComplete, onSkip, onBack }) {
  const [company, setCompany] = appUseState(initial.company || "");
  const [tierLookup, setTierLookup] = appUseState(null);
  const [autoScore, setAutoScore] = appUseState(null);   // { tier, lines, signals, note, confidence }
  const [scoring, setScoring] = appUseState(false);
  const [scoreError, setScoreError] = appUseState(null);

  const [login, setLogin] = appUseState(initial.login ?? true);
  const [pages, setPages] = appUseState(initial.pages ?? 3);
  const [docs, setDocs] = appUseState(initial.docs ?? 1);
  const [time, setTime] = appUseState(initial.timeMin ?? 4);
  const [ea, setEa] = appUseState(initial.ea ?? false);

  // Direct ACS override — power users can skip the friction inputs
  const [useDirectAcs, setUseDirectAcs] = appUseState(initial.directAcs != null);
  const [directAcs, setDirectAcs] = appUseState(initial.directAcs ?? 2.5);

  // Lookup tagged-brand list on every keystroke (cheap, sync)
  appUseEffect(() => {
    setTierLookup(window.lookupBrandTier(company));
    setAutoScore(null);
    setScoreError(null);
  }, [company]);

  // If no list match and the company name is "settled", auto-score with Claude (debounced)
  appUseEffect(() => {
    if (tierLookup) return;             // got a deterministic match
    if (!company || company.trim().length < 3) return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      setScoring(true); setScoreError(null);
      try {
        const r = await window.autoTierFromName(company.trim());
        if (cancelled) return;
        if (r) setAutoScore(r);
        else setScoreError("Auto-score unavailable — falling back to Tier 2 default.");
      } catch (e) {
        if (!cancelled) setScoreError("Auto-score failed — falling back to Tier 2 default.");
      } finally {
        if (!cancelled) setScoring(false);
      }
    }, 800);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [company, tierLookup]);

  const tier = tierLookup ? tierLookup.tier : (autoScore ? autoScore.tier : 2);
  const tierKnown = !!tierLookup;
  const tierAuto = !tierLookup && !!autoScore;

  const computedAcs = window.computeACS({ login, pages, docs, timeMin: time, ea, brandTier: tier });
  const acs = useDirectAcs ? Math.max(1, Math.min(5, +directAcs || 1)) : computedAcs;
  const band = window.acsBand(acs);
  const ringColor = band.tone === "good" ? "var(--good)" : band.tone === "ok" ? "var(--primary)" : band.tone === "warn" ? "var(--warn)" : "var(--bad)";

  const canContinue = company.trim().length > 0;

  return (
    <div className="col" style={{ gap: 20 }}>
      <UI.Stepper steps={["Job mapping", "Client setup", "Recommendations", "Capture learning"]} current={1} />

      <div className="mapped-role">
        <div className="mapped-role-num">01</div>
        <div className="mapped-role-divider"></div>
        <div className="mapped-role-body">
          <div className="mapped-role-kicker">From job mapping</div>
          <div className="mapped-role-title">
            {mapping ? mapping.broad : "—"}
            {mapping && mapping.detail && (
              <span className="mapped-role-detail" title="Detail occupation — rolls up to broad for ranking">
                · {mapping.detail}
              </span>
            )}
          </div>
          <div className="mapped-role-sub">
            {mapping ? mapping.major : ""}
            {mapping && mapping.answers && mapping.answers.location && (() => {
              const loc = mapping.answers.location;
              const label = loc.remote ? "Remote" : loc.anywhere ? "Work from anywhere" :
                [loc.city, loc.state, loc.country].filter(Boolean).join(", ");
              if (!label) return null;
              return <span style={{ marginLeft: 10, color: "var(--ink-3)" }}>· 📍 {label}</span>;
            })()}
          </div>
        </div>
        <button className="btn ghost sm" onClick={onBack}>
          <UI.Icon.Back /> Re-map
        </button>
      </div>

      {/* Prominent skip affordance — first-class option, not buried */}
      <div className="skip-banner">
        <div className="skip-banner-body">
          <div className="skip-banner-kicker">Don't need a specific client?</div>
          <div className="skip-banner-text">
            Skip the company name and ACS — see <em>category-level recommendations</em> for this role and location only.
          </div>
        </div>
        <button className="btn" onClick={onSkip}>
          Skip & see recommendations <UI.Icon.Arrow />
        </button>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "1.4fr 1fr", gap: 20, alignItems: "start" }}>
        {/* LEFT — inputs */}
        <div className="col" style={{ gap: 20 }}>
          <div className="card">
            <div className="card-head">
              <div>
                <h2><span className="num">02</span> Who's the <em>client</em>?</h2>
                <div className="desc">We auto-look-up the brand tier from your hard-coded list. Override if you know better.</div>
              </div>
            </div>

            <div className="grid grid-2">
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label className="field-label">Company name</label>
                <input className="input" placeholder="e.g. Memorial Sloan Kettering"
                  value={company} onChange={e => setCompany(e.target.value)} />
                <div className="field-hint">
                  We auto-derive the brand tier from a tagged-brand list compiled across all CSE accounts. Untagged clients default to Tier 2.
                </div>
              </div>

              {company.trim().length > 0 && (
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label className="field-label">
                    <span>Brand tier <span className="muted tiny">· auto-determined</span></span>
                    {scoring && <span className="badge ok dot">Auto-scoring…</span>}
                  </label>

                  {scoring && !autoScore && !tierKnown ? (
                    <div className="callout">
                      <div className="callout-icon"><UI.Icon.Refresh /></div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>Scoring brand…</div>
                        <div className="tiny muted" style={{ marginTop: 4 }}>
                          Estimating LinkedIn followers + Google Trends index + category adjustments per the brand_tier_guide framework.
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={`callout ${tierKnown ? "good" : tierAuto ? "" : "warn"}`} style={{ padding: "12px 14px" }}>
                      <div className="callout-icon">{tier}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                          Tier {tier}
                          {tierKnown && (
                            <span className="muted tiny" style={{ marginLeft: 8, fontWeight: 400 }}>
                              · matched <b style={{ color: "var(--ink-1)" }}>{tierLookup.matched}</b> in tagged list
                            </span>
                          )}
                          {tierAuto && (
                            <span className="muted tiny" style={{ marginLeft: 8, fontWeight: 400 }}>
                              · auto-scored (<span style={{ color: "var(--ink-1)" }}>{autoScore.confidence || "medium"}</span> confidence)
                            </span>
                          )}
                          {!tierKnown && !tierAuto && (
                            <span className="muted tiny" style={{ marginLeft: 8, fontWeight: 400 }}>
                              · {scoreError || "default"}
                            </span>
                          )}
                        </div>
                        <div className="tiny" style={{ marginTop: 4, color: "var(--ink-2)" }}>
                          {window.TIER_EXPLANATION[tier]}
                        </div>
                        {tierAuto && (
                          <>
                            <div className="tiny" style={{ marginTop: 10, fontWeight: 600, color: "var(--ink-1)" }}>
                              How we got there
                            </div>
                            <ul className="tiny muted" style={{ margin: "4px 0 0 0", paddingLeft: 18, lineHeight: 1.55 }}>
                              {autoScore.lines.map((l, i) => <li key={i}>{l}</li>)}
                            </ul>
                            {autoScore.note && (
                              <div className="tiny" style={{ marginTop: 8, color: "var(--ink-2)", fontStyle: "italic" }}>
                                "{autoScore.note}"
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <h2><span className="num">03</span> Apply flow <em>friction</em></h2>
                <div className="desc">The four inputs that drive Apply Conversion Score. Updates live on the right.</div>
              </div>
              <UI.Toggle on={useDirectAcs} onChange={setUseDirectAcs} label="I already have an ACS score" />
            </div>

            {useDirectAcs ? (
              <div className="field">
                <label className="field-label">
                  <span className="row" style={{ gap: 6 }}><UI.Icon.Gauge /> ACS score</span>
                  <span className="muted tiny">1.0 – 5.0</span>
                </label>
                <UI.Slider value={+directAcs} min={1} max={5} step={0.05} onChange={setDirectAcs}
                  fmt={(v) => v.toFixed(2)} />
                <div className="field-hint">
                  Bypass the 4 friction inputs and feed ACS directly.
                  Use this when you already ran the ACS scorer on this client or you're modeling a hypothetical.
                </div>
              </div>
            ) : (
            <div className="grid grid-2" style={{ gap: 22 }}>
              <div className="field">
                <label className="field-label">
                  <span className="row" style={{ gap: 6 }}><UI.Icon.Lock /> Login required</span>
                  <UI.Toggle on={login} onChange={setLogin} />
                </label>
                <div className="field-hint">Does the candidate need an account to apply?</div>
              </div>

              <div className="field">
                <label className="field-label">
                  <span className="row" style={{ gap: 6 }}><UI.Icon.Sparkles /> EasyApply available</span>
                  <UI.Toggle on={ea} onChange={setEa} />
                </label>
                <div className="field-hint">If on, friction is multiplied by 0.3.</div>
              </div>

              <div className="field">
                <label className="field-label">
                  <span className="row" style={{ gap: 6 }}><UI.Icon.Pages /> Pages in apply flow</span>
                  <span className="muted tiny">capped at 6</span>
                </label>
                <UI.Slider value={pages} min={1} max={8} step={1} onChange={setPages}
                  fmt={(v) => `${v} page${v===1?"":"s"}`} />
              </div>

              <div className="field">
                <label className="field-label">
                  <span className="row" style={{ gap: 6 }}><UI.Icon.Doc /> Documents required</span>
                  <span className="muted tiny">capped at 4</span>
                </label>
                <UI.Slider value={docs} min={0} max={6} step={1} onChange={setDocs}
                  fmt={(v) => `${v} doc${v===1?"":"s"}`} />
              </div>

              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label className="field-label">
                  <span className="row" style={{ gap: 6 }}><UI.Icon.Clock /> Time to apply</span>
                  <span className="muted tiny">capped at 15 min</span>
                </label>
                <UI.Slider value={time} min={1} max={20} step={1} onChange={setTime}
                  fmt={(v) => `${v} min`} />
              </div>
            </div>
            )}
          </div>
        </div>

        {/* RIGHT — live ACS readout */}
        <div className="col" style={{ gap: 16, position: "sticky", top: 100 }}>
          <div className="acs-dial-card">
            <UI.ACSDial value={acs} tone={band.tone} />
            <div className="acs-info">
              <div className="label">Apply conversion score</div>
              <div className="head">
                <div className="name">{band.name}</div>
                <UI.Badge tone={band.tone}>{band.tone === "good" ? "Smooth" : band.tone === "ok" ? "Normal" : band.tone === "warn" ? "Friction" : "Critical"}</UI.Badge>
              </div>
              <div className="desc">{band.desc}</div>
              <div className="acs-bd">
                <div className="acs-bd-item"><b>Tier {tier}</b> brand</div>
                {useDirectAcs ? (
                  <div className="acs-bd-item">Source <b>manual override</b></div>
                ) : (
                  <>
                    <div className="acs-bd-item">Friction <b>{(((0.15*(login?1:0)) + (0.25*Math.min(pages,6)/6) + (0.25*Math.min(docs,4)/4) + (0.35*Math.min(time,15)/15)) * 100).toFixed(0)}%</b></div>
                    <div className="acs-bd-item">EA <b>{ea ? "on" : "off"}</b></div>
                  </>
                )}
              </div>
              <div className="tiny" style={{ marginTop: 12, color: "var(--ink-2)", lineHeight: 1.5 }}>
                A higher ACS means a tougher apply flow → fewer applies per click → publishers need to charge more to deliver one.
              </div>
            </div>
          </div>

          <button className="btn primary" style={{ width: "100%", justifyContent: "center", padding: "12px 16px" }}
            disabled={!canContinue}
            onClick={() => onComplete({ company, brandTier: tier, tierSource: tierKnown ? tierLookup.source : (tierAuto ? "auto-score" : "default"), tierBreakdown: tierAuto ? autoScore : null, login, pages, docs, timeMin: time, ea, acs, directAcs: useDirectAcs ? +directAcs : null })}>
            Continue to recommendations <UI.Icon.Arrow />
          </button>
        </div>
      </div>
    </div>
  );
}

// ===== SIGN-IN GATE =====
function SignInGate() {
  const [devEmail, setDevEmail] = appUseState("");
  const btnRef = React.useRef(null);
  const inputRef = React.useRef(null);
  const hasGoogle = !!window.GOOGLE_CLIENT_ID;

  appUseEffect(() => {
    // Only try to render Google button when client ID configured.
    if (!hasGoogle) {
      // Make sure email input takes focus reliably (not stolen by GSI overlay)
      setTimeout(() => { if (inputRef.current) inputRef.current.focus(); }, 50);
      return;
    }
    const tryRender = () => {
      if (window.google && window.google.accounts) {
        window.initGoogleSignIn();
        window.renderGoogleSignInButton(btnRef.current);
        return true;
      }
      return false;
    };
    if (tryRender()) return;
    const id = setInterval(() => { if (tryRender()) clearInterval(id); }, 400);
    setTimeout(() => clearInterval(id), 5000);
    return () => clearInterval(id);
  }, [hasGoogle]);

  const submitDev = (e) => {
    e.preventDefault();
    e.stopPropagation();
    window.AUTH.devSignIn(devEmail.trim());
  };

  const validEmail = devEmail.trim().toLowerCase().endsWith("@joveo.com");

  return (
    <div className="signin-gate paper-grain">
      <div className="signin-card">
        <div className="signin-mark"><img src="assets/joveo-logo.png" alt="Joveo" /></div>
        <h1>The <em>Supply</em> Repository</h1>
        <div className="sub">
          A CSE-facing tool for publisher recommendations, ACS-adjusted CPAs,
          and the tribal knowledge that makes both sharper over time.
        </div>

        <div className="signin-actions">
          {hasGoogle && <div ref={btnRef}></div>}

          <form className="signin-dev-row" onSubmit={submitDev} autoComplete="on">
            <div className="lbl">
              {hasGoogle ? "Or continue with email" : "Sign in with your Joveo email"} · joveo.com only
            </div>
            <div className="row">
              <input
                ref={inputRef}
                value={devEmail}
                onChange={e => setDevEmail(e.target.value)}
                onClick={(e) => e.currentTarget.focus()}
                placeholder="your.name@joveo.com"
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck="false"
                autoFocus
              />
              <button className="btn primary" type="submit" disabled={!validEmail}>
                Continue
              </button>
            </div>
            {devEmail.trim() && !validEmail && (
              <div className="footer-note" style={{ color: "var(--bad)", marginTop: 8 }}>
                Email must end in @joveo.com.
              </div>
            )}
          </form>
        </div>

        <div className="footer-note">
          {hasGoogle
            ? "Only Joveo Google accounts can sign in. We use your email to attribute KB entries and surface conflicts when CSEs disagree."
            : "OAuth not configured for this deploy — enter your Joveo email to continue. Your identity attributes KB entries you commit."}
        </div>
      </div>
    </div>
  );
}

// ===== STEP 1 WRAPPER: Job entry + mapping =====
function JobEntry({ recs, onComplete }) {
  const [mode, setMode] = appUseState("title"); // title | category
  const [title, setTitle] = appUseState("");
  const [categoryQ, setCategoryQ] = appUseState("");
  const [category, setCategory] = appUseState(null);   // picked taxonomy entry
  const [phase, setPhase] = appUseState("entry");      // entry | questions

  if (phase === "questions") {
    return (
      <div className="col" style={{ gap: 20 }}>
        <UI.Stepper steps={["Job mapping", "Client setup", "Recommendations", "Capture learning"]} current={0} />
        <JobMappingFlow
          recs={recs}
          initialQuery={mode === "title" ? title : (category ? category.label : "")}
          initialCategory={mode === "category" ? category : null}
          onBack={() => setPhase("entry")}
          onComplete={(result) => onComplete(result)}
        />
      </div>
    );
  }

  const canContinue = (mode === "title" && title.trim().length > 1) || (mode === "category" && category);

  return (
    <div className="col" style={{ gap: 20 }}>
      <UI.Stepper steps={["Job mapping", "Client setup", "Recommendations", "Capture learning"]} current={0} />

      <div className="card">
        <div className="card-head">
          <div>
            <h2><span className="num">01</span> Map the <em>role</em></h2>
            <div className="desc">
              Enter a job title <i>or</i> pick a category — we'll ask a few quick questions to map it to a SOC occupation.
            </div>
          </div>
        </div>

        <div className="seg" style={{ marginBottom: 18 }}>
          <button className={mode === "title" ? "on" : ""} onClick={() => setMode("title")}>By job title</button>
          <button className={mode === "category" ? "on" : ""} onClick={() => setMode("category")}>By job category</button>
        </div>

        {mode === "title" ? (
          <div className="field">
            <label className="field-label">Job title</label>
            <input className="input" placeholder="e.g. Senior Registered Nurse, CDL Driver, Software Engineer"
              value={title} onChange={e => setTitle(e.target.value)} autoFocus />
            <div className="field-hint">Free-text. We'll match against SOC occupations and ask follow-ups to disambiguate.</div>
          </div>
        ) : (
          <div className="field">
            <label className="field-label">Job category</label>
            <UI.Autocomplete
              value={categoryQ}
              onChange={(v) => { setCategoryQ(v); if (!v) setCategory(null); }}
              onPick={(it) => { setCategory(it); setCategoryQ(it.label); }}
              placeholder="Search any level — major group, broad occupation, or detail (e.g. Nurses, Truck Drivers, Software Engineers)"
              getSuggestions={searchTaxonomy}
              render={(it) => (
                <>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span>{it.label}</span>
                    <span className="ac-major">
                      {it.kind === "major" && <>Major group</>}
                      {it.kind === "broad" && <>Broad occupation · {it.major}</>}
                      {it.kind === "detail" && <>Detail · {it.broad}</>}
                    </span>
                  </span>
                  <UI.Badge tone={it.kind === "major" ? "ok" : it.kind === "broad" ? "neutral" : "warn"}>
                    {it.kind}
                  </UI.Badge>
                </>
              )}
            />
            <div className="field-hint">
              {category ? (
                <>Selected <b>{category.label}</b> ({category.kind}){category.kind === "detail" && <> · rolls up to broad <b>{category.broad}</b></>}.</>
              ) : (
                <>Search across <b>23 major groups</b>, <b>629 broad occupations</b>, and <b>3,322 detail occupations</b>.</>
              )}
            </div>
          </div>
        )}

        <div className="row" style={{ marginTop: 18 }}>
          <div className="spacer" />
          <button className="btn primary" disabled={!canContinue} onClick={() => setPhase("questions")}>
            {mode === "category" ? "Continue · set location" : "Continue · map the role"} <UI.Icon.Arrow />
          </button>
        </div>
      </div>
    </div>
  );
}

// === Taxonomy search ===
function searchTaxonomy(q) {
  if (!q || !window.TAXONOMY) return [];
  const qq = q.toLowerCase().trim();
  if (!qq) return [];
  const tokens = qq.split(/\s+/).filter(t => t.length > 1);
  const scored = [];
  for (const t of window.TAXONOMY) {
    const lbl = t.label.toLowerCase();
    let s = 0;
    if (lbl === qq) s += 100;
    if (lbl.startsWith(qq)) s += 30;
    if (lbl.includes(qq)) s += 10;
    for (const tok of tokens) {
      if (lbl.includes(tok)) s += 3;
      if (lbl.split(/\s+/).some(w => w.startsWith(tok))) s += 1;
    }
    // light kind weighting: broad before detail before major when scores tie
    if (s > 0) {
      const kindBonus = t.kind === "broad" ? 0.5 : t.kind === "detail" ? 0.2 : 0.1;
      scored.push({ ...t, _s: s + kindBonus });
    }
  }
  scored.sort((a, b) => b._s - a._s);
  return scored.slice(0, 12);
}

// ===== APP SHELL =====
function App() {
  const [user, setUser] = appUseState(window.AUTH.user);
  const [recs, setRecs] = appUseState(null);
  const [view, setView] = appUseState("flow"); // flow | kb
  const [step, setStep] = appUseState("job"); // job | client | recs
  const [client, setClient] = appUseState(null);
  const [mapping, setMapping] = appUseState(null);
  const [toasts, setToasts] = appUseState([]);
  const [resumable, setResumable] = appUseState(null);
  const [country, setCountry] = appUseState((window.SUPPLY_STATE && window.SUPPLY_STATE.country) || null);
  const [countries, setCountries] = appUseState([]);

  appUseEffect(() => {
    const unsub = window.AUTH.subscribe(setUser);
    return () => unsub();
  }, []);

  appUseEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const meta = await window.loadMeta();
        if (cancelled) return;
        setCountries(meta.countries || []);
        setCountry(window.SUPPLY_STATE.country);
      } catch (err) {
        console.warn("meta load failed", err);
      }
      try {
        const r = await window.loadRecs(window.SUPPLY_STATE.country);
        if (cancelled) return;
        setRecs(r);
        window.ensureSupplyNoteSeeds && window.ensureSupplyNoteSeeds();
        window.ensureProfileSeeds && window.ensureProfileSeeds();
      } catch (err) {
        console.error("data load failed", err);
      }
    })();
    window.ensureKBSeeded && window.ensureKBSeeded();

    // Restore resumable session
    const saved = window.loadSession();
    if (saved && saved.step && (saved.mapping || saved.client)) {
      setResumable(saved);
    }
    return () => { cancelled = true; };
  }, [user]);

  // Switch country → reload the Snowflake-backed data and reset the flow
  // (the mapped role/client belong to the previous country's data).
  const changeCountry = async (c) => {
    if (!c || c === country) return;
    setCountry(c);
    setRecs(null);
    setStep("job"); setClient(null); setMapping(null);
    window.saveSession(null); setResumable(null);
    try {
      const r = await window.loadRecs(c);
      setRecs(r);
      window.ensureSupplyNoteSeeds && window.ensureSupplyNoteSeeds();
      window.ensureProfileSeeds && window.ensureProfileSeeds();
    } catch (err) {
      console.error("country switch failed", err);
    }
  };

  // Auto-save flow state whenever it changes (debounced via a tiny rAF)
  appUseEffect(() => {
    if (!user || view !== "flow") return;
    if (step === "job" && !mapping && !client) return; // nothing to save
    window.saveSession({ step, mapping, client, view });
  }, [user, view, step, mapping, client]);

  const pushToast = (msg) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, msg }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 2200);
  };

  const restart = () => {
    setStep("job"); setClient(null); setMapping(null);
    window.saveSession(null);
    setResumable(null);
  };
  const resume = () => {
    if (!resumable) return;
    setStep(resumable.step);
    setMapping(resumable.mapping || null);
    setClient(resumable.client || null);
    setResumable(null);
  };
  const dismissResume = () => { setResumable(null); window.saveSession(null); };

  if (!user) return <SignInGate />;

  const headerTitle = view === "kb"
    ? "Supply Copilot"
    : step === "job"    ? "New recommendation"
    : step === "client" ? "Client setup"
    :                     "Publisher recommendations";

  return (
    <div className="app">
      <aside className="rail">
        <div className="rail-logo">
          <div className="rail-logo-mark"><img src="assets/joveo-logo.png" alt="Joveo" /></div>
          <div>
            Joveo
            <span className="rail-logo-sub">Supply Repository</span>
          </div>
        </div>

        <div className="rail-section">Workspace</div>
        <button className={`rail-link ${view === "flow" ? "is-active" : ""}`} onClick={() => setView("flow")}>
          <UI.Icon.Sparkles /> New recommendation
        </button>
        <button className={`rail-link ${view === "kb" ? "is-active" : ""}`} onClick={() => setView("kb")}>
          <UI.Icon.Brain /> Supply Copilot
        </button>
        <button className="rail-link" disabled style={{ opacity: 0.55 }}>
          <UI.Icon.Trend /> Past recommendations
        </button>
        <button className="rail-link" disabled style={{ opacity: 0.55 }}>
          <UI.Icon.Book /> Methodology docs
        </button>

        <div className="rail-section">Data</div>
        <button className="rail-link" disabled style={{ opacity: 0.55 }}>
          <UI.Icon.Refresh /> Supply repo refresh
        </button>

        <div className="rail-meta">
          <div className="k"><span className="rail-meta-dot"></span>Supply repo · live</div>
          <div className="v">{window.fmtRefreshAgo(window.LAST_REFRESH.ts)}</div>
          <div className="row2">{window.LAST_REFRESH.rows.toLocaleString()} publisher-category rows</div>
        </div>

        <div className="rail-foot">
          <div className="rail-user-avatar">
            {user.picture
              ? <img src={user.picture} alt="" />
              : user.initials || (user.email ? user.email[0].toUpperCase() : "?")}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: "white", fontSize: 13, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.name || user.email}</div>
            <div style={{ fontSize: 11, color: "#8585b8" }}>CSE · Americas</div>
          </div>
          <button className="rail-user-signout" onClick={() => window.AUTH.signOut()} title="Sign out">↩</button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <div className="topbar-kicker">
              {view === "kb" ? "Copilot" : step === "job" ? "Step 01 · 04" : step === "client" ? "Step 02 · 04" : "Step 03 · 04"}
            </div>
            <h1>
              {view === "kb" ? <>Ask the <em>supply repo</em></>
                : step === "job"    ? <>Tell us about the <em>role</em></>
                : step === "client" ? <>Now the <em>client</em></>
                :                     <>Your <em>publishers</em></>}
              <span className="sub">{view === "flow" && step === "recs" && client ? `· ${client.company}` : ""}</span>
            </h1>
          </div>
          <div className="topbar-right">
            <label className="country-picker" title="Supply data country">
              <span className="account-chip-dot"><img src="assets/joveo-logo.png" alt="" /></span>
              <span className="country-picker-label">Joveo ·</span>
              <select
                value={country || ""}
                onChange={(e) => changeCountry(e.target.value)}
                disabled={!countries.length}
                aria-label="Country">
                {!countries.length && <option value="">Loading…</option>}
                {countries.map((c) => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
            </label>
          </div>
        </header>

        <div className="content">
          {!recs ? (
            <div className="card">
              <div className="empty">
                <div className="empty-icon"><UI.Icon.Refresh /></div>
                <h3>Loading supply repository…</h3>
                <p>Parsing 6,614 publisher-category rows across 629 occupations.</p>
              </div>
            </div>
          ) : view === "kb" ? (
            <KnowledgeBase pushToast={pushToast} />
          ) : (
            <>
              {resumable && step === "job" && (
                <div className="resume-card fade-in">
                  <div className="resume-card-icon">↻</div>
                  <div className="resume-card-body">
                    <div className="resume-card-kicker">Resume in progress</div>
                    <div className="resume-card-title">
                      {resumable.mapping ? resumable.mapping.broad : "(no role yet)"}
                      {resumable.client ? <> · <em style={{ fontStyle: "italic", color: "var(--accent)" }}>{resumable.client.company}</em></> : ""}
                    </div>
                    <div className="resume-card-sub">
                      Last touched {window.fmtRefreshAgo(new Date(resumable.savedAt).toISOString())} · step {resumable.step === "job" ? "01" : resumable.step === "client" ? "02" : "03"}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn ghost sm" onClick={dismissResume}>Discard</button>
                    <button className="btn primary sm" onClick={resume}>Resume</button>
                  </div>
                </div>
              )}
              {step === "job" ? (
                <JobEntry recs={recs}
                  onComplete={(m) => { setMapping(m); setStep("client"); }} />
              ) : step === "client" ? (
                <ClientSetup initial={client || {}}
                  mapping={mapping}
                  onBack={() => setStep("job")}
                  onSkip={() => { setClient(null); setStep("recs"); }}
                  onComplete={(c) => { setClient(c); setStep("recs"); }} />
              ) : (
                <div className="col" style={{ gap: 20 }}>
                  <UI.Stepper steps={["Job mapping", "Client setup", "Recommendations", "Capture learning"]} current={2} />
                  <RecommendationsScreen
                    recs={recs}
                    client={client}
                    mapping={mapping}
                    country={country}
                    acs={client ? client.acs : null}
                    pushToast={pushToast}
                    onRestart={restart}
                    onBackToMapping={() => setStep("job")}
                    onBackToClient={() => setStep("client")}
                  />
                </div>
              )}
            </>
          )}
        </div>

        <UI.ToastHost toasts={toasts} />
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
