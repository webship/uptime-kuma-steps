'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions. It holds the plumbing the steps use and that a project can
// require for its own steps: how a monitor, a toast, a status page or a maintenance is found the way a person reads
// it, and how the steps wait for what the app says.
//
// Uptime Kuma draws its pages with JavaScript and fills them over a socket: after a sign-in the monitor list arrives as
// socket events, a monitor's state (its badge: Up, Down, Pending, Maintenance) changes at its next check or at a push,
// and a lost socket shows a banner (.lost-connection) until the client is back and has loaded its lists again. So the
// steps wait for the socket and for the state they read, never for a fixed time: a monitor's state up to its interval
// ("Check every 60 seconds" on its page) and a margin. It asks before a pause or a delete in a Bootstrap modal with no
// name (heading "Confirm", its question, Yes and No), which the steps answer themselves. Its toasts are alerts
// (role=alert): the success ones leave by themselves after about 5 seconds, the error ones of down events stay.
//
// Both lines are read: 2.x (2.5) and 1.x (1.23). They differ where noted: the heartbeat bar (2.x: one image labelled
// "Heartbeat history: N checks, U up, D down"; 1.x: a beat per check), the heading of a monitor's page (2.x adds
// "# <id>"), the filters of the monitor list (2.x: Status with Running and Paused; 1.x: Status, and Active).
//
// Everything builds on webship-js's own helpers (`failure`, `fillField`), so the steps fail the way the core webship-js
// steps do.

const webship = require('webship-js/tests/step-definitions/webship');

// What to check when a step fails, by what the failure is about: every failure of this pack carries a hint, its own
// when the step gives one, else the one of its subject.
const HINTS = [
  [/toast/, 'a toast is an alert in a corner (role=alert): the success ones leave by themselves after about 5 seconds, the error ones of down events stay until closed.'],
  [/push/, 'a push monitor takes its heartbeats at its push URL, shown on its page ("Push: …"); a push answers {"ok":true}, and the monitor is down when none comes within its interval.'],
  [/maintenance/, 'a maintenance is a row of the Maintenance page (/maintenance), named by its title: a manual one is active until it is paused, and a monitor it covers shows "Maintenance" from its next check.'],
  [/status page/, 'a status page opens at /status/<its slug>, signed in or not; it says the state of its monitors on top (All Systems Operational, Partially Degraded Service, Degraded Service, Under Maintenance) and lists them by name in its groups, with their uptime of 24 hours.'],
  [/sign|account|dashboard/, 'the account is named by its handle in worldParameters.users of cucumber.js, its password from the environment (UPTIME_KUMA_ADMIN_PASSWORD); the dashboard is at /dashboard.'],
  [/monitor list|important events/, 'the monitor list is on the left of the dashboard: each monitor by its name, its uptime of 24 hours and its heartbeats; the search box and the filters narrow it.'],
  [/monitor|heartbeat|uptime/, 'a monitor is named by its name (its Friendly Name); its page (/dashboard/<id>) shows its state in a badge (Up, Down, Pending, Maintenance), which changes at its next check, up to its interval.'],
];

function failure(page, message, details) {
  const info = { ...(details || {}) };
  if (!info.hint) {
    const found = HINTS.find(([re]) => re.test(message));
    info.hint = found ? found[1] : 'names are read the way a person reads them: check the spelling, and that the page shows it.';
  }
  return webship.failure(page, message, info);
}

