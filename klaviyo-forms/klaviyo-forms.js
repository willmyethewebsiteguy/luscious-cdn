/* Klaviyo Forms v2.1.0 — Luscious
 * Turns any form marked data-wm-plugin="klaviyo-form" into a working Klaviyo form.
 * The form keeps its own HTML and styles. Everything goes through Klaviyo's public
 * client API (no server, public key only).
 *
 * Load it in the Code Block that holds the form: a stylesheet link to
 *   https://cdn.jsdelivr.net/gh/willmyethewebsiteguy/luscious-cdn@1/klaviyo-forms/klaviyo-forms.min.css
 * and a script tag for
 *   https://cdn.jsdelivr.net/gh/willmyethewebsiteguy/luscious-cdn@1/klaviyo-forms/klaviyo-forms.min.js
 * with data-company-id="R7vFSH" (the account's PUBLIC key).
 * Loading it more than once on a page is safe.
 *
 * Two modes.
 *
 * 1. Sign-up (default). Adds the person to one list and marks what they signed up for.
 *    Form attributes: data-wm-plugin="klaviyo-form" data-list="R7RFTC"
 *                     data-flags="Learning waitlist" data-source="Learning waitlist"
 *   Each name in data-flags (comma separated) is saved on the profile as a yes/no
 *   property set to true, e.g. "Learning waitlist": true. Segments use these.
 *
 * 2. Inquiry. Sends the whole form to Klaviyo as one event, which a Klaviyo flow
 *    emails to the team.
 *    Form attributes: data-wm-plugin="klaviyo-form" data-mode="inquiry" data-form="Contact"
 *                     data-list="R7RFTC" data-source="Contact form"
 *   The event is "Website inquiry" (data-metric overrides). Its properties are:
 *     Form     the form's name (data-form)
 *     Summary  every answered field as "Label: answer" lines, for the alert email
 *     Page     the page path
 *     one property per answered field, keyed by the field's label
 *   If the person ticks the news box (name="news", or data-news-field), they are also
 *   signed up to data-list with data-news-flags (default "Newsletter").
 *
 * Other form settings:
 *   data-source      label saved on the consent record, e.g. "Footer newsletter"
 *   data-success     message shown after sending
 *   data-error       message shown if Klaviyo can't be reached
 *   data-company-id  overrides the script's key for this one form
 *
 * Fields are read by name or autocomplete: email, fname / first_name, lname / last_name.
 * A field's label comes from data-label, then its label element, then its fieldset legend
 * (for radio and checkbox groups), then its name. A hidden trap field catches most
 * spam bots.
 *
 * After a successful send, the form keeps its height and the fields fade out to a
 * centered thank-you, so nothing else on the page moves. On a form taller than the
 * screen, the thank-you stays in view wherever the person has scrolled to.
 */
