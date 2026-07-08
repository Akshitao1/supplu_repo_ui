// Icons + small reusable UI primitives
const { useState: uiUseState, useEffect: uiUseEffect, useRef: uiUseRef, useMemo: uiUseMemo } = React;

const Icon = {
  Building: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 9h2M9 13h2M9 17h2M13 9h2M13 13h2M13 17h2"/></svg>,
  Gauge: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>,
  Briefcase: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>,
  Sparkles: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3z"/><path d="M19 14l.8 2.4L22 17l-2.2.6L19 20l-.8-2.4L16 17l2.2-.6L19 14z"/></svg>,
  Brain: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4a3 3 0 0 0-3 3v1a3 3 0 0 0-2 5 3 3 0 0 0 2 5v1a3 3 0 0 0 3 3 3 3 0 0 0 3-3V4a3 3 0 0 0-3 0z"/><path d="M15 4a3 3 0 0 1 3 3v1a3 3 0 0 1 2 5 3 3 0 0 1-2 5v1a3 3 0 0 1-3 3 3 3 0 0 1-3-3"/></svg>,
  Check: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  X: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  Edit: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  Message: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  Plus: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  Arrow: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>,
  Back: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>,
  Search: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  Star: () => <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  Info: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><circle cx="12" cy="8" r="0.5" fill="currentColor" stroke="none"/></svg>,
  Book: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>,
  Refresh: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  Trend: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 17 9 11 13 15 21 7"/><polyline points="14 7 21 7 21 14"/></svg>,
  Filter: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>,
  ChevronDown: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>,
  Lock: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  Clock: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  Doc: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>,
  Pages: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="13" height="18" rx="2"/><path d="M8 7h13M8 12h13M8 17h13"/></svg>,
};

// === Toggle ===
function Toggle({ on, onChange, label }) {
  return (
    <button className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)} type="button">
      <span className="toggle-track"><span className="toggle-knob"></span></span>
      {label && <span>{label}</span>}
    </button>
  );
}

// === Slider ===
function Slider({ value, min = 0, max = 10, step = 1, onChange, fmt }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="slider-wrap">
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(+e.target.value)}
        style={{ backgroundSize: `${pct}% 100%` }}
      />
      <span className="slider-val">{fmt ? fmt(value) : value}</span>
    </div>
  );
}

// === Badge ===
function Badge({ tone = "neutral", dot, children }) {
  return <span className={`badge ${tone} ${dot ? "dot" : ""}`}>{children}</span>;
}

// === Modal ===
function Modal({ title, onClose, children, foot, wide }) {
  uiUseEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { width: "min(720px, 92vw)" } : undefined}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose}><Icon.X /></button>
        </div>
        <div className="modal-body">{children}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>
  );
}

// === Toast ===
function ToastHost({ toasts }) {
  return (
    <div className="toast-wrap">
      {toasts.map(t => (
        <div key={t.id} className="toast">
          <Icon.Check /> {t.msg}
        </div>
      ))}
    </div>
  );
}

// === Autocomplete ===
function Autocomplete({ value, onChange, onPick, placeholder, getSuggestions, render }) {
  const [open, setOpen] = uiUseState(false);
  const [cur, setCur] = uiUseState(0);
  const wrapRef = uiUseRef(null);
  const items = uiUseMemo(() => (value && open ? getSuggestions(value).slice(0, 8) : []), [value, open, getSuggestions]);

  uiUseEffect(() => {
    const onClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div className="ac-wrap" ref={wrapRef}>
      <input
        className="input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setCur(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!open || items.length === 0) return;
          if (e.key === "ArrowDown") { setCur((cur + 1) % items.length); e.preventDefault(); }
          if (e.key === "ArrowUp") { setCur((cur - 1 + items.length) % items.length); e.preventDefault(); }
          if (e.key === "Enter") { onPick(items[cur]); setOpen(false); e.preventDefault(); }
          if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && items.length > 0 && (
        <div className="ac-list">
          {items.map((it, i) => (
            <div
              key={i}
              className={`ac-item ${i === cur ? "cur" : ""}`}
              onMouseEnter={() => setCur(i)}
              onMouseDown={(e) => { e.preventDefault(); onPick(it); setOpen(false); }}
            >
              {render(it)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// === ACS dial ===
function ACSDial({ value, tone }) {
  const pct = Math.max(0, Math.min(1, (value - 1) / 4)); // 1..5 -> 0..1
  const R = 42;
  const C = 2 * Math.PI * R;
  const dash = pct * C;
  const color = tone === "good" ? "var(--good)" : tone === "ok" ? "var(--primary)" : tone === "warn" ? "var(--warn)" : "var(--bad)";
  return (
    <div className="acs-dial">
      <svg viewBox="0 0 96 96">
        <circle className="ring-bg" cx="48" cy="48" r={R} />
        <circle
          className="ring-fg" cx="48" cy="48" r={R}
          stroke={color}
          strokeDasharray={`${dash} ${C}`}
        />
      </svg>
      <div className="acs-dial-center">
        <div>
          <div className="v">{value.toFixed(2)}</div>
          <div className="l">ACS</div>
        </div>
      </div>
    </div>
  );
}

// === Stepper ===
function Stepper({ steps, current }) {
  return (
    <div className="chapter-stepper">
      {steps.map((s, i) => {
        const isActive = i === current;
        const isDone = i < current;
        return (
          <div key={i} className={`chapter-step ${isActive ? "active" : ""} ${isDone ? "done" : ""}`}>
            <div className="chapter-step-num">{String(i + 1).padStart(2, "0")}</div>
            <div className="chapter-step-body">
              <div className="chapter-step-kicker">{isDone ? "Complete" : isActive ? "In progress" : "Up next"}</div>
              <div className="chapter-step-label">{s}</div>
            </div>
            {isDone && (
              <span className="chapter-step-check">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// === Pub initial (color + first letter) ===
function pubInitial(name) {
  if (!name) return "?";
  return name.split(/\s+/).filter(w => /[A-Za-z]/.test(w[0])).slice(0, 2).map(w => w[0].toUpperCase()).join("") || name[0].toUpperCase();
}
function pubColor(name) {
  const palette = [
    ["#e0e1fc", "#3c3ec8"],
    ["#dce8fd", "#1e60c8"],
    ["#fde4f0", "#a83a72"],
    ["#fce8e0", "#b85a2a"],
    ["#fff0c7", "#9b6e1c"],
    ["#d6f3e1", "#1f7a45"],
    ["#ece4ff", "#6c40c8"],
  ];
  let h = 0;
  for (let i = 0; i < (name||"").length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

window.UI = { Icon, Toggle, Slider, Badge, Modal, ToastHost, Autocomplete, ACSDial, Stepper, pubInitial, pubColor };

// === Glossary hover def ===
function HoverDef({ term, children }) {
  const [open, setOpen] = uiUseState(false);
  const def = (window.GLOSSARY || {})[term] || (window.GLOSSARY || {})[term.toLowerCase()];
  if (!def) return <>{children || term}</>;
  return (
    <span className="hover-def" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      {children || term}
      {open && (
        <span className="hover-def-pop">
          <span className="term-name">{term}</span>
          {def}
        </span>
      )}
    </span>
  );
}
window.UI.HoverDef = HoverDef;