// The budgets of the waits (milliseconds): each is a ceiling, not a pause.
const WAIT = {
  socket: 20000,   // the socket to be connected and the lists loaded
  page: 15000,     // a page of the app to show what it is for
  toast: 10000,    // a toast to come or to go
  dialog: 5000,    // a modal to be shown or gone
  check: 15000,    // the margin past a monitor's interval for its next check to show
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const esc = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Poll `read` until `ok` holds for what it returns, or the budget is spent: the last value either way.
async function until(read, ok, ms) {
  const end = Date.now() + ms;
  let value = await read().catch(() => undefined);
  while (!ok(value) && Date.now() < end) {
    await sleep(150);
    value = await read().catch(() => undefined);
  }
  return value;
}

// The address of a page of the app, from the launch URL of the run.
function url(world, path) {
  const base = String((world.parameters && world.parameters.launchUrl) || '').replace(/\/+$/, '');
  return base + path;
}

// The socket is connected: the banner of a lost connection is not shown. Its text, when it stays, is the failure.
async function connected(page, ms = WAIT.socket) {
  const banner = page.locator('.lost-connection');
  const shown = await until(() => banner.isVisible(), (v) => v === false, ms);
  if (shown) {
    const text = (await banner.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    throw failure(page, `The page has no connection to the server: "${text}".`, {
      hint: 'the page talks to Uptime Kuma over a socket; a proxy in front of it must pass WebSocket. The banner goes once the client is back.',
    });
  }
}

// The account a scenario names, from worldParameters.users.
function account(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const user = users[handle];
  if (!user) {
    throw failure(world.page, `No account "${handle}" in worldParameters.users.`, {
      hint: `name an account of worldParameters.users in cucumber.js (${Object.keys(users).map((u) => `"${u}"`).join(', ') || 'none there'}); Uptime Kuma has one, its admin.`,
    });
  }
  if (!user.password) {
    throw failure(world.page, `The account "${handle}" has no password.`, {
      hint: 'its password comes from the environment: set UPTIME_KUMA_ADMIN_PASSWORD (worldParameters.users of cucumber.js reads it).',
    });
  }
  return { username: user.username || handle, password: user.password };
}

// Is the dashboard there, signed in? Its "Add New Monitor" link shows only then.
const dashboardLink = (page) => page.getByRole('link', { name: 'Add New Monitor' });

// The login form: the form of its button, "Log in" on 2.x (which also names the form "Login Form"), "Login" on 1.x.
const LOG_IN = /^\s*(Log in|Login)\s*$/;
const loginForm = (page) => page.locator('form').filter({ has: page.getByRole('button', { name: LOG_IN }) });

// Sign in through the login form, the way a person does, and wait for the dashboard and its socket.
async function signInWithForm(world, handle) {
  const page = world.page;
  const who = account(world, handle);
  const form = loginForm(page);
  await until(async () => (await form.isVisible()) || (await dashboardLink(page).isVisible()), Boolean, WAIT.page);
  if (await dashboardLink(page).isVisible()) return;
  if (!(await form.isVisible())) throw failure(page, 'Expected the login form, but the page shows none.');
  await form.getByPlaceholder('Username').fill(who.username);
  await form.getByPlaceholder('Password').fill(who.password);
  await form.getByRole('button', { name: LOG_IN }).click();
  const after = await until(async () => {
    if (await dashboardLink(page).isVisible()) return 'in';
    const alert = form.getByRole('alert');
    if (await alert.isVisible()) return 'refused: ' + (await alert.innerText()).trim();
    return '';
  }, (v) => Boolean(v), WAIT.page);
  if (after !== 'in') {
    throw failure(page, `The account "${handle}" was not signed in${after ? `: "${after.replace(/^refused: /, '')}"` : ''}.`);
  }
  await connected(page);
}

// The uptime a list item shows before a monitor's name on 1.x: a percentage, or N/A before its first check.
const PILL = '(\\d+(\\.\\d+)?%|N/A)';

// The monitor list's item of a monitor: its link, by the name it shows (after its uptime on 1.x).
function monitorItem(page, name) {
  const nameRe = new RegExp(`^\\s*(${PILL}\\s*)?${esc(name)}\\s*$`);
  return page.locator('a.item').filter({ has: page.locator('.text-truncate, .info').filter({ hasText: nameRe }) });
}

// The name in the text of a list item (its uptime before it on 1.x).
const listedName = (text) => String(text).replace(new RegExp(`^\\s*${PILL}\\s*`), '').trim();

// The heading of a monitor's page: its name, and "# <id>" after it on 2.x.
const monitorHeading = (page, name) => page.getByRole('heading', { level: 1, name: new RegExp(`^\\s*${esc(name)}(\\s*#\\s*\\d+)?\\s*$`) });

// Open the page of a monitor from the monitor list, unless it is open already; wait for its heading and its badge.
async function openMonitor(world, name) {
  const page = world.page;
  if (await monitorHeading(page, name).isVisible().catch(() => false)) return;
  if (!(await dashboardLink(page).isVisible().catch(() => false))) {
    await page.goto(url(world, '/dashboard'));
  }
  await connected(page);
  if (!(await dashboardLink(page).isVisible())) {
    throw failure(page, `Expected the dashboard to open the "${name}" monitor, but the page is not signed in.`);
  }
  // A search left in the box hides the other monitors: the list is read as a person sees it, so it is cleared.
  const search = page.getByRole('textbox', { name: 'Search monitored sites' });
  if (await search.inputValue().catch(() => '')) await search.fill('');
  const item = monitorItem(page, name);
  const found = await until(() => item.count(), (n) => n > 0, WAIT.page);
  if (!found) {
    const names = await page.locator('a.item .text-truncate:not(.flex-fill), a.item .info').allInnerTexts().catch(() => []);
    throw failure(page, `Expected a monitor "${name}" in the monitor list, but it has none.`, {
      found: names.map((n) => `"${listedName(n)}"`).join(', ') || 'no monitor',
    });
  }
  await item.first().click();
  await monitorHeading(page, name).waitFor({ timeout: WAIT.page });
  await badge(page).waitFor({ timeout: WAIT.page });
}

// The state of the open monitor: its big badge.
const badge = (page) => page.locator('.col-md-4.text-center .badge').first();

// The open monitor's interval in seconds, from "Check every 60 seconds" (60 when the page does not say).
async function interval(page) {
  const text = await page.locator('body').innerText().catch(() => '');
  const m = /Check every (\d+) seconds?/.exec(text);
  return m ? Number(m[1]) : 60;
}

// The heartbeats of the open monitor so far: 2.x labels its bar "Heartbeat history: N checks, U up, D down"; 1.x
// draws a beat per check.
async function heartbeats(page) {
  const img = page.getByRole('img', { name: /^Heartbeat history:/ }).last();
  if (await img.count()) {
    const label = await img.getAttribute('aria-label');
    const m = /(\d+) checks?(?:, (\d+) up, (\d+) down)?/.exec(label || '');
    return m ? { checks: Number(m[1]), up: Number(m[2] || 0), down: Number(m[3] || 0), label } : { checks: 0, up: 0, down: 0, label };
  }
  const beats = page.locator('.shadow-box .hp-bar-big .beat:not(.empty)');
  const checks = await beats.count();
  const down = await page.locator('.shadow-box .hp-bar-big .beat.down').count();
  return { checks, up: checks - down - await page.locator('.shadow-box .hp-bar-big .beat.pending, .shadow-box .hp-bar-big .beat.maintenance').count(), down };
}

// Answer the confirm modal that asks `question` (Yes or No) and wait until it is gone. It is a Bootstrap modal with
// no name: found by its question, answered once it is shown at full opacity.
async function answer(page, question, choice = 'Yes') {
  const dialog = page.getByRole('dialog').filter({ hasText: question }).filter({ visible: true });
  try {
    await dialog.first().waitFor({ timeout: WAIT.dialog });
  } catch {
    throw failure(page, `Expected the app to ask "${question}", but no dialog asks it.`, {
      hint: 'the app asks before a pause or a delete in a modal: heading "Confirm", its question, Yes and No.',
    });
  }
  await until(() => dialog.first().evaluate((d) => getComputedStyle(d).opacity), (o) => o === '1', WAIT.dialog);
  await dialog.first().getByRole('button', { name: choice, exact: true }).click();
  await page.getByRole('dialog').filter({ hasText: question }).filter({ visible: true }).first().waitFor({ state: 'hidden', timeout: WAIT.dialog }).catch(() => {});
}

// A toast by its text.
const toast = (page, text) => page.getByRole('alert').filter({ hasText: new RegExp(esc(text).replace(/\s+/g, '\\s+')) });

module.exports = {
  HINTS, WAIT, failure, sleep, esc, until, url, connected, account, dashboardLink, loginForm, signInWithForm,
  monitorItem, listedName, monitorHeading, openMonitor, badge, interval, heartbeats, answer, toast,
};
