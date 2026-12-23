# Luscious site plugins

The JavaScript and CSS for the custom plugins on the Luscious website, served by jsDelivr.

One folder per plugin, with one `.js` and one `.css` file named after it. There is no build step: jsDelivr makes the `.min` files itself.

```text
https://cdn.jsdelivr.net/gh/willmyethewebsiteguy/luscious-cdn@1/<plugin>/<plugin>.min.js
https://cdn.jsdelivr.net/gh/willmyethewebsiteguy/luscious-cdn@1/<plugin>/<plugin>.min.css
```

## Releasing

Pushing to `main` changes nothing on the site. A release is a version tag (`v1.0.0`) on `main`, and the site follows the newest `1.x.x` tag through `@1`.

- Patch (`v1.0.1`): a fix.
- Minor (`v1.1.0`): something new that needs no change on the site.
- Major (`v2.0.0`): the site's own code has to change too, so the site stays on `@1` until its links are updated.

The tag covers every plugin in this repository. After tagging, open the changed files' `@1` links with `purge.jsdelivr.net` in place of `cdn.jsdelivr.net` so the site gets the new version right away. Never move or delete a published tag.

This repository is public. Keep passwords, private keys and customer details out of it.

## Plugins

| Folder | What it does |
| --- | --- |
| `experience-calendar` | The Experiences page: upcoming events as a list or month calendar, with filters and a pop-up per event |
| `experience-page` | Styles each event's own page; `logos/` holds the four brand logos, which `experience-calendar` also uses |
| `hero-shrink` | The home page hero video that shrinks into a frame as the page scrolls |
| `journal-list` | The Journal page: category filters and one row per post |
| `journal-post` | Styles each Journal post; `moth-rev.svg` is the mark at the end |
| `klaviyo-forms` | Sends the site's sign-up and inquiry forms to Klaviyo, using only the account's public site ID |
| `mobile-bar` | The fixed bottom bar on phones: menu button and Reserve |
| `team-bio` | Opens a team member's full bio in a pop-up when their card is clicked |
| `testimonial-slider` | Turns a list section into an image and quote slider |
| `upcoming-experiences` | The home page row of upcoming event cards |
