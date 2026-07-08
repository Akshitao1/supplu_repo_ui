// Knowledge Base — RAG vector-space visualization.
// Each captured learning is a point in a pseudo-2D embedding of the
// feature space (major_group × brand_tier × publisher × confidence).
// Hover/click → side drawer with full detail + nearest neighbors.

const { useState: kbUseState, useMemo: kbUseMemo, useEffect: kbUseEffect, useRef: kbUseRef } = React;

// === No dummy seeds ===
// The Knowledge Base is seeded only from the supply team's sheet notes
// (window.ensureSupplyNoteSeeds) plus any real learnings CSEs capture in-app.
// ensureSeeded purges legacy demo entries (ids "seed_*") left in localStorage.
function ensureSeeded() {
  const kb = window.loadKB();
  const cleaned = kb.filter(e => !(e.id && String(e.id).startsWith("seed_")));
  if (cleaned.length !== kb.length) window.saveKB(cleaned);
}

// === Deterministic positioning ===
function hash(s) {
  let h = 0;
  for (let i = 0; i < (s||"").length; i++) h = ((h << 5) - h + s.charCodeAt(i)) >>> 0;
  return h;
}
function rng(seed) {
  let s = seed | 0;
  return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 10000) / 10000; };
}

// Map major group → angle (deg), brand tier → radius distance
function getMajorAngle(major, majorList) {
  const idx = majorList.indexOf(major);
  if (idx < 0) return 0;
  return (idx / majorList.length) * Math.PI * 2 - Math.PI / 2;
}

function actionColor(action) {
  return action === "reject" ? "#ff6b8a" : action === "modify" ? "#ffb547" : action === "accept" ? "#5fe6a6" : "#a890ff";
}
function actionGlow(action) {
  return action === "reject" ? "rgba(255,107,138,0.55)" : action === "modify" ? "rgba(255,181,71,0.55)" : action === "accept" ? "rgba(95,230,166,0.55)" : "rgba(168,144,255,0.55)";
}

