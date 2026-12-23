/* Testimonial Slider v1.1.1 — Luscious
 * Re-shows a native list section as an image + quote slider.
 * Install: give a list section an anchor link that starts with "testimonial-slider".
 * Each list item: Title = the quote, Description = who said it, Image = the photo.
 * The section title (if on) becomes the small eyebrow above the quote.
 * Autoplay: moves on every 7 seconds; a thin line beside the arrows fills as it counts.
 * It pauses while a mouse rests on the photo, the arrows or the line, or keyboard focus
 * is in the slider, while the slider is off screen, and in a hidden tab. An arrow click or tap starts a fresh count.
 * It is off for people who ask for reduced motion.
 * window.wmTestimonialSliderSettings = {autoplay: 0} turns it off; any other number is
 * the time per slide in milliseconds.
 */
(function () {
  "use strict";

  const NAME = "testimonial-slider";
  const GLOBAL = "wmTestimonialSlider";

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const textOf = html => new DOMParser().parseFromString(html || "", "text/html").body.textContent.trim();
  const emit = (el, type, detail = {}) =>
    el.dispatchEvent(new CustomEvent(`${GLOBAL}:${type}`, {bubbles: true, detail}));
  const arrow = dir => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="${dir === "left" ? "M13 8H3M7 4L3 8l4 4" : "M3 8h10M9 4l4 4-4 4"}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const quoted = text => (/^["“]/.test(text) ? text : `“${text}”`);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  class TestimonialSlider {
    static defaults = {autoplay: 7000};

    constructor(section) {
      this.section = section;
      const holder = section.querySelector("[data-current-context]");
      if (!holder) throw new Error("no list section data found");
      const context = JSON.parse(holder.getAttribute("data-current-context"));
      this.items = (context.userItems || []).map(item => ({
        quote: quoted(item.title || textOf(item.description)),
        by: item.title ? textOf(item.description) : "",
        image: item.image?.assetUrl || "",
        alt: item.image?.title || "",
        focal: item.image?.mediaFocalPoint,
      }));
      if (!this.items.length) throw new Error("the list section has no items");
      this.eyebrow = context.isSectionTitleEnabled ? textOf(context.sectionTitle) : "";
      this.settings = Object.assign({}, TestimonialSlider.defaults, window[`${GLOBAL}Settings`]);
      this.autoplay = this.items.length > 1 && Number(this.settings.autoplay) > 0 && !reducedMotion.matches;
      this.index = 0;
      emit(section, "beforeInit", {instance: this});
      this.render();
      this.bind();
      this.show(0, false);
      // Squarespace rebuilds list sections when the window crosses the phone breakpoint,
      // which throws the slider away; put it back when that happens.
      this.watcher = new MutationObserver(() => {
        if (this.root.isConnected) return;
        this.unbind();
        this.render();
        this.bind();
        this.show(this.index, false);
      });
      this.watcher.observe(section, {childList: true, subtree: true});
      emit(section, "afterInit", {instance: this});
    }

    render() {
      const many = this.items.length > 1;
      const root = document.createElement("div");
      root.className = "ts";
      root.classList.toggle("ts--autoplay", this.autoplay);
      root.style.setProperty("--ts-interval", `${Number(this.settings.autoplay)}ms`);
      root.setAttribute("role", "region");
      root.setAttribute("aria-roledescription", "carousel");
      root.setAttribute("aria-label", this.eyebrow || "Guest testimonials");
      root.innerHTML = `
        <div class="ts__aside">
          <div class="ts__media">
            ${this.items.map((item, i) => item.image ? `<img class="ts__img" data-i="${i}" src="${esc(item.image)}?format=1000w" alt="${esc(item.alt)}" loading="lazy" style="object-position:${(item.focal?.x ?? 0.5) * 100}% ${(item.focal?.y ?? 0.5) * 100}%">` : "").join("")}
          </div>
          ${many ? `<div class="ts__nav">
            <button type="button" class="ts__arrow ts__arrow--prev" aria-label="Previous testimonial">${arrow("left")}</button>
            <button type="button" class="ts__arrow ts__arrow--next" aria-label="Next testimonial">${arrow("right")}</button>
            ${this.autoplay ? `<span class="ts__progress" aria-hidden="true"><span class="ts__progress-fill"></span></span>` : ""}
          </div>` : ""}
        </div>
        <div class="ts__copy">
          ${this.eyebrow ? `<p class="ts__eyebrow">${esc(this.eyebrow)}</p>` : ""}
          <div class="ts__slides" aria-live="${this.autoplay ? "off" : "polite"}">
            ${this.items.map((item, i) => `
              <figure class="ts__slide" data-i="${i}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${this.items.length}">
                <blockquote class="ts__quote">${esc(item.quote)}</blockquote>
                ${item.by ? `<figcaption class="ts__by">${esc(item.by)}</figcaption>` : ""}
              </figure>`).join("")}
          </div>
        </div>`;
      const anchor = this.section.querySelector(".content-wrapper") || this.section;
      anchor.prepend(root);
      this.root = root;
      this.fill = root.querySelector(".ts__progress-fill");
      this.slides = root.querySelector(".ts__slides");
      this.holds = new Set();
      this.section.classList.add("ts-active");
    }

    bind() {
      const on = (el, type, fn) => {
        el?.addEventListener(type, fn);
        this.cleanups.push(() => el?.removeEventListener(type, fn));
      };
      this.cleanups = [];
      on(this.root.querySelector(".ts__arrow--prev"), "click", () => this.show(this.index - 1));
      on(this.root.querySelector(".ts__arrow--next"), "click", () => this.show(this.index + 1));
      on(this.root, "keydown", event => {
        if (event.key === "ArrowLeft") this.show(this.index - 1);
        if (event.key === "ArrowRight") this.show(this.index + 1);
      });
      if (!this.autoplay) return;

      // The line's fill is the clock: when its animation ends, the next slide shows.
      // Pausing the animation pauses the slider, so the line and the slides never drift apart.
      on(this.fill, "animationend", () => this.show(this.index + 1));
      // A mouse resting on the photo or the arrows and line pauses it (not the quote side,
      // which fills the whole section); a finger tapping an arrow does not.
      const zones = [this.root.querySelector(".ts__media"), this.root.querySelector(".ts__nav")].filter(Boolean);
      const inZone = el => zones.some(zone => zone.contains(el));
      for (const zone of zones) {
        on(zone, "pointerenter", event => event.pointerType === "mouse" && this.hold("pointer"));
        on(zone, "pointerleave", event => inZone(event.relatedTarget) || this.release("pointer"));
      }
      // Keyboard focus pauses it (a tapped or clicked arrow gets focus too, but not :focus-visible).
      on(this.root, "focusin", event => {
        if (!event.target.matches(":focus-visible")) return;
        this.hold("focus");
        this.slides.setAttribute("aria-live", "polite");
      });
      on(this.root, "focusout", event => {
        if (this.root.contains(event.relatedTarget)) return;
        this.release("focus");
        this.slides.setAttribute("aria-live", "off");
      });
      const onVisibility = () => (document.hidden ? this.hold("hidden") : this.release("hidden"));
      on(document, "visibilitychange", onVisibility);
      onVisibility();
      this.hold("offscreen");
      const seen = new IntersectionObserver(([entry]) =>
        entry.isIntersecting ? this.release("offscreen") : this.hold("offscreen"), {threshold: 0.4});
      seen.observe(this.root);
      this.cleanups.push(() => seen.disconnect());
    }

    unbind() {
      this.cleanups?.forEach(fn => fn());
      this.cleanups = [];
    }

    hold(reason) {
      this.holds.add(reason);
      this.root.classList.add("is-paused");
    }

    release(reason) {
      this.holds.delete(reason);
      this.root.classList.toggle("is-paused", this.holds.size > 0);
    }

    // Start the line from empty for the slide now showing.
    restart() {
      if (!this.fill) return;
      this.fill.classList.remove("is-running");
      void this.fill.offsetWidth;
      this.fill.classList.add("is-running");
    }

    show(index, notify = true) {
      const count = this.items.length;
      this.index = (index + count) % count;
      for (const el of this.root.querySelectorAll("[data-i]")) {
        const active = Number(el.dataset.i) === this.index;
        el.classList.toggle("is-active", active);
        if (el.classList.contains("ts__slide")) el.setAttribute("aria-hidden", String(!active));
      }
      this.restart();
      if (notify) emit(this.section, "change", {index: this.index, instance: this});
    }

    destroy() {
      this.watcher?.disconnect();
      this.unbind();
      this.root.remove();
      this.section.classList.remove("ts-active");
      delete this.section.dataset.tsState;
      emit(this.section, "destroy", {instance: this});
    }
  }

  function init() {
    document.querySelectorAll(`section[id^="${NAME}"]:not([data-ts-state])`).forEach(section => {
      section.dataset.tsState = "loading";
      try {
        section[GLOBAL] = new TestimonialSlider(section);
        section.dataset.tsState = "ready";
      } catch (error) {
        section.dataset.tsState = "error";
        console.error(`[${NAME}] could not start`, error);
      }
    });
  }

  window[GLOBAL] = {init};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once: true});
  else init();

  // In the editor, put the native list section back so it can be edited.
  if (window.self !== window.top) {
    new MutationObserver((_, observer) => {
      if (!document.body.classList.contains("sqs-edit-mode-active")) return;
      document.querySelectorAll(`section[id^="${NAME}"]`).forEach(section => section[GLOBAL]?.destroy());
      observer.disconnect();
    }).observe(document.body, {attributes: true, attributeFilter: ["class"]});
  }
})();
