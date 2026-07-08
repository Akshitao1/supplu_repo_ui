// Publisher recommendations — tabs, smart tags, signal pills, bulk actions, RAG feedback.

const { useState: recUseState, useMemo: recUseMemo, useEffect: recUseEffect } = React;

// ===== Operational helpers =====
const TTL_ORDER = { "4-12 hrs": 0, "24 hrs": 1, "48 hrs": 2 };
function ttlTone(t) {
  if (!t) return "na";
  if (t.includes("4-12") || t.includes("12 hrs")) return "fast";
  if (t.includes("24")) return "fast";
  if (t.includes("48")) return "med";
  return "slow";
}
function ttlShort(t) {
  if (!t) return "—";
  if (t.includes("4-12")) return "<12h";
  return t.replace(" hrs", "h").replace(" hr", "h");
}
function integrationShort(t) {
  if (!t) return "—";
  if (t === "XML - Comprehensive") return "XML-C";
  if (t === "XML - Individual")    return "XML-I";
  if (t === "sFTP + CM API")       return "sFTP+API";
  if (t === "XML + CM API")        return "XML+API";
  return t;
}
function expansionTone(e) {
  if (!e) return "na";
  const s = e.toLowerCase();
  if (s.includes("no expansions")) return "safe";
  if (s.includes("not to expand")) return "safe";
  if (s.includes("allowed") && !s.includes("not")) return "open";
  return "mixed";
}

