/* Hero Shrink v2.4.0 — Luscious
 * Put <div data-wm-plugin="hero-shrink"></div> in a Code Block inside a section that has a
 * background video (or image). The section pins to the screen while its background shrinks
 * from full screen to a framed rectangle; then the page scrolls on as normal.
 *
 * Settings (data-* on the mount, or window.wmHeroShrinkSettings):
 *   width       final width as a share of the window width (0.733)
 *   maxWidth    cap on the final width in px (1280)
 *   ratio       final height ÷ width (0.534)
 *   distance    scroll needed to finish the shrink, in window heights (0.8)
 *   hold        extra scroll, in window heights, before the page moves on (0.05)
 *   radius      corner radius of the final frame in px (4)
 *   position    where the frame sits in the window: 0 top, 0.5 middle, 1 bottom (0.5). A fixed
 *               header that stays on screen is left clear; a header that scrolls away is ignored.
 *   mobile__width / mobile__ratio   the same for phones (0.88 / 1.2)
 *   poster      an image URL shown in the background until the video starts playing, so the
 *               hero never sits black while the video loads (use the video's first frame)
 *   vimeoHash   the hash of an unlisted Vimeo link (vimeo.com/<id>/<hash>). Squarespace drops it
 *               from background videos, so unlisted videos stay black without it. Not needed
 *               once the video's Vimeo privacy allows embedding without a link hash.
 *   holdHeader  keep a fixed header on screen for as long as the hero is pinned (true). With the
 *               header's "Scroll Back" style, Squarespace hides the header on the way down; this
 *               holds it in place until the shrink has finished, then scroll back works as usual.
 *   logoScale   size of the header logo while the hero is full screen (1 = no change, 1.3 = 130%).
 *               It eases back to its normal size as the video shrinks.
 *   clearHeader the header has no background while it sits over the pinned hero (true). After the
 *               hero, and on every other page, it keeps its normal background.
 *   tracking    how much the letter-spacing of the words over the video tightens by the end of the
 *               shrink, as a share of their own spacing (0.3 = 30% tighter). It follows the scroll, so
 *               scrolling back up widens it again. 0 turns it off.
 */
