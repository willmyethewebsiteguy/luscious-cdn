/* Journal Post v1.3.1 — Luscious
 * Styles every Journal post (/journal/<slug>) like Jay's article design. The post body is built
 * with normal Squarespace blocks; journal-post.css styles them, this script adds the rest.
 *
 * Install (1.1.0, for a page with no flash):
 *   journal-post.css  a <link> in the Journal's Page Header Code Injection, so posts are styled
 *                     from the first paint
 *   journal-post.js   a plain <script> (no defer) in the Journal's Post Item Code Injection, which
 *                     Squarespace places right after the post body: it builds the header before
 *                     the page is first drawn
 *
 * Writing a post (all built-in blocks):
 *   Paragraph 1 (large)  the lead, in the heading font
 *   Paragraph 2          body text
 *   Heading 2 or 3       a subhead
 *   Heading 4            the sign-off ("Rose"), in gold
 *   Image block          breaks out wider than the text on desktop and runs edge to edge on phones;
 *                        its caption shows under it. Two Image blocks side by side in one row stay
 *                        side by side on phones too.
 *   Quote block          the large gold pull quote
 *   Featured image       (Post settings → Options → Featured Image) is the photo in the header
 *
 * Added by this script:
 *   header     eyebrow, title and featured image, read from the post's own ?format=json
 *              (Squarespace's own title and meta row are hidden while the header shows)
 *   image size each Image block gets --wm-jp-ratio (width ÷ height) so tall photos stop at
 *              a set height instead of filling the full breakout width
 *   end mark   the moth after the last block (moth-rev.svg, Jay's revised moth, 2026-12-04)
 *
 * In the editor the script steps aside (no header, no moth, Squarespace's own title shows) and
 * journal-post.css switches itself off (1.3.0), so the post is edited as plain Squarespace blocks.
 *
 * Settings (window.wmJournalPostSettings, merged over CONFIG below):
 *   eyebrow     the small line above the title ("Journal")
 *   eyebrowLink where the eyebrow links to ("" for no link)
 *   endMark     the end mark image: a single-color SVG or a PNG with transparency. It is used
 *               as a mask, so only its shape counts; it is drawn in the theme's link color
 *               (moth-rev.svg is Jay's 288x156 PNG wrapped in an SVG)
 */