(function () {
  "use strict";

  const NAME = "klaviyo-form";
  const GLOBAL = "wmKlaviyoForms";
  const API = "https://a.klaviyo.com/client";
  const REVISION = "2024-10-15";
  const TRAP = "wm_kf_website";
  const SCRIPT = document.currentScript;

  const defaults = {
    companyId: SCRIPT?.dataset.companyId || "",
    mode: "subscribe",
    metric: "Website inquiry",
    newsField: "news",
    newsFlags: "Newsletter",
    success: "Thank you. You're on the list.",
    inquirySuccess: "Thank you. We'll be in touch soon.",
    error: "Something went wrong. Please try again.",
    invalid: "Please enter a valid email address.",
  };

  const FIRST = ["fname", "first_name", "firstname", "first-name"];
  const LAST = ["lname", "last_name", "lastname", "last-name"];

  const emit = (el, type, detail = {}) =>
    el.dispatchEvent(new CustomEvent(`${GLOBAL}:${type}`, {bubbles: true, detail}));

  const splitList = value =>
    String(value || "").split(",").map(s => s.trim()).filter(Boolean);

  const clean = text => String(text || "").replace(/\s+/g, " ").replace(/\s*\*\s*$/, "").trim();

  class KlaviyoForm {
    constructor(form) {
      this.form = form;
      this.settings = {...defaults, ...(window[GLOBAL]?.settings || {}), ...form.dataset};
      this.inquiry = this.settings.mode === "inquiry";
      this.email = form.querySelector('input[type="email"], input[name="email"], input[autocomplete="email"]');
      this.button = form.querySelector('button[type="submit"], button:not([type]), input[type="submit"]');
      if (!this.settings.companyId) throw new Error("data-company-id (Klaviyo public key) is missing");
      if (!this.email) throw new Error("no email field");
      if (!this.inquiry && !this.settings.list) throw new Error("data-list (Klaviyo list ID) is missing");
      if (this.inquiry && !this.settings.form) throw new Error("data-form (form name) is missing");

      this.email.required = true;
      this.addTrap();
      this.message = document.createElement("p");
      this.message.className = "wm-kf__message";
      this.message.setAttribute("role", "status");
      this.message.setAttribute("aria-live", "polite");
      form.append(this.message);

      this.onSubmit = this.onSubmit.bind(this);
      form.addEventListener("submit", this.onSubmit);
      emit(form, "ready", {instance: this});
    }

    addTrap() {
      const trap = document.createElement("div");
      trap.className = "wm-kf__trap";
      trap.setAttribute("aria-hidden", "true");
      const label = document.createElement("label");
      const input = document.createElement("input");
      Object.assign(input, {type: "text", name: TRAP, tabIndex: -1, autocomplete: "off"});
      label.append("Website", input);
      trap.append(label);
      this.form.append(trap);
      this.trap = trap;
    }

    value(names, autocomplete) {
      for (const n of names) {
        const el = this.form.querySelector(`[name="${n}"]`);
        if (el) return el.value.trim();
      }
      const el = autocomplete && this.form.querySelector(`[autocomplete="${autocomplete}"]`);
      return el ? el.value.trim() : "";
    }

    label(el) {
      if (el.dataset.label) return el.dataset.label;
      const group = (el.type === "checkbox" || el.type === "radio") && el.closest("fieldset");
      if (group) {
        const legend = group.querySelector("legend");
        if (legend && group.querySelectorAll(`[name="${el.name}"]`).length > 1) return clean(legend.textContent);
      }
      const own = el.labels?.[0];
      if (own) {
        const copy = own.cloneNode(true);
        copy.querySelectorAll("input, select, textarea").forEach(n => n.remove());
        const text = clean(copy.textContent);
        if (text) return text;
      }
      return el.name;
    }

    /* Answered fields in form order: [{name, label, value}], values joined for groups. */
    answers(skip = new Set()) {
      const byName = new Map();
      for (const el of this.form.elements) {
        if (!el.name || el.disabled || el.name === TRAP || skip.has(el.name)) continue;
        if (el.type === "submit" || el.type === "button") continue;
        if ((el.type === "checkbox" || el.type === "radio") && !el.checked) continue;
        let value = el.value.trim();
        if (el.type === "checkbox" && (value === "on" || value === "")) value = "Yes";
        if (!value) continue;
        const entry = byName.get(el.name) || {name: el.name, label: this.label(el), values: []};
        entry.values.push(value);
        byName.set(el.name, entry);
      }
      return [...byName.values()].map(a => ({...a, value: a.values.join(", ")}));
    }

    names() {
      const names = {};
      const first = this.value(FIRST, "given-name");
      const last = this.value(LAST, "family-name");
      if (first) names.first_name = first;
      if (last) names.last_name = last;
      return names;
    }

    async post(path, body) {
      const response = await fetch(`${API}/${path}?company_id=${encodeURIComponent(this.settings.companyId)}`, {
        method: "POST",
        headers: {"Content-Type": "application/vnd.api+json", revision: REVISION},
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`Klaviyo returned ${response.status}: ${await response.text()}`);
    }

    subscription(email, flags, extra = {}) {
      const properties = {signup_page: location.pathname, ...extra};
      for (const flag of flags) properties[flag] = true;
      const data = {
        type: "subscription",
        attributes: {profile: {data: {type: "profile", attributes: {email, ...this.names(), properties}}}},
        relationships: {list: {data: {type: "list", id: this.settings.list}}},
      };
      if (this.settings.source) data.attributes.custom_source = this.settings.source;
      return {data};
    }

    event(email, answers) {
      const properties = {
        Form: this.settings.form,
        Page: location.pathname,
        Summary: answers.map(a => `${a.label}: ${a.value}`).join("\n"),
      };
      for (const a of answers) properties[a.label] = a.value;
      return {
        data: {
          type: "event",
          attributes: {
            properties,
            metric: {data: {type: "metric", attributes: {name: this.settings.metric}}},
            profile: {data: {type: "profile", attributes: {email, ...this.names()}}},
          },
        },
      };
    }

    async send(email) {
      if (!this.inquiry) {
        const skip = new Set(["email", ...FIRST, ...LAST]);
        const extra = {};
        for (const a of this.answers(skip)) extra[a.name] = a.value;
        await this.post("subscriptions", this.subscription(email, splitList(this.settings.flags), extra));
        return;
      }
      const newsBox = this.form.querySelector(`[name="${this.settings.newsField}"]`);
      const wantsNews = Boolean(newsBox?.checked);
      const answers = this.answers(new Set([this.settings.newsField]));
      if (wantsNews) answers.push({name: this.settings.newsField, label: "Wants news", value: "Yes"});
      await this.post("events", this.event(email, answers));
      if (wantsNews && this.settings.list) {
        try {
          await this.post("subscriptions", this.subscription(email, splitList(this.settings.newsFlags)));
        } catch (error) {
          // The inquiry already went through; a failed news sign-up shouldn't say otherwise.
          console.error(`[${NAME}] news sign-up failed`, error);
        }
      }
    }

    show(state, text) {
      this.form.dataset.state = state;
      this.message.textContent = text || "";
    }

    lockHeight() {
      const css = getComputedStyle(this.form);
      let height = this.form.offsetHeight;
      if (css.boxSizing !== "border-box") {
        for (const side of ["Top", "Bottom"]) {
          height -= parseFloat(css[`padding${side}`]) + parseFloat(css[`border${side}Width`]);
        }
      }
      this.form.style.minHeight = `${height}px`;
    }

    /* Keep the form's current height, fade the fields, then show the thank-you in their place. */
    async finish(text) {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      this.lockHeight();
      this.show("leaving", "");
      if (!reduce) await new Promise(resolve => setTimeout(resolve, 250));
      this.show("success", text);
      const box = this.message.getBoundingClientRect();
      if (0 > box.bottom || box.top > window.innerHeight) {
        this.message.scrollIntoView({block: "center", behavior: reduce ? "auto" : "smooth"});
      }
    }

    async onSubmit(event) {
      event.preventDefault();
      if (["sending", "leaving", "success"].includes(this.form.dataset.state)) return;

      const email = this.email.value.trim();
      if (!this.email.checkValidity() || !email) {
        this.show("invalid", this.settings.invalid);
        this.email.focus();
        return;
      }
      if (!this.form.checkValidity()) {
        this.form.reportValidity();
        return;
      }
      const success = this.form.dataset.success || (this.inquiry ? this.settings.inquirySuccess : this.settings.success);
      // A bot filled the hidden field: act as if it worked, send nothing.
      if (this.form.querySelector(`[name="${TRAP}"]`).value) {
        this.finish(success);
        return;
      }

      this.show("sending", "");
      if (this.button) this.button.disabled = true;
      try {
        await this.send(email);
        await this.finish(success);
        emit(this.form, "success", {email, mode: this.settings.mode});
      } catch (error) {
        console.error(`[${NAME}]`, error);
        this.show("error", this.settings.error);
        emit(this.form, "error", {error});
      } finally {
        if (this.button) this.button.disabled = false;
      }
    }

    destroy() {
      this.form.removeEventListener("submit", this.onSubmit);
      this.message.remove();
      this.trap.remove();
      delete this.form.dataset.state;
      this.form.style.minHeight = "";
      delete this.form[GLOBAL];
    }
  }

  function init() {
    document.querySelectorAll(`form[data-wm-plugin="${NAME}"]`).forEach(form => {
      if (form[GLOBAL]) return;
      try {
        form[GLOBAL] = new KlaviyoForm(form);
      } catch (error) {
        form.dataset.state = "broken";
        console.error(`[${NAME}] could not start`, error, form);
      }
    });
  }

  window[GLOBAL] = Object.assign(window[GLOBAL] || {}, {init});
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once: true});
  else init();
})();