function KnowledgeBase({ pushToast }) {
  const [q, setQ] = kbUseState("");
  const [filterAction, setFilterAction] = kbUseState(new Set(["reject", "modify", "accept"]));
  const [selectedId, setSelectedId] = kbUseState(null);
  const [hoverId, setHoverId] = kbUseState(null);
  const [version, setVersion] = kbUseState(0);

  kbUseEffect(() => { ensureSeeded(); }, []);

  const entries = kbUseMemo(() => window.loadKB(), [version]);
  // Publisher profiles are publisher-global knowledge, not context-specific
  // learnings — keep them out of the vector-space viz (they have no major/tier)
  // and surface them in their own browser below.
  const learningEntries = kbUseMemo(() => entries.filter(e => e.source !== "publisher_profile"), [entries]);

  const majorList = kbUseMemo(() => {
    const s = new Set();
    for (const e of learningEntries) if (e.major) s.add(e.major);
    return [...s].sort();
  }, [learningEntries]);

  // Compute positions
  const placed = kbUseMemo(() => {
    const w = 900, h = 540;
    const cx = w / 2, cy = h / 2;
    const minR = 70, maxR = Math.min(w, h) * 0.42;

    return learningEntries.map(e => {
      const ang = getMajorAngle(e.major, majorList);
      const r1 = rng(hash(e.broad + "|" + e.publisher));
      // base radius driven by brand tier (1 → outer, 5 → inner)
      const tierNorm = e.brandTier ? (5 - e.brandTier) / 4 : 0.5;
      const radius = minR + tierNorm * (maxR - minR);
      // jitter
      const jitterR = (r1() - 0.5) * 60;
      const jitterAng = (r1() - 0.5) * 0.32;

      const x = cx + Math.cos(ang + jitterAng) * (radius + jitterR);
      const y = cy + Math.sin(ang + jitterAng) * (radius + jitterR);
      const z = (e.confidence || 3) / 5;     // depth
      const orbR = 4.5 + z * 5.5;            // 4.5..10
      return { ...e, x, y, z, orbR };
    });
  }, [learningEntries, majorList]);

  // Filter by search + action
  const visible = kbUseMemo(() => {
    const qq = q.toLowerCase();
    return placed.filter(e => {
      if (!filterAction.has(e.action)) return false;
      if (!qq) return true;
      return [e.company, e.major, e.broad, e.publisher, e.comment, (e.reasons||[]).join(" ")]
        .join(" ").toLowerCase().includes(qq);
    });
  }, [placed, q, filterAction]);
  const visibleIds = kbUseMemo(() => new Set(visible.map(e => e.id)), [visible]);

  // Links: connect entries sharing the same publisher
  const links = kbUseMemo(() => {
    const byPub = {};
    for (const e of placed) {
      if (!byPub[e.publisher]) byPub[e.publisher] = [];
      byPub[e.publisher].push(e);
    }
    const out = [];
    for (const pub of Object.keys(byPub)) {
      const arr = byPub[pub];
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
        out.push({ a: arr[i], b: arr[j] });
      }
    }
    return out;
  }, [placed]);

  const selected = placed.find(e => e.id === selectedId) || null;
  const hovered = placed.find(e => e.id === hoverId) || null;
  const focused = selected || hovered;

  // Nearest neighbors of selected — exclude self
  const neighbors = kbUseMemo(() => {
    if (!selected) return [];
    const d = placed.filter(e => e.id !== selected.id).map(e => ({
      e,
      d: Math.hypot(e.x - selected.x, e.y - selected.y),
    }));
    d.sort((a, b) => a.d - b.d);
    return d.slice(0, 5).map(x => x.e);
  }, [selected, placed]);

  const toggleAction = (a) => {
    setFilterAction(prev => {
      const n = new Set(prev);
      if (n.has(a)) n.delete(a); else n.add(a);
      return n;
    });
  };

  const clearKB = () => {
    if (!confirm("Reset the knowledge base back to seed entries?")) return;
    window.saveKB([]);
    setVersion(v => v + 1);
    setSelectedId(null);
    pushToast("Knowledge base reset");
  };

  // Cluster labels — one per major group at its angle
  const clusterLabels = kbUseMemo(() => {
    const w = 900, h = 540;
    const cx = w/2, cy = h/2;
    const labelR = Math.min(w, h) * 0.46;
    return majorList.map(m => {
      const ang = getMajorAngle(m, majorList);
      return {
        label: m.split(" ").slice(0, 2).join(" "),
        full: m,
        x: cx + Math.cos(ang) * labelR,
        y: cy + Math.sin(ang) * labelR,
      };
    });
  }, [majorList]);

  return (
    <div className="col gap-lg" style={{ gap: 20 }}>
      <div className="row between" style={{ alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <p className="serial" style={{ maxWidth: 720, lineHeight: 1.5, margin: 0 }}>
          Ask about any publisher or job category. The copilot reads every publisher profile,
          the aggregate supply stats (rank, spend, blended CPA), the ranked data per category,
          and all captured supply-team &amp; CSE learnings.
        </p>
        <button className="btn ghost sm" onClick={clearKB}>Reset chat</button>
      </div>

      {/* Chatbot over the whole repository */}
      <ChatKB />

      <div style={{ display: "none" }} aria-hidden="true">

        {/* === Vector space canvas (legacy, hidden) === */}
        <div className="kb-space">
          <div className="kb-space-stars" />
          <div className="kb-search">
            <span className="kb-search-icon"><UI.Icon.Search /></span>
            <input value={q} onChange={e => setQ(e.target.value)}
              placeholder="Search the vector space…" />
          </div>

          <div className="kb-controls">
            <button className={`kb-filter-chip ${filterAction.has("reject") ? "on" : ""}`}
              onClick={() => toggleAction("reject")}>
              <span style={{ width: 7, height: 7, background: "#ff6b8a", borderRadius: 999 }}></span>
              Rejections
            </button>
            <button className={`kb-filter-chip ${filterAction.has("modify") ? "on" : ""}`}
              onClick={() => toggleAction("modify")}>
              <span style={{ width: 7, height: 7, background: "#ffb547", borderRadius: 999 }}></span>
              Modifications
            </button>
            <button className={`kb-filter-chip ${filterAction.has("accept") ? "on" : ""}`}
              onClick={() => toggleAction("accept")}>
              <span style={{ width: 7, height: 7, background: "#5fe6a6", borderRadius: 999 }}></span>
              Accepts
            </button>
          </div>

          <svg viewBox="0 0 900 540" className="kb-space-svg"
            onClick={() => setSelectedId(null)}>
            {/* faint radial axis rings */}
            {[0.25, 0.5, 0.75].map(f => (
              <circle key={f} cx={450} cy={270}
                r={70 + f * (Math.min(900, 540) * 0.42 - 70)}
                fill="none" stroke="rgba(220,210,255,0.06)" strokeWidth="1" strokeDasharray="2 4" />
            ))}

            {/* Major group labels around the perimeter */}
            {clusterLabels.map((c, i) => (
              <text key={i} className="kb-cluster-label" x={c.x} y={c.y}>
                {c.label}
              </text>
            ))}

            {/* Connection lines */}
            {links.map((l, i) => {
              const aOn = visibleIds.has(l.a.id);
              const bOn = visibleIds.has(l.b.id);
              if (!aOn || !bOn) return null;
              const hi = focused && (focused.id === l.a.id || focused.id === l.b.id);
              return <line key={i} className={`kb-link ${hi ? "hi" : ""}`}
                x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} />;
            })}

            {/* Orbs */}
            {placed.map(e => {
              const on = visibleIds.has(e.id);
              const sel = selectedId === e.id;
              const hov = hoverId === e.id;
              const color = actionColor(e.action);
              const glow = actionGlow(e.action);
              return (
                <g key={e.id} className={`kb-orb ${!on ? "dim" : ""} ${sel ? "selected" : ""}`}
                  onMouseEnter={() => setHoverId(e.id)}
                  onMouseLeave={() => setHoverId(null)}
                  onClick={(ev) => { ev.stopPropagation(); setSelectedId(e.id); }}
                  style={{ filter: `drop-shadow(0 0 ${e.orbR * 1.5}px ${glow})` }}>
                  <circle cx={e.x} cy={e.y} r={e.orbR + 4}
                    fill={color} opacity="0.15" />
                  <circle cx={e.x} cy={e.y} r={e.orbR}
                    fill={color} opacity={on ? (0.6 + e.z * 0.4) : 0.18}
                    stroke={hov || sel ? "white" : "none"} strokeWidth="1.5" />
                </g>
              );
            })}

            {/* Hover tooltip */}
            {hovered && !selected && (
              <g transform={`translate(${Math.min(hovered.x + 16, 700)}, ${Math.max(hovered.y - 8, 20)})`}>
                <rect x="0" y="0" rx="6" ry="6"
                  width="200" height="58" fill="rgba(10,8,30,0.92)"
                  stroke="rgba(255,255,255,0.18)" />
                <text x="10" y="20" fill="white" fontSize="12" fontWeight="700">{hovered.publisher}</text>
                <text x="10" y="36" fill="rgba(220,210,255,0.7)" fontSize="11">{hovered.company}</text>
                <text x="10" y="50" fill="rgba(220,210,255,0.5)" fontSize="10">{hovered.broad}</text>
              </g>
            )}
          </svg>

          <div className="kb-stats-overlay">
            <div>
              <div style={{ color: "rgba(255,255,255,0.55)" }}>Entries</div>
              <div className="v">{visible.length}<span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", fontWeight: 500 }}> / {placed.length}</span></div>
            </div>
            <div>
              <div style={{ color: "rgba(255,255,255,0.55)" }}>Clusters</div>
              <div className="v">{majorList.length}</div>
            </div>
            <div>
              <div style={{ color: "rgba(255,255,255,0.55)" }}>Links</div>
              <div className="v">{links.length}</div>
            </div>
          </div>
        </div>

        {/* === Side drawer === */}
        <div className="kb-drawer">
          {selected ? <SelectedDetail entry={selected} neighbors={neighbors} onJump={(id) => setSelectedId(id)} />
            : hovered ? <SelectedDetail entry={hovered} neighbors={[]} onJump={() => {}} preview />
            : (
              <div className="kb-drawer-empty">
                <div className="icon">🛰️</div>
                <div style={{ fontWeight: 600, color: "var(--ink-1)", fontSize: 14 }}>Drift through the space</div>
                <div style={{ marginTop: 8 }}>
                  Hover an orb to preview · click to lock-in detail and see its nearest neighbors.
                  Orbs glow brighter when confidence is high; lines connect entries about the same publisher.
                </div>
              </div>
            )}
        </div>
      </div>

      {/* Legend strip removed — chat replaces the vector-space viz */}
    </div>
  );
}

