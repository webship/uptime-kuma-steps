<p align="center"><img src="https://raw.githubusercontent.com/webship/uptime-kuma-steps/2.0.x/assets/logo.svg" alt="Uptime Kuma logo" width="96"></p>

# uptime-kuma-steps

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/uptime-kuma-steps) · [GitHub](https://github.com/webship/uptime-kuma-steps) · [Issues](https://github.com/webship/uptime-kuma-steps/issues) · [Releases](https://github.com/webship/uptime-kuma-steps/releases) · [Docs](https://webship.co/docs/webship-js/2.0.x/uptime-kuma-step-definitions) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for Uptime Kuma, the self-hosted monitoring tool, for
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js.

Uptime Kuma watches sites and services (monitors), keeps their heartbeats, and shows them on its dashboard, on status
pages and in its maintenance windows. Its pages change over a socket, without a page load: a monitor's state arrives at
its next check or at a push. The steps work on its pages as a person reads them, by names a person reads, and wait on
what the app itself says (its socket connected, a monitor's badge, a toast, a dialog shown and gone), never for a fixed
time. No step phrase names the app.

Proven on Uptime Kuma 2.5.12, the latest stable, and 1.23.17, the last of the 1.x line.

## Requirements

- Node.js 24 or newer.
- webship-js 2.0.20 or newer: its fill step takes the one visible field when a label names several, as on Uptime Kuma's
  monitor form, which keeps hidden copies of its fields.
- Uptime Kuma 2.x or 1.23, and its admin account.

## Install

```bash
npm install --save-dev webship-js @webship-js/uptime-kuma-steps
```

List its step definitions in `cucumber.js`, after webship-js's own, and name the admin account in its world
parameters, its password from the environment:

```js
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/uptime-kuma-steps/tests/step-definitions/**/*.js',
  'tests/step-definitions/**/*.js',
],
worldParameters: {
  launchUrl: 'http://127.0.0.1:3001',
  users: {
    admin: { username: process.env.UPTIME_KUMA_ADMIN_USER || 'admin', password: process.env.UPTIME_KUMA_ADMIN_PASSWORD },
  },
},
```

With the [Webship Workspace](https://github.com/webship/workspace) and its Uptime Kuma plugin
(`@webship.co/workspace-uptime-kuma`), an Uptime Kuma is a command away, its admin made and this pack in its testing
setup.

## Quick start

```gherkin
Feature: A nightly job reports to its push monitor
  Scenario: The monitor is up after a push, down after a failure
    Given I am signed in to the monitoring dashboard as "admin"
    When the "Checkout push" monitor gets a push up
    Then the "Checkout push" monitor should be up
    When the "Checkout push" monitor gets a push down with the message "Queue full"
    Then the "Checkout push" monitor should be down
    And I should see the toast "[Checkout push] [DOWN] Queue full"
```

```gherkin
Feature: The shop's status page
  Scenario: Read signed out
    When I open the "shop" status page
    Then the status page should say "Partially Degraded Service"
    And the status page should list the "Kuma itself" monitor with the uptime "100%"
```

## How the steps find things and wait

- **Names.**
  - A monitor is named by its name (its Friendly Name), and found in the monitor list. Its page (`/dashboard/<id>`)
    has its name as its heading.
  - A status page is named by its slug (`/status/<slug>`), and a maintenance by its title.
  - A toast by its text, and the account by its handle in `worldParameters.users`.
- **The socket.** Uptime Kuma fills its pages over a socket:
  - after a sign-in, the monitor list arrives as socket events;
  - a lost socket shows a banner ("Lost connection to the socket server. Reconnecting..."), and on reconnecting the
    client loads its lists again.
  Every step that reads the dashboard waits for the socket to be connected first.
- **A monitor's state** is its badge (Up, Down, Pending, Maintenance). It changes at the monitor's next check, or at a
  push to a push monitor. A step that reads it waits up to the monitor's interval (its page says "Check every 60
  seconds") and a margin of 15 seconds. A maintenance shows on a monitor at its next check, not at once.
- **A paused monitor** keeps the badge of its last state. Its page offers Resume instead of Pause, and the monitor list
  greys it.
- **The Confirm modal.** A pause and a delete ask first, in a Bootstrap modal with no name: heading "Confirm", its
  question, Yes and No. The steps find it by its question, wait for it to be fully shown, answer it, and wait for it to
  be gone.
- **Heartbeats.**
  - On 2.x, a monitor's bar is one image, labelled "Heartbeat history: N checks, U up, D down".
  - On 1.x, the bar is a beat per check.
  The steps read both.
- **Toasts** are alerts (`role=alert`) in a corner. The success ones leave by themselves after about 5 seconds; the
  error ones of down events stay until they are closed.
- **Status pages** read their monitors over HTTP when they load, and again every few minutes. A step that waits for a
  change on one loads it again, every few seconds, for up to 35 seconds.
- **The monitor form** keeps hidden copies of its fields (in the dialogs of the page): "Friendly Name" names 4 elements
  on 2.5, 3 on 1.23, and one of them is shown. webship-js 2.0.20 fills the one that is shown.

Every failure says what was expected, what was found, the page, and a hint.

## JavaScript

Uptime Kuma is drawn by JavaScript: without it there is nothing to test. The suite runs in a browser with JavaScript,
and fails a scenario on any error the page raises (see the findings for the one Uptime Kuma 2.5 raises itself).

## Steps

### `uptime-kuma-auth.steps.js` (5)

| Step | What it does |
| --- | --- |
| `When I sign in to the monitoring dashboard as "…"` | The login form, then waits for the dashboard and its socket |
| `Given I am signed in to the monitoring dashboard as "…"` | With the token of the account's first sign-in of the run, else the form |
| `When I sign out of the monitoring dashboard` | The account's menu, Log out; waits for the login form |
| `Then I should be signed in to\|out of the monitoring dashboard` | The dashboard, or the login form |
| `Then the login form should say "…"` | The alert under the login form's fields |

### `uptime-kuma-monitors.steps.js` (8)

| Step | What it does |
| --- | --- |
| `When I add a push monitor named "…"` | The add form: Push, its Friendly Name, Save; waits for its page |
| `When I add an HTTP monitor named "…" for "…"` | The add form: HTTP(s), its Friendly Name and URL, Save |
| `When I pause\|resume\|delete the "…" monitor` | From its page; answers the Confirm modal; waits for Resume, Pause, or the monitor gone |
| `Then the "…" monitor should be up\|down\|pending\|under maintenance` | Its badge, waited for up to its interval and a margin |
| `Then the "…" monitor should [not] be paused` | Resume (or Pause) on its page |
| `Then the 24-hour uptime of the "…" monitor should be "…"` | The uptime beside its name in the monitor list |
| `Then the "…" monitor should have at least <n> heartbeat(s)` | Its bar: the image's label on 2.x, its beats on 1.x |
| `When the "…" monitor gets a push up\|down [with the message "…"]` | Its push URL, read on its page, called |

### `uptime-kuma-dashboard.steps.js` (7)

| Step | What it does |
| --- | --- |
| `When I search the monitors for "…"` | The monitor list's search box; an empty text shows them all |
| `When I filter the monitors by "…"` | A state (Up, Down, Pending, Maintenance), Running or Paused, from the list's filters; again, it is taken off |
| `Then the monitor list should [not] show "…"` | A monitor by its name |
| `Then the dashboard should count <n> monitor(s) up\|down\|under maintenance\|unknown\|paused` | The Quick Stats |
| `Then the important events should show "…"` | The dashboard's table of the changes of state |
| `Then I should see the toast "…"` | An alert in a corner with the text |
| `When I close the toast "…"` | Its close button; waits until it is gone |

### `uptime-kuma-status-pages.steps.js` (6)

| Step | What it does |
| --- | --- |
| `When I open the "…" status page` | `/status/<slug>`, signed in or not; waits for its overall state |
| `Then the status page should say "…"` | Its overall state, loaded again until it says it |
| `Then the status page should [not] list the "…" monitor [with the uptime "…"]` | A monitor in its groups, with its uptime of 24 hours |
| `Then the status page should [not] show the maintenance "…"` | The banner of an active maintenance shown on it |
| `When I start\|end the "…" maintenance` | Resume, or Pause (asked first), on its row of the Maintenance page |
| `Then the "…" maintenance should be active\|inactive\|scheduled\|ended` | Its row's state |

`tests/step-definitions/uptime-kuma-helpers.js` holds the plumbing a project can require for its own steps: waiting for
the socket (`connected`), finding and opening a monitor (`monitorItem`, `openMonitor`), its badge and its heartbeats,
answering the Confirm modal (`answer`), and toasts.

## Users and roles

The accounts this suite signs in as, each with a real role of Uptime Kuma (the build makes them with its own tools).

| User | Role in Uptime Kuma | What they can do |
| --- | --- | --- |
| `admin` | single account | Everything |

Roles as Uptime Kuma documents them: https://github.com/louislam/uptime-kuma/issues/128

## The test account

The scenarios name the account by a handle, from `worldParameters.users` in `cucumber.js`. Its password comes from the
environment, never from a file: `UPTIME_KUMA_ADMIN_PASSWORD`, and `UPTIME_KUMA_ADMIN_USER` (default `admin`). Uptime
Kuma has one account, its admin, made at its first run; no scenario makes or removes one.

## Phrases shared with other packs

None. Before its release the pack was checked against the 65 published packs, and none of its phrases resolves in any
of them. Its phrases carry the app's own nouns (the monitoring dashboard, monitors, pushes, the monitor list, the
important events, toasts, status pages, maintenance), so the pack can be loaded beside the Bootstrap pack
(`@webship-js/bootstrap-steps`), whose components Uptime Kuma's pages are drawn with.

## Findings

Uptime Kuma is used as it ships. Read while the steps were written, left as they are and not filed:

1. **The monitor form keeps hidden copies of its fields,** in the dialogs of its page: "Friendly Name" names 4 elements
   on 2.5.12 (3 on 1.23.17), and some ids appear twice (`current-password` on the Security settings). Until webship-js
   2.0.20, its own fill step met more than one element there.
2. **Uptime Kuma 2.5.12 logs "this.$t is not a function"** after a monitor is saved: the scenarios that add monitors
   on that line are tagged `@js-warn`, so the error is reported, not failed on.
3. **The Confirm modal has no name:** the steps find it by its question.
4. **A paused monitor keeps the badge of its last state:** paused is read from Resume on its page.
5. **The filters of the monitor list** are the app's own dropdowns, with no menu role, and Escape does not close them.
6. **The current password field of the Security settings** is named "Current Password Current Password" (its label
   twice).
7. **A maintenance shows on a monitor at its next check,** up to its interval after the maintenance starts.

## Uptime Kuma's own tests and this pack

Uptime Kuma's repository has a Playwright suite of its own (`test/e2e`, MIT): its setup, its monitor form, its status
pages, its incidents and its maintenance. It was read for their flows; nothing of it is in this repository.

## Testing this package

Two sites, each Uptime Kuma's official image on SQLite (pinned by its digest), made at the run by
`.github/scripts/build-site.sh`. Its first run and its fixtures come through the app's own first-run page and its socket
API (`.github/scripts/fixtures.js`: the events its own pages send), the same on both:

| Site | What it is |
| --- | --- |
| `v2` (default), `http://127.0.0.1:8530` | Uptime Kuma 2.5.12, the latest stable |
| `v1`, `http://127.0.0.1:8531` | Uptime Kuma 1.23.17, the last of the 1.x line |

The fixtures, on each:
- **Checkout push:** a push monitor, which the scenarios set through its push URL.
- **Kuma itself:** an HTTP monitor on the app itself, Up.
- **Nowhere:** an HTTP monitor on a closed port, Down.
- **Payments API:** an HTTP monitor on the app itself, which the maintenance covers.
- Every HTTP check runs every 20 seconds, the shortest the app takes.
- **The tag "shop"** on two of the monitors.
- **Shop status:** a status page (slug `shop`) with Kuma itself and Nowhere in its group Services.
- **Database upgrade:** a manual maintenance of Payments API, shown on Shop status, inactive.
- The update check is off.

The scenarios that pause, resume or delete add a monitor of their own and delete it, so the suite runs twice on the
same site.

```bash
npm ci
npx playwright install chromium
export UPTIME_KUMA_ADMIN_PASSWORD=…                  # the admin of the sites, from the environment
bash .github/scripts/build-site.sh v2                 # and v1
npx cucumber-js                                       # the v2 site's suite
SITE=v1 npx cucumber-js                               # the v1 site's
npm run test:must-fail                                # the assertions that must fail (SITE=v1 for the other site)
npm run test:examples                                 # every example and feature step resolves to one definition
npm run test:paths                                    # a feature named on the command line runs alone
bash .github/scripts/remove-site.sh v2                # the site's container and its volume
```

CI does the same for each site, with a password made for the run: the suite twice, then the assertions that must fail,
each failing at its last step with the message it announces and a hint.

## How the steps were written

Every page a step touches was opened in a real browser first, on both lines, and what it says was read while it
changed: when a badge turns after a push, how long a toast stays, what the Confirm modal does to the page, what a lost
socket shows, when a maintenance reaches a monitor. The steps were written from that, and are proven on Uptime Kuma
2.5.12 and 1.23.17, in English, with Chromium.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT

## Logo

The logo is Simple Icons' Uptime Kuma icon (`icons/uptimekuma.svg` of simple-icons 16.37.0, CC0-1.0), in the colour the
set lists for the brand (`#5CDD8B`); its path is unmodified. It names the app the pack tests. Uptime Kuma and its mark
are its author's. It is not covered by this package's licence.
