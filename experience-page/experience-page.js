/* Experience Page v2.0.1 — Luscious
 * Each event's own page (/experience-calendar/<slug>) stays Squarespace's own event page.
 * experience-page.css restyles that markup into the white event card; this script only adds
 * the few things the native page has no element for, placed into its structure. If the
 * script fails, the CSS alone still gives a readable page.
 *
 * Install: one <link> (experience-page.css) and one <script defer> (experience-page.js) in the
 * Experience Calendar collection's Page Header Code Injection, so it only runs on its events.
 * The "Copy link" button and the "More experiences" list need experience-calendar (site-wide).
 *
 * From the native page (restyled, never moved): the date, the title, the description's text,
 * its Button block (the booking button) and its Image blocks (the photos, two at most).
 * Hidden: "Back to All Events", the address, "Posted In" / "Tagged" and previous / next.
 *
 * Added by this script:
 *   band          the experience type's color with its logo, on top of the card (from the
 *                 event's first category; none for an unknown category)
 *   facts         Time, Seats, Price (from the native times and the `capacity:` / `price:` tags)
 *   button color  the booking button takes the type's color theme
 *   fine print    under the button
 *   Copy link     ("Share" on phones), handled by experience-calendar
 *   states        sold out (the `Sold out` tag) or past (the event's end time has passed; past
 *                 wins): a badge above the date, and "See upcoming experiences" instead of the
 *                 booking button, fine print and Copy link
 *   More experiences  the next few events (an experience-calendar list without this one)
 *
 * Settings (window.wmExperiencePageSettings, merged key by key into CONFIG below):
 *   categories  category name (lowercase) -> {key, theme, line, logo}
 *   logoBase    where the logo files live
 *   tags        {soldOut, capacity, price}: the tag and the tag names read from the event
 *   facts       the facts row's labels, in order
 *   labels      every other text; seats is how the capacity is written ("{capacity} max")
 *   links       {upcoming}: where "See upcoming experiences" and "See all experiences" go
 *   more        {limit, category}: how many events "More experiences" lists, and of which type
 */
