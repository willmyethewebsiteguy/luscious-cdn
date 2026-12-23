/* Team Bio v1.0.0 — Luscious
 * Opens a team member's full bio in a pop-up when their card is clicked (Figma "team bio":
 * photo on the left, role, name and bio on the right; on phones the photo sits on top).
 *
 * Install: a built-in List section (Simple layout) whose anchor link starts with "team-bio".
 * Each item: Image = the photo, Title = the name, Description = the role as its first line, then
 * the bio (one or more paragraphs). The cards stay Squarespace's own; the plugin only turns each
 * name into a button that covers its card, and builds the pop-up from the section's own data.
 *
 * The pop-up is a modal <dialog>: it closes with its X, a click outside it or Escape; focus stays
 * inside while it is open and returns to the card afterwards; the page does not scroll behind it.
 *
 * Loaded by the page that has the section, from its Page Header Code Injection (a <link> and a
 * <script defer>). Steps aside in the Squarespace editor so the list can be edited.
 *
 * Settings (window.wmTeamBioSettings, set before the script; merged over these):
 *   labels   close: the X button's name; open: the card button's name, "{name}" is replaced
 *   imageWidth  the pop-up photo's Squarespace image size (1500)
 */
(function () {
  "use strict";

  const NAME = "team-bio";
  const GLOBAL = "wmTeamBio";

  const DEFAULTS = {
    labels: {close: "Close", open: "Read {name}’s bio"},
    imageWidth: 1500,
  };
  const user = window[`${GLOBAL}Settings`] || {};
  const settings = Object.assign({}, DEFAULTS, user);
  settings.labels = Object.assign({}, DEFAULTS.labels, user.labels);

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const closeIcon = `<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4.5 4.5l11 11M15.5 4.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`;

  // One list item from the section's data: name, role (the description's first line), bio
  // paragraphs (the rest, as text) and the photo.
  function readItem(item) {
    const doc = new DOMParser().parseFromString(item.description || "", "text/html");
    const lines = [...doc.body.querySelectorAll("p")].map(p => p.textContent.trim()).filter(Boolean);
    if (!lines.length && doc.body.textContent.trim()) lines.push(doc.body.textContent.trim());
    return {
      name: String(item.title || "").trim(),
      role: lines.length > 1 ? lines[0] : "",
      bio: lines.length > 1 ? lines.slice(1) : lines,
      image: item.image?.assetUrl || "",
      focal: item.image?.mediaFocalPoint,
    };
  }

  class TeamBio {
    constructor(section) {
      this.section = section;
      const holder = section.querySelector("[data-current-context]");
      if (!holder) throw new Error("no list section data found");
      const context = JSON.parse(holder.getAttribute("data-current-context"));
      this.items = (context.userItems || []).map(readItem);
      if (!this.items.length) throw new Error("the list section has no items");

      this.onClick = event => {
        const button = event.target.closest(".wm-tbio__open");
        if (button && this.section.contains(button)) this.open(Number(button.dataset.index), button);
      };
      section.addEventListener("click", this.onClick);
      this.decorate();
      // Squarespace rebuilds list sections when the window crosses the phone breakpoint;
      // give the new cards their buttons again.
      this.watcher = new MutationObserver(() => this.decorate());
      this.watcher.observe(section, {childList: true, subtree: true});
      section.classList.add("wm-tbio-active");
    }

    // Turn each card's name into the button that opens its bio (its ::after covers the card).
    decorate() {
      this.section.querySelectorAll(".list-item").forEach((card, index) => {
        const title = card.querySelector(".list-item-content__title");
        const item = this.items[index];
        if (!title || !item || title.querySelector(".wm-tbio__open")) return;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "wm-tbio__open";
        button.dataset.index = String(index);
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-label", settings.labels.open.replace("{name}", item.name));
        button.textContent = title.textContent.trim();
        title.textContent = "";
        title.append(button);
      });
    }

    dialog() {
      if (this.el) return this.el;
      const el = document.createElement("dialog");
      el.className = "wm-tbio";
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-labelledby", "wm-tbio-name");
      el.innerHTML = `
        <div class="wm-tbio__card">
          <button type="button" class="wm-tbio__close" aria-label="${esc(settings.labels.close)}">${closeIcon}</button>
          <div class="wm-tbio__media"><img class="wm-tbio__img" alt=""></div>
          <div class="wm-tbio__body">
            <p class="wm-tbio__role"></p>
            <h2 class="wm-tbio__name" id="wm-tbio-name"></h2>
            <div class="wm-tbio__bio"></div>
          </div>
        </div>`;
      // A click on the dialog itself (not the card) is a click on the dark overlay.
      el.addEventListener("click", event => {
        if (event.target === el || event.target.closest(".wm-tbio__close")) el.close();
      });
      el.addEventListener("close", () => {
        document.documentElement.classList.remove("wm-tbio-open");
        this.opener?.focus();
      });
      document.body.append(el);
      this.el = el;
      return el;
    }

    open(index, opener) {
      const item = this.items[index];
      if (!item) return;
      const el = this.dialog();
      const img = el.querySelector(".wm-tbio__img");
      el.querySelector(".wm-tbio__media").hidden = !item.image;
      if (item.image) {
        img.src = `${item.image}?format=${settings.imageWidth}w`;
        img.alt = item.name;
        img.style.objectPosition = `${(item.focal?.x ?? 0.5) * 100}% ${(item.focal?.y ?? 0.5) * 100}%`;
      }
      const role = el.querySelector(".wm-tbio__role");
      role.textContent = item.role;
      role.hidden = !item.role;
      el.querySelector(".wm-tbio__name").textContent = item.name;
      el.querySelector(".wm-tbio__bio").innerHTML = item.bio.map(line => `<p>${esc(line)}</p>`).join("");
      el.querySelector(".wm-tbio__card").scrollTop = 0;
      this.opener = opener;
      document.documentElement.classList.add("wm-tbio-open");
      el.showModal();
      el.querySelector(".wm-tbio__close").focus();
    }

    destroy() {
      this.watcher.disconnect();
      this.section.removeEventListener("click", this.onClick);
      this.section.querySelectorAll(".wm-tbio__open").forEach(button => {
        button.parentElement.textContent = button.textContent;
      });
      if (this.el?.open) this.el.close();
      this.el?.remove();
      this.section.classList.remove("wm-tbio-active");
      delete this.section.dataset.tbioState;
    }
  }

  function init() {
    document.querySelectorAll(`section[id^="${NAME}"]:not([data-tbio-state])`).forEach(section => {
      section.dataset.tbioState = "loading";
      try {
        section[GLOBAL] = new TeamBio(section);
        section.dataset.tbioState = "ready";
      } catch (error) {
        section.dataset.tbioState = "error";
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
