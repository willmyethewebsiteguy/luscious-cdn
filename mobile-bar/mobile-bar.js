/* Mobile Bar v1.1.0 — Luscious
 * Jay's phone navigation: a bar fixed to the bottom of the screen with the menu button on the left
 * and the Reserve button on the right. It shows only while Squarespace shows its phone header
 * (below 800px wide; see mobile-bar.css). Nothing changes on desktop.
 *
 * It adds no menu of its own:
 *   menu button   is Squarespace's own phone hamburger button, moved from the header into the bar,
 *                 so it opens and closes the site's own menu exactly as before. It shows Figma's
 *                 three lines, which turn into an X while the menu is open (Squarespace's
 *                 header--menu-open). Moving it, rather than having a second button click it, matters
 *                 when signed in: Squarespace's preview reads two clicks in a row (ours, then the
 *                 forwarded one) as a double-click and opens the editor.
 *   Reserve       copies the link and label of the header button set in Squarespace
 *                 (Edit Site Header → Button), so changing that button changes the bar too.
 *
 * Loaded on every page from the site-wide Code Injection (link in Header, script in Footer). The bar
 * appears right away with a stand-in menu button; Squarespace's own button takes its place once the
 * page has finished loading (see swapInBurger).
 *
 * Settings (window.wmMobileBarSettings, set before the script; merged over these):
 *   reserveOnEventPages  show the Reserve button on an event's own page (/experience-calendar/<event>),
 *                        which already has the event's own button (false)
 *   fallbackHref         Reserve link when the header has no button (/whats-next)
 *   fallbackLabel        Reserve label when the header has no button ("Reserve your seat")
 *   labels               screen-reader names for the menu button: open, close
 */
(function () {
  "use strict";

  const DEFAULTS = {
    reserveOnEventPages: false,
    fallbackHref: "/whats-next",
    fallbackLabel: "Reserve your seat",
    labels: {open: "Open menu", close: "Close menu"},
  };

  const settings = Object.assign({}, DEFAULTS, window.wmMobileBarSettings);
  settings.labels = Object.assign({}, DEFAULTS.labels, (window.wmMobileBarSettings || {}).labels);

  const OPEN_CLASS = "header--menu-open"; // Squarespace puts this on <body> while its menu is open

  function isEventPage() {
    // An events item page: "view-item" plus "collection-type-events-<layout>" (stacked, list, …)
    const b = document.body.classList;
    return b.contains("view-item") && [...b].some(c => c.startsWith("collection-type-events"));
  }

  function reserveLink() {
    const a = document.createElement("a");
    a.className = "wm-mbar__reserve";
    const headerButton = document.querySelector("#header .header-actions-action--cta a");
    a.href = headerButton ? headerButton.getAttribute("href") : settings.fallbackHref;
    a.textContent = headerButton ? headerButton.textContent.trim() : settings.fallbackLabel;
    if (headerButton && headerButton.target === "_blank") {
      a.target = "_blank";
      a.rel = "noopener";
    }
    return a;
  }

  const isOpen = () => document.body.classList.contains(OPEN_CLASS);

  function dressMenuButton(button) {
    button.classList.add("wm-mbar__menu");
    button.insertAdjacentHTML("beforeend", '<span class="wm-mbar__icon" aria-hidden="true"><i></i><i></i><i></i></span>');
  }

  // Works the menu until Squarespace's own button is in the bar. Squarespace may not have wired its
  // button yet, so the tap is also remembered in wantsOpen.
  function createStandIn(burger) {
    const button = document.createElement("button");
    button.type = "button";
    dressMenuButton(button);
    const standIn = {button, wantsOpen: isOpen()};
    button.addEventListener("click", () => {
      standIn.wantsOpen = !standIn.wantsOpen;
      burger.click();
    });
    return standIn;
  }

  function init() {
    if (document.querySelector(".wm-mbar")) return;
    const burger = document.querySelector(".header-display-mobile .header-burger-btn");
    if (!burger) return;

    const bar = document.createElement("nav");
    bar.className = "wm-mbar";
    bar.setAttribute("aria-label", "Menu and booking");

    const standIn = createStandIn(burger);
    let menuButton = standIn.button;
    bar.append(menuButton);

    if (settings.reserveOnEventPages || !isEventPage()) bar.append(reserveLink());

    let wasOpen = isOpen();
    const sync = () => {
      const open = isOpen();
      // The menu can also close without the bar (Escape, a menu link)
      if (open !== wasOpen) standIn.wantsOpen = open;
      wasOpen = open;
      menuButton.setAttribute("aria-expanded", String(open));
      menuButton.setAttribute("aria-label", open ? settings.labels.close : settings.labels.open);
    };
    sync();
    new MutationObserver(sync).observe(document.body, {attributes: true, attributeFilter: ["class"]});

    document.body.append(bar);
    document.documentElement.classList.add("wm-mbar-on");

    // Squarespace wires up its hamburger only after this script has run, and it wires the button
    // where it finds it, inside the header. So the button moves only once the page has loaded.
    const swapInBurger = () => {
      const hadFocus = document.activeElement === standIn.button;
      dressMenuButton(burger); // its "Open Menu" / "Close Menu" text stays inside it
      standIn.button.replaceWith(burger);
      menuButton = burger;
      sync();
      if (hadFocus) burger.focus();
      if (standIn.wantsOpen !== isOpen()) burger.click(); // a tap Squarespace wasn't ready for
    };
    if (document.readyState === "complete") swapInBurger();
    else window.addEventListener("load", swapInBurger, {once: true});
  }

  init();
})();