// === PLAYBOOK — auto-grouped operational insights ===
function Playbook({ rows, onJump }) {
  const quickStart = rows.filter(r => r.tgo && (r.tgo.includes("4-12") || r.tgo.includes("24"))).slice(0, 6);
  const noExpand   = rows.filter(r => r.exp && (r.exp.toLowerCase().includes("no expansions") || r.exp.toLowerCase().includes("not to expand"))).slice(0, 6);
  const concierge  = rows.filter(r => r.com && r.com.toLowerCase().includes("slack")).slice(0, 6);
  const xmlPlug    = rows.filter(r => r.tin && r.tin.toLowerCase().startsWith("xml -")).slice(0, 6);

  // Pick top 3 panels with the most coverage
  const panels = [
    { id: "quick",   title: "🚀 Quick traffic (≤24h to go live)",
      hint: "Lowest-friction setup. Use these when the client needs supply this week.",
      pubs: quickStart },
    { id: "safe",    title: "🛡 Margin-safe (no expansions)",
      hint: "Publishers we trust not to expand on their side — cleaner attribution and stable bid math.",
      pubs: noExpand },
    { id: "plug",    title: "🔌 Plug-and-play (XML only)",
      hint: "No API back-and-forth — drop the feed, go live. Fastest CSE lift.",
      pubs: xmlPlug },
    { id: "talk",    title: "🤝 High-touch (Slack channel)",
      hint: "Direct line to the publisher's ops team. Great for testing or troubleshooting.",
      pubs: concierge },
  ].filter(p => p.pubs.length > 0);

  if (panels.length === 0) return null;
  // Adaptive grid: 1/2/3/4 columns to match panel count
  const cols = Math.min(panels.length, 4);

  return (
    <div className="playbook">
      <div className="playbook-head">
        <div>
          <span className="kicker-inline">The CSE Playbook</span>
          <h3>Smart picks <em>for this category</em></h3>
        </div>
        <span className="serial">computed from go-live, integration & expansion</span>
      </div>
      <div className="playbook-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {panels.map(p => (
          <div key={p.id} className="playbook-card">
            <div className="title">{p.title}</div>
            <div className="pubs">
              {p.pubs.length === 0 ? (
                <span className="pub-mini muted-pub">no candidates</span>
              ) : p.pubs.map(r => (
                <button key={r.p} className="pub-mini" onClick={() => onJump(r.p)}>{r.p}</button>
              ))}
            </div>
            <div className="hint">{p.hint}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ===== Helpers =====
const fmtUSD = (n) => n == null || isNaN(n) ? "—" : "$" + (Math.round(n * 100) / 100).toFixed(2);
const fmtUSDI = (n) => n == null || isNaN(n) ? "—" : "$" + Math.round(n).toLocaleString();
const fmtPct = (n) => n == null || isNaN(n) ? "—" : ((n >= 0 ? "+" : "") + (n * 100).toFixed(0) + "%");

// Map signal-sheet label to a tone bucket
function signalTone(label) {
  if (!label) return "na";
  const s = label.toLowerCase();
  if (s.includes("always high") || s === "competitive") return "high";
  if (s.includes("sometimes high") || s.includes("medium") && !s.includes("low")) return "mid";
  if (s.includes("low")) return "low";
  if (s.includes("medium")) return "mid";
  return "na";
}

function signalShortLabel(label) {
  if (!label) return "—";
  const s = label.toLowerCase();
  if (s.includes("always high")) return "High";
  if (s === "competitive") return "Competitive";
  if (s.includes("sometimes high") && s.includes("sometimes low")) return "Mixed";
  if (s.includes("sometimes high")) return "Often High";
  if (s.includes("medium") && s.includes("low")) return "Med-Low";
  if (s.includes("medium")) return "Medium";
  if (s.includes("low")) return "Low";
  return label;
}

// Adjusted CPC = CPC is friction-invariant per SESSION_STATE — just use raw cpc
function adjCPC(row) { return row.cpc != null ? row.cpc : null; }

// Build smart auto-tags for a row given the overall set context
function buildTags(row, ctx) {
  const tags = [];
  if (row.or != null && row.or <= 3) tags.push({ k: "top", c: "tag", label: row.or === 1 ? "🏆 #1 Overall" : `Top ${row.or} Overall` });
  if (row.sr != null && row.sr <= 3 && (row.or == null || row.or > 5)) tags.push({ k: "gem", c: "tag gem", label: "💎 Hidden Gem" });
  if (row.ncl != null && row.ncl >= 10) tags.push({ k: "work", c: "tag work", label: `🏗 Workhorse · ${row.ncl} clients` });
  if (row.ea) tags.push({ k: "fast", c: "tag fast", label: "⚡ EasyApply" });
  if (ctx && ctx.cpaMin != null && row.adjCpa != null && Math.abs(row.adjCpa - ctx.cpaMin) < 0.5) tags.push({ k: "cheap", c: "tag cheap", label: "💰 Cheapest" });
  if (ctx && ctx.cpaMax != null && row.adjCpa != null && Math.abs(row.adjCpa - ctx.cpaMax) < 0.5 && tags.length === 0) tags.push({ k: "exp", c: "tag expensive", label: "📈 Premium" });
  return tags;
}

// Compute medal class
function rankMedal(rank) {
  if (rank == null) return null;
  if (rank === 1) return "gold";
  if (rank === 2) return "silver";
  if (rank === 3) return "bronze";
  return null;
}

function RowFeedback({ defaultReasons, onSubmit, onClose, publisher }) {
  const REASONS = [
    "Price too high", "Wrong audience", "Low volume in our region",
    "Brand fit concern", "Integration too slow", "Quality issues",
    "Client already uses competitor", "Better alternative exists",
  ];
  const [picked, setPicked] = recUseState(defaultReasons || []);
  const [comment, setComment] = recUseState("");
  const [replacement, setReplacement] = recUseState("");
  const [cpaAdjust, setCpaAdjust] = recUseState("");
  const [confidence, setConfidence] = recUseState(3);

  const togR = (r) => setPicked(p => p.includes(r) ? p.filter(x => x !== r) : [...p, r]);

  return (
    <UI.Modal title={`Tell us why · ${publisher}`} onClose={onClose} foot={
      <>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => onSubmit({ reasons: picked, comment, replacement, cpaAdjust, confidence })}>
          <UI.Icon.Brain /> Capture learning
        </button>
      </>
    }>
      <div className="col gap-lg">
        <div className="field">
          <div className="field-label">Reason tags <span className="muted tiny">(pick any)</span></div>
          <div className="chips">
            {REASONS.map(r => (
              <button key={r} className={`chip ${picked.includes(r) ? "on" : ""}`} onClick={() => togR(r)}>{r}</button>
            ))}
          </div>
        </div>

        <div className="field">
          <div className="field-label">Your comment</div>
          <textarea className="textarea" placeholder="e.g. 'Healthcare clients in the Midwest see weak Indeed volume on RN roles; CareerVitals consistently beats it on net CPA.'"
            value={comment} onChange={e => setComment(e.target.value)} />
          <div className="field-hint">This is the tribal-knowledge gold. Be specific about <i>who, where, when</i> — it'll be indexed into the LEARNINGS.md vector store.</div>
        </div>

        <div className="grid grid-2">
          <div className="field">
            <div className="field-label">Suggested replacement <span className="muted tiny">(optional)</span></div>
            <input className="input" placeholder="e.g. CareerVitals" value={replacement} onChange={e => setReplacement(e.target.value)} />
          </div>
          <div className="field">
            <div className="field-label">Suggested CPA <span className="muted tiny">(optional)</span></div>
            <input className="input" placeholder="$24.00" value={cpaAdjust} onChange={e => setCpaAdjust(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <div className="field-label">Confidence in this feedback</div>
          <UI.Slider value={confidence} min={1} max={5} step={1}
            onChange={setConfidence}
            fmt={(v) => ["Hunch", "Low", "Medium", "High", "Certain"][v - 1]} />
        </div>
      </div>
    </UI.Modal>
  );
}

// === Renders a multi-line runbook / note with structure: headers, numbered
// steps, bullets, and ⚠ warning callouts (used by How-to-activate & notes). ===
function RunbookText({ text }) {
  if (!text) return null;
  const lines = String(text).split(/\r?\n/).map(l => l.replace(/\s+$/, "")).filter(l => l.trim());
  if (lines.length <= 1 && !/^[-•*\d⚠]/.test((lines[0]||"").trim())) return <>{text}</>;
  const blocks = [];
  let cur = null; // {type:'ol'|'ul', items:[]}
  const flush = () => { cur = null; };
  for (const raw of lines) {
    const l = raw.trim();
    if (/^⚠/.test(l)) { flush(); blocks.push({ type: "warn", text: l.replace(/^⚠\uFE0F?\s*/, "") }); continue; }
    if (/^\d+[.)]\s+/.test(l)) {
      if (!cur || cur.type !== "ol") { cur = { type: "ol", items: [] }; blocks.push(cur); }
      cur.items.push(l.replace(/^\d+[.)]\s+/, "")); continue;
    }
    if (/^[-•*]\s+/.test(l)) {
      if (!cur || cur.type !== "ul") { cur = { type: "ul", items: [] }; blocks.push(cur); }
      cur.items.push(l.replace(/^[-•*]\s+/, "")); continue;
    }
    // header line (ends with ':' or is short ALL-CAPS) vs paragraph
    flush();
    const isHeader = /:$/.test(l) || (/^[A-Z0-9 &/-]{3,40}$/.test(l) && l === l.toUpperCase());
    blocks.push({ type: isHeader ? "h" : "p", text: l.replace(/:$/, "") });
  }
  return (
    <div className="runbook">
      {blocks.map((b, i) => {
        if (b.type === "warn") return <div key={i} className="runbook-warn">⚠ {b.text}</div>;
        if (b.type === "h") return <div key={i} className="runbook-h">{b.text}</div>;
        if (b.type === "p") return <div key={i} className="runbook-p">{b.text}</div>;
        const Tag = b.type === "ol" ? "ol" : "ul";
        return <Tag key={i} className="runbook-list">{b.items.map((it, j) => <li key={j}>{it}</li>)}</Tag>;
      })}
    </div>
  );
}

// === Client references with reporting-period tabs (3 / 6 / 12 / 24 mo) ===
const CLIENT_PERIODS = [
  { k: "3",  label: "3 mo" },
  { k: "6",  label: "6 mo" },
  { k: "12", label: "12 mo" },
  { k: "24", label: "24 mo" },
];
function ClientReferences({ pub, broad, liveCount, liveNames }) {
  const [period, setPeriod] = recUseState("12");
  // Count active clients per period so empty tabs are obvious
  const counts = recUseMemo(() => {
    const c = {};
    CLIENT_PERIODS.forEach(p => { c[p.k] = window.clientRefsFor(pub, broad, p.k).length; });
    return c;
  }, [pub, broad]);
  const refs = recUseMemo(() => window.clientRefsFor(pub, broad, period), [pub, broad, period]);
  const totalAll = recUseMemo(() => window.clientRefsFor(pub, broad).length, [pub, broad]);

  if (totalAll === 0) {
    return <div className="tiny muted">No client references for {pub} in this category.</div>;
  }

  const pmFmt = (m) => m != null ? `${Math.round(m)}%` : "—";

  return (
    <div className="trust-panel">
      <div className="trust-panel-head">
        🛡 Client references
        <span className="muted tiny" style={{ fontWeight: 400 }}>
          · clients that ran {pub} in this category
        </span>
      </div>
      {liveCount != null && liveCount > 0 && (
        <div className="trust-live">
          <b>{liveCount} client{liveCount === 1 ? "" : "s"} live in the last 3 months</b>
          {liveNames && <span className="names">· {liveNames}</span>}
        </div>
      )}
      <div className="period-tabs">
        {CLIENT_PERIODS.map(p => (
          <button key={p.k}
            className={`period-tab ${period === p.k ? "on" : ""}`}
            onClick={() => setPeriod(p.k)}>
            {p.label}
            <span className="period-count">{counts[p.k]}</span>
          </button>
        ))}
      </div>
      {refs.length === 0 ? (
        <div className="tiny muted" style={{ padding: "10px 2px" }}>
          No clients were active on {pub} in the last {CLIENT_PERIODS.find(p => p.k === period).label}.
        </div>
      ) : (
        <div className="trust-table wide">
          <div className="trust-row trust-head">
            <span>Client</span><span>Applies</span><span>Clicks</span>
            <span>Net spend</span><span>Gross spend</span><span>Margin</span>
            <span>CPC</span><span>CPA</span><span>ACS</span><span>Last active</span>
          </div>
          {refs.map((c, i) => {
            const p = window.clientRefPeriod(c, period);
            return (
              <div className="trust-row" key={i}>
                <span className="cn" title={c.note || undefined}>{c.cn || "—"}</span>
                <span>{p.ap != null ? Math.round(p.ap).toLocaleString() : "—"}</span>
                <span>{p.ck != null ? Math.round(p.ck).toLocaleString() : "—"}</span>
                <span>{fmtUSDI(p.ns)}</span>
                <span>{fmtUSDI(p.gs)}</span>
                <span>{pmFmt(p.mg)}</span>
                <span>{fmtUSD(p.cpc)}</span>
                <span className="cpa">{fmtUSD(p.cpa)}</span>
                <span title={c.acs != null ? `Client ACS ${c.acs}` : undefined}>{c.ab != null ? `B${c.ab}` : "—"}</span>
                <span className="muted">{c.lm || "—"}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// === A single row in the recommendations table ===
function PublisherRow({ row, view, clientACS, broad, decision, ctx, onDecide, onComment, selected, onSelect, expanded, onExpand, clientsExpanded, onClientsExpand, highlight, learnings, conflictInfo }) {
  const [bgRGB, fg] = UI.pubColor(row.p);
  const rejected = decision && decision.action === "reject";
  const strongOverride = (learnings || []).find(l => (l.action === "reject" || l.action === "modify") && (l.confidence || 0) >= 4);
  const conflict = conflictInfo && conflictInfo.conflict;

  // Resolved CPA values
  const adjCpa = row.adjCpa;
  const baseCpa = row.cpa1 != null ? row.cpa1 : row.cpa;
  const catCpa = window.projectCategoryCPA ? window.projectCategoryCPA(row.ccpa, clientACS) : row.ccpa;
  const delta = baseCpa ? (adjCpa - baseCpa) / baseCpa : null;
  const cpc = adjCPC(row);
  const refCount = broad ? window.clientRefsFor(row.p, broad).length : 0;
  const profile = window.publisherProfile ? window.publisherProfile(row.p) : null;
  const [profileOpen, setProfileOpen] = recUseState(false);
  const [openSec, setOpenSec] = recUseState({});   // collapsible Details sub-sections
  const toggleSec = (k) => setOpenSec(s => ({ ...s, [k]: !s[k] }));

  let cpaPct = 0.5;
  if (ctx && ctx.cpaMin != null && ctx.cpaMax != null && ctx.cpaMax > ctx.cpaMin && adjCpa != null) {
    cpaPct = Math.max(0, Math.min(1, (adjCpa - ctx.cpaMin) / (ctx.cpaMax - ctx.cpaMin)));
  }

  const displayRank = row.or;
  const altRank     = null;
  const medal = rankMedal(displayRank);
  const tags = buildTags({ ...row, adjCpa }, ctx);

  const qT = signalTone(row.qd);
  const vT = signalTone(row.vd);
  const cT = signalTone(row.cd);

  const ttlT = ttlTone(row.tgo);

  return (
    <>
    <tr className={`${rejected ? "is-rejected" : ""} ${strongOverride ? "has-override" : ""}`} style={highlight ? { background: "var(--primary-50)", transition: "background .8s" } : undefined}>
      <td style={{ width: 38 }}>
        <button className={`row-check ${selected ? "on" : ""}`} onClick={() => onSelect(!selected)} aria-label="select row">
          {selected && <UI.Icon.Check />}
        </button>
      </td>
      {/* Rank */}
      <td style={{ width: 52 }}>
        {displayRank != null ? (
          <div className={`rank ${medal || ""}`}>#{displayRank}</div>
        ) : (
          <div className="rank rank-x">—</div>
        )}
      </td>

      {/* Publisher */}
      <td>
        <div className="pub-cell">
          <div className="pub-icon" style={{ background: bgRGB, color: fg }}>{UI.pubInitial(row.p)}</div>
          <div className="pub-cell-body">
            <div className="pub-name">
              <span className="pub-name-text">{row.p}</span>
              {row.ea && <span className="ea-dot" title="EasyApply available">⚡</span>}
              {row._rule && (
                <span className={`supply-note-pill ${row._rule.tone}`} title={`Supply team: ${row._rule.note}`}>
                  {row._rule.kind === "restrict" ? "◆" : row._rule.tone === "warn" ? "⚠" : "ⓘ"} {row._rule.short}
                </span>
              )}
            </div>
            <div className="pub-meta">
              {row._bidTypes && row._bidTypes.length ? row._bidTypes.join(" · ") : (row.b || "—")}
              {row._src === "major" && row._fromBroad && (
                <span className="muted" title={`Pulled from sibling broad "${row._fromBroad}"`}> · ↗ {row._fromBroad}</span>
              )}
            </div>
            {(conflict || strongOverride || (learnings && learnings.length > 0)) && (
              <div className="pub-flags">
                {conflict ? (
                  <button className="learnings-pill warn" onClick={(e) => { e.stopPropagation(); onExpand(true); }}
                    title={`CSEs disagree: ${conflictInfo.rejects} reject / ${conflictInfo.accepts} accept`}>
                    ⚖ Disagreement
                  </button>
                ) : strongOverride && (
                  <button className="learnings-pill warn" onClick={(e) => { e.stopPropagation(); onExpand(true); }}
                    title={`${strongOverride.authorName || "A CSE"} flagged this`}>
                    ✎ CSE flag
                  </button>
                )}
                {learnings && learnings.length > 0 && (() => {
                  const supplyN = learnings.filter(l => l.source === "supply_team").length;
                  const cseN = learnings.length - supplyN;
                  return (
                    <>
                      {supplyN > 0 && (
                        <button className="learnings-pill supply" onClick={(e) => { e.stopPropagation(); onExpand(true); }}
                          title="Supply-team note on this publisher">
                          🛡 {supplyN} Supply note{supplyN === 1 ? "" : "s"}
                        </button>
                      )}
                      {cseN > 0 && (
                        <button className="learnings-pill" onClick={(e) => { e.stopPropagation(); onExpand(true); }}
                          title="Past CSE notes on this publisher">
                          🧠 {cseN} CSE note{cseN === 1 ? "" : "s"}
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      </td>

      {/* Fit — Quality / Volume / CPA-competitiveness as quiet dots */}
      <td>
        <div className="fit-dots" title={`Quality: ${signalShortLabel(row.qd)}   ·   Volume: ${signalShortLabel(row.vd)}   ·   CPA competitiveness: ${signalShortLabel(row.cd)}`}>
          <span className={`fit-dot t-${qT}`}>Q</span>
          <span className={`fit-dot t-${vT}`}>V</span>
          <span className={`fit-dot t-${cT}`}>$</span>
        </div>
      </td>

      {/* CPA — the headline number */}
      <td className="num" style={{ textAlign: "right" }}>
        <div className="cpa-hero">{fmtUSD(adjCpa)}</div>
        <div className="cpa-sub">
          {cpc != null && <span>CPC {fmtUSD(cpc)}</span>}
        </div>
      </td>

      {/* Net spend (12mo) — the scale signal */}
      <td className="num" style={{ textAlign: "right" }}>
        <div className="vol-num">{row.n12 != null ? fmtUSDI(row.n12) : "—"}</div>
        <div className="tiny muted">net spend · 12mo</div>
        {refCount > 0 ? (
          <button className="ref-trigger" onClick={() => onClientsExpand(!clientsExpanded)}
            title="See client-level performance for this publisher">
            🛡 {refCount} client{refCount === 1 ? "" : "s"} {clientsExpanded ? "▾" : "▸"}
          </button>
        ) : row.ncl != null ? (
          <div className="tiny muted" style={{ marginTop: 4 }}>{row.ncl} client{row.ncl===1?"":"s"}</div>
        ) : null}
      </td>
      <td>
        <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
          {decision ? (
            <>
              <UI.Badge tone={decision.action === "accept" ? "good" : decision.action === "reject" ? "bad" : "warn"}>
                {decision.action === "accept" ? "✓ Accepted" : decision.action === "reject" ? "Rejected" : "Modified"}
              </UI.Badge>
              <button className="btn ghost sm" onClick={() => onDecide(null)}>Undo</button>
            </>
          ) : (
            <>
              <button className="btn sm" onClick={() => onDecide({ action: "accept" })} title="Accept this publisher">
                <UI.Icon.Check /> Accept
              </button>
              <button className="btn sm danger" onClick={() => onComment("reject")} title="Reject — requires comment">
                <UI.Icon.X />
              </button>
              {strongOverride ? (
                <button className="btn sm" style={{ borderColor: "var(--accent-100)", color: "var(--accent)" }}
                  onClick={() => onComment("modify")} title="An earlier CSE flagged this — challenge their take">
                  💬 Question this
                </button>
              ) : (
                <button className="btn sm" onClick={() => onComment("modify")} title="Comment / suggest change">
                  <UI.Icon.Message />
                </button>
              )}
              <button className={`btn sm ${expanded ? "primary" : ""}`} onClick={() => onExpand(!expanded)} title="Show all operational details for this publisher">
                {expanded ? <><UI.Icon.ChevronDown /> Hide details</> : <><UI.Icon.Info /> Details</>}
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
    {clientsExpanded && (
      <tr className="expander">
        <td colSpan={7}>
          <div className="expander-clients">
            <ClientReferences pub={row.p} broad={broad} liveCount={row.ncl} liveNames={row.cl} />
          </div>
        </td>
      </tr>
    )}
    {expanded && (
      <tr className="expander">
        <td colSpan={7}>
          <div className="expander-inner">
            {profile && (
              <div className="det-item det-profile" style={{ gridColumn: "1 / -1" }}>
                <div className="det-profile-head">
                  <span className="kb-pf-avatar" style={{ width: 24, height: 24, fontSize: 12, borderRadius: 7 }}>{row.p[0]}</span>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>Publisher profile</span>
                  {profile.status && <span className={`badge ${/active|live/i.test(profile.status) ? "good" : /onboard|new|progress/i.test(profile.status) ? "warn" : "neutral"}`} style={{ fontSize: 10 }}>{profile.status}</span>}
                  {window.profileSeverity && window.profileSeverity(profile) && (
                    <span style={{ fontSize: 12, marginLeft: "auto" }} title="Has supply-team risk flags">{window.profileSeverity(profile) === "hard" ? "🔴 restriction" : "🟡 caution"}</span>
                  )}
                </div>
                {profile.value_prop && <div className="det-profile-vp">{profile.value_prop}</div>}
                <button className="det-profile-btn" onClick={() => setProfileOpen(true)}>📄 View full profile</button>
              </div>
            )}
            {learnings && learnings.length > 0 && (
              <div className="learnings-block">
                <div className="head">
                  {learnings.every(l => l.source === "supply_team")
                    ? `🛡 Supply notes on ${row.p} (${learnings.length})`
                    : learnings.some(l => l.source === "supply_team")
                    ? `Notes on ${row.p} (${learnings.length})`
                    : `🧠 Past CSE notes on ${row.p} (${learnings.length})`}
                </div>
                {learnings.slice(0, 4).map(l => (
                  <div key={l.id} className="learn-item">
                    <div className="learn-item-meta">
                      <UI.Badge tone={l.source === "supply_team" ? "neutral" : l.action === "reject" ? "bad" : l.action === "modify" ? "warn" : "good"}>
                        {l.source === "supply_team" ? "🛡 Supply note" : l.action === "reject" ? "Rejected" : l.action === "modify" ? "Modified" : "Accepted"}
                      </UI.Badge>
                      <span className="match-score">match {Math.round(l._score)}</span>
                      <span><b style={{ color: "var(--ink-1)" }}>{l.company}</b>{l.brandTier != null ? ` · Tier ${l.brandTier}` : ""}{l.acs != null ? ` · ACS ${l.acs}` : ""}</span>
                      <span style={{ marginLeft: "auto" }}>{new Date(l.ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                    </div>
                    {l.reasons && l.reasons.length > 0 && (
                      <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                        {l.reasons.map(r => <span key={r} className="badge neutral" style={{ fontSize: 10 }}>{r}</span>)}
                      </div>
                    )}
                    {l.comment && <div className="learn-item-comment"><RunbookText text={l.comment} /></div>}
                    {(l.replacement || l.cpaAdjust) && (
                      <div className="learn-item-foot">
                        {l.replacement && <span>→ replacement: <b>{l.replacement}</b></span>}
                        {l.cpaAdjust && <span>→ CPA: <b>{l.cpaAdjust}</b></span>}
                        <span style={{ marginLeft: "auto" }}>confidence: <b>{["Hunch","Low","Medium","High","Certain"][(l.confidence||3) - 1]}</b></span>
                      </div>
                    )}
                  </div>
                ))}
                {learnings.length > 4 && (
                  <div className="tiny muted" style={{ textAlign: "center" }}>
                    +{learnings.length - 4} more — see Knowledge base tab
                  </div>
                )}
              </div>
            )}
            <div className="det-item" style={{ gridColumn: "1 / -1" }}>
              <div className="k">💰 Economics <span className="muted" style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>· at this client's ACS</span></div>
              <div className="v">
                <div className="econ-grid">
                  <div><span className="econ-k">CPA</span><span className="econ-v">{fmtUSD(adjCpa)}</span></div>
                  <div><span className="econ-k">CPC</span><span className="econ-v">{fmtUSD(cpc)}</span></div>
                  {catCpa != null && <div><span className="econ-k">Category avg CPA</span><span className="econ-v">{fmtUSD(catCpa)}</span></div>}
                  {row.n12 != null && <div><span className="econ-k">Net spend (12mo)</span><span className="econ-v">{fmtUSDI(row.n12)}</span></div>}
                  {(() => { const w = window.cpaTrustWidth(row); return (
                    <div><span className="econ-k">CPA confidence</span><span className="econ-v">±{(w*100).toFixed(0)}%</span></div>
                  ); })()}
                </div>
              </div>
            </div>
            <div className="det-item">
              <div className="k"><UI.Icon.Clock /> Time to go live</div>
              <div className={`v ${row.tgo ? "" : "muted"}`}>{row.tgo || "Not specified"}</div>
            </div>
            <div className="det-item">
              <div className="k">🔌 Integration type</div>
              <div className={`v ${row.tin ? "" : "muted"}`}>{row.tin || "Not specified"}</div>
            </div>
            <div className="det-item">
              <div className="k">💵 Bid types available</div>
              <div className="v">
                {row._bidTypes && row._bidTypes.length > 0 ? (
                  <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
                    {row._bidTypes.map(bt => (
                      <span key={bt} className="badge ok" style={{ fontSize: 11 }}>{bt}</span>
                    ))}
                  </div>
                ) : (
                  <span className="muted">{row.b || "Not specified"}</span>
                )}
              </div>
            </div>
            <div className="det-item">
              <div className="k">⚡ EasyApply available</div>
              <div className={`v ${row.ea != null ? "" : "muted"}`}>
                {row.ea ? "Yes — EasyApply enabled" : row.ea === false || row.ea === 0 ? "No — standard apply flow" : "Not specified"}
              </div>
            </div>
            <div className="det-item">
              <div className="k">↔️ Expansion strategy</div>
              <div className={`v ${row.exp ? "" : "muted"}`}>{row.exp || "Not specified"}</div>
            </div>
            <div className="det-item">
              <div className="k">💰 Margin strategy</div>
              <div className={`v ${row.mar ? "" : "muted"}`}>{row.mar || "Not specified"}</div>
            </div>
            <div className="det-item">
              <div className="k">📞 Communication mode</div>
              <div className={`v ${row.com ? "" : "muted"}`}>{row.com || "Email (default)"}</div>
            </div>
            {row.stn && (
              <div className="det-item det-collapse supply-note-block" style={{ gridColumn: "1 / -1" }}>
                <button className="det-collapse-head" onClick={() => toggleSec("stn")} aria-expanded={!!openSec.stn}>
                  <span className={`det-collapse-chev ${openSec.stn ? "open" : ""}`}>›</span>
                  <span className="det-collapse-title">🛡️ Supply-team notes</span>
                  <span className="supply-note-tag">what the supply team knows about {row.p} here</span>
                </button>
                {openSec.stn && <div className="supply-note-body det-collapse-body"><RunbookText text={row.stn} /></div>}
              </div>
            )}
            <div className="det-item det-collapse" style={{ gridColumn: "1 / -1" }}>
              <button className="det-collapse-head" onClick={() => toggleSec("act")} aria-expanded={!!openSec.act}>
                <span className={`det-collapse-chev ${openSec.act ? "open" : ""}`}>›</span>
                <span className="det-collapse-title">▶️ How to activate</span>
                {!row.act && <span className="supply-note-tag">not recorded</span>}
              </button>
              {openSec.act && (
                <div className={`v det-collapse-body ${row.act ? "" : "muted"}`}>
                  {row.act ? <RunbookText text={row.act} /> : "No activation runbook recorded — reach out to publisher ops on the channel above."}
                </div>
              )}
            </div>
          </div>
          {profileOpen && profile && window.ProfileDetail && (
            <div className="modal-scrim" onClick={() => setProfileOpen(false)}>
              <div className="kb-pf-modal" onClick={e => e.stopPropagation()}>
                {React.createElement(window.ProfileDetail, { profile, onClose: () => setProfileOpen(false) })}
              </div>
            </div>
          )}
        </td>
      </tr>
    )}
    </>
  );
}

// === RAG DIFF preview modal ===
function DiffPreviewModal({ batch, client, mapping, acs, onClose, onCommit }) {
  const date = new Date().toISOString().slice(0, 10);
  const lmd = recUseMemo(() => {
    const lines = [];
    const ctxClient = client ? client.company : "(no client)";
    const ctxTier = client ? client.brandTier : "—";
    const ctxAcs = acs != null ? acs.toFixed(2) : "n/a";
    const ctxEa = client ? (client.ea ? "on" : "off") : "n/a";
    lines.push(`### ${date} · ${ctxClient} · ${mapping.broad}`);
    lines.push(`> ACS ${ctxAcs} · Tier ${ctxTier} · EA ${ctxEa} · ${batch.length} feedback item${batch.length===1?"":"s"}`);
    lines.push("");
    for (const f of batch) {
      const verb = f.action === "reject" ? "Rejected" : "Modified";
      lines.push(`- **${verb} ${f.publisher}** — ${f.feedback.reasons.join(", ") || "(no tags)"} · confidence ${["Hunch","Low","Medium","High","Certain"][f.feedback.confidence - 1]}`);
      if (f.feedback.comment) lines.push(`  - _"${f.feedback.comment}"_`);
      if (f.feedback.replacement) lines.push(`  - → suggested replacement: **${f.feedback.replacement}**`);
      if (f.feedback.cpaAdjust) lines.push(`  - → suggested CPA: **${f.feedback.cpaAdjust}**`);
    }
    return lines.join("\n");
  }, [batch, client, mapping, acs, date]);

  const xlsxDelta = recUseMemo(() => batch.map(f => {
    if (f.action === "reject") {
      return { sheet: "Recommendations", op: "update", where: `publisher_family="${f.publisher}" AND broad_occupation="${mapping.broad}"`, set: { feedback_count: "+1", feedback_negative: "+1", last_human_signal: date } };
    }
    const set = { feedback_count: "+1", last_human_signal: date };
    if (f.feedback.cpaAdjust) set.expert_cpa_override = f.feedback.cpaAdjust;
    if (f.feedback.replacement) set.suggested_alt_publisher = f.feedback.replacement;
    return { sheet: "Recommendations", op: "update", where: `publisher_family="${f.publisher}" AND broad_occupation="${mapping.broad}"`, set };
  }), [batch, mapping, date]);

  return (
    <UI.Modal title="Sync learnings to Google Sheet" onClose={onClose} wide foot={
      <>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={onCommit}>
          <UI.Icon.Check /> Commit · sync to sheet
        </button>
      </>
    }>
      <div className="col gap-lg">
        <div className="callout">
          <div className="callout-icon"><UI.Icon.Brain /></div>
          <div>
            Committing will <b>append one row per feedback item</b> to your <a href="https://docs.google.com/spreadsheets/d/1qCEQdpriRZEnXRspIU5usrbGAlIkMnPxgI1ddYD2zqM/edit" target="_blank" rel="noopener noreferrer" style={{ color: "var(--primary)" }}>learnings Google Sheet</a>
            {" "}via the Apps Script Web App endpoint. The RAG retriever surfaces these on similar contexts the next time someone runs a recommendation.
          </div>
        </div>
        <div>
          <div className="field-label" style={{ marginBottom: 8 }}>Rows to append <span className="muted tiny">(payload sent as JSON)</span></div>
          <div className="diff">
{`POST → script.google.com/macros/.../exec`}
{batch.map((f, i) => (
  <div key={i} style={{ marginTop: 8 }}>
    <span className="add">
      {JSON.stringify({
        company: client ? client.company : "(no client)",
        brandTier: client ? client.brandTier : null,
        acs: acs != null ? +acs.toFixed(2) : null,
        major: mapping.major,
        broad: mapping.broad,
        publisher: f.publisher,
        action: f.action,
        reasons: f.feedback.reasons,
        comment: f.feedback.comment,
        replacement: f.feedback.replacement || null,
        cpaAdjust: f.feedback.cpaAdjust || null,
        confidence: f.feedback.confidence,
      }, null, 2)}
    </span>
  </div>
))}
          </div>
        </div>
      </div>
    </UI.Modal>
  );
}

// === Recommendations screen ===
function RecommendationsScreen({ recs, client, mapping, country, acs, onRestart, onBackToMapping, onBackToClient, pushToast }) {
  const [decisions, setDecisions] = recUseState({});
  const [feedbackTarget, setFeedbackTarget] = recUseState(null);
  const [diffOpen, setDiffOpen] = recUseState(false);
  const [view, setView] = recUseState("overall");
  const [filter, setFilter] = recUseState({ ea: false, top: false, quick: false, safe: false });
  const [selected, setSelected] = recUseState({});
  const [expanded, setExpanded] = recUseState({});
  const [clientsOpen, setClientsOpen] = recUseState({});
  const [highlight, setHighlight] = recUseState(null);
  const [whatIfAcs, setWhatIfAcs] = recUseState(null);   // null = use real ACS
  const [page, setPage] = recUseState(1);
  const [showTools, setShowTools] = recUseState(false);
  const PER_PAGE = 10;
  // Reset to the first page when the list changes underneath us.
  recUseEffect(() => { setPage(1); }, [view, filter, mapping]);

  // Effective ACS that drives projected CPAs in the table
  const effAcs = whatIfAcs != null ? whatIfAcs : acs;

  // Get publisher lists per view, then enrich with projected CPAs
  const enrich = (rows) => rows.map(r => {
    const info = window.projectCPAInfo(r, effAcs);
    return { ...r, adjCpa: info.cpa, _cpaInfo: info };
  });
  const recOpts = { detail: mapping.detail || null };
  // Show ALL eligible (ranked) publishers in the category; only top thin
  // categories up to 8 from sibling broads. The UI paginates 10 per page.
  const overallRaw    = recUseMemo(() => enrich(window.topPublishers(mapping.major, mapping.broad, "overall", 9999, 8, recOpts)), [mapping, effAcs]);
  const specialisedRaw= recUseMemo(() => enrich(window.topPublishers(mapping.major, mapping.broad, "specialised", 9999, 8, recOpts)), [mapping, effAcs]);
  const usingDetail = !!(mapping.detail && window.detailRows(mapping.major, mapping.broad, mapping.detail));

  // === LLM scope check: defer restricted publishers whose note doesn't match
  // the actual job title (e.g. CourierGigs "drivers only" on a warehouse role). ===
  const [deferredLLM, setDeferredLLM] = recUseState({});   // publisher -> { reason, note }
  const [scopeChecking, setScopeChecking] = recUseState(false);
  recUseEffect(() => {
    const restricts = {};
    for (const r of [...overallRaw, ...specialisedRaw]) {
      if (r._rule && r._rule.kind === "restrict" && !r._rule.excluded) restricts[r.p] = r._rule.note;
    }
    const items = Object.entries(restricts).map(([publisher, note]) => ({ publisher, note }));
    if (!items.length) { setDeferredLLM({}); return; }
    let cancelled = false;
    setScopeChecking(true);
    window.checkRestrictionLLM(items, { title: mapping.query || mapping.broad, broad: mapping.broad, major: mapping.major })
      .then(res => {
        if (cancelled) return;
        const d = {};
        for (const [pub, v] of Object.entries(res)) if (v.outOfScope) d[pub] = { reason: v.reason, note: restricts[pub] };
        setDeferredLLM(d);
      })
      .finally(() => { if (!cancelled) setScopeChecking(false); });
    return () => { cancelled = true; };
  }, [mapping]);

  const isDeferred = (p) => !!deferredLLM[p];
  const overall     = recUseMemo(() => overallRaw.filter(r => !isDeferred(r.p)), [overallRaw, deferredLLM]);
  const specialised = recUseMemo(() => specialisedRaw.filter(r => !isDeferred(r.p)), [specialisedRaw, deferredLLM]);

  // Deferred publishers: supply-note exclusions (out of network, discontinued,
  // avoid, out-of-scope restrictions) PLUS title-mismatch deferrals from the LLM.
  const deferredList = recUseMemo(() => {
    const out = [], seen = new Set();
    const others = window.allInCategory(mapping.major, mapping.broad, [], { detail: mapping.detail });
    for (const r of others) {
      if (r._policyExcluded && r._rule && !seen.has(r.p)) {
        seen.add(r.p);
        out.push({ p: r.p, rule: r._rule, reason: r._reason, row: r, source: "policy" });
      }
    }
    const union = {};
    for (const r of [...overallRaw, ...specialisedRaw]) union[r.p] = r;
    for (const [pub, info] of Object.entries(deferredLLM)) {
      if (seen.has(pub)) continue;
      seen.add(pub);
      const row = union[pub];
      out.push({ p: pub, rule: row && row._rule, reason: info.reason || (row && row._rule && row._rule.label), note: info.note, row, source: "llm" });
    }
    return out;
  }, [mapping, deferredLLM, overallRaw, specialisedRaw]);

  const active = overall;

  // Apply filters
  const filtered = recUseMemo(() => {
    let r = active;
    if (filter.ea)    r = r.filter(x => x.ea);
    if (filter.quick) r = r.filter(x => x.tgo && (x.tgo.includes("4-12") || x.tgo.includes("24")));
    if (filter.safe)  r = r.filter(x => x.exp && (x.exp.toLowerCase().includes("no expansion") || x.exp.toLowerCase().includes("not to expand")));
    if (filter.top)   r = r.slice(0, 5);
    return r;
  }, [active, filter]);

  // Range ctx for spark + tags
  const ctx = recUseMemo(() => {
    const cpas = filtered.map(r => r.adjCpa).filter(v => v != null && !isNaN(v));
    if (cpas.length === 0) return {};
    return { cpaMin: Math.min(...cpas), cpaMax: Math.max(...cpas) };
  }, [filtered]);

  // Pagination — 10 per page
  const pageCount = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const safePage = Math.min(page, pageCount);
  const paged = recUseMemo(() => filtered.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE), [filtered, safePage]);

  const allUnion = recUseMemo(() => {
    const m = new Map();
    overall.forEach(r => { if (!m.has(r.p)) m.set(r.p, r); });
    return [...m.values()];
  }, [overall]);
  // Avg category CPA: prefer the category_expected_net_cpa benchmark (ACS-adjusted,
  // median across publishers). When that column is empty for this broad, fall back
  // to the median of the eligible publishers' own ACS-adjusted CPAs so the stat is
  // never blank.
  const median = (arr) => { const v = arr.filter(x => x != null && !isNaN(x)).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const avgCpaInfo = recUseMemo(() => {
    const bench = median(allUnion.map(r => window.projectCategoryCPA(r.ccpa, effAcs)));
    if (bench != null) return { value: bench, fallback: false };
    const pub = median(allUnion.map(r => r.adjCpa));
    return { value: pub, fallback: true };
  }, [allUnion, effAcs]);
  const avgCpa = avgCpaInfo.value;
  const fromMajorCount = overall.filter(r => r._src === "major").length;
  // No usable category data → fall back to country-level top publishers.
  // Triggered when the user picked "None of the above" in mapping, OR the matched
  // category has no category_expected_net_cpa benchmark at all.
  const categoryHasBenchmark = recUseMemo(() => allUnion.some(r => r.ccpa != null), [allUnion]);
  const showCountryFallback = !!mapping.noMatch || (allUnion.length === 0) || !categoryHasBenchmark;

  // === RAG retrieval — pull relevant past learnings for THIS context ===
  const ragCtx = recUseMemo(() => ({
    major: mapping.major,
    broad: mapping.broad,
    brandTier: client ? client.brandTier : null,
    location: mapping.answers ? mapping.answers.location : null,
  }), [mapping, client]);

  const allLearnings = recUseMemo(() => window.retrieveLearnings(ragCtx), [ragCtx]);

  // Conflicts: per-publisher action distribution
  const conflicts = recUseMemo(() => window.detectConflicts(allLearnings), [allLearnings]);

  // Index learnings by publisher for fast row-level lookup
  const learningsByPub = recUseMemo(() => {
    const m = {};
    for (const l of allLearnings) {
      if (!m[l.publisher]) m[l.publisher] = [];
      m[l.publisher].push(l);
    }
    return m;
  }, [allLearnings]);

  // High-confidence rejections specific to publishers in the current view
  const rejectionsInView = recUseMemo(() => {
    const ps = new Set(allUnion.map(r => r.p));
    return allLearnings.filter(l => l.action === "reject" && (l.confidence || 0) >= 4 && ps.has(l.publisher));
  }, [allLearnings, allUnion]);

  const acceptedCount = Object.values(decisions).filter(d => d.action === "accept").length;
  const rejectedCount = Object.values(decisions).filter(d => d.action !== "accept").length;
  const feedbackBatch = recUseMemo(() =>
    Object.entries(decisions)
      .filter(([_, d]) => d.action !== "accept" && d.feedback)
      .map(([publisher, d]) => ({ publisher, action: d.action, feedback: d.feedback })),
    [decisions]
  );
  const acceptedList = recUseMemo(() =>
    Object.entries(decisions).filter(([_, d]) => d.action === "accept").map(([p]) => p),
    [decisions]
  );

  // --- handlers ---
  const onDecide = (publisher, decision) => {
    setDecisions(d => {
      const n = { ...d };
      if (decision === null) delete n[publisher];
      else n[publisher] = decision;
      return n;
    });
    if (decision && decision.action === "accept") pushToast(`Accepted ${publisher}`);
  };
  const onComment = (publisher, action, row) => setFeedbackTarget({ publisher, action, row });

  const selPublishers = Object.keys(selected).filter(k => selected[k]);
  const bulkAccept = () => {
    selPublishers.forEach(p => {
      const row = filtered.find(x => x.p === p) || allUnion.find(x => x.p === p);
      onDecide(p, { action: "accept", row });
    });
    setSelected({});
    pushToast(`Accepted ${selPublishers.length} publisher${selPublishers.length===1?"":"s"}`);
  };
  const bulkReject = () => {
    if (selPublishers.length === 0) return;
    const p = selPublishers[0];
    const row = filtered.find(x => x.p === p) || allUnion.find(x => x.p === p);
    setFeedbackTarget({ publisher: p, action: "reject", row, bulk: selPublishers });
  };
  const allRowsSelected = paged.length > 0 && paged.every(r => selected[r.p]);
  const toggleAll = () => {
    if (allRowsSelected) setSelected({});
    else {
      const n = { ...selected }; paged.forEach(r => n[r.p] = true); setSelected(n);
    }
  };

  const commitKB = () => {
    for (const f of feedbackBatch) {
      window.appendKB({
        author: window.AUTH.user ? window.AUTH.user.email : null,
        authorName: window.AUTH.user ? window.AUTH.user.name : null,
        company: client ? client.company : "(no client)",
        brandTier: client ? client.brandTier : null,
        acs: acs != null ? +acs.toFixed(2) : null,
        major: mapping.major,
        broad: mapping.broad,
        location: mapping.answers ? mapping.answers.location : null,
        publisher: f.publisher,
        action: f.action,
        reasons: f.feedback.reasons,
        comment: f.feedback.comment,
        replacement: f.feedback.replacement,
        cpaAdjust: f.feedback.cpaAdjust,
        confidence: f.feedback.confidence,
        accepted: acceptedList,
      });
    }
    setDiffOpen(false);
    const n = feedbackBatch.length;
    pushToast(`${n} learning${n===1?"":"s"} committed · syncing to sheet…`);
    // Listen for sync confirmations
    let synced = 0, failed = 0;
    const handler = (ev) => {
      if (ev.detail && ev.detail.ok) synced++; else failed++;
      if (synced + failed >= n) {
        window.removeEventListener("kb-sync", handler);
        if (failed === 0) pushToast(`✓ All ${n} synced to Google Sheet`);
        else if (synced === 0) pushToast(`⚠ Sheet sync failed — saved locally`);
        else pushToast(`⚠ ${synced}/${n} synced — ${failed} failed`);
      }
    };
    window.addEventListener("kb-sync", handler);
    // Safety: stop listening after 12s
    setTimeout(() => window.removeEventListener("kb-sync", handler), 12000);
  };

  // --- render ---
  return (
    <div className="col gap-lg" style={{ gap: 20 }}>
      {/* Context bar — clean 4-tile layout */}
      <div className="card padless" style={{ padding: 14 }}>
        <div className="ctx-bar">
          <div className="ctx-bar-row">
            {/* Client tile */}
            {client ? (
              <div className="ctx-tile accent">
                <div className="ctx-k"><UI.Icon.Building /> Client</div>
                <div className="ctx-v" title={client.company}>{client.company || "(unnamed)"}</div>
                <div className="ctx-sub">
                  <UI.Badge tone="warn" dot>★ Tier {client.brandTier}</UI.Badge>
                  <span className="muted" style={{ marginLeft: 6 }}>
                    {client.tierSource === "lookup" ? "matched" : client.tierSource === "fuzzy" ? "fuzzy match" : client.tierSource === "auto-score" ? "auto-scored" : "default"}
                  </span>
                </div>
              </div>
            ) : (
              <div className="ctx-tile ctx-tile-empty">
                <div className="ctx-k"><UI.Icon.Building /> Client</div>
                <div className="ctx-v">Not set</div>
                <div>
                  <button className="btn ghost sm" style={{ padding: "3px 8px" }} onClick={onBackToClient}>
                    <UI.Icon.Plus /> Add for ACS-adjusted CPAs
                  </button>
                </div>
              </div>
            )}

            {/* Role tile — wider */}
            <div className="ctx-tile" style={{ flex: 2 }}>
              <div className="ctx-k"><UI.Icon.Briefcase /> Mapped role</div>
              <div className="ctx-v" title={mapping.broad}>{mapping.broad || (mapping.query ? `“${mapping.query}”` : "No category matched")}</div>
              <div className="ctx-sub" title={mapping.major}>
                {mapping.major || "Showing top US publishers — no category match"}
                {mapping.detail && <span style={{ marginLeft: 6 }}>· detail: <b style={{ color: "var(--ink-1)" }}>{mapping.detail}</b></span>}
                {usingDetail && (
                  <span className="badge ok" style={{ marginLeft: 8, fontSize: 10, padding: "1px 7px" }}
                    title="Numbers shown are at detail-occupation grain (Full table), not rolled up to broad">
                    detail-grain
                  </span>
                )}
              </div>
            </div>

            {/* Location tile */}
            {(() => {
              const loc = mapping.answers && mapping.answers.location;
              const label = loc
                ? (loc.remote ? "🏠 Remote"
                  : loc.anywhere ? "🌐 Work from anywhere"
                  : [loc.city, loc.state, loc.country].filter(Boolean).join(", "))
                : null;
              return (
                <div className={`ctx-tile ${label ? "" : "ctx-tile-empty"}`}>
                  <div className="ctx-k">📍 Location</div>
                  <div className="ctx-v">{label || "Not specified"}</div>
                  <div className="ctx-sub muted">
                    {label && (loc.remote || loc.anywhere)
                      ? "Captured for future region-aware recs"
                      : label
                      ? "Used for region scoping (city → state → country)"
                      : "Country-level data only"}
                  </div>
                </div>
              );
            })()}

            {/* ACS tile */}
            {acs != null ? (
              <div className="ctx-tile acs-tile">
                <div className="ctx-k"><UI.Icon.Gauge /> <UI.HoverDef term="ACS" /></div>
                <div className="ctx-acs-num">
                  {acs.toFixed(2)}
                  <span className="band" style={{
                    background: `var(--${window.acsBand(acs).tone === "good" ? "good-bg" : window.acsBand(acs).tone === "ok" ? "ok-bg" : window.acsBand(acs).tone === "warn" ? "warn-bg" : "bad-bg"})`,
                    color: `var(--${window.acsBand(acs).tone === "good" ? "good" : window.acsBand(acs).tone === "ok" ? "ok" : window.acsBand(acs).tone === "warn" ? "warn" : "bad"})`,
                  }}>
                    {window.acsBand(acs).name}
                  </span>
                </div>
                <div className="ctx-acs-bar">
                  <div className="fill" style={{
                    width: `${Math.min(100, Math.max(0, (acs - 1) / 4) * 100)}%`,
                    background: `var(--${window.acsBand(acs).tone === "good" ? "good" : window.acsBand(acs).tone === "ok" ? "primary" : window.acsBand(acs).tone === "warn" ? "warn" : "bad"})`,
                  }}></div>
                </div>
                <div className="ctx-sub muted">×{window.acsMult(acs).toFixed(2)} CPA multiplier</div>
              </div>
            ) : (
              <div className="ctx-tile ctx-tile-empty">
                <div className="ctx-k"><UI.Icon.Gauge /> <UI.HoverDef term="ACS" /></div>
                <div className="ctx-v">Not set</div>
                <div className="ctx-sub">CPAs shown raw from sheet</div>
              </div>
            )}
          </div>

          <div className="ctx-actions">
            <div className="spacer"></div>
            <button className="btn ghost sm" onClick={onBackToMapping}><UI.Icon.Back /> Different role</button>
            <button className="btn ghost sm" onClick={onBackToClient}>
              {client ? <><UI.Icon.Edit /> Edit client</> : <><UI.Icon.Plus /> Add client</>}
            </button>
            <button className="btn ghost sm" onClick={onRestart}><UI.Icon.Refresh /> Start over</button>
          </div>
        </div>
      </div>

      {/* Stats */}
      {showCountryFallback ? (
        <CountryFallback reason={mapping.noMatch ? "nomatch" : "noccpa"} />
      ) : (
      <>
      <div className="stats-strip">
        <div className="stat-cell">
          <div className="l">Publishers suggested</div>
          <div className="v">{allUnion.length}</div>
          <div className="sv">{overall.length} ranked publisher{overall.length === 1 ? "" : "s"}{fromMajorCount ? ` · ${fromMajorCount} from major-group fallback` : ""}</div>
        </div>
        <div className="stat-cell">
          <div className="l">Avg category CPA</div>
          <div className="v">{fmtUSD(avgCpa)}</div>
          <div className="sv">{avgCpaInfo.fallback
            ? `median of eligible publishers${effAcs != null ? ` · ACS ${effAcs.toFixed(2)}` : ""}`
            : `category benchmark${effAcs != null ? ` · adjusted for ACS ${effAcs.toFixed(2)}` : " · category_expected_net_cpa"}`}</div>
        </div>
        <div className="stat-cell">
          <div className="l">Accepted</div>
          <div className="v" style={{ color: acceptedCount ? "var(--good)" : undefined }}>{acceptedCount}</div>
          <div className="sv">{rejectedCount} rejected</div>
        </div>
        <div className="stat-cell">
          <div className="l">Captured learnings</div>
          <div className="v" style={{ color: feedbackBatch.length ? "var(--primary)" : undefined }}>{feedbackBatch.length}</div>
          <div className="sv">queued for KB write</div>
        </div>
      </div>

      {/* Optional planning tools — collapsed by default to keep the view calm */}
      {acs != null && (
        <div className="tools-bar">
          <button className="tools-toggle" onClick={() => setShowTools(s => !s)}>
            <span className={`tools-chev ${showTools ? "open" : ""}`}>›</span>
            {showTools ? "Hide planning tools" : "Planning tools"}
          </button>
          <span className="tiny muted">What-if ACS · smart picks for this category</span>
        </div>
      )}

      {showTools && acs != null && (
        <div className="card" style={{ padding: "14px 18px" }}>
          <div className="row" style={{ gap: 18, alignItems: "center" }}>
            <div style={{ minWidth: 200 }}>
              <div className="kicker" style={{ fontSize: 9, color: "var(--ink-3)" }}>What if</div>
              <div style={{ fontFamily: "var(--font-serif)", fontSize: 15, marginTop: 1 }}>
                ACS were <em style={{ fontStyle: "italic", color: "var(--accent)" }}>{effAcs.toFixed(2)}</em>?
              </div>
            </div>
            <div style={{ flex: 1 }}>
              <UI.Slider value={effAcs} min={1} max={5} step={0.05}
                onChange={(v) => setWhatIfAcs(v)}
                fmt={(v) => v.toFixed(2)} />
              <div className="row" style={{ justifyContent: "space-between", fontSize: 10, color: "var(--ink-3)", marginTop: 2 }}>
                <span>1.0 · Smooth</span>
                <span style={{ color: whatIfAcs == null ? "var(--accent)" : undefined, fontWeight: 600 }}>
                  ↑ Actual {acs.toFixed(2)}
                </span>
                <span>5.0 · Critical</span>
              </div>
            </div>
            <div className="tiny muted" style={{ minWidth: 140, textAlign: "right" }}>
              {whatIfAcs != null && Math.abs(whatIfAcs - acs) > 0.01 ? (
                <>
                  CPAs shifted{" "}
                  <b style={{ color: whatIfAcs > acs ? "var(--bad)" : "var(--good)" }}>
                    {(((window.acsMult(effAcs) / window.acsMult(acs)) - 1) * 100).toFixed(0)}%
                  </b>
                  {" "}vs actual
                </>
              ) : "Drag to see the impact"}
            </div>
            {whatIfAcs != null && (
              <button className="btn ghost sm" onClick={() => setWhatIfAcs(null)}>Reset</button>
            )}
          </div>
        </div>
      )}

      {/* Playbook */}
      {showTools && (
      <Playbook rows={allUnion} onJump={(p) => {
        // Switch to the ranking tab, then highlight + expand it
        setView("overall");
        setExpanded(e => ({ ...e, [p]: true }));
        setHighlight(p);
        setTimeout(() => setHighlight(null), 1200);
      }} />
      )}

      {/* RAG memory banner — only when relevant past learnings exist */}
      {allLearnings.length > 0 && (
        <div className="rag-banner">
          <div className="rag-banner-icon">🧠</div>
          <div className="rag-banner-body">
            <div className="rag-banner-head">
              {allLearnings.length} past learning{allLearnings.length === 1 ? "" : "s"} informing this view
              {rejectionsInView.length > 0 && (
                <> · <span style={{ color: "var(--bad)" }}>{rejectionsInView.length} strong rejection{rejectionsInView.length === 1 ? "" : "s"}</span> on publishers below</>
              )}
            </div>
            <div className="rag-banner-sub">
              {(() => {
                const topPubs = [...new Set(allLearnings.slice(0, 5).map(l => l.publisher))];
                return <>From your KB: <b>{topPubs.join(", ")}</b>. Open any row's details to see the comments.</>;
              })()}
            </div>
          </div>
          <div className="rag-banner-actions">
            <button className="btn ghost sm" onClick={() => {
              const ex = {};
              for (const l of allLearnings) ex[l.publisher] = true;
              setExpanded(prev => ({ ...prev, ...ex }));
              pushToast(`Expanded ${Object.keys(ex).length} publisher${Object.keys(ex).length===1?"":"s"} with notes`);
            }}>
              <UI.Icon.ChevronDown /> Expand all noted
            </button>
          </div>
        </div>
      )}

      {/* Tabs + filter bar */}
      <div className="card padless">
        <div style={{ padding: "16px 18px 4px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
          <div className="tabs">
            <button className={`tab ${view === "overall" ? "on" : ""}`} onClick={() => setView("overall")}>
              Recommended publishers <span className="tab-count">{overall.length}</span>
            </button>
            <button className={`tab ${view === "deferred" ? "on" : ""}`} onClick={() => setView("deferred")}>
              Deferred publishers <span className="tab-count">{deferredList.length}{scopeChecking ? "…" : ""}</span>
            </button>
            <button className={`tab ${view === "external" ? "on" : ""}`} onClick={() => setView("external")}>
              External publishers
            </button>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {view === "deferred" ? (
              <span className="tiny muted">{deferredList.length} publisher{deferredList.length === 1 ? "" : "s"} held back by supply-team notes{scopeChecking ? " · checking scope…" : ""}</span>
            ) : view === "external" ? (
              <span className="tiny muted">Names of external publishers used before for this major category</span>
            ) : (
              <span className="tiny muted">
                {filtered.length > 0
                  ? `${(safePage - 1) * PER_PAGE + 1}–${Math.min(safePage * PER_PAGE, filtered.length)} of ${filtered.length}${filtered.length !== active.length ? ` (filtered from ${active.length})` : ""}`
                  : `0 of ${active.length}`}
              </span>
            )}
          </div>
        </div>

        <div className="filter-bar" style={{ display: (view === "deferred" || view === "external") ? "none" : undefined }}>
          <span className="label">Filter</span>
          <button className={`chip ${filter.ea ? "on" : ""}`} onClick={() => setFilter(f => ({ ...f, ea: !f.ea }))}>
            ⚡ EasyApply
          </button>
          <button className={`chip ${filter.quick ? "on" : ""}`} onClick={() => setFilter(f => ({ ...f, quick: !f.quick }))}>
            🚀 Live in ≤24h
          </button>
          <button className={`chip ${filter.safe ? "on" : ""}`} onClick={() => setFilter(f => ({ ...f, safe: !f.safe }))}>
            🛡 No expansions
          </button>
          <button className={`chip ${filter.top ? "on" : ""}`} onClick={() => setFilter(f => ({ ...f, top: !f.top }))}>
            ⭐ Top 5
          </button>
          {(filter.ea || filter.top || filter.quick || filter.safe) && (
            <button className="btn ghost sm" onClick={() => setFilter({ ea: false, top: false, quick: false, safe: false })}>Clear</button>
          )}
          {selPublishers.length > 0 && (
            <>
              <span style={{ flex: 1 }}></span>
              <span className="tiny" style={{ fontWeight: 600 }}>{selPublishers.length} selected</span>
              <button className="btn sm primary" onClick={bulkAccept}>
                <UI.Icon.Check /> Accept selected
              </button>
              <button className="btn sm danger" onClick={bulkReject}>
                <UI.Icon.X /> Reject selected
              </button>
            </>
          )}
        </div>

        <div className="scroll-x">
          <table className="tbl">
            {view !== "deferred" && view !== "external" && (
            <thead>
              <tr>
                <th style={{ width: 38 }}>
                  <button className={`row-check ${allRowsSelected ? "on" : ""}`} onClick={toggleAll} aria-label="select all">
                    {allRowsSelected && <UI.Icon.Check />}
                  </button>
                </th>
                <th><UI.HoverDef term="overall rank">Rank</UI.HoverDef></th>
                <th style={{ minWidth: 240 }}>Publisher</th>
                <th title="Quality · Volume · CPA-competitiveness signals">Fit</th>
                <th style={{ textAlign: "right" }}>CPA</th>
                <th style={{ textAlign: "right" }}>Net spend<span className="th-sub"> 12mo</span></th>
                <th></th>
              </tr>
            </thead>
            )}
            <tbody>
              {view === "external" ? (
                <tr><td colSpan="7" style={{ padding: 0 }}>
                  <ExternalPanel major={mapping.major} country={country} />
                </td></tr>
              ) : view === "deferred" ? (
                <tr><td colSpan="7" style={{ padding: 0 }}>
                  <DeferredPanel list={deferredList} checking={scopeChecking} clientACS={effAcs} broad={mapping.broad} />
                </td></tr>
              ) : paged.length === 0 ? (
                <tr><td colSpan="7">
                  <div className="empty">
                    <p>No publishers match your filters.</p>
                  </div>
                </td></tr>
              ) : paged.map((r, i) => (
                <PublisherRow key={r.p + "-" + view + "-" + i}
                  row={r} view={view} clientACS={effAcs}
                  broad={mapping.broad}
                  decision={decisions[r.p]} ctx={ctx}
                  selected={!!selected[r.p]}
                  onSelect={(s) => setSelected(prev => ({ ...prev, [r.p]: s }))}
                  expanded={!!expanded[r.p]}
                  onExpand={(e) => setExpanded(prev => ({ ...prev, [r.p]: e }))}
                  clientsExpanded={!!clientsOpen[r.p]}
                  onClientsExpand={(e) => setClientsOpen(prev => ({ ...prev, [r.p]: e }))}
                  highlight={highlight === r.p}
                  learnings={learningsByPub[r.p] || []}
                  conflictInfo={conflicts[r.p]}
                  onDecide={(d) => onDecide(r.p, d ? { ...d, row: r } : null)}
                  onComment={(action) => onComment(r.p, action, r)} />
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {view !== "deferred" && view !== "external" && pageCount > 1 && (
          <div className="pager">
            <button className="btn ghost sm" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
              <UI.Icon.Back /> Prev
            </button>
            <div className="pager-pages">
              {Array.from({ length: pageCount }, (_, i) => i + 1)
                .filter(n => n === 1 || n === pageCount || Math.abs(n - safePage) <= 2)
                .map((n, idx, arr) => (
                  <React.Fragment key={n}>
                    {idx > 0 && n - arr[idx - 1] > 1 && <span className="pager-gap">…</span>}
                    <button className={`pager-num ${n === safePage ? "on" : ""}`} onClick={() => setPage(n)}>{n}</button>
                  </React.Fragment>
                ))}
            </div>
            <button className="btn ghost sm" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>
              Next <UI.Icon.Arrow />
            </button>
            <span className="tiny muted" style={{ marginLeft: "auto" }}>
              Page {safePage} of {pageCount} · {filtered.length} eligible publisher{filtered.length === 1 ? "" : "s"}
            </span>
          </div>
        )}

        {/* Footer legend */}
        {view !== "deferred" && view !== "external" && (
        <div style={{ padding: "12px 18px", borderTop: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div className="tiny muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className="signal-pill t-high"><span className="k">Q</span>Quality</span>
            <span className="signal-pill t-mid"><span className="k">V</span>Volume</span>
            <span className="signal-pill t-low"><span className="k">$</span>CPA</span>
            <span>← signal tones from supply repo (high / mid / low)</span>
          </div>
          <span className="tiny muted" style={{ marginLeft: "auto" }}>
            CPC is friction-invariant — same across ACS. CPA scales with ACS.
          </span>
        </div>
        )}
      </div>

      {/* Other publishers — what we didn't recommend, and why */}
      <OtherPublishers major={mapping.major} broad={mapping.broad} detail={mapping.detail} topShown={allUnion} deferred={deferredList} />
      </>
      )}

      {/* Budget allocation — only when something's accepted */}
      {acceptedCount > 0 && (
        <BudgetAllocation
          accepted={Object.entries(decisions).filter(([_,d]) => d.action === "accept").map(([p,d]) => d.row).filter(Boolean)}
          clientACS={effAcs}
        />
      )}

      {/* Action bar */}
      <div className="card">
        <div className="row between">
          <div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>Done reviewing?</div>
            <div className="muted tiny" style={{ marginTop: 4 }}>
              Accept All sends the accepted publishers to the campaign builder. Feedback rows update the knowledge base.
            </div>
          </div>
          <div className="row" style={{ position: "relative" }}>
            <ExportMenu accepted={Object.entries(decisions).filter(([_,d]) => d.action === "accept").map(([p,d]) => d.row).filter(Boolean)}
              mapping={mapping} client={client} acs={effAcs} pushToast={pushToast} />
            <button className="btn" disabled={feedbackBatch.length === 0} onClick={() => setDiffOpen(true)}>
              <UI.Icon.Brain /> Preview KB diff ({feedbackBatch.length})
            </button>
            <button className="btn primary" disabled={acceptedCount === 0} onClick={() => pushToast(`${acceptedCount} publisher${acceptedCount===1?"":"s"} sent to campaign builder`)}>
              <UI.Icon.Check /> Accept {acceptedCount > 0 ? acceptedCount : "all"} & continue
            </button>
          </div>
        </div>
      </div>

      {feedbackTarget && (
        <RowFeedback
          publisher={feedbackTarget.publisher}
          onClose={() => setFeedbackTarget(null)}
          onSubmit={(feedback) => {
            const targets = feedbackTarget.bulk || [feedbackTarget.publisher];
            setDecisions(d => {
              const n = { ...d };
              for (const p of targets) {
                const row = filtered.find(x => x.p === p) || allUnion.find(x => x.p === p) || feedbackTarget.row;
                n[p] = { action: feedbackTarget.action, row, feedback };
              }
              return n;
            });
            if (feedbackTarget.bulk) setSelected({});
            setFeedbackTarget(null);
            pushToast(`Feedback captured for ${targets.length} publisher${targets.length===1?"":"s"}`);
          }}
        />
      )}

      {diffOpen && (
        <DiffPreviewModal batch={feedbackBatch} client={client} mapping={mapping} acs={acs}
          onClose={() => setDiffOpen(false)}
          onCommit={commitKB} />
      )}
    </div>
  );
}

window.RecommendationsScreen = RecommendationsScreen;

// ===== COUNTRY-LEVEL FALLBACK — top US publishers when we lack category data =====
function CountryFallback({ reason }) {
  const [openPub, setOpenPub] = recUseState(null);
  const rows = recUseMemo(() => {
    const sm = window.PUBLISHER_SUMMARY || {};
    return Object.keys(sm)
      .filter(k => sm[k].rank != null && !sm[k].excluded)
      .sort((a, b) => sm[a].rank - sm[b].rank)
      .slice(0, 25)
      .map(k => ({ name: k, ...sm[k] }));
  }, []);
  const profileFor = (n) => window.publisherProfile ? window.publisherProfile(n) : null;

  return (
    <>
      <div className="country-fallback-banner">
        <div className="cfb-icon">🌐</div>
        <div>
          <div className="cfb-title">Not enough data to recommend publishers for this role</div>
          <div className="cfb-sub">
            {reason === "nomatch"
              ? "No matching supply category was selected."
              : "This category has no benchmark (category CPA) in the supply repo yet."}
            {" "}Here are the top-performing publishers across the US instead.
          </div>
        </div>
      </div>
      <div className="card padless">
        <div className="cf-head-row">Top publishers · United States <span className="muted">by overall rank · last 12 months</span></div>
        <table className="tbl cf-table">
          <thead>
            <tr>
              <th style={{ width: 52 }}>Rank</th>
              <th>Publisher</th>
              <th style={{ textAlign: "right" }}>Net spend · 12mo</th>
              <th style={{ textAlign: "right" }}>Blended CPA</th>
              <th style={{ textAlign: "right" }}>Categories</th>
              <th>Integration</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const hasProfile = !!profileFor(r.name);
              return (
                <tr key={r.name} className={hasProfile ? "cf-row clickable" : "cf-row"}
                  onClick={() => hasProfile && setOpenPub(r.name)}>
                  <td><div className="rank">#{r.rank}</div></td>
                  <td>
                    <div className="cf-pub">
                      <span className="cf-pub-name">{r.name}</span>
                      {r.ea && <span className="ea-dot" title="EasyApply">⚡</span>}
                      {hasProfile && <span className="cf-profile-hint">profile ›</span>}
                    </div>
                    <div className="tiny muted">{r.status || "—"}</div>
                  </td>
                  <td className="num" style={{ textAlign: "right" }}>{r.net_spend && r.net_spend["12"] != null ? fmtUSDI(r.net_spend["12"]) : "—"}</td>
                  <td className="num" style={{ textAlign: "right" }}>{r.cpa && r.cpa["12"] != null ? fmtUSD(r.cpa["12"]) : "—"}</td>
                  <td className="num" style={{ textAlign: "right" }}>{r.n_categories != null ? r.n_categories.toLocaleString() : "—"}</td>
                  <td className="tiny">{r.integration || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {openPub && window.ProfileDetail && profileFor(openPub) && (
        <div className="modal-scrim" onClick={() => setOpenPub(null)}>
          <div className="kb-pf-modal" onClick={e => e.stopPropagation()}>
            {React.createElement(window.ProfileDetail, { profile: profileFor(openPub), onClose: () => setOpenPub(null) })}
          </div>
        </div>
      )}
    </>
  );
}

// ===== OTHER PUBLISHERS — what we didn't recommend, and why =====
// (Supply-note exclusions live in the Deferred tab; this is the rest.)
function OtherPublishers({ major, broad, detail, topShown, deferred }) {
  const [open, setOpen] = recUseState(false);
  const deferredSet = recUseMemo(() => new Set((deferred || []).map(d => d.p)), [deferred]);
  const others = recUseMemo(() =>
    window.allInCategory(major, broad, topShown, { detail }).filter(o => !o._policyExcluded && !deferredSet.has(o.p)),
    [major, broad, detail, topShown, deferredSet]);
  if (others.length === 0) return null;
  return (
    <div className={`other-pubs ${open ? "open" : ""}`}>
      <div className="other-pubs-head" onClick={() => setOpen(!open)}>
        <h3>
          <em>{others.length} other publisher{others.length === 1 ? "" : "s"}</em> in this category
        </h3>
        <span className="tiny muted">
          Why they didn't make the cut
        </span>
        <span className="chev"><UI.Icon.ChevronDown /></span>
      </div>
      {open && (
        <div className="other-pubs-list fade-in">
          {others.map(r => (
            <div key={r.p} className="other-pub-row">
              <span className="name">{r.p}</span>
              <span className="reason">{r._reason}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ===== DEFERRED PUBLISHERS — held back by supply-team notes =====
// === External publishers tab ===
// External publishers Joveo has used before in the job's MAJOR category +
// selected country. Names only — the external data has no per-broad metrics.
function ExternalPanel({ major, country }) {
  const [state, setState] = recUseState({ loading: true, publishers: [], error: null });
  recUseEffect(() => {
    let cancelled = false;
    setState({ loading: true, publishers: [], error: null });
    window.loadExternalPublishers(major, country)
      .then((res) => { if (!cancelled) setState({ loading: false, publishers: res.publishers || [], error: null }); })
      .catch((e) => { if (!cancelled) setState({ loading: false, publishers: [], error: e.message }); });
    return () => { cancelled = true; };
  }, [major, country]);

  const { loading, publishers, error } = state;
  return (
    <div className="ext-panel">
      <div className="ext-panel-head">
        <h3>External publishers</h3>
        {!loading && !error && (
          <span className="tiny muted">
            {publishers.length} external publisher{publishers.length === 1 ? "" : "s"} used before for
            {" "}<b>{major || "this category"}</b> in <b>{country}</b>
          </span>
        )}
      </div>
      {loading ? (
        <div className="deferred-empty">Loading external publishers…</div>
      ) : error ? (
        <div className="deferred-empty">Couldn’t load external publishers: {error}</div>
      ) : publishers.length === 0 ? (
        <div className="deferred-empty">No external publishers on record for this category in {country}.</div>
      ) : (
        <div className="ext-chips">
          {publishers.map((p) => <span key={p} className="ext-chip">{p}</span>)}
        </div>
      )}
    </div>
  );
}

function DeferredPanel({ list, checking, clientACS, broad }) {
  if (checking && list.length === 0) {
    return (
      <div className="deferred-wrap">
        <div className="deferred-empty">Checking publisher scope against the job title…</div>
      </div>
    );
  }
  if (list.length === 0) {
    return (
      <div className="deferred-wrap">
        <div className="deferred-empty">No publishers deferred for this role — nothing held back by supply-team notes.</div>
      </div>
    );
  }
  const kindLabel = (rule, source) => {
    if (source === "llm") return "Out of scope for this job";
    if (!rule) return "Deferred";
    if (rule.kind === "exclude") return "Excluded";
    if (rule.kind === "avoid")   return "Avoid";
    if (rule.kind === "restrict") return "Out of scope";
    return "Note";
  };
  return (
    <div className="deferred-wrap">
      <div className="deferred-intro">
        These publishers are held back by <b>supply-team notes</b> for this role. Review the note before overriding.
      </div>
      {list.map(d => {
        const note = (d.rule && d.rule.note) || d.note;
        const tone = d.rule ? d.rule.tone : "warn";
        const row = d.row;
        return (
          <div key={d.p} className={`deferred-card ${tone}`}>
            <div className="deferred-card-main">
              <div className="deferred-pub">
                <span className="deferred-pub-name">{d.p}</span>
                <span className={`deferred-tag ${tone}`}>{kindLabel(d.rule, d.source)}</span>
                {d.source === "llm" && <span className="deferred-tag info">🤖 title check</span>}
              </div>
              {note && <div className="deferred-note">🛡 Supply note: <b>"{note}"</b></div>}
              {d.reason && d.reason !== note && <div className="deferred-reason">{d.reason}</div>}
            </div>
            {row && (
              <div className="deferred-stats">
                {row.cpa != null && <div><span className="k">realized CPA</span><span className="v">{fmtUSD(row.cpa)}</span></div>}
                {row.da != null && <div><span className="k">applies/day</span><span className="v">{Math.round(row.da).toLocaleString()}</span></div>}
                {(row.or != null) && <div><span className="k">would rank</span><span className="v">#{row.or}</span></div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ===== BUDGET ALLOCATION =====
// Suggested daily spend per accepted publisher, based on volume × confidence × CPA.
// User can adjust the total. Read-only weighted split; CSE can override in MOJO.
function BudgetAllocation({ accepted, clientACS }) {
  const [totalBudget, setTotalBudget] = recUseState(2500);

  const weighted = recUseMemo(() => {
    const items = accepted.map(r => {
      const cpa = window.projectCPA(r, clientACS);
      const da = r.da || 0;
      const cf = r.cf === "high" ? 1 : r.cf === "medium" ? 0.7 : 0.45;
      const rs = r.rs != null ? r.rs / 100 : 0.5;
      const weight = da * cf * (0.5 + 0.5 * rs);
      const expCpa = cpa || 1;
      return { ...r, weight, expCpa };
    });
    const total = items.reduce((s, x) => s + x.weight, 0) || 1;
    return items.map(x => {
      const share = x.weight / total;
      const dailySpend = share * totalBudget;
      const expApplies = x.expCpa > 0 ? dailySpend / x.expCpa : 0;
      return { ...x, share, dailySpend, expApplies };
    }).sort((a, b) => b.share - a.share);
  }, [accepted, totalBudget, clientACS]);

  const totalApplies = weighted.reduce((s, x) => s + x.expApplies, 0);

  return (
    <div className="budget-card">
      <div className="kicker" style={{ marginBottom: 4 }}>Product suggestion</div>
      <h3>Daily <em>spend</em> allocation</h3>
      <p className="serial" style={{ margin: "4px 0 0 0", fontSize: 13 }}>
        Suggested split across accepted publishers, weighted by volume × confidence × reliability.
        Override in MOJO if your client's mix differs.
      </p>

      <div className="budget-input-row">
        <div>
          <div className="tiny muted" style={{ marginBottom: 2 }}>Daily budget</div>
          <span style={{ fontFamily: "var(--font-serif)", fontSize: 24, marginRight: 6, color: "var(--ink-3)" }}>$</span>
          <input className="budget-input" type="number" min="100" step="100"
            value={totalBudget}
            onChange={e => setTotalBudget(Math.max(0, +e.target.value || 0))} />
        </div>
        <div style={{ marginLeft: "auto", textAlign: "right" }}>
          <div className="tiny muted">Expected applies/day</div>
          <div style={{ fontFamily: "var(--font-serif)", fontSize: 28, fontVariantNumeric: "tabular-nums" }}>
            ≈ {Math.round(totalApplies).toLocaleString()}
          </div>
        </div>
      </div>

      <div>
        {weighted.map(x => (
          <div key={x.p} className="budget-pub-row">
            <div className="name" style={{ fontWeight: 600 }}>{x.p}</div>
            <div className="budget-bar-wrap">
              <div className="budget-bar" style={{ width: `${x.share * 100}%` }}></div>
            </div>
            <div className="budget-pub-pct">{(x.share * 100).toFixed(0)}%</div>
            <div className="budget-pub-amt">${Math.round(x.dailySpend).toLocaleString()}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ===== EXPORT MENU =====
function ExportMenu({ accepted, mapping, client, acs, pushToast }) {
  const [open, setOpen] = recUseState(false);

  const buildMarkdown = () => {
    const lines = [];
    lines.push(`# Publisher recommendations — ${mapping.broad}`);
    lines.push("");
    lines.push(`> ${client ? client.company : "(no client)"} · Tier ${client ? client.brandTier : "—"} · ACS ${acs != null ? acs.toFixed(2) : "n/a"}`);
    lines.push("");
    lines.push("| Publisher | Bid type | Adj. CPA | Apply vol/day | Time to live |");
    lines.push("|---|---|---|---|---|");
    for (const r of accepted) {
      const cpa = window.projectCPA(r, acs);
      lines.push(`| ${r.p} | ${(r._bidTypes||[]).join(", ") || r.b || "—"} | $${cpa ? cpa.toFixed(2) : "—"} | ${r.da ? Math.round(r.da) : "—"} | ${r.tgo || "—"} |`);
    }
    return lines.join("\n");
  };

  const buildCSV = () => {
    const lines = ["publisher,bid_type,adj_cpa,daily_applies,time_to_go_live"];
    for (const r of accepted) {
      const cpa = window.projectCPA(r, acs);
      const bts = (r._bidTypes||[]).join("; ") || (r.b || "");
      lines.push(`"${r.p}","${bts}",${cpa ? cpa.toFixed(2) : ""},${r.da ? Math.round(r.da) : ""},"${r.tgo || ""}"`);
    }
    return lines.join("\n");
  };

  const copy = (text, label) => {
    navigator.clipboard.writeText(text).then(
      () => pushToast(`Copied as ${label}`),
      () => pushToast("Copy failed")
    );
    setOpen(false);
  };

  if (accepted.length === 0) return null;

  return (
    <div style={{ position: "relative" }}>
      <button className="btn" onClick={() => setOpen(!open)}>
        Export ▾
      </button>
      {open && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 25 }} onClick={() => setOpen(false)}></div>
          <div className="export-menu fade-in">
            <button className="export-item" onClick={() => copy(buildMarkdown(), "markdown")}>
              <span>📋</span>
              <div className="label">
                Copy as markdown
                <div className="hint">Slack, tickets, proposals</div>
              </div>
            </button>
            <button className="export-item" onClick={() => copy(buildCSV(), "CSV")}>
              <span>📊</span>
              <div className="label">
                Copy as CSV
                <div className="hint">Paste into Sheets</div>
              </div>
            </button>
            <button className="export-item" onClick={() => {
              const md = buildMarkdown();
              const blob = new Blob([md], { type: "text/markdown" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url; a.download = `${mapping.broad.replace(/[^\w]/g, "_")}_recs.md`;
              a.click(); URL.revokeObjectURL(url);
              setOpen(false); pushToast("Markdown downloaded");
            }}>
              <span>⬇</span>
              <div className="label">
                Download .md
                <div className="hint">Save the recommendation summary</div>
              </div>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