(function () {
  "use strict";

  const NAME = "hero-shrink";
  const GLOBAL = "wmHeroShrink";

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const ease = t => 1 - Math.pow(1 - t, 3);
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

  class HeroShrink {
    static defaults = {
      width: 0.733,
      maxWidth: 1280,
      ratio: 0.534,
      distance: 0.8,
      hold: 0.05,
      radius: 4,
      position: 0.5,
      poster: "",
      vimeoHash: "",
      holdHeader: true,
      logoScale: 1,
      clearHeader: true,
      tracking: 0.3,
      mobile: {width: 0.88, ratio: 1.2},
    };

    constructor(el) {
      this.el = el;
      this.settings = merge({}, HeroShrink.defaults, window[`${GLOBAL}Settings`], this.dataSettings());
      this.section = el.closest("section");
      this.background = this.section?.querySelector(".section-background");
      if (!this.background) throw new Error("this section has no background to shrink");
      this.header = document.querySelector("#header");
      this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      emit(el, "beforeInit", {instance: this});
      this.section.classList.add("hero-shrink-section");
      el.closest(".fe-block")?.classList.add("hero-shrink-mount");
      this.setupTracking();
      this.onScroll = () => {
        cancelAnimationFrame(this.raf);
        this.raf = requestAnimationFrame(() => this.update());
      };
      this.onResize = () => {
        this.measure();
        this.onScroll();
      };
      window.addEventListener("scroll", this.onScroll, {passive: true});
      window.addEventListener("resize", this.onResize);
      this.measure();
      this.update();
      // The header can change height once fonts and images load; measure again then.
      document.fonts?.ready.then(this.onResize);
      if (document.readyState !== "complete") window.addEventListener("load", this.onResize, {once: true});
      if (this.settings.poster) this.background.style.setProperty("--hs-poster", `url("${this.settings.poster}")`);
      if (this.settings.vimeoHash) this.fixVimeo();
      // Squarespace sizes background videos to the section; let it re-measure at the new size.
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
      emit(el, "afterInit", {instance: this});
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

    // The words over the video (e.g. the LUSCIOUS wordmark) keep their own letter-spacing and
    // indent, measured here in em before the plugin touches them; the CSS scales both by the
    // scroll progress. The indent is scaled too, because it balances the trailing letter-space
    // that keeps a spaced-out word centered.
    setupTracking() {
      const amount = clamp(Number(this.settings.tracking) || 0, 0, 1);
      if (!amount) return;
      this.words = [...this.section.querySelectorAll(".sqs-html-content :is(h1, h2, h3, h4, p)")].filter(word => {
        if (word.closest(".hero-shrink-mount")) return false;
        const style = getComputedStyle(word);
        const size = parseFloat(style.fontSize);
        const spacing = parseFloat(style.letterSpacing);
        if (!size || !(spacing > 0)) return false;
        word.style.setProperty("--hs-ls", `${spacing / size}em`);
        word.style.setProperty("--hs-indent", `${(parseFloat(style.textIndent) || 0) / size}em`);
        word.classList.add("hero-shrink-word");
        return true;
      });
      this.section.style.setProperty("--hs-tracking", String(amount));
    }

    // Add the unlisted-video hash to Squarespace's Vimeo background player, now and once it loads.
    fixVimeo() {
      const apply = () => {
        const frame = this.background.querySelector('iframe[src*="player.vimeo.com"]');
        const src = frame?.getAttribute("src");
        if (src && !/[?&]h=/.test(src)) frame.setAttribute("src", `${src}${src.includes("?") ? "&" : "?"}h=${encodeURIComponent(this.settings.vimeoHash)}`);
        return Boolean(frame);
      };
      if (apply()) return;
      this.vimeoObserver = new MutationObserver(() => apply() && this.vimeoObserver.disconnect());
      this.vimeoObserver.observe(this.background, {childList: true, subtree: true});
    }

    // Work out the window size, the header still on screen, and the final frame.
    measure() {
      const s = this.settings;
      const vw = this.section.clientWidth;
      const vh = window.innerHeight;
      const headerHeight = this.headerInset();
      this.lastHeader = headerHeight;
      const phone = vw < 768;
      const ratio = phone ? s.mobile.ratio : s.ratio;
      let width = Math.min(vw * (phone ? s.mobile.width : s.width), s.maxWidth);
      const room = vh - headerHeight - 48;
      if (width * ratio > room) width = room / ratio;
      const height = width * ratio;
      const top = headerHeight + (vh - headerHeight - height) * clamp(s.position, 0, 1);
      const left = (vw - width) / 2;
      this.frame = {top, right: vw - left - width, bottom: vh - top - height, left};
      this.distance = this.motion.matches ? 0 : vh * s.distance;
      const style = this.section.style;
      style.setProperty("--hs-vh", `${vh}px`);
      style.setProperty("--hs-header", `${headerHeight}px`);
      // The section's own content (e.g. a wordmark) centers on the final frame.
      style.setProperty("--hs-frame-top", `${top}px`);
      style.setProperty("--hs-frame-bottom", `${vh - top - height}px`);
      style.setProperty("--hs-scroll", `${this.distance + (this.motion.matches ? 0 : vh * s.hold)}px`);
    }

    // Space the header still covers at the top of the window once the shrink has finished.
    // Only a fixed header stays there; one that scrolls away with the page leaves the whole
    // window to the frame. A fixed header can shrink or hide as the page scrolls, so this is
    // checked on every frame.
    headerInset() {
      const header = this.header;
      if (!header || getComputedStyle(header).position !== "fixed") return 0;
      // A held header is fully on screen, even while it is still sliding back in.
      if (this.holding) return header.offsetHeight;
      return Math.round(clamp(header.getBoundingClientRect().bottom, 0, header.offsetHeight));
    }

    update() {
      const rect = this.section.getBoundingClientRect();
      // While the hero is pinned, hold the fixed header on screen. Squarespace's "Scroll Back"
      // header style would slide it away on the way down. Done before measuring, so the frame
      // is placed with the header where it will stay.
      this.holding = Boolean(this.settings.holdHeader) && rect.bottom > window.innerHeight + 1;
      document.documentElement.classList.toggle("hero-shrink-holds-header", this.holding);
      // Over the pinned video the header has no background of its own (clearHeader).
      document.documentElement.classList.toggle("hero-shrink-clear-header", Boolean(this.settings.clearHeader) && rect.bottom > window.innerHeight + 1);
      // Once the hero is released the frame is left alone: the header sliding away then must
      // not move a frame that is already scrolling off.
      if ((this.holding || !this.settings.holdHeader) && this.headerInset() !== this.lastHeader) this.measure();
      const travelled = -rect.top;
      const progress = this.distance ? clamp(travelled / this.distance, 0, 1) : 1;
      const t = ease(progress);
      const f = this.frame;
      const style = this.section.style;
      style.setProperty("--hs-clip", `inset(${f.top * t}px ${f.right * t}px ${f.bottom * t}px ${f.left * t}px round ${this.settings.radius * t}px)`);
      style.setProperty("--hs-progress", progress.toFixed(3));
      this.section.classList.toggle("is-settled", progress >= 1);
      // The header logo starts at logoScale and eases to its normal size with the shrink.
      const extra = Number(this.settings.logoScale) - 1;
      if (this.header && extra > 0) this.header.style.setProperty("--hs-logo-scale", (1 + extra * (1 - t)).toFixed(4));
    }

    destroy() {
      cancelAnimationFrame(this.raf);
      window.removeEventListener("scroll", this.onScroll);
      window.removeEventListener("resize", this.onResize);
      this.vimeoObserver?.disconnect();
      this.section.classList.remove("hero-shrink-section", "is-settled");
      document.documentElement.classList.remove("hero-shrink-holds-header", "hero-shrink-clear-header");
      for (const word of this.words || []) {
        word.classList.remove("hero-shrink-word");
        word.style.removeProperty("--hs-ls");
        word.style.removeProperty("--hs-indent");
      }
      this.header?.style.removeProperty("--hs-logo-scale");
      this.background.style.removeProperty("--hs-poster");
      for (const prop of ["--hs-vh", "--hs-header", "--hs-frame-top", "--hs-frame-bottom", "--hs-scroll", "--hs-clip", "--hs-progress", "--hs-tracking"]) this.section.style.removeProperty(prop);
      delete this.el.dataset.state;
      emit(this.el, "destroy", {instance: this});
    }
  }

  function init() {
    document.querySelectorAll(`[data-wm-plugin="${NAME}"]:not([data-state])`).forEach(el => {
      el.dataset.state = "loading";
      try {
        el[GLOBAL] = new HeroShrink(el);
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