function SelectedDetail({ entry, neighbors, onJump, preview }) {
  const e = entry;
  const date = new Date(e.ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const conf = ["Hunch","Low","Medium","High","Certain"][(e.confidence||3) - 1];
  const color = actionColor(e.action);
  const verb = e.action === "reject" ? "Rejected" : e.action === "modify" ? "Modified" : "Accepted";

  const locStr = (() => {
    const l = e.location || {};
    if (l.remote) return "Remote";
    if (l.anywhere) return "Work from anywhere";
    return [l.city, l.state, l.country].filter(Boolean).join(", ") || "—";
  })();

  return (
    <>
      <div className="kb-detail-head">
        <div className="kb-detail-orb" style={{ background: color, color: "white", boxShadow: `0 0 14px ${actionGlow(e.action)}` }}>
          {e.publisher[0]}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="kb-detail-title">{verb} {e.publisher}</div>
          <div className="kb-detail-sub">{e.broad} · {date}</div>
        </div>
        {preview && <UI.Badge tone="neutral">preview</UI.Badge>}
      </div>

      <div>
        <div className="kb-detail-row"><span className="k">Client</span><span className="v"><b>{e.company}</b>{e.brandTier ? ` · Tier ${e.brandTier}` : ""}</span></div>
        <div className="kb-detail-row"><span className="k">Role</span><span className="v">{e.broad}<div className="tiny muted">{e.major}</div></span></div>
        <div className="kb-detail-row"><span className="k">Location</span><span className="v">{locStr}</span></div>
        {e.acs != null && <div className="kb-detail-row"><span className="k">ACS</span><span className="v">{e.acs}</span></div>}
        <div className="kb-detail-row"><span className="k">Confidence</span><span className="v">{conf}</span></div>
        {e.reasons && e.reasons.length > 0 && (
          <div className="kb-detail-row"><span className="k">Reasons</span><span className="v">
            <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
              {e.reasons.map(r => <span key={r} className="badge neutral">{r}</span>)}
            </div>
          </span></div>
        )}
        {e.replacement && <div className="kb-detail-row"><span className="k">Replacement</span><span className="v"><b>{e.replacement}</b></span></div>}
        {e.cpaAdjust && <div className="kb-detail-row"><span className="k">CPA override</span><span className="v"><b>{e.cpaAdjust}</b></span></div>}
      </div>

      {e.comment && <div className="kb-detail-comment">"{e.comment}"</div>}

      {!preview && neighbors.length > 0 && (
        <div className="kb-neighbors">
          <div className="head">Nearest in space — {neighbors.length} neighbors</div>
          {neighbors.map(n => (
            <div key={n.id} className="kb-neighbor" onClick={() => onJump(n.id)}>
              <span className="dot" style={{ background: actionColor(n.action) }}></span>
              <div className="lbl">
                <div style={{ fontWeight: 600 }}>{n.publisher} · {n.company}</div>
                <div className="tiny muted">{n.broad}</div>
              </div>
              <UI.Icon.Arrow />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

window.KnowledgeBase = KnowledgeBase;
window.ensureKBSeeded = ensureSeeded;

// ===== PUBLISHER PROFILES — ingested supply-repo knowledge docs =====
function statusTone(s) {
  const t = (s || "").toLowerCase();
  if (/active|live/.test(t)) return "good";
  if (/onboard|new|progress|prospect/.test(t)) return "warn";
  if (/churn|paused|inactive|dorman/.test(t)) return "bad";
  return "neutral";
}
function PublisherProfiles() {
  const profiles = kbUseMemo(() => {
    const p = window.PUBLISHER_PROFILES || {};
    return Object.values(p).sort((a, b) => a.publisher.localeCompare(b.publisher));
  }, []);
  const [q, setQ] = kbUseState("");
  const [openId, setOpenId] = kbUseState(null);

  const filtered = kbUseMemo(() => {
    const qq = q.trim().toLowerCase();
    if (!qq) return profiles;
    return profiles.filter(p =>
      [p.publisher, p.value_prop, p.vertical, p.countries, p.restrictions, p.categories_text, (p.risk_flags || []).join(" ")]
        .join(" ").toLowerCase().includes(qq));
  }, [profiles, q]);

  if (!profiles.length) return null;

  return (
    <div className="card" style={{ padding: "20px 22px" }}>
      <div className="row between" style={{ alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div className="kicker">Publisher knowledge base</div>
          <h2 style={{ margin: "6px 0 2px", fontSize: 19, fontWeight: 700 }}>Publisher profiles</h2>
          <p className="tiny muted" style={{ maxWidth: 560, lineHeight: 1.5 }}>
            {profiles.length} supply-team publisher dossiers — coverage, integration, pricing, restrictions and risk flags. The "Ask the KB" search reads these too.
          </p>
        </div>
        <div className="kb-pf-search">
          <span className="kb-search-icon"><UI.Icon.Search /></span>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search profiles…" />
        </div>
      </div>

      <div className="kb-pf-grid">
        {filtered.map(p => {
          const sev = window.profileSeverity(p);
          return (
            <button key={p.publisher} className="kb-pf-card" onClick={() => setOpenId(p.publisher)}>
              <div className="kb-pf-card-head">
                <span className="kb-pf-avatar">{p.publisher[0]}</span>
                <span className="kb-pf-name">{p.publisher}</span>
                {sev && <span className={`kb-pf-flag ${sev}`} title={sev === "hard" ? "Has a hard restriction" : "Has a soft caution"}>{sev === "hard" ? "🔴" : "🟡"}</span>}
              </div>
              {p.status && <span className={`badge ${statusTone(p.status)} kb-pf-status`}>{p.status}</span>}
              <div className="kb-pf-vp">{p.value_prop || p.vertical || "—"}</div>
            </button>
          );
        })}
        {filtered.length === 0 && <div className="tiny muted" style={{ padding: "10px 2px" }}>No profiles match "{q}".</div>}
      </div>

      {openId && (
        <div className="modal-scrim" onClick={() => setOpenId(null)}>
          <div className="kb-pf-modal" onClick={e => e.stopPropagation()}>
            <ProfileDetail profile={window.publisherProfile(openId)} onClose={() => setOpenId(null)} />
          </div>
        </div>
      )}
    </div>
  );
}

// Splits profile prose into readable pieces: flag items (🔴/🟡/🟢/⚠), or
// semicolon/sentence bullets, or a plain paragraph.
function ProfileText({ text }) {
  if (!text) return null;
  const t = String(text).replace(/\s+/g, " ").trim();
  if (!t || /^not mentioned/i.test(t)) return null;
  const sevOf = (e) => e.indexOf("🔴") >= 0 ? "hard" : e.indexOf("🟢") >= 0 ? "ok" : "soft";
  if (/🔴|🟡|🟢|⚠/.test(t)) {
    const parts = t.split(/(?=🔴|🟡|🟢|⚠️|⚠)/).map(s => s.trim()).filter(Boolean);
    return (
      <ul className="kb-pf-flaglist">
        {parts.map((p, i) => {
          const m = p.match(/^(🔴|🟡|🟢|⚠️|⚠)\s*(.*)$/);
          const sev = m ? sevOf(m[1]) : "soft";
          return <li key={i} className={`flag ${sev}`}>{m ? m[2] : p}</li>;
        })}
      </ul>
    );
  }
  const segs = t.split(/;\s+/).map(s => s.trim().replace(/[.;]$/, "")).filter(Boolean);
  if (segs.length >= 3) {
    return <ul className="kb-pf-list">{segs.map((s, i) => <li key={i}>{s}</li>)}</ul>;
  }
  return <p className="kb-pf-para">{t}</p>;
}

// Shared rich profile renderer (used by KB modal + recommendation Details).
function ProfileDetail({ profile, onClose }) {
  const p = profile;
  if (!p) return null;
  const sm = window.publisherSummary ? window.publisherSummary(p.publisher) : null;
  const usd = (v) => v == null ? null : "$" + Math.round(v).toLocaleString();
  const usd2 = (v) => v == null ? null : "$" + Number(v).toFixed(2);
  const clean = (s) => s && !/^not mentioned/i.test(s.trim()) ? s.replace(/\s+/g, " ").trim() : null;

  const facts = [
    sm && sm.rank != null ? { k: "US rank", v: "#" + sm.rank } : null,
    sm && sm.n_categories != null ? { k: "Categories", v: sm.n_categories.toLocaleString() } : null,
    sm && sm.n_ranked1 != null ? { k: "Ranked #1 in", v: sm.n_ranked1.toLocaleString() } : null,
    sm && sm.net_spend && sm.net_spend["12"] != null ? { k: "Net spend · 12mo", v: usd(sm.net_spend["12"]) } : null,
    sm && sm.cpa && sm.cpa["12"] != null ? { k: "Blended CPA · 12mo", v: usd2(sm.cpa["12"]) } : null,
    sm && sm.margin && sm.margin["12"] != null ? { k: "Margin · 12mo", v: Math.round(sm.margin["12"]) + "%" } : null,
    { k: "EasyApply", v: (sm ? (sm.ea ? "Yes" : "No") : null) },
    { k: "Integration", v: clean(p.tin) || (sm && sm.integration) || null },
  ].filter(f => f && f.v);

  const Section = ({ label, children, accent }) => (children ? (
    <div className={`kb-pf-section ${accent || ""}`}>
      <div className="kb-pf-section-k">{label}</div>
      <div className="kb-pf-section-v">{children}</div>
    </div>
  ) : null);

  return (
    <>
      <div className="kb-pf-modal-head">
        <span className="kb-pf-avatar lg">{p.publisher[0]}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="kb-pf-modal-title">{p.publisher}</div>
          <div className="tiny muted">
            {p.domain ? p.domain.split(" ")[0] : ""}{p.status ? ` · ${p.status}` : ""}{p.updated ? ` · updated ${p.updated}` : ""}
          </div>
        </div>
        {onClose && <button className="icon-btn" onClick={onClose}>✕</button>}
      </div>
      <div className="kb-pf-modal-body">
        {clean(p.value_prop) && (
          <div className="kb-pf-vp-callout">{clean(p.value_prop)}</div>
        )}
        {facts.length > 0 && (
          <div className="kb-pf-facts">
            {facts.map((f, i) => (
              <div key={i} className="kb-pf-fact"><div className="kb-pf-fact-k">{f.k}</div><div className="kb-pf-fact-v">{f.v}</div></div>
            ))}
          </div>
        )}
        <Section label="Primary vertical"><ProfileText text={p.vertical} /></Section>
        <Section label="Pricing model"><ProfileText text={p.pricing} /></Section>
        <Section label="Go-live lead time"><ProfileText text={p.go_live} /></Section>
        <Section label="Integration & activation"><ProfileText text={p.integration} /></Section>
        <Section label="Coverage"><ProfileText text={p.countries} /></Section>
        <Section label="Supported categories">
          {p.categories && p.categories.length
            ? <ul className="kb-pf-list">{p.categories.map((c, i) => <li key={i}>{c}</li>)}</ul>
            : <ProfileText text={p.categories_text} />}
        </Section>
        <Section label="Restrictions" accent="warn"><ProfileText text={p.restrictions} /></Section>
        <Section label="Best-performing categories"><ProfileText text={p.best_categories} /></Section>
        {p.risk_flags && p.risk_flags.length > 0 && (
          <Section label="Internal risk flags" accent="warn">
            <ul className="kb-pf-flaglist">
              {p.risk_flags.map((f, i) => {
                const m = String(f).match(/^(🔴|🟡|🟢|⚠️|⚠)\s*(.*)$/);
                const sev = m ? (m[1].indexOf("🔴") >= 0 ? "hard" : m[1].indexOf("🟢") >= 0 ? "ok" : "soft") : "soft";
                return <li key={i} className={`flag ${sev}`}>{m ? m[2] : f}</li>;
              })}
            </ul>
          </Section>
        )}
        {p.open_questions && p.open_questions.length > 0 && (
          <Section label="Activation checklist">
            <ul className="kb-pf-check">{p.open_questions.map((f, i) => <li key={i}>{f}</li>)}</ul>
          </Section>
        )}
      </div>
    </>
  );
}
window.ProfileDetail = ProfileDetail;

// ===== CHAT KB — conversational assistant over the whole repository =====
function ChatKB() {
  const [messages, setMessages] = kbUseState([]);   // {role:'user'|'assistant', text, matches, sources}
  const [q, setQ] = kbUseState("");
  const [loading, setLoading] = kbUseState(false);
  const scrollRef = kbUseRef(null);

  kbUseEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  const send = async (text) => {
    const question = (text != null ? text : q).trim();
    if (!question || loading) return;
    const history = messages.map(m => ({ role: m.role, text: m.text }));
    setMessages(m => [...m, { role: "user", text: question }]);
    setQ("");
    setLoading(true);
    try {
      const r = await window.askKB(question, history);
      setMessages(m => [...m, { role: "assistant", text: r.answer, matches: r.matches || [], sources: r.sources || [], followups: r.followups || [] }]);
    } catch (e) {
      setMessages(m => [...m, { role: "assistant", text: "Something went wrong: " + String(e.message || e), matches: [], sources: [] }]);
    } finally {
      setLoading(false);
    }
  };

  const examples = [
    "How does CourierGigs work, and what roles is it good for?",
    "Best publishers for Registered Nurses?",
    "Which publishers are US-only or have restrictions?",
    "How do I activate Indeed?",
  ];

  return (
    <div className="chatkb">
      <div className="chatkb-stream" ref={scrollRef}>
        {messages.length === 0 && !loading && (
          <div className="chatkb-empty">
            <div className="chatkb-empty-icon">💬</div>
            <div className="chatkb-empty-title">Ask anything about a publisher or job category</div>
            <div className="chatkb-examples">
              {examples.map(eg => (
                <button key={eg} className="chatkb-eg" onClick={() => send(eg)}>{eg}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <React.Fragment key={i}>
          <div className={`chatkb-msg ${m.role}`}>
            {m.role === "assistant" && <div className="chatkb-avatar">◆</div>}
            <div className="chatkb-bubble">
              <ChatMarkdown text={m.text} />
              {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                <div className="chatkb-sources">
                  {m.sources.map((s, j) => (
                    <span key={j} className={`chatkb-source ${s.kind}`}>
                      {s.kind === "profile" ? "📄" : s.kind === "category" ? "🗂" : "🧠"} {s.label}
                    </span>
                  ))}
                </div>
              )}
              {m.role === "assistant" && m.matches && m.matches.length > 0 && (
                <div className="chatkb-matches">
                  {m.matches.slice(0, 5).map(mm => (
                    <span key={mm.id} className="chatkb-match" title={mm.comment || ""}>
                      <span className="dot" style={{ background: actionColor(mm.action) }}></span>
                      <b>{mm.publisher}</b>{mm.company && mm.company !== "Publisher KB" ? ` · ${mm.company}` : ""}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          {m.role === "assistant" && i === messages.length - 1 && !loading && m.followups && m.followups.length > 0 && (
            <div className="chatkb-followups">
              <span className="chatkb-followups-label">Ask next</span>
              <div className="chatkb-followup-chips">
                {m.followups.map((fq, k) => (
                  <button key={k} className="chatkb-followup" onClick={() => send(fq)}>{fq}</button>
                ))}
              </div>
            </div>
          )}
          </React.Fragment>
        ))}
        {loading && (
          <div className="chatkb-msg assistant">
            <div className="chatkb-avatar">◆</div>
            <div className="chatkb-bubble"><span className="chatkb-typing"><i></i><i></i><i></i></span></div>
          </div>
        )}
      </div>
      <div className="chatkb-input-bar">
        <input className="chatkb-input" value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") send(); }}
          placeholder="Ask about a publisher or job category…" />
        <button className="chatkb-send" onClick={() => send()} disabled={loading || !q.trim()}>
          {loading ? "…" : <UI.Icon.Arrow />}
        </button>
      </div>
    </div>
  );
}

// Lightweight markdown: headings, paragraphs, ordered/unordered lists, **bold**,
// `code`. Defensively breaks inline "1) x 2) y" runs the model sometimes emits.
function ChatMarkdown({ text }) {
  if (!text) return null;
  let s = String(text);
  // Break inline numbered items ("… 2) **X**" / "… 3. Talroo") onto their own lines
  s = s.replace(/\s+(\d{1,2}[.)])\s+(?=[A-Z*`"'(])/g, "\n$1 ");
  // Break inline "- **bullet**" runs onto their own lines
  s = s.replace(/\s+[-•]\s+(?=\*\*)/g, "\n- ");
  const lines = s.split(/\n/);
  const blocks = [];
  let cur = null;
  lines.forEach(ln => {
    const t = ln.trim();
    if (!t) { cur = null; return; }
    let m;
    if ((m = /^(\d+)[.)]\s+(.*)$/.exec(t))) {
      if (!cur || cur.type !== "ol") { cur = { type: "ol", items: [] }; blocks.push(cur); }
      cur.items.push(m[2]);
    } else if (/^[-*•]\s+/.test(t)) {
      if (!cur || cur.type !== "ul") { cur = { type: "ul", items: [] }; blocks.push(cur); }
      cur.items.push(t.replace(/^[-*•]\s+/, ""));
    } else if (/^#{1,4}\s+/.test(t)) {
      cur = null; blocks.push({ type: "h", text: t.replace(/^#{1,4}\s+/, "") });
    } else {
      cur = null; blocks.push({ type: "p", text: t });
    }
  });
  const inline = (str) => str.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return <b key={i}>{p.slice(2, -2)}</b>;
    if (/^`[^`]+`$/.test(p)) return <code key={i} className="chatkb-code">{p.slice(1, -1)}</code>;
    return <span key={i}>{p}</span>;
  });
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "h") return <div key={i} className="chatkb-h">{inline(b.text)}</div>;
        if (b.type === "p") return <p key={i} className="chatkb-p">{inline(b.text)}</p>;
        const Tag = b.type === "ol" ? "ol" : "ul";
        return <Tag key={i} className={`chatkb-list ${b.type}`}>{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</Tag>;
      })}
    </>
  );
}
