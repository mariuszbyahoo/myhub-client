/*
 * KAN-130 (B12b) — entry notice behaviour. Plain script, no React, no build step: copied as-is from public/
 * and served at /entry-notice.js.
 *
 * The overlay MARKUP is rendered by the API (KAN-136 / B12a) and reaches the document either embedded in an
 * SSR response or through the nginx SSI include at the top of public/index.html. The fragment brings this
 * script with it, so the script only loads when there is a notice to handle. It must work with no React on
 * the document; on the SPA shell it runs before React has painted anything behind the overlay.
 *
 * Contract with KAN-136 (do not change one side only):
 *   <div id="entry-notice" role="dialog" aria-modal="true" aria-labelledby="entry-notice-title"
 *        data-version="{Version}" data-decline-url="{DeclineRedirectUrl or empty}">
 *     ... <button data-entry-notice="ack"> ... <button data-entry-notice="decline"> (decline may be absent)
 *   Ack cookie: entry_notice_ack=<Version>; Path=/; Max-Age=31536000; SameSite=Lax; Secure
 *
 * No colours or layout here — the fragment carries its own <style> (--c-* tokens with fallbacks).
 */
(function () {
  "use strict";

  var COOKIE_NAME = "entry_notice_ack";
  var COOKIE_ATTRIBUTES = "; Path=/; Max-Age=31536000; SameSite=Lax; Secure";
  var FOCUSABLE =
    'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
    'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  /*
   * The decline URL was validated and encoded by the API; this is defence in depth only. Accept an absolute
   * https: URL or a same-origin path that starts with exactly one "/". Anything else (javascript:, data:,
   * protocol-relative "//host", "/\host" which browsers treat as "//host", embedded whitespace or control
   * characters) is refused and the decline falls back to the bare view.
   */
  function safeDeclineUrl(raw) {
    if (!raw) return null;
    if (/[\u0000- \u007f\\]/.test(raw)) return null;
    if (/^https:\/\/[^/]/i.test(raw)) return raw;
    if (/^\/(?!\/)/.test(raw)) return raw;
    return null;
  }

  function focusableIn(container) {
    var nodes = container.querySelectorAll(FOCUSABLE);
    var result = [];
    for (var i = 0; i < nodes.length; i++) {
      if (!nodes[i].hasAttribute("hidden")) result.push(nodes[i]);
    }
    return result;
  }

  // Everything outside the overlay: its siblings at every level between it and <body>.
  function outsideElements(overlay) {
    var result = [];
    for (var node = overlay; node && node !== document.body && node.parentElement; node = node.parentElement) {
      var siblings = node.parentElement.children;
      for (var i = 0; i < siblings.length; i++) {
        if (siblings[i] !== node) result.push(siblings[i]);
      }
    }
    return result;
  }

  function init() {
    var overlay = document.getElementById("entry-notice");
    if (!overlay) return;

    var root = document.documentElement;
    var previousOverflow = root.style.overflow;
    var inerted = [];
    var declined = false;

    function makeInert(el) {
      if (el === overlay || el.contains(overlay) || el.hasAttribute("inert")) return;
      el.setAttribute("inert", "");
      inerted.push(el);
    }

    // Content added to <body> after load (React portals, toasts) must not slip out from behind the notice;
    // once the notice is declined it must not come back at all.
    var observer =
      typeof MutationObserver === "function"
        ? new MutationObserver(function (records) {
            for (var r = 0; r < records.length; r++) {
              var added = records[r].addedNodes;
              for (var i = 0; i < added.length; i++) {
                if (added[i].nodeType !== 1 || added[i] === overlay) continue;
                if (declined) added[i].parentNode && added[i].parentNode.removeChild(added[i]);
                else makeInert(added[i]);
              }
            }
          })
        : null;

    function onKeyDown(event) {
      if (event.key === "Escape" || event.key === "Esc") {
        // The notice is not dismissable by Escape.
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.key !== "Tab") return;

      // Move focus ourselves on every Tab so it can never leave the dialog.
      event.preventDefault();
      event.stopImmediatePropagation();
      var items = focusableIn(overlay);
      if (items.length === 0) {
        overlay.focus();
        return;
      }
      var index = items.indexOf(document.activeElement);
      var next;
      if (event.shiftKey) next = index <= 0 ? items[items.length - 1] : items[index - 1];
      else next = index === -1 || index === items.length - 1 ? items[0] : items[index + 1];
      next.focus();
    }

    function release() {
      window.removeEventListener("keydown", onKeyDown, true);
      overlay.removeEventListener("click", onClick);
      for (var i = 0; i < inerted.length; i++) inerted[i].removeAttribute("inert");
      inerted = [];
    }

    function acknowledge() {
      var version = overlay.getAttribute("data-version") || "";
      if (/^\d+$/.test(version)) {
        document.cookie = COOKIE_NAME + "=" + version + COOKIE_ATTRIBUTES;
      }
      if (observer) observer.disconnect();
      release();
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      root.style.overflow = previousOverflow;
      if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) {
        document.activeElement.blur();
      }
    }

    function decline() {
      var target = safeDeclineUrl(overlay.getAttribute("data-decline-url"));
      if (target) {
        window.location.replace(target);
        return;
      }
      // Bare view: the site content is removed from the DOM, not hidden. Only the notice title and body stay.
      declined = true;
      release();
      var outside = outsideElements(overlay);
      for (var i = 0; i < outside.length; i++) {
        if (outside[i].parentNode) outside[i].parentNode.removeChild(outside[i]);
      }
      var buttons = overlay.querySelectorAll("[data-entry-notice]");
      for (var j = 0; j < buttons.length; j++) buttons[j].parentNode.removeChild(buttons[j]);
      overlay.removeAttribute("aria-modal");
      overlay.focus();
    }

    function onClick(event) {
      var el = event.target;
      var button = el && el.closest ? el.closest("[data-entry-notice]") : null;
      if (!button || !overlay.contains(button)) return;
      var action = button.getAttribute("data-entry-notice");
      if (action === "ack") acknowledge();
      else if (action === "decline") decline();
    }

    var outside = outsideElements(overlay);
    for (var i = 0; i < outside.length; i++) makeInert(outside[i]);
    if (observer) observer.observe(document.body, { childList: true });

    root.style.overflow = "hidden";
    if (!overlay.hasAttribute("tabindex")) overlay.setAttribute("tabindex", "-1");
    window.addEventListener("keydown", onKeyDown, true);
    overlay.addEventListener("click", onClick);
    overlay.focus();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
