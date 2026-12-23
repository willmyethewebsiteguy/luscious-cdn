/* Journal List v1.1.0 — Luscious
 * The Journal page (/journal) in Jay's design: the page title, category filters, and one row per
 * post (category, title, excerpt, featured image), with "Older posts" to load more.
 * The first page is built straight from Squarespace's own list, which is already in the page, so
 * nothing waits on a request (1.1.0); ?format=json is only used for the filters and Older posts.
 * The team keeps writing posts in Squarespace as usual.
 *
 * Install: one <link> (journal-list.css) and one <script defer> (journal-list.js) in the Journal
 * page's Page Header Code Injection. The script only acts on the list (not on posts), and replaces
 * Squarespace's own list once its rows are ready; if it can't load, the native list stays.
 *
 * Filters: "All" plus each category that has at least one published post (Post settings →
 * Categories). Picking one loads that category from Squarespace (?category=…, so the link can be
 * shared). Each row shows the post's first category, its title, its excerpt (Post settings →
 * Excerpt; optional) and its featured image.
 *
 * In the editor the script steps aside so the blog's own settings stay reachable.
 *
 * Settings (window.wmJournalListSettings, merged over CONFIG below):
 *   title      the page heading ("" uses the Journal page's own title)
 *   filters    false hides the category filters
 *   labels     {all, older, empty, loading}
 */
