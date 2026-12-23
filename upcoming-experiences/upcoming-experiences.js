/* Upcoming Experiences v2.3.0 — Luscious
 * Reads an Events collection (default /experience-calendar). Each upcoming event is one card:
 * the event's start date, its first category (card color), its title, a capacity line from a
 * `capacity: …` tag, its excerpt, and the first Button block in its description.
 * Tags written `key: value` are read as metadata (only `capacity` is shown today).
 *
 * The row snaps one card at a time. On desktop the cards are sized so a whole number of them
 * fits between the intro card and the page's right inset (`fit`, on by default), so every
 * stop, the last one included, shows whole cards and the last card ends at the inset.
 */
(function () {
  "use strict";

  const NAME = "upcoming-experiences";
  const GLOBAL = "wmUpcomingExperiences";
  const META_RE = /^\s*([\w-]+)\s*:\s*(.+?)\s*$/;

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
  const textOf = html => new DOMParser().parseFromString(html || "", "text/html").body.textContent.trim();

  async function getCollectionItems(url, maxPages) {
    const items = [];
    let next = `${url}${url.includes("?") ? "&" : "?"}format=json`;
    for (let page = 0; next && page < maxPages; page++) {
      const response = await fetch(next, {credentials: "same-origin"});
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      const data = await response.json();
      // Events collections list `upcoming` (Squarespace drops events once they end) and `past`.
      items.push(...(data.upcoming || data.items || []));
      next = data.pagination?.nextPage ? data.pagination.nextPageUrl : null;
      if (next) next += `${next.includes("?") ? "&" : "?"}format=json`;
    }
    return items;
  }

  class UpcomingExperiences {
    static defaults = {
      source: "/experience-calendar",
      // Each card's title opens that experience's pop-up on this page (the Experiences page,
      // which runs the experience-calendar plugin), instead of the event's own page.
      calendarPage: "/whats-next",
      category: "",
      limit: 12,
      maxPages: 5,
      hidePast: true,
      // Size the cards so a whole number fits beside the intro card (desktop). `false` keeps
      // every card at --ue-card-width.
      fit: true,
      // The narrowest a fitted card may get, as a share of --ue-card-width.
      fitMin: 0.85,
      timeZone: "America/Los_Angeles",
      capacityText: "{capacity} max",
      mark: "https://images.squarespace-cdn.com/content/v1/6af23b7e48c85f3712af1f14/13ebcbb1-5204-49e3-a3a3-3c05d7bd8a2a/experiences-image0.png",
      brand: "Luscious",
      soldOutTag: "Sold out",
      soldOutText: "Sold out",
      emptyText: "New experiences are on the way. Check back soon.",
      // Matched against each event's first category, lowercase. `theme` is the Squarespace color
      // theme the card header borrows its colors from (black = Darkest 1, dark = Dark 1,
      // dark-bold = Dark 2, bright-inverse = Bright 2); `key` names the type in the CSS.
      categories: {
        // `mark` is each brand's own mark; the card header falls back to the shared `mark` above.
        "supper club": {key: "supper", theme: "black", line: "Supper Club", button: "Reserve", mark: "https://images.squarespace-cdn.com/content/v2/namespaces/website/libraries/6af23b7e48c85f3712af1f14/f7ad4fff-d9e1-4d35-8e0a-00926d4e3f29/luscious-mark-supper.png"},
        "learning": {key: "learning", theme: "dark", line: "Learning", button: "Book a class", mark: "https://images.squarespace-cdn.com/content/v2/namespaces/website/libraries/6af23b7e48c85f3712af1f14/c10f7576-0577-4639-8f1a-ad4ad53371f6/luscious-mark-learning.png"},
        "lounge": {key: "lounge", theme: "dark-bold", line: "Lounge", button: "Get the heads-up", mark: "https://images.squarespace-cdn.com/content/v2/namespaces/website/libraries/6af23b7e48c85f3712af1f14/f97f3405-1615-4a19-813b-9c855eec4be8/luscious-mark-lounge.png"},
        "luminaries": {key: "luminaries", theme: "bright-inverse", line: "Luminaries", button: "Get the heads-up", mark: "https://images.squarespace-cdn.com/content/v2/namespaces/website/libraries/6af23b7e48c85f3712af1f14/25ccfe2a-7009-4941-802b-fff6c0230bd1/luscious-mark-luminaries.png"},
      },
    };

    constructor(el) {
      this.el = el;
      this.settings = merge({}, UpcomingExperiences.defaults, window[`${GLOBAL}Settings`], this.jsonSettings(), this.dataSettings());
      emit(el, "beforeInit", {instance: this});
      this.intro = [...el.children].filter(child => !child.matches('script[type="application/json"]'));
      this.render();
      this.bind();
      this.load();
    }

    jsonSettings() {
      const script = this.el.querySelector('script[type="application/json"][data-settings]');
      if (!script) return {};
      try {
        return JSON.parse(script.textContent);
      } catch (error) {
        console.warn(`[${NAME}] settings JSON could not be read`, error);
        return {};
      }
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

    render() {
      const root = document.createElement("div");
      root.className = "ue";
      root.innerHTML = `
        <div class="ue__track" tabindex="-1">
          <div class="ue__intro">
            <div class="ue__intro-copy"></div>
            <div class="ue__intro-foot">
              <div class="ue__nav">
                <button type="button" class="ue__arrow ue__arrow--prev" aria-label="Previous experiences" disabled>${UpcomingExperiences.arrow("left")}</button>
                <button type="button" class="ue__arrow ue__arrow--next" aria-label="Next experiences">${UpcomingExperiences.arrow("right")}</button>
              </div>
            </div>
          </div>
          <ul class="ue__list" aria-live="polite" aria-busy="true"></ul>
        </div>`;
      const copy = root.querySelector(".ue__intro-copy");
      const foot = root.querySelector(".ue__intro-foot");
      for (const node of this.intro) {
        if (node.matches("a") || node.querySelector?.(":scope > a:only-child")) foot.prepend(node);
        else copy.append(node);
      }
      foot.querySelector("a")?.classList.add("ue__all");
      this.el.append(root);
      this.root = root;
      this.track = root.querySelector(".ue__track");
      this.introCard = root.querySelector(".ue__intro");
      this.list = root.querySelector(".ue__list");
      this.prev = root.querySelector(".ue__arrow--prev");
      this.next = root.querySelector(".ue__arrow--next");
    }

    static arrow(dir) {
      const d = dir === "left" ? "M13 8H3M7 4L3 8l4 4" : "M3 8h10M9 4l4 4-4 4";
      return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }

    bind() {
      this.onPrev = () => this.step(-1);
      this.onNext = () => this.step(1);
      this.onScroll = () => {
        cancelAnimationFrame(this.raf);
        this.raf = requestAnimationFrame(() => this.updateArrows());
      };
      this.prev.addEventListener("click", this.onPrev);
      this.next.addEventListener("click", this.onNext);
      this.track.addEventListener("scroll", this.onScroll, {passive: true});
      this.list.addEventListener("scroll", this.onScroll, {passive: true});
      window.addEventListener("resize", this.onScroll);
      this.resizeObserver = new ResizeObserver(() => {
        this.fit();
        this.updateArrows();
      });
      this.resizeObserver.observe(this.el);
    }

    // Desktop: size the cards so a whole number fits between the intro card and the page's
    // right inset. The row itself runs on to the edge of the window, so the next card still
    // peeks in, but the last card stops at the inset and no stop leaves a sliver of a card.
    fit() {
      const style = this.el.style;
      const props = ["--ue-card-fit", "--ue-intro-fit", "--ue-end-inset"];
      const desktop = !window.matchMedia("(max-width: 767px)").matches;
      if (!this.settings.fit || !desktop) return props.forEach(prop => style.removeProperty(prop));
      const computed = getComputedStyle(this.el);
      const px = name => parseFloat(computed.getPropertyValue(name)) || 0;
      const gap = parseFloat(getComputedStyle(this.list).columnGap) || 0;
      const card = px("--ue-card-width") || 240;
      const intro = px("--ue-intro-width") || this.introCard.offsetWidth;
      // The page inset is the right edge of the block the plugin sits in.
      const track = this.track.getBoundingClientRect();
      const inset = Math.max(0, track.right - (this.el.parentElement || this.el).getBoundingClientRect().right);
      const room = track.width - intro - gap - inset;
      if (room < card * this.settings.fitMin) return props.forEach(prop => style.removeProperty(prop));
      const widthFor = n => Math.floor((room - (n - 1) * gap) / n);
      let count = Math.max(1, Math.round((room + gap) / (card + gap)));
      if (count > 1 && widthFor(count) < card * this.settings.fitMin) count -= 1;
      // Cards get a whole-pixel width, so every stop lands on a whole pixel. The few pixels
      // left over go to the intro card.
      const width = widthFor(count);
      const spare = room - (count * width + (count - 1) * gap);
      style.setProperty("--ue-card-fit", `${width}px`);
      style.setProperty("--ue-intro-fit", `${(intro + spare).toFixed(2)}px`);
      style.setProperty("--ue-end-inset", `${inset.toFixed(2)}px`);
    }

    // Desktop scrolls the whole row; phones stack the intro and scroll only the cards.
    get scroller() {
      return window.matchMedia("(max-width: 767px)").matches ? this.list : this.track;
    }

    step(direction) {
      const card = this.list.querySelector(".ue__card");
      if (!card) return;
      const gap = parseFloat(getComputedStyle(this.list).columnGap) || 0;
      this.scroller.scrollBy({left: direction * (card.offsetWidth + gap), behavior: "smooth"});
    }

    updateArrows() {
      const el = this.scroller;
      const max = el.scrollWidth - el.clientWidth - 2;
      this.prev.disabled = el.scrollLeft <= 2;
      this.next.disabled = el.scrollLeft >= max;
    }

    async load() {
      const s = this.settings;
      try {
        const items = await getCollectionItems(s.source, s.maxPages);
        let events = items.map(item => this.toEvent(item)).filter(Boolean);
        if (s.category) {
          const wanted = String(s.category).toLowerCase().split(",").map(c => c.trim());
          events = events.filter(e => wanted.includes(e.categoryName.toLowerCase()));
        }
        if (s.hidePast) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          events = events.filter(e => !e.end || e.end >= today);
        }
        events.sort((a, b) => (a.date ? a.date.getTime() : Infinity) - (b.date ? b.date.getTime() : Infinity));
        events = events.slice(0, s.limit);
        this.list.innerHTML = events.length
          ? events.map(e => this.card(e)).join("")
          : `<li class="ue__empty">${esc(s.emptyText)}</li>`;
        this.el.dataset.count = events.length;
      } catch (error) {
        console.error(`[${NAME}] could not load ${s.source}`, error);
        this.list.innerHTML = `<li class="ue__empty">${esc(s.emptyText)}</li>`;
      }
      this.list.setAttribute("aria-busy", "false");
      this.fit();
      this.updateArrows();
      emit(this.el, "afterInit", {instance: this});
    }

    toEvent(item) {
      const s = this.settings;
      const doc = new DOMParser().parseFromString(item.body || "", "text/html");
      const date = item.startDate ? new Date(item.startDate) : null;
      const categoryName = (item.categories && item.categories[0]) || "";
      const category = s.categories[categoryName.toLowerCase()] || {key: "default", theme: "black", line: categoryName, button: "Learn more"};
      const button = doc.querySelector("a.sqs-block-button-element, .sqs-block-button a, a[class*='button']");
      const meta = {};
      const tags = [];
      for (const tag of item.tags || []) {
        const m = tag.match(META_RE);
        if (m) meta[m[1].toLowerCase()] = m[2];
        else tags.push(tag.toLowerCase());
      }
      return {
        title: item.title,
        url: `${s.calendarPage}?event=${encodeURIComponent(item.urlId || "")}`,
        date: date && !Number.isNaN(date.getTime()) ? date : null,
        end: item.endDate ? new Date(item.endDate) : null,
        detail: textOf(item.excerpt),
        capacity: meta.capacity ? s.capacityText.replace("{capacity}", meta.capacity) : "",
        meta,
        categoryName,
        category,
        soldOut: tags.includes(String(s.soldOutTag).toLowerCase()),
        buttonText: button?.textContent.trim() || category.button,
        buttonHref: button?.getAttribute("href") || `${s.calendarPage}?event=${encodeURIComponent(item.urlId || "")}`,
      };
    }

    card(e) {
      const s = this.settings;
      const tz = s.timeZone || undefined;
      const weekday = e.date ? e.date.toLocaleDateString("en-US", {weekday: "long", timeZone: tz}) : "";
      const day = e.date ? e.date.toLocaleDateString("en-US", {month: "long", day: "numeric", year: "numeric", timeZone: tz}) : "";
      const iso = e.date ? new Intl.DateTimeFormat("en-CA", {timeZone: tz}).format(e.date) : "";
      const external = /^https?:\/\//i.test(e.buttonHref) && !e.buttonHref.includes(location.hostname);
      const action = e.soldOut
        ? `<span class="ue__btn ue__btn--soldout">${esc(s.soldOutText)}</span>`
        : `<a class="ue__btn" href="${esc(e.buttonHref)}"${external ? ' target="_blank" rel="noopener"' : ""}>${esc(e.buttonText)}<span class="ue__sr"> for ${esc(e.title)}${day ? `, ${esc(day)}` : ""}${external ? " (opens OpenTable in a new tab)" : ""}</span></a>`;
      return `
        <li class="ue__card ue--${esc(e.category.key)}"${e.category.theme ? ` data-section-theme="${esc(e.category.theme)}"` : ""}>
          <div class="ue__head" aria-hidden="true">
            ${e.category.mark || s.mark ? `<span class="ue__mark" style="--ue-mark:url('${esc(e.category.mark || s.mark)}')"></span>` : ""}
            <span class="ue__brand">${esc(s.brand)}</span>
            <span class="ue__line">${esc(e.category.line)}</span>
          </div>
          <div class="ue__body">
            ${e.date ? `<p class="ue__date"><time datetime="${iso}"><span>${esc(weekday)}</span> <span>${esc(day)}</span></time></p>` : ""}
            <h3 class="ue__title"><a href="${esc(e.url)}">${esc(e.title)}</a></h3>
            ${e.capacity ? `<p class="ue__detail ue__detail--people">${UpcomingExperiences.peopleIcon()}<span>${esc(e.capacity)}</span></p>` : ""}
            ${e.detail ? `<p class="ue__detail"><span>${esc(e.detail)}</span></p>` : ""}
            <div class="ue__action">${action}</div>
          </div>
        </li>`;
    }

    static peopleIcon() {
      return `<svg class="ue__icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="8" cy="6.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M2.5 17c.4-3.2 2.7-5.3 5.5-5.3 1.2 0 2.3.4 3.2 1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M15 11.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor"/></svg>`;
    }

    destroy() {
      this.prev.removeEventListener("click", this.onPrev);
      this.next.removeEventListener("click", this.onNext);
      this.track.removeEventListener("scroll", this.onScroll);
      this.list.removeEventListener("scroll", this.onScroll);
      window.removeEventListener("resize", this.onScroll);
      this.resizeObserver.disconnect();
      for (const prop of ["--ue-card-fit", "--ue-intro-fit", "--ue-end-inset"]) this.el.style.removeProperty(prop);
      for (const node of this.intro) this.el.append(node);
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
        el[GLOBAL] = new UpcomingExperiences(el);
        el.dataset.state = "ready";
      } catch (error) {
        el.dataset.state = "error";
        console.error(`[${NAME}] could not start`, error);
      }
    });
  }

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
