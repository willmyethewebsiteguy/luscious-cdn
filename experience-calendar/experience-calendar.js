/* Experience Calendar v1.9.1 — Luscious
 * The Experiences page: every upcoming event from an Events collection, as a list grouped by
 * month or as a month calendar, filtered by experience type, with a pop-up for each event.
 *
 * Put <div data-wm-plugin="experience-calendar"></div> in a Code Block.
 *
 * What each event supplies:
 *   start date/time   the date and time shown
 *   first category    the experience type (color, mark, name, default button text)
 *   tags              `name: value` tags are details: `capacity: 32 people`, `price: $145 per person`
 *                     the tag `Sold out` swaps the button for a SOLD OUT label
 *   description       its Text blocks are the pop-up's description; its first Button block is the
 *                     booking button (the OpenTable link); its first two Image blocks are the
 *                     pop-up's photos, each cropped to its block's focal point and read with its
 *                     alt text
 *   thumbnail         not shown here: it is the image link previews use when the event is shared
 *   start and end     the date and the time range ("6:00 – 10:00 PM")
 *
 * The pop-up and the event's own page are one design. The page is Squarespace's own event page,
 * restyled by the experience-page plugin; the pop-up draws the same card from the event's data:
 * logo band, sold-out badge, date, title, description, Time / Seats / Price, the booking button
 * with its fine print and Copy link (or "See upcoming experiences" when sold out), then the
 * photos. Change one and change the other: the pop-up's part of experience-calendar.css mirrors
 * experience-page.css value for value.
 *
 * A link to the page with ?event=<the event's URL slug> opens that event's pop-up (the home page
 * cards use it). While a pop-up is open the address bar shows the event's own page
 * (/experience-calendar/<slug>), so it can be copied, shared or reloaded; Back or closing the
 * pop-up puts the address back. The pop-up's "Copy link" (the share sheet on phones) gives the
 * same address. The experience-page plugin also uses this plugin's share button handler
 * ([data-xc-share]) and a list mount (with `exclude`) for its "More experiences".
 *
 * Settings (data-* on the mount, or window.wmExperienceCalendarSettings):
 *   source        events collection URL (/experience-calendar)
 *   heading       the page title above the filters, e.g. data-heading="Upcoming Experiences"
 *   intro         the line under the title, e.g. data-intro="We can’t wait to host you."
 *   view          the view to open with: list or calendar (list)
 *   category      only show these types, comma separated; hides the filter row
 *   timeZone      time zone for dates and times (America/Los_Angeles)
 *   capacityText  how the capacity tag is written out ("{capacity} max")
 *   note          small print under the pop-up button
 *   upcomingText, upcomingLink   the sold-out pop-up's button ("See upcoming experiences",
 *                 /whats-next); on that page itself it just closes the pop-up
 *   logoBase      where the pop-up band's logo files live (experience-page's logos folder)
 *   bar           show the filter/view bar (true); false for a plain list, e.g. on a brand page
 *   months        group the list under month headings (true)
 *   limit         show at most this many experiences (0 = all)
 *   url           show the event's own page in the address bar while its pop-up is open (true)
 *   exclude       event URL slugs to leave out, comma separated (e.g. the event page you are on)
 * A link to the page with ?type=learning (or supper, lounge, luminaries) opens it filtered,
 * and ?view=calendar opens the calendar.
 */
