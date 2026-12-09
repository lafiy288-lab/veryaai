// =============================================================
// VEYRA AI — shared login state for every page.
// Needs: config.js and supabase-js loaded before this file.
// =============================================================
(function () {
  var cfg = window.VEYRA_CONFIG || {};
  var ready = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  var sb = ready ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

  function here() { return location.pathname.split("/").pop() + location.search + location.hash; }

  var Veyra = {
    ready: ready,
    sb: sb,
    cfg: cfg,

    /** Current session or null. */
    session: async function () {
      if (!sb) return null;
      var r = await sb.auth.getSession();
      return r.data.session;
    },

    /** Send to login if not signed in. Returns the session. */
    requireAuth: async function () {
      var s = await Veyra.session();
      if (!s) {
        location.replace("auth.html?next=" + encodeURIComponent(here()) + "#login");
        return new Promise(function () {}); // stop the page
      }
      return s;
    },

    /** The user's profile row (credits, plan). */
    profile: async function () {
      if (!sb) return null;
      var r = await sb.from("profiles").select("*").single();
      return r.data;
    },

    /** Call a server function with the user's token. */
    call: async function (name, body) {
      var s = await Veyra.session();
      var headers = { "Content-Type": "application/json", apikey: cfg.SUPABASE_ANON_KEY };
      // Only a real user token goes in Authorization (publishable keys are not JWTs).
      if (s) headers.Authorization = "Bearer " + s.access_token;
      var res = await fetch(cfg.SUPABASE_URL + "/functions/v1/" + name, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(body || {}),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) { var e = new Error(data.error || "Something went wrong."); e.code = data.code; e.status = res.status; throw e; }
      return data;
    },

    signOut: async function () {
      if (sb) await sb.auth.signOut();
      location.href = "index.html";
    },

    /** Small notice shown when config.js is not filled in yet. */
    setupNotice: function (el) {
      if (ready || !el) return;
      var configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
      el.innerHTML = configured
        ? '<div class="setup-note"><b>Could not load the login service.</b> Please refresh the page. If it keeps happening, disable ad blockers for this site or contact <a href="contact.html">support</a>.</div>'
        : '<div class="setup-note"><b>Setup needed:</b> add your Supabase URL and publishable key in <code>assets/config.js</code>.</div>';
    },
  };
  window.Veyra = Veyra;

  // ---- Header: show "Log In / Sign Up" or "Studio / Account" ----
  async function paintHeader() {
    var s = await Veyra.session();
    document.querySelectorAll("[data-auth=guest]").forEach(function (el) { el.hidden = !!s; });
    document.querySelectorAll("[data-auth=user]").forEach(function (el) { el.hidden = !s; });
    document.querySelectorAll("[data-signout]").forEach(function (el) {
      el.addEventListener("click", function (e) { e.preventDefault(); Veyra.signOut(); });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paintHeader);
  else paintHeader();
  if (sb) sb.auth.onAuthStateChange(function (ev) {
    paintHeader();
    // A password-reset link can land on any page (e.g. the Site URL): send it to the form.
    if (ev === "PASSWORD_RECOVERY" && !/\/auth(\.html)?$/.test(location.pathname)) location.replace("auth.html#update");
  });

  // ---- "Start creating" links: go to studio, or login first ----
  document.addEventListener("click", async function (e) {
    var a = e.target.closest && e.target.closest("[data-studio]");
    if (!a) return;
    e.preventDefault();
    var s = await Veyra.session();
    location.href = s ? "app.html" : "auth.html?next=app.html#signup";
  });
})();