(function () {
  "use strict";

  const NAME = "experience-page";
  const GLOBAL = "wmExperiencePage";

  const CONFIG = {
    // `theme` is the Squarespace color theme the type borrows its colors from.
    categories: {
      "supper club": {key: "supper", theme: "black", line: "Supper Club", logo: "lockup-supper-club.svg"},
      "learning": {key: "learning", theme: "dark", line: "Learning", logo: "lockup-learning.svg"},
      "lounge": {key: "lounge", theme: "dark-bold", line: "Lounge", logo: "lockup-lounge.svg"},
      "luminaries": {key: "luminaries", theme: "bright-inverse", line: "Luminaries", logo: "lockup-luminaries.svg"},
    },
    logoBase: "https://cdn.jsdelivr.net/gh/willmyethewebsiteguy/luscious-cdn@1/experience-page/logos/",
    tags: {soldOut: "Sold out", capacity: "capacity", price: "price"},
    facts: {time: "Time", seats: "Seats", price: "Price"},
    labels: {
      soldOut: "Sold out",
      past: "Past experience",
      seats: "{capacity} max",
      note: "Prepaid when you book on OpenTable. Up to 8 guests per booking.",
      copy: "Copy link",
      share: "Share",
      copied: "Link copied",
      upcoming: "See upcoming experiences",
      more: "More experiences",
      seeAll: "See all experiences",
    },
    links: {upcoming: "/whats-next"},
    more: {limit: 3, category: ""},
  };
  for (const [key, value] of Object.entries(window[`${GLOBAL}Settings`] || {})) {
    CONFIG[key] = value && typeof value === "object" && !Array.isArray(value) ? {...CONFIG[key], ...value} : value;
  }

  const META_RE = /^\s*([\w-]+)\s*:\s*(.+?)\s*$/;
  const MERIDIEM_RE = /\s*([AP]\.?M\.?)$/i;
  const LINK_ICON = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M6.8 9.2l2.4-2.4M7.6 4.6l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7l-1.2 1.2M8.4 11.4l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  // Everything put on the page is marked, so the editor can take it all off again.
  const added = node => {
    node.dataset.xpAdded = "";
    return node;
  };
  const insertAfter = (parts, ref, node) => (ref ? ref.after(node) : parts.content.append(node));

  // "6:00 PM" + "10:00 PM" -> "6:00 – 10:00 PM"
  function timeRange(start, end) {
    if (!end) return start;
    const a = start.match(MERIDIEM_RE);
    const b = end.match(MERIDIEM_RE);
    const from = a && b && a[1].toUpperCase() === b[1].toUpperCase() ? start.replace(MERIDIEM_RE, "") : start;
    return `${from} – ${end}`;
  }

  /* ---------- read the native page ---------- */

  function findParts(root) {
    const card = root.querySelector("article.eventitem");
    if (!card) return null;
    const content = card.querySelector(".eventitem-column-content") || card;
    return {root, card, content, button: content.querySelector(".sqs-block-button")};
  }

  function readEvent(root) {
    const text = selector => root.querySelector(selector)?.textContent.trim() || "";
    const rawTags = [...root.querySelectorAll(".eventitem-meta-tags a")].map(a => a.textContent.trim());
    const meta = {};
    for (const tag of rawTags) {
      const m = tag.match(META_RE);
      if (m) meta[m[1].toLowerCase()] = m[2];
    }
    const tags = rawTags.map(tag => tag.toLowerCase());
    const capacity = meta[CONFIG.tags.capacity];
    const start = text(".event-time-localized-start");
    return {
      slug: location.pathname.split("/").filter(Boolean).pop() || "",
      url: location.origin + location.pathname,
      title: text(".eventitem-title"),
      category: CONFIG.categories[text(".eventitem-meta-cats a").toLowerCase()] || null,
      tags,
      facts: {
        time: start ? timeRange(start, text(".event-time-localized-end")) : "",
        seats: capacity ? CONFIG.labels.seats.replace("{capacity}", capacity) : "",
        price: meta[CONFIG.tags.price] || "",
      },
      soldOut: tags.includes(CONFIG.tags.soldOut.toLowerCase()),
    };
  }

  async function hasEnded() {
    const response = await fetch(`${location.pathname}?format=json`, {credentials: "same-origin"});
    if (!response.ok) throw new Error(`${location.pathname} returned ${response.status}`);
    const {item} = await response.json();
    return Boolean(item?.endDate) && item.endDate < Date.now();
  }

  /* ---------- add to the native page, in page order ---------- */

  function addBand(parts, event) {
    if (!event.category) return;
    const band = added(el("div", "xp-band"));
    band.dataset.sectionTheme = event.category.theme;
    const logo = el("img", "xp-band__logo");
    logo.src = CONFIG.logoBase + event.category.logo;
    logo.alt = `Luscious ${event.category.line}`;
    band.append(logo);
    parts.card.prepend(band);
  }

  function addBadge(parts, status) {
    const badge = parts.card.querySelector(".xp-badge") || added(el("p", "xp-badge"));
    badge.textContent = CONFIG.labels[status];
    if (!badge.isConnected) (parts.card.querySelector(".eventitem-column-meta") || parts.card).prepend(badge);
  }

  function addFacts(parts, event) {
    const facts = Object.entries(CONFIG.facts).filter(([key]) => event.facts[key]);
    if (!facts.length) return;
    const list = added(el("dl", "xp-facts"));
    for (const [key, label] of facts) {
      const fact = el("div", "xp-fact");
      fact.append(el("dt", "", label), el("dd", "", event.facts[key]));
      list.append(fact);
    }
    if (parts.button) parts.button.before(list);
    else parts.content.append(list);
    parts.card.classList.add("xp-has-facts");
  }

  // The button block borrows the type's color theme, so the CSS can use its colors.
  function styleButton(parts, event) {
    if (!parts.button || !event.category) return;
    parts.button.dataset.sectionTheme = event.category.theme;
    parts.button.dataset.xpThemed = "";
  }

  function addFinePrint(parts) {
    if (!parts.button || !CONFIG.labels.note) return null;
    const note = added(el("p", "xp-note", CONFIG.labels.note));
    parts.button.after(note);
    return note;
  }

  // The share contract of experience-calendar's [data-xc-share] click handler.
  function addCopyLink(parts, event, ref) {
    const sheet = typeof navigator.share === "function" && matchMedia("(max-width: 767px), (pointer: coarse)").matches;
    const label = sheet ? CONFIG.labels.share : CONFIG.labels.copy;
    const wrap = added(el("p", "xp-share"));
    const button = el("button", "xp-share__button");
    button.type = "button";
    Object.assign(button.dataset, {
      xcShare: event.url,
      xcTitle: event.title,
      xcMode: sheet ? "sheet" : "copy",
      xcLabel: label,
      xcDone: CONFIG.labels.copied,
    });
    button.insertAdjacentHTML("afterbegin", LINK_ICON);
    button.append(el("span", "", label));
    const status = el("span", "xp-sr");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    wrap.append(button, status);
    insertAfter(parts, ref, wrap);
  }

  function addUpcomingButton(parts) {
    if (parts.card.querySelector(".xp-upcoming")) return;
    const link = added(el("a", "xp-upcoming", CONFIG.labels.upcoming));
    link.href = CONFIG.links.upcoming;
    insertAfter(parts, parts.button, link);
  }

  // One state at a time, so a past event that was also sold out just reads "Past experience".
  function setStatus(parts, status) {
    parts.card.dataset.xpStatus = status;
    addBadge(parts, status);
    addUpcomingButton(parts);
  }

  function addMoreExperiences(parts, event) {
    const more = added(el("div", "xp-more"));
    const head = el("div", "xp-more__head");
    const title = el("h2", "xp-more__title", CONFIG.labels.more);
    const all = el("a", "xp-more__all", CONFIG.labels.seeAll);
    all.href = CONFIG.links.upcoming;
    head.append(title, all);
    const list = el("div", "xp-more__list");
    Object.assign(list.dataset, {wmPlugin: "experience-calendar", bar: "false", months: "false", limit: String(CONFIG.more.limit), exclude: event.slug});
    if (CONFIG.more.category) list.dataset.category = CONFIG.more.category;
    more.append(head, list);
    parts.root.after(more);
    window.wmExperienceCalendar?.init();
  }

  /* ---------- lifecycle ---------- */

  function remove(root) {
    document.querySelectorAll('[data-xp-added] [data-wm-plugin="experience-calendar"]').forEach(list => list.wmExperienceCalendar?.destroy());
    document.querySelectorAll("[data-xp-added]").forEach(node => node.remove());
    const card = root.querySelector("article.eventitem");
    if (card) {
      card.classList.remove(...[...card.classList].filter(c => c.startsWith("xp-")));
      delete card.dataset.xpStatus;
    }
    root.querySelectorAll("[data-xp-themed]").forEach(block => {
      delete block.dataset.sectionTheme;
      delete block.dataset.xpThemed;
    });
    delete root.dataset.xpState;
  }

  async function init() {
    const body = document.body;
    if (!body.classList.contains("view-item") || ![...body.classList].some(c => c.startsWith("collection-type-events"))) return;
    if (body.classList.contains("sqs-edit-mode-active")) return;
    const root = document.querySelector(".sqs-events-collection-item");
    if (!root || root.dataset.xpState) return;
    const parts = findParts(root);
    if (!parts) return;
    root.dataset.xpState = "loading";
    try {
      const event = readEvent(root);
      if (event.category) parts.card.classList.add(`xp--${event.category.key}`);
      addBand(parts, event);
      addFacts(parts, event);
      styleButton(parts, event);
      const note = addFinePrint(parts);
      addCopyLink(parts, event, note || parts.button);
      if (event.soldOut) setStatus(parts, "soldOut");
      addMoreExperiences(parts, event);
      root.dataset.xpState = "ready";
    } catch (error) {
      remove(root);
      console.error(`[${NAME}] kept the native event page`, error);
      return;
    }
    try {
      if ((await hasEnded()) && root.dataset.xpState) setStatus(parts, "past");
    } catch (error) {
      console.error(`[${NAME}] could not check whether the event has ended`, error);
    }
  }

  window[GLOBAL] = {init};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once: true});
  else init();

  // In the editor, take off everything this script added so the native page can be edited.
  if (window.self !== window.top) {
    new MutationObserver((_, observer) => {
      if (!document.body.classList.contains("sqs-edit-mode-active")) return;
      const root = document.querySelector(".sqs-events-collection-item");
      if (root) remove(root);
      observer.disconnect();
    }).observe(document.body, {attributes: true, attributeFilter: ["class"]});
  }
})();
