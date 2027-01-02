/* ============ WrenchBrowse landing page ============ */
/* No analytics, no cookies, no external requests. Edit CONFIG to point at your repo/release. */
(function () {
  "use strict";

  var CONFIG = {
    version: "1.14.1",
    githubUser: "WrenchBrowser",
    repoName: "wrenchbrowse",
  };
  var REPO = "https://github.com/" + CONFIG.githubUser + "/" + CONFIG.repoName;
  var DOWNLOAD_URL = REPO + "/releases/latest/download/WrenchBrowse-Setup-" + CONFIG.version + ".exe";
  var LINUX_URL = REPO + "/releases/latest/download/WrenchBrowse-" + CONFIG.version + "-linux-x64.tar.gz";
  var LINUX_APPIMAGE_URL = REPO + "/releases/latest/download/WrenchBrowse-" + CONFIG.version + "-linux-x64.AppImage";
  var ANDROID_URL = REPO + "/releases/latest/download/WrenchBrowse-Android-" + CONFIG.version + ".apk";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = el("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function flash(btn, ok) {
    var original = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", original);
    btn.textContent = ok ? "Copied ✓" : "Press Ctrl+C";
    btn.classList.toggle("done", !!ok);
    clearTimeout(btn._t);
    btn._t = setTimeout(function () { btn.textContent = original; btn.classList.remove("done"); }, 2200);
  }
  function wireCopy(btn, getText) {
    btn.addEventListener("click", function () {
      copyText(getText()).then(function (ok) { flash(btn, ok); });
    });
  }

  /* ---------- Donation cards ---------- */
  var SYMBOL = { btc: "₿", ltc: "Ł", eth: "Ξ" };

  function renderDonations() {
    var wrap = $("#donateCoins");
    if (!wrap) return;
    var data = (window.WB_DONATIONS && Array.isArray(window.WB_DONATIONS.coins)) ? window.WB_DONATIONS.coins : [];
    var coins = data.filter(function (c) {
      return c && typeof c.address === "string" && c.address.length >= 20 && !/\s/.test(c.address)
        && typeof c.name === "string" && typeof c.ticker === "string";
    });
    if (!coins.length) {
      wrap.hidden = true;
      var empty = $("#donateEmpty");
      if (empty) empty.hidden = false;
      return;
    }
    wrap.textContent = "";
    coins.forEach(function (c) {
      var id = String(c.id || c.ticker).toLowerCase();
      var card = el("article", "coin");

      var head = el("div", "coin__head");
      head.append(
        el("span", "coin__sym coin__sym--" + id, SYMBOL[id] || String(c.ticker).charAt(0)),
        el("div")
      );
      head.lastChild.append(el("div", "coin__name", c.name), el("div", "coin__net", c.network || ""));
      head.append(el("span", "coin__ticker", c.ticker));
      card.append(head);

      var row = el("div", "coin__addr");
      var code = el("code", "", c.address);
      var btn = el("button", "copy-btn", "Copy");
      btn.type = "button";
      btn.setAttribute("aria-label", "Copy " + c.name + " address");
      wireCopy(btn, function () { return c.address; });
      row.append(code, btn);
      card.append(row);
      card.append(el("div", "coin__hint", "Send only " + c.ticker + " on the " + (c.network || c.name + " network") + ". Double-check the address before sending."));
      wrap.append(card);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    /* Current year */
    var yearEl = $("#year");
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    /* Download links + GitHub links (single source of truth: CONFIG) */
    $$("[data-download]").forEach(function (a) {
      a.href = DOWNLOAD_URL;
      a.setAttribute("rel", "noopener");
    });
    $$("[data-linux]").forEach(function (a) {
      a.href = LINUX_URL;
      a.setAttribute("rel", "noopener");
    });
    $$("[data-linux-appimage]").forEach(function (a) {
      a.href = LINUX_APPIMAGE_URL;
      a.setAttribute("rel", "noopener");
    });
    $$("[data-android]").forEach(function (a) {
      a.href = ANDROID_URL;
      a.setAttribute("rel", "noopener");
    });
    $$("[data-repo]").forEach(function (a) { a.href = REPO; });

    /* Copy SHA-256 */
    $$("[data-copy-target]").forEach(function (btn) {
      var target = document.getElementById(btn.getAttribute("data-copy-target"));
      if (target) wireCopy(btn, function () { return target.textContent.trim(); });
    });

    renderDonations();

    /* Clock inside the mockup uses the visitor's local time */
    var clock = $("#mockClock");
    if (clock) {
      var now = new Date();
      clock.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }

    /* Scroll reveal */
    var revealEls = $$(".reveal");
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
      revealEls.forEach(function (elm) { io.observe(elm); });
    } else {
      revealEls.forEach(function (elm) { elm.classList.add("is-visible"); });
    }

    /* Subtle nav border on scroll */
    var nav = $(".nav");
    if (nav) {
      var onScroll = function () {
        nav.style.borderBottomColor = window.scrollY > 8 ? "var(--border-strong)" : "var(--border)";
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
  });
})();
