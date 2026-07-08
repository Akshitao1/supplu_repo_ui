// Google Sign-In + session identity.
// Pinned to joveo.com domain. Falls back to a dev "sign in as me" when no
// Google client ID is configured so the app is usable without a Google project.

window.AUTH = {
  user: null,                         // { email, name, picture, sub, hd, source: "google"|"dev" }
  listeners: new Set(),
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { for (const fn of this.listeners) try { fn(this.user); } catch {} },

  init() {
    // Try restore from localStorage
    try {
      const raw = localStorage.getItem("supplyrepo_user_v1");
      if (raw) {
        const u = JSON.parse(raw);
        if (u && u.email && u.email.toLowerCase().endsWith("@joveo.com")) {
          this.user = u;
        }
      }
    } catch {}
    this.emit();
  },

  // Called by Google sign-in callback
  handleGoogleResponse(response) {
    if (!response || !response.credential) return;
    try {
      const payload = JSON.parse(atob(response.credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload.hd !== "joveo.com") {
        alert("Sign-in is restricted to @joveo.com Google accounts.");
        return;
      }
      this.user = {
        email: payload.email,
        name:  payload.name,
        picture: payload.picture,
        sub: payload.sub,
        hd: payload.hd,
        source: "google",
      };
      localStorage.setItem("supplyrepo_user_v1", JSON.stringify(this.user));
      this.emit();
    } catch (e) {
      console.error("[auth] parse failed", e);
    }
  },

  // Dev fallback
  devSignIn(email) {
    if (!email || !email.toLowerCase().endsWith("@joveo.com")) {
      alert("Use a @joveo.com email.");
      return;
    }
    const initials = email.split("@")[0].split(".").map(s => s[0]).join("").toUpperCase().slice(0, 2);
    this.user = {
      email, name: email.split("@")[0].split(".").map(s => s[0].toUpperCase() + s.slice(1)).join(" "),
      picture: null, sub: "dev_" + email, hd: "joveo.com",
      source: "dev",
      initials,
    };
    localStorage.setItem("supplyrepo_user_v1", JSON.stringify(this.user));
    this.emit();
  },

  signOut() {
    this.user = null;
    localStorage.removeItem("supplyrepo_user_v1");
    if (window.google && window.google.accounts && window.google.accounts.id) {
      try { window.google.accounts.id.disableAutoSelect(); } catch {}
    }
    this.emit();
  },
};

// Initialize Google Sign-In once GSI loads
window.initGoogleSignIn = function () {
  if (!window.google || !window.google.accounts || !window.GOOGLE_CLIENT_ID) return;
  try {
    window.google.accounts.id.initialize({
      client_id: window.GOOGLE_CLIENT_ID,
      callback: (r) => window.AUTH.handleGoogleResponse(r),
      auto_select: true,
      cancel_on_tap_outside: false,
      hd: "joveo.com",
    });
  } catch (e) { console.warn("[auth] gsi init failed", e); }
};

// Render the official button into a container
window.renderGoogleSignInButton = function (el) {
  if (!window.google || !window.google.accounts || !el) return;
  try {
    window.google.accounts.id.renderButton(el, {
      type: "standard", theme: "filled_blue", size: "large",
      shape: "pill", text: "continue_with", logo_alignment: "left",
    });
  } catch (e) { console.warn("[auth] render failed", e); }
};

window.AUTH.init();