(function () {
  "use strict";

  const NAME = "journal-post";
  const GLOBAL = "wmJournalPost";
  const CONFIG = {
    eyebrow: "Journal",
    eyebrowLink: "/journal",
    endMark: "https://cdn.jsdelivr.net/gh/willmyethewebsiteguy/luscious-cdn@1/journal-post/moth-rev.svg",
    ...(window[`${GLOBAL}Settings`] || {}),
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

  class JournalPost {
    constructor(article) {
      this.article = article;
      this.added = [];
      this.marked = [];
    }

    async init() {
      emit(this.article, "beforeInit", {instance: this});
      this.article.classList.add("wm-jp");
      this.sizeImages();
      this.addEndMark();
      document.documentElement.classList.add("wm-jp-ready");
      this.addHeader(this.readItem() || (await this.fetchItem()));
      emit(this.article, "afterInit", {instance: this});
    }

    // Tall photos stop at --wm-jp-image-max-height; the ratio lets CSS size the frame to match.
    sizeImages() {
      const content = this.article.querySelector(".blog-item-content");
      if (!content) return;
      for (const block of content.querySelectorAll(".sqs-block-image")) {
        const img = block.querySelector("img[data-image-dimensions]");
        const [w, h] = (img ? img.getAttribute("data-image-dimensions") : "").split("x").map(Number);
        if (w && h) block.style.setProperty("--wm-jp-ratio", (w / h).toFixed(4));
        this.marked.push(block);
      }
      // Rows holding only Image blocks, two or more across, are a gallery: they stay side by side.
      for (const row of content.querySelectorAll(".sqs-row")) {
        const cols = [...row.children].filter(c => c.classList.contains("col"));
        const imageOnly = cols.length > 1 && cols.every(col => {
          const blocks = col.querySelectorAll(":scope > .sqs-block");
          return blocks.length > 0 && [...blocks].every(b => b.classList.contains("sqs-block-image"));
        });
        if (imageOnly) {
          // every photo in the row takes the first photo's shape, so their edges line up
          const first = row.querySelector(".sqs-block-image");
          const ratio = first && first.style.getPropertyValue("--wm-jp-ratio");
          if (ratio) row.style.setProperty("--wm-jp-gallery-ratio", ratio);
          row.classList.add("wm-jp-gallery");
          this.marked.push(row);
        }
      }
    }

    addEndMark() {
      const wrapper = this.article.querySelector(".blog-item-content-wrapper");
      if (!wrapper || !CONFIG.endMark) return;
      const mark = el("div", "wm-jp-end");
      mark.setAttribute("aria-hidden", "true");
      mark.style.setProperty("--wm-jp-end-mark", `url("${CONFIG.endMark}")`);
      wrapper.append(mark);
      this.added.push(mark);
    }

    // The title and featured image are already in the page Squarespace rendered (the post's own
    // heading and its itemprop thumbnail), so the header needs no request and is always current.
    readItem() {
      const title = this.article.querySelector(".entry-title");
      const meta = document.querySelector('meta[itemprop="thumbnailUrl"], meta[itemprop="image"]');
      if (!title || !meta) return null;
      return {title: title.textContent.trim(), assetUrl: meta.getAttribute("content")};
    }

    // Fallback: the post's ?format=json (a template without the metadata above)
    async fetchItem() {
      try {
        const res = await fetch(`${location.pathname}?format=json`, {credentials: "same-origin"});
        return (await res.json()).item;
      } catch (err) {
        console.warn(`[${NAME}] could not read the post`, err);
        return null;
      }
    }

    addHeader(item) {
      if (!item || !this.article.isConnected) return;

      const header = el("header", "wm-jp-header");
      const text = el("div", "wm-jp-header__text");
      if (CONFIG.eyebrow) {
        const eyebrow = el(CONFIG.eyebrowLink ? "a" : "p", "wm-jp-header__eyebrow", CONFIG.eyebrow);
        if (CONFIG.eyebrowLink) eyebrow.href = CONFIG.eyebrowLink;
        text.append(eyebrow);
      }
      text.append(el("h1", "wm-jp-header__title", item.title || document.title));
      header.append(text);

      if (item.assetUrl) {
        const figure = el("div", "wm-jp-header__image");
        const img = el("img");
        img.src = `${item.assetUrl.split("?")[0]}?format=1500w`;
        img.alt = "";
        img.fetchPriority = "high";
        const focal = item.mediaFocalPoint;
        if (focal) img.style.objectPosition = `${focal.x * 100}% ${focal.y * 100}%`;
        figure.append(img);
        header.append(figure);
      } else {
        header.classList.add("wm-jp-header--no-image");
      }

      this.article.prepend(header);
      this.article.classList.add("wm-jp--header");
      this.added.push(header);
    }

    destroy() {
      for (const node of this.added) node.remove();
      for (const node of this.marked) {
        node.style.removeProperty("--wm-jp-ratio");
        node.style.removeProperty("--wm-jp-gallery-ratio");
        node.classList.remove("wm-jp-gallery");
      }
      this.article.classList.remove("wm-jp", "wm-jp--header");
      document.documentElement.classList.remove("wm-jp-ready");
      delete this.article[GLOBAL];
      emit(this.article, "destroy", {});
    }
  }

  function init() {
    if (inEditor()) return;
    for (const article of document.querySelectorAll("article.entry.hentry")) {
      if (article[GLOBAL] || !article.closest(".blog-item-wrapper")) continue;
      article[GLOBAL] = new JournalPost(article);
      article[GLOBAL].init();
    }
  }

  function destroyAll() {
    for (const article of document.querySelectorAll("article.entry.hentry")) {
      if (article[GLOBAL]) article[GLOBAL].destroy();
    }
  }

  // Step aside while the editor is open; come back when it closes.
  new MutationObserver(() => (inEditor() ? destroyAll() : init()))
    .observe(document.body, {attributes: true, attributeFilter: ["class"]});

  window[GLOBAL] = {init, destroy: destroyAll};
  // Run now (the post body is already parsed when this script sits in the Post Item injection),
  // and again once the page is parsed in case it was loaded from the head.
  init();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
})();