(function () {
  "use strict";

  const NAME = "experience-calendar";
  const GLOBAL = "wmExperienceCalendar";
  const META_RE = /^\s*([\w-]+)\s*:\s*(.+?)\s*$/;
  const MARKS = "https://images.squarespace-cdn.com/content/v2/namespaces/website/libraries/6af23b7e48c85f3712af1f14/";

  const isObject = v => v && typeof v === "object" && !Array.isArray(v);
  const merge = (target, ...sources) => {
    for (const source of sources) {
      for (const [key, value] of Object.entries(source || {})) {
        target[key] = isObject(value) ? merge(isObject(target[key]) ? target[key] : {}, value) : value;
      }
    }
    return target;
  };
  const parseValue = value => {
    if (value === "true") return true;
    if (value === "false") return false;
    const num = Number(value);
    return value.trim() !== "" && !Number.isNaN(num) ? num : value;
  };
  const emit = (el, type, detail = {}) =>
    el.dispatchEvent(new CustomEvent(`${GLOBAL}:${type}`, {bubbles: true, detail}));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  // A Squarespace image at a set width (its CDN serves ?format=750w and the like).
  const sized = (src, width) => /[?]/.test(src) ? src : `${src}?format=${width}w`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  // "6:00 PM" + "10:00 PM" -> "6:00 – 10:00 PM". The space before PM is the narrow one
  // Squarespace writes on the event's own page, whatever the browser's own formatting gives.
  const MERIDIEM_RE = /\s*([AP]\.?M\.?)$/i;
  const timeRange = (start, end) => {
    [start, end] = [start, end].map(t => t.replace(/\s+(?=[AP]\.?M\.?$)/i, "\u202f"));
    if (!end) return start;
    const a = start.match(MERIDIEM_RE);
    const b = end.match(MERIDIEM_RE);
    const from = a && b && a[1].toUpperCase() === b[1].toUpperCase() ? start.replace(MERIDIEM_RE, "") : start;
    return `${from} – ${end}`;
  };

  async function getEvents(url, maxPages) {
    const items = [];
    let next = `${url}${url.includes("?") ? "&" : "?"}format=json`;
    for (let page = 0; next && page < maxPages; page++) {
      const response = await fetch(next, {credentials: "same-origin"});
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      const data = await response.json();
      items.push(...(data.upcoming || data.items || []));
      next = data.pagination?.nextPage ? data.pagination.nextPageUrl : null;
      if (next) next += `${next.includes("?") ? "&" : "?"}format=json`;
    }
    return items;
  }

  class ExperienceCalendar {
    static defaults = {
      source: "/experience-calendar",
      heading: "",
      intro: "",
      view: "list",
      category: "",
      maxPages: 5,
      timeZone: "America/Los_Angeles",
      brand: "Luscious",
      capacityText: "{capacity} max",
      soldOutTag: "Sold out",
      soldOutText: "Sold out",
      note: "Prepaid when you book on OpenTable. Up to 8 guests per booking.",
      upcomingText: "See upcoming experiences",
      upcomingLink: "/whats-next",
      logoBase: "https://cdn.jsdelivr.net/gh/willmyethewebsiteguy/luscious-cdn@1/experience-page/logos/",
      bar: true,
      months: true,
      limit: 0,
      url: true,
      exclude: "",
      shareText: "Copy link",
      shareSheetText: "Share",
      sharedText: "Link copied",
      emptyText: "New experiences are on the way. Check back soon.",
      emptyMonthText: "Nothing on the calendar this month.",
      // Matched against each event's first category, lowercase. `theme` is the Squarespace color
      // theme the type borrows its colors from (black = Darkest 1, dark = Dark 1, dark-bold = Dark 2,
      // bright-inverse = Bright 2); `key` names the type in the CSS; `logo` is the pop-up band's
      // graphic, a file in `logoBase`.
      categories: {
        "supper club": {key: "supper", theme: "black", line: "Supper Club", button: "Reserve", mark: `${MARKS}f7ad4fff-d9e1-4d35-8e0a-00926d4e3f29/luscious-mark-supper.png`, logo: "lockup-supper-club.svg"},
        "learning": {key: "learning", theme: "dark", line: "Learning", button: "Book a class", mark: `${MARKS}c10f7576-0577-4639-8f1a-ad4ad53371f6/luscious-mark-learning.png`, logo: "lockup-learning.svg"},
        "lounge": {key: "lounge", theme: "dark-bold", line: "Lounge", button: "Get the heads-up", mark: `${MARKS}f97f3405-1615-4a19-813b-9c855eec4be8/luscious-mark-lounge.png`, logo: "lockup-lounge.svg"},
        "luminaries": {key: "luminaries", theme: "bright-inverse", line: "Luminaries", button: "Get the heads-up", mark: `${MARKS}25ccfe2a-7009-4941-802b-fff6c0230bd1/luscious-mark-luminaries.png`, logo: "lockup-luminaries.svg"},
      },
    };

    constructor(el) {
      this.el = el;
      this.settings = merge({}, ExperienceCalendar.defaults, window[`${GLOBAL}Settings`], this.dataSettings());
      emit(el, "beforeInit", {instance: this});
      const params = new URLSearchParams(location.search);
      this.openSlug = params.get("event") || "";
      // The page the plugin sits on (the address bar shows an event's page while a pop-up is open).
      this.home = location.pathname;
      this.view = ["list", "calendar"].includes(params.get("view")) ? params.get("view") : this.settings.view;
      this.filter = params.get("type") || "all";
      this.events = [];
      this.month = this.monthOf(new Date());
      this.selectedDay = null;
      const {heading, intro} = this.settings;
      if (heading || intro) {
        this.head = document.createElement("header");
        this.head.className = "xc__head";
        this.head.innerHTML = `${heading ? `<h2 class="xc__heading">${esc(heading)}</h2>` : ""}${intro ? `<p class="xc__intro">${esc(intro)}</p>` : ""}`;
        el.append(this.head);
      }
      this.root = document.createElement("div");
      this.root.className = "xc";
      this.root.innerHTML = `<p class="xc__status" role="status">Loading experiences…</p>`;
      el.append(this.root);
      this.onClick = e => this.handleClick(e);
      this.onKey = e => {
        if (e.key === "Escape" && this.dialog?.open) this.close();
      };
      // Back while a pop-up is open closes it; Forward to an event's address opens it again.
      this.onPop = () => {
        if (this.dialog?.open && this.pushed && !history.state?.xcEvent) {
          this.pushed = false;
          this.close();
        } else if (!this.dialog?.open && history.state?.xcEvent) {
          const e = this.events.find(ev => ev.slug === history.state.xcEvent);
          if (e) {
            this.pushed = true;
            this.open(e.index, null, false);
          }
        }
      };
      this.root.addEventListener("click", this.onClick);
      document.addEventListener("keydown", this.onKey);
      window.addEventListener("popstate", this.onPop);
      this.load();
    }

    dataSettings() {
      const out = {};
      for (const [key, value] of Object.entries(this.el.dataset)) {
        if (key === "wmPlugin" || key === "state") continue;
        const path = key.split("__");
        let node = out;
        path.forEach((part, i) => {
          if (i === path.length - 1) node[part] = parseValue(value);
          else node = node[part] = node[part] || {};
        });
      }
      return out;
    }

    /* ---------- dates, always in the venue's time zone ---------- */

    parts(date) {
      const out = {};
      for (const p of new Intl.DateTimeFormat("en-US", {timeZone: this.settings.timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "short"}).formatToParts(date)) out[p.type] = p.value;
      return {year: +out.year, month: +out.month - 1, day: +out.day, weekday: out.weekday};
    }
    fmt(date, options) {
      return date.toLocaleString("en-US", {timeZone: this.settings.timeZone, ...options});
    }
    monthOf(date) {
      const p = this.parts(date);
      return {year: p.year, month: p.month};
    }
    monthKey(m) {
      return m.year * 12 + m.month;
    }
    monthLabel(m) {
      return new Date(Date.UTC(m.year, m.month, 15)).toLocaleString("en-US", {timeZone: "UTC", month: "long", year: "numeric"});
    }

    /* ---------- data ---------- */

    async load() {
      const s = this.settings;
      try {
        const items = await getEvents(s.source, s.maxPages);
        let events = items.map(item => this.toEvent(item)).filter(e => e.date);
        if (s.exclude) {
          const skip = String(s.exclude).split(",").map(slug => slug.trim());
          events = events.filter(e => !skip.includes(e.slug));
        }
        if (s.category) {
          const wanted = String(s.category).toLowerCase().split(",").map(c => c.trim());
          events = events.filter(e => wanted.includes(e.categoryName.toLowerCase()) || wanted.includes(e.category.key));
        }
        events.sort((a, b) => a.date - b.date);
        if (s.limit > 0) events = events.slice(0, s.limit);
        events.forEach((e, i) => (e.index = i));
        this.events = events;
        if (events.length && !events.some(e => this.monthKey(e.month) === this.monthKey(this.month))) this.month = events[0].month;
        if (!this.types().some(t => t.key === this.filter)) this.filter = "all";
      } catch (error) {
        console.error(`[${NAME}] could not load ${s.source}`, error);
      }
      this.render();
      this.el.dataset.count = this.events.length;
      // ?event=<slug> opens that event's pop-up.
      const linked = this.openSlug && this.events.find(e => e.slug === this.openSlug);
      if (linked) this.open(linked.index);
      emit(this.el, "afterInit", {instance: this});
    }

    toEvent(item) {
      const s = this.settings;
      const doc = new DOMParser().parseFromString(item.body || "", "text/html");
      const date = item.startDate ? new Date(item.startDate) : null;
      const categoryName = (item.categories && item.categories[0]) || "";
      const category = s.categories[categoryName.toLowerCase()] || {key: "default", theme: "black", line: categoryName, button: "Learn more"};
      const button = doc.querySelector("a.sqs-block-button-element, .sqs-block-button a, a[class*='button']");
      // The description's Text blocks as written (paragraphs, links, lists), for the pop-up.
      const description = [...doc.querySelectorAll(".sqs-block-html .sqs-html-content")]
        .filter(n => n.textContent.trim()).map(n => n.innerHTML);
      // The description's Image blocks: the URL, focal point and alt text set in each block.
      const images = [...doc.querySelectorAll(".sqs-block-image img")].map(img => ({
        src: img.getAttribute("data-image") || img.getAttribute("data-src") || img.getAttribute("src") || "",
        focus: (img.getAttribute("data-image-focal-point") || "0.5,0.5").split(",").map(n => `${Math.round(parseFloat(n) * 100)}%`).join(" "),
        alt: img.getAttribute("alt") || ""
      })).filter(i => i.src);
      const end = item.endDate ? new Date(item.endDate) : null;
      const meta = {};
      const tags = [];
      for (const tag of item.tags || []) {
        const m = tag.match(META_RE);
        if (m) meta[m[1].toLowerCase()] = m[2];
        else tags.push(tag.toLowerCase());
      }
      const p = date ? this.parts(date) : null;
      return {
        id: item.id,
        title: item.title,
        slug: item.urlId || "",
        url: item.fullUrl ? new URL(item.fullUrl, location.origin).href : "",
        date,
        end: end && !Number.isNaN(end.getTime()) ? end : null,
        description,
        day: p,
        month: p && {year: p.year, month: p.month},
        time: date ? this.fmt(date, {hour: "numeric", minute: "2-digit"}) : "",
        images: images.slice(0, 2),
        capacity: meta.capacity ? s.capacityText.replace("{capacity}", meta.capacity) : "",
        price: meta.price || "",
        categoryName,
        category,
        soldOut: tags.includes(String(s.soldOutTag).toLowerCase()),
        buttonText: button?.textContent.trim() || category.button,
        buttonHref: button?.getAttribute("href") || "",
      };
    }

    // Every type set in `categories`, then any other category found on an event.
    types() {
      const types = new Map(Object.values(this.settings.categories).map(c => [c.key, c]));
      for (const e of this.events) if (!types.has(e.category.key)) types.set(e.category.key, e.category);
      return [...types.values()];
    }
    visible() {
      return this.filter === "all" ? this.events : this.events.filter(e => e.category.key === this.filter);
    }

    /* ---------- render ---------- */

    render() {
      const s = this.settings;
      if (!this.events.length) {
        this.root.innerHTML = `<p class="xc__status">${esc(s.emptyText)}</p>`;
        return;
      }
      const events = this.visible();
      const inMonth = events.filter(e => this.monthKey(e.month) === this.monthKey(this.month));
      const count = this.view === "calendar"
        ? `${plural(inMonth.length, "experience")} in ${new Date(Date.UTC(this.month.year, this.month.month, 15)).toLocaleString("en-US", {timeZone: "UTC", month: "long"})}`
        : plural(events.length, "experience");
      const types = this.types();
      const chip = (key, label, mark, theme) =>
        `<button type="button" class="xc__chip xc--${esc(key)}"${ExperienceCalendar.theme(theme)} data-filter="${esc(key)}" aria-pressed="${this.filter === key}">${mark ? ExperienceCalendar.mark(mark) : ""}<span>${esc(label)}</span></button>`;
      if (!s.bar) {
        this.view = "list";
        this.root.innerHTML = this.list(events);
        return;
      }
      this.root.innerHTML = `
        <div class="xc__bar">
          ${s.category || types.length < 2 ? "<span></span>" : `<div class="xc__filters" role="group" aria-label="Filter by experience">${chip("all", "All")}${types.map(t => chip(t.key, t.line, t.mark, t.theme)).join("")}</div>`}
          <div class="xc__tools">
            <p class="xc__count" aria-live="polite">${esc(count)}</p>
            <div class="xc__views" role="group" aria-label="View">
              <button type="button" class="xc__view" data-view="list" aria-pressed="${this.view === "list"}">List</button>
              <button type="button" class="xc__view" data-view="calendar" aria-pressed="${this.view === "calendar"}">Calendar</button>
            </div>
          </div>
        </div>
        ${this.view === "calendar" ? this.calendar(events) : this.list(events)}`;
    }

    // The type's color theme, as the attribute Squarespace's theme colors hang on.
    static theme(name) {
      return name ? ` data-section-theme="${esc(name)}"` : "";
    }
    static mark(url) {
      return `<span class="xc__mark" style="--xc-mark:url('${esc(url)}')" aria-hidden="true"></span>`;
    }
    static peopleIcon() {
      return `<svg class="xc__icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="8" cy="6.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M2.5 17c.4-3.2 2.7-5.3 5.5-5.3 1.2 0 2.3.4 3.2 1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M15 11.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor"/></svg>`;
    }

    brandPanel(e) {
      return `<span class="xc__brand" aria-hidden="true">${e.category.mark ? ExperienceCalendar.mark(e.category.mark) : ""}<span class="xc__brand-name">${esc(this.settings.brand)}</span><span class="xc__brand-line">${esc(e.category.line)}</span></span>`;
    }
    details(e) {
      return [e.capacity, e.price].filter(Boolean).map(esc).join(`<span class="xc__dot" aria-hidden="true">·</span>`);
    }
    // The booking button (the event's own Button block).
    button(e) {
      if (!e.buttonHref) return "";
      const external = /^https?:\/\//i.test(e.buttonHref) && !e.buttonHref.includes(location.hostname);
      return `<a class="xc__btn" href="${esc(e.buttonHref)}"${external ? ' target="_blank" rel="noopener"' : ""}>${esc(e.buttonText)}<span class="xc__sr"> for ${esc(e.title)}, ${esc(this.fmt(e.date, {month: "long", day: "numeric"}))}${external ? " (opens in a new tab)" : ""}</span></a>`;
    }

    row(e) {
      const details = this.details(e);
      return `
        <li class="xc__row xc--${esc(e.category.key)}"${ExperienceCalendar.theme(e.category.theme)}>
          <p class="xc__date"><span>${esc(e.day.weekday)}</span><strong>${e.day.day}</strong><span>${esc(this.fmt(e.date, {month: "short"}))}</span></p>
          ${this.brandPanel(e)}
          <div class="xc__info">
            <p class="xc__time">${esc(e.time)}</p>
            <h3 class="xc__title"><button type="button" class="xc__open" data-open="${e.index}" aria-haspopup="dialog">${esc(e.title)}</button></h3>
            ${details ? `<p class="xc__details">${e.capacity ? ExperienceCalendar.peopleIcon() : ""}<span>${details}</span></p>` : ""}
          </div>
          <div class="xc__action">${e.soldOut ? `<span class="xc__btn xc__btn--soldout">${esc(this.settings.soldOutText)}</span>` : this.button(e)}</div>
        </li>`;
    }

    list(events) {
      if (!events.length) return `<p class="xc__status">${esc(this.settings.emptyText)}</p>`;
      if (!this.settings.months) return `<ul class="xc__rows">${events.map(e => this.row(e)).join("")}</ul>`;
      const groups = new Map();
      for (const e of events) {
        const key = this.monthKey(e.month);
        if (!groups.has(key)) groups.set(key, {label: this.monthLabel(e.month), events: []});
        groups.get(key).events.push(e);
      }
      return [...groups.values()].map(g => `
        <section class="xc__month">
          <h2 class="xc__month-title">${esc(g.label)}</h2>
          <ul class="xc__rows">${g.events.map(e => this.row(e)).join("")}</ul>
        </section>`).join("");
    }

    calendar(events) {
      const {year, month} = this.month;
      const today = this.parts(new Date());
      const first = new Date(Date.UTC(year, month, 1));
      const start = new Date(Date.UTC(year, month, 1 - first.getUTCDay()));
      const last = new Date(Date.UTC(year, month + 1, 0));
      const weeks = Math.ceil((first.getUTCDay() + last.getUTCDate()) / 7);
      const byDay = new Map();
      for (const e of events) {
        const key = `${e.day.year}-${e.day.month}-${e.day.day}`;
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key).push(e);
      }
      // Phones show one day's events under the grid: the picked day, else the first with events.
      const monthEvents = events.filter(e => this.monthKey(e.month) === this.monthKey(this.month));
      if (!monthEvents.some(e => e.day.day === this.selectedDay)) this.selectedDay = monthEvents[0]?.day.day ?? null;
      let cells = "";
      for (let i = 0; i < weeks * 7; i++) {
        const d = new Date(start.getTime() + i * 864e5);
        const out = d.getUTCMonth() !== month;
        const dayEvents = byDay.get(`${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`) || [];
        const isToday = d.getUTCFullYear() === today.year && d.getUTCMonth() === today.month && d.getUTCDate() === today.day;
        const selected = !out && d.getUTCDate() === this.selectedDay;
        const label = d.toLocaleString("en-US", {timeZone: "UTC", weekday: "long", month: "long", day: "numeric"});
        cells += `
          <div class="xc__cell${out ? " is-out" : ""}${isToday ? " is-today" : ""}${selected ? " is-selected" : ""}${dayEvents.length ? " has-events" : ""}" role="gridcell">
            ${!out && dayEvents.length
              ? `<button type="button" class="xc__daynum" data-day="${d.getUTCDate()}" aria-pressed="${selected}" aria-label="${esc(label)}, ${plural(dayEvents.length, "experience")}">${d.getUTCDate()}</button>`
              : `<span class="xc__daynum" aria-label="${esc(label)}">${d.getUTCDate()}</span>`}
            ${out ? "" : dayEvents.map(e => `<button type="button" class="xc__chipevent xc--${esc(e.category.key)}"${ExperienceCalendar.theme(e.category.theme)} data-open="${e.index}" aria-haspopup="dialog"><span class="xc__chiptime">${esc(e.time)}</span>${e.category.mark ? ExperienceCalendar.mark(e.category.mark) : ""}<span class="xc__chiptitle">${esc(e.title)}</span></button>`).join("")}
            ${out ? "" : `<span class="xc__dots" aria-hidden="true">${dayEvents.map(e => `<i class="xc--${esc(e.category.key)}"${ExperienceCalendar.theme(e.category.theme)}></i>`).join("")}</span>`}
          </div>`;
      }
      const dayList = monthEvents.filter(e => e.day.day === this.selectedDay);
      const minKey = Math.min(this.monthKey(this.monthOf(new Date())), this.monthKey(this.events[0].month));
      const maxKey = this.monthKey(this.events[this.events.length - 1].month);
      const key = this.monthKey(this.month);
      return `
        <div class="xc__cal">
          <div class="xc__calhead">
            <h2 class="xc__month-title" aria-live="polite">${esc(this.monthLabel(this.month))}</h2>
            <div class="xc__calnav">
              <button type="button" class="xc__nav xc__nav--today" data-month="today">Today</button>
              <button type="button" class="xc__nav" data-month="-1" aria-label="Previous month"${key <= minKey ? " disabled" : ""}>←</button>
              <button type="button" class="xc__nav" data-month="1" aria-label="Next month"${key >= maxKey ? " disabled" : ""}>→</button>
            </div>
          </div>
          <div class="xc__grid" role="grid" aria-label="${esc(this.monthLabel(this.month))}">
            <div class="xc__weekdays" role="row">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => `<span role="columnheader"><abbr title="${d}">${d[0]}</abbr><b>${d}</b></span>`).join("")}</div>
            <div class="xc__cells">${cells}</div>
          </div>
          <ul class="xc__rows xc__dayrows">${dayList.length ? dayList.map(e => this.row(e)).join("") : `<li class="xc__status">${esc(this.settings.emptyMonthText)}</li>`}</ul>
        </div>`;
    }

    /* ---------- pop-up ---------- */

    // One experience as the pop-up's card: the same card, in the same order, as the event's own
    // page (experience-page).
    card(e) {
      const s = this.settings;
      const time = timeRange(e.time, e.end && e.end > e.date ? this.fmt(e.end, {hour: "numeric", minute: "2-digit"}) : "");
      const facts = [["Time", time], ["Seats", e.capacity], ["Price", e.price]].filter(f => f[1]);
      const id = `xc-title-${esc(e.slug || e.index)}`;
      const actions = e.soldOut
        ? `<a class="xc__btn xc__upcoming" href="${esc(s.upcomingLink)}">${esc(s.upcomingText)}</a>`
        : `${this.button(e)}
            ${s.note && e.buttonHref ? `<p class="xc__note">${esc(s.note)}</p>` : ""}
            ${e.url ? this.share(e) : ""}`;
      return `
        <div class="xc__pop xc--${esc(e.category.key)}"${ExperienceCalendar.theme(e.category.theme)}>
          <button type="button" class="xc__close" data-close aria-label="Close"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg></button>
          ${e.category.logo ? `<div class="xc__band"><img class="xc__band-logo" src="${esc(s.logoBase + e.category.logo)}" alt="${esc(`${s.brand} ${e.category.line}`)}"></div>` : ""}
          <div class="xc__popbody">
            ${e.soldOut ? `<p class="xc__badge">${esc(s.soldOutText)}</p>` : ""}
            <p class="xc__popdate">${esc(this.fmt(e.date, {weekday: "long", month: "long", day: "numeric", year: "numeric"}))}</p>
            <h2 class="xc__poptitle" id="${id}">${esc(e.title)}</h2>
            ${e.description.map(html => `<div class="xc__poptext">${html}</div>`).join("")}
            ${facts.length ? `<dl class="xc__facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
            ${actions}
            ${e.images.length ? `<div class="xc__photos">${e.images.map(i => `<img src="${esc(sized(i.src, 750))}" alt="${esc(i.alt)}" style="object-position: ${esc(i.focus)}" loading="lazy">`).join("")}</div>` : ""}
          </div>
        </div>`;
    }

    // "Copy link", or "Share" where the phone has a share sheet. Handled by shareClick below.
    share(e) {
      const s = this.settings;
      const sheet = typeof navigator.share === "function" && matchMedia("(max-width: 767px), (pointer: coarse)").matches;
      const label = sheet ? s.shareSheetText : s.shareText;
      return `<p class="xc__share"><button type="button" class="xc__sharebtn" data-xc-share="${esc(e.url)}" data-xc-title="${esc(e.title)}" data-xc-mode="${sheet ? "sheet" : "copy"}" data-xc-label="${esc(label)}" data-xc-done="${esc(s.sharedText)}">${ExperienceCalendar.linkIcon()}<span>${esc(label)}</span></button><span class="xc__sr" role="status" aria-live="polite"></span></p>`;
    }
    static linkIcon() {
      return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M6.8 9.2l2.4-2.4M7.6 4.6l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7l-1.2 1.2M8.4 11.4l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
    }

    open(index, opener, push = true) {
      const e = this.events[index];
      if (!e) return;
      if (!this.dialog) {
        this.dialog = document.createElement("dialog");
        this.dialog.className = "xc__dialog";
        this.dialog.addEventListener("click", ev => {
          // "See upcoming experiences" on the page that lists them: the list is behind the pop-up.
          const upcoming = ev.target.closest(".xc__upcoming");
          const here = upcoming && new URL(upcoming.href).pathname === this.home;
          if (here) ev.preventDefault();
          if (here || ev.target === this.dialog || ev.target.closest("[data-close]")) this.close();
        });
        // However the pop-up closes (X, Escape, outside click), put the address back.
        this.dialog.addEventListener("close", () => {
          if (this.pushed) {
            this.pushed = false;
            if (history.state?.xcEvent) history.back();
          }
          this.opener?.focus();
        });
        this.el.append(this.dialog);
      }
      this.opener = opener;
      this.dialog.setAttribute("aria-labelledby", `xc-title-${e.slug || e.index}`);
      this.dialog.innerHTML = this.card(e);
      if (!this.dialog.open) this.dialog.showModal();
      // The address bar shows the event's own page while its pop-up is open.
      if (push && this.settings.url && e.url && !this.pushed) {
        history.pushState({xcEvent: e.slug}, "", e.url);
        this.pushed = true;
      }
      emit(this.el, "open", {instance: this, event: e});
    }
    close() {
      if (this.dialog?.open) this.dialog.close();
    }

    /* ---------- events ---------- */

    handleClick(event) {
      const t = event.target.closest("[data-filter],[data-view],[data-month],[data-day],[data-open]");
      if (!t || !this.root.contains(t)) return;
      if (t.dataset.open !== undefined) return this.open(+t.dataset.open, t);
      let focus;
      if (t.dataset.filter) {
        this.filter = t.dataset.filter;
        focus = `[data-filter="${this.filter}"]`;
      } else if (t.dataset.view) {
        this.view = t.dataset.view;
        focus = `[data-view="${this.view}"]`;
      } else if (t.dataset.month) {
        if (t.dataset.month === "today") this.month = this.monthOf(new Date());
        else {
          const d = new Date(Date.UTC(this.month.year, this.month.month + +t.dataset.month, 1));
          this.month = {year: d.getUTCFullYear(), month: d.getUTCMonth()};
        }
        this.selectedDay = null;
        focus = `[data-month="${t.dataset.month}"]`;
      } else if (t.dataset.day) {
        this.selectedDay = +t.dataset.day;
        focus = `[data-day="${this.selectedDay}"]`;
      }
      this.render();
      const next = this.root.querySelector(focus);
      (next && !next.disabled ? next : this.root.querySelector(".xc__nav--today"))?.focus();
      emit(this.el, "change", {instance: this, view: this.view, filter: this.filter});
    }

    destroy() {
      this.close();
      this.root.removeEventListener("click", this.onClick);
      document.removeEventListener("keydown", this.onKey);
      window.removeEventListener("popstate", this.onPop);
      this.dialog?.remove();
      this.head?.remove();
      this.root.remove();
      delete this.el.dataset.state;
      delete this.el.dataset.count;
      emit(this.el, "destroy", {instance: this});
    }
  }

  function init() {
    document.querySelectorAll(`[data-wm-plugin="${NAME}"]:not([data-state])`).forEach(el => {
      el.dataset.state = "loading";
      try {
        el[GLOBAL] = new ExperienceCalendar(el);
        el.dataset.state = "ready";
      } catch (error) {
        el.dataset.state = "error";
        console.error(`[${NAME}] could not start`, error);
      }
    });
  }

  // "Copy link" / "Share" on any card, in a pop-up or on an event page.
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = Object.assign(document.createElement("textarea"), {value: text});
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;opacity:0";
      (document.querySelector("dialog[open]") || document.body).append(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    }
  }
  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-xc-share]");
    if (!button) return;
    const url = button.dataset.xcShare;
    if (button.dataset.xcMode === "sheet") {
      try {
        await navigator.share({title: button.dataset.xcTitle, url});
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }
    const ok = await copyText(url);
    const label = button.querySelector("span");
    const status = button.parentElement.querySelector('[role="status"]');
    label.textContent = ok ? button.dataset.xcDone : "Copy failed";
    if (status) status.textContent = ok ? button.dataset.xcDone : "Copy failed";
    button.classList.toggle("is-done", ok);
    clearTimeout(button.xcTimer);
    button.xcTimer = setTimeout(() => {
      label.textContent = button.dataset.xcLabel;
      if (status) status.textContent = "";
      button.classList.remove("is-done");
    }, 2400);
  });

  // init() starts any mount added later (one without data-state), e.g. experience-page's list.
  window[GLOBAL] = {init};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once: true});
  else init();

  if (window.self !== window.top) {
    new MutationObserver((_, observer) => {
      if (!document.body.classList.contains("sqs-edit-mode-active")) return;
      document.querySelectorAll(`[data-wm-plugin="${NAME}"]`).forEach(el => el[GLOBAL]?.destroy());
      observer.disconnect();
    }).observe(document.body, {attributes: true, attributeFilter: ["class"]});
  }
})();