(function () {
  "use strict";

  const NAME = "journal-list";
  const GLOBAL = "wmJournalList";
  const user = window[`${GLOBAL}Settings`] || {};
  const CONFIG = {
    title: "",
    filters: true,
    ...user,
    labels: {all: "All", older: "Older posts", empty: "No posts here yet.", loading: "Loading…", ...(user.labels || {})},
  };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const emit = (target, type, detail) =>
    target.dispatchEvent(new CustomEvent(`${GLOBAL}:${type}`, {bubbles: true, detail}));
  const inEditor = () => document.body.classList.contains("sqs-edit-mode-active");
  const plain = html => {
    const div = document.createElement("div");
    div.innerHTML = html || "";
    return div.textContent.replace(/\s+/g, " ").trim();
  };
  const jsonUrl = url => {
    const u = new URL(url, location.origin);
    u.searchParams.set("format", "json");
    return u.pathname + u.search;
  };

  class JournalList {
    constructor(content) {
      this.content = content; // the blog section's .content element
      this.hidden = [];
      // Squarespace filters a list both as /journal?category=X and /journal/category/X
      const [base, pathCategory] = location.pathname.split("/category/");
      this.base = base;
      this.category = new URLSearchParams(location.search).get("category") ||
        (pathCategory ? decodeURIComponent(pathCategory.replace(/\/$/, "")) : "");
      this.next = null;
      this.loading = false;
    }

    init() {
      emit(this.content, "beforeInit", {instance: this});
      const native = this.readNative();
      if (!native.items.length && !this.content.querySelector(".blog-list")) return;

      this.root = el("div", "wm-jl");
      this.root.setAttribute("data-wm-plugin", NAME);
      const header = el("header", "wm-jl-header");
      const ctx = window.Static && Static.SQUARESPACE_CONTEXT && Static.SQUARESPACE_CONTEXT.collection;
      header.append(el("h1", "wm-jl-title", CONFIG.title || (ctx && ctx.title) || "Journal"));
      this.root.append(header);

      if (CONFIG.filters) {
        this.filters = el("nav", "wm-jl-filters");
        this.filters.setAttribute("aria-label", "Categories");
        this.root.append(this.filters);
        this.buildFilters(native.items);
      }

      this.list = el("div", "wm-jl-list");
      this.list.setAttribute("aria-live", "polite");
      this.more = el("button", "wm-jl-more", CONFIG.labels.older);
      this.more.type = "button";
      this.more.addEventListener("click", () => this.loadMore());
      const moreWrap = el("div", "wm-jl-pagination");
      moreWrap.append(this.more);
      this.root.append(this.list, moreWrap);

      this.render({items: native.items, pagination: native.next ? {nextPage: true, nextPageUrl: native.next} : {}}, false);

      // Replace the native list: hide everything else in the section, restore on destroy
      for (const child of [...this.content.children]) {
        if (child.hidden) continue;
        child.hidden = true;
        this.hidden.push(child);
      }
      this.content.prepend(this.root);
      emit(this.content, "afterInit", {instance: this});
    }

    // The posts Squarespace already rendered, in the same shape as ?format=json items
    readNative() {
      const items = [...this.content.querySelectorAll(".blog-list article.blog-item")].map(article => {
        const link = article.querySelector(".blog-title a") || article.querySelector("a[href]");
        const img = article.querySelector("img");
        const [fx, fy] = ((img && img.getAttribute("data-image-focal-point")) || "").split(",").map(parseFloat);
        const category = article.querySelector(".blog-categories");
        const excerpt = article.querySelector(".blog-excerpt");
        return {
          title: link ? link.textContent.trim() : "",
          fullUrl: link ? link.getAttribute("href") : "#",
          categories: category ? [category.textContent.trim()] : [],
          excerpt: excerpt ? excerpt.innerHTML : "",
          assetUrl: img ? img.getAttribute("data-src") || img.getAttribute("src") : "",
          mediaFocalPoint: isFinite(fx) && isFinite(fy) ? {x: fx, y: fy} : null,
        };
      });
      const older = this.content.querySelector(".blog-list a[href*='offset=']");
      return {items, next: older ? older.getAttribute("href") : null};
    }

    listUrl(category) {
      return category ? `${this.base}?category=${encodeURIComponent(category)}` : this.base;
    }

    async fetch(url) {
      const res = await fetch(jsonUrl(url), {credentials: "same-origin"});
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      return res.json();
    }

    // "All" plus each category that has a published post. The categories on this page show at
    // once; the rest of the blog's categories are checked in the background (one light request each).
    async buildFilters(items) {
      const make = (label, value) => {
        const chip = el("button", "wm-jl-chip", label);
        chip.type = "button";
        chip.dataset.category = value;
        chip.setAttribute("aria-pressed", String(value === this.category));
        chip.addEventListener("click", () => this.select(value));
        return chip;
      };
      const shown = new Set();
      const add = name => {
        if (!name || shown.has(name)) return;
        shown.add(name);
        this.filters.append(make(name, name));
      };
      this.filters.replaceChildren(make(CONFIG.labels.all, ""));
      add(this.category);
      for (const item of items) add((item.categories || [])[0]);
      this.filters.hidden = this.filters.children.length < 2;

      let categories = [];
      try {
        const data = await this.fetch(this.listUrl(""));
        categories = (data.collection && data.collection.categories) || [];
      } catch (err) {
        return;
      }
      const checks = await Promise.all(categories.filter(name => !shown.has(name)).map(async name => {
        try {
          const data = await this.fetch(this.listUrl(name));
          return (data.items || []).length ? name : null;
        } catch (err) {
          return null;
        }
      }));
      for (const name of checks) add(name);
      this.filters.hidden = this.filters.children.length < 2;
    }

    async select(category) {
      if (this.loading || category === this.category) return;
      this.category = category;
      for (const chip of this.filters.children) {
        chip.setAttribute("aria-pressed", String(chip.dataset.category === category));
      }
      history.replaceState(history.state, "", this.listUrl(category));
      await this.load(this.listUrl(category), false);
    }

    loadMore() {
      if (this.next) this.load(this.next, true);
    }

    async load(url, append) {
      this.loading = true;
      this.root.classList.add("wm-jl--loading");
      this.more.textContent = append ? CONFIG.labels.loading : CONFIG.labels.older;
      try {
        this.render(await this.fetch(url), append);
      } catch (err) {
        console.warn(`[${NAME}] could not load posts`, err);
      }
      this.loading = false;
      this.root.classList.remove("wm-jl--loading");
      this.more.textContent = CONFIG.labels.older;
    }

    render(data, append) {
      const items = data.items || [];
      if (!append) this.list.replaceChildren();
      for (const item of items) this.list.append(this.row(item));
      if (!this.list.children.length) this.list.append(el("p", "wm-jl-empty", CONFIG.labels.empty));
      const page = data.pagination || {};
      this.next = page.nextPage && page.nextPageUrl ? page.nextPageUrl : null;
      this.more.parentElement.hidden = !this.next;
    }

    row(item) {
      const row = el("article", "wm-jl-row");
      const text = el("div", "wm-jl-row__text");
      const category = (item.categories || [])[0];
      if (category) text.append(el("p", "wm-jl-row__category", category));
      const title = el("h2", "wm-jl-row__title");
      const link = el("a", "wm-jl-row__link", item.title);
      link.href = item.fullUrl;
      title.append(link);
      text.append(title);
      const excerpt = plain(item.excerpt);
      if (excerpt) text.append(el("p", "wm-jl-row__excerpt", excerpt));
      row.append(text);

      const media = el("a", "wm-jl-row__image");
      media.href = item.fullUrl;
      media.tabIndex = -1;
      media.setAttribute("aria-hidden", "true");
      if (item.assetUrl) {
        const img = el("img");
        img.src = `${item.assetUrl}?format=1000w`;
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        const focal = item.mediaFocalPoint;
        if (focal) img.style.objectPosition = `${focal.x * 100}% ${focal.y * 100}%`;
        media.append(img);
      }
      row.append(media);
      return row;
    }

    destroy() {
      if (this.root) this.root.remove();
      for (const child of this.hidden) child.hidden = false;
      this.hidden = [];
      delete this.content[GLOBAL];
      emit(this.content, "destroy", {});
    }
  }

  // The blog list's section: the .content that holds Squarespace's own list (.blog-list)
  function findLists() {
    if (!document.body.classList.contains("view-list")) return [];
    return [...document.querySelectorAll(".page-section .content")].filter(content =>
      [...content.children].some(child => child.matches(".blog-list, .collection-content-wrapper")));
  }

  function init() {
    if (inEditor()) return;
    for (const content of findLists()) {
      if (content[GLOBAL]) continue;
      content[GLOBAL] = new JournalList(content);
      content[GLOBAL].init();
    }
  }

  function destroyAll() {
    for (const content of document.querySelectorAll(".page-section .content")) {
      if (content[GLOBAL]) content[GLOBAL].destroy();
    }
  }

  new MutationObserver(() => (inEditor() ? destroyAll() : init()))
    .observe(document.body, {attributes: true, attributeFilter: ["class"]});

  window[GLOBAL] = {init, destroy: destroyAll};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
