'use strict';

// Monitors: added through the app's own form, paused, resumed and deleted through their page (the app's Confirm modal
// answered), their state read from their badge, their uptime from the monitor list, their heartbeats from their bar,
// and pushes to a push monitor. A monitor is named by its name (its Friendly Name).

const { When, Then } = require('@cucumber/cucumber');
const webship = require('webship-js/tests/step-definitions/webship');
const h = require('./uptime-kuma-helpers');

// The words a person reads on a monitor's badge, by the state a step names.
const STATES = { up: 'Up', down: 'Down', pending: 'Pending', 'under maintenance': 'Maintenance' };

// The add form, from the dashboard: the monitor's type, its name and what it watches, then Save; the monitor's page
// opens once it is made.
async function addMonitor(world, type, name, fill) {
  const page = world.page;
  await page.goto(h.url(world, '/add'));
  await h.connected(page);
  // The form keeps hidden copies of its fields (the dialogs of the page): webship-js takes the one that is shown.
  const typeLabel = page.getByLabel('Monitor Type', { exact: true });
  if (!(await h.until(() => typeLabel.filter({ visible: true }).count(), (n) => n > 0, h.WAIT.page))) {
    throw h.failure(page, `Expected the form to add the "${name}" monitor, but the page shows none.`, {
      hint: 'the form is at /add, signed in: sign in to the monitoring dashboard first.',
    });
  }
  await (await webship.oneVisible(typeLabel)).selectOption({ label: type });
  await webship.fillField(page, 'Friendly Name', name, world);
  if (fill) await fill();
  await (await webship.oneVisible(page.getByRole('button', { name: 'Save', exact: true }))).click();
  try {
    await h.monitorHeading(page, name).waitFor({ timeout: h.WAIT.page });
  } catch {
    const said = (await page.getByRole('alert').allInnerTexts().catch(() => [])).map((t) => `"${t.trim()}"`).join(', ');
    throw h.failure(page, `The monitor "${name}" was not made.`, { found: said || 'no message' });
  }
}

/**
 * Add a push monitor through the add form: the app gives it a push URL, at which it takes its heartbeats.
 *
 * Example #1: When I add a push monitor named "Nightly backup"
 * Example #2: When we add a push monitor named "Checkout callback"
 * Example #3: And I add a push monitor named "Cron job"
 * Example #4: When I add a push monitor named "Queue worker"
 * Example #5: Given I add a push monitor named "Mail relay"
 */
When(/^(?:I |we )?add a push monitor named "([^"]*)"$/, async function (name) {
  await addMonitor(this, 'Push', name);
});

/**
 * Add an HTTP monitor through the add form, for the address it watches (checked every 60 seconds, the form's
 * default).
 *
 * Example #1: When I add an HTTP monitor named "Home page" for "http://localhost:3001"
 * Example #2: When we add an HTTP monitor named "Shop" for "https://shop.example.com"
 * Example #3: And I add an HTTP monitor named "API" for "https://api.example.com/health"
 * Example #4: When I add an HTTP monitor named "Docs" for "https://docs.example.com"
 * Example #5: Given I add an HTTP monitor named "Blog" for "https://blog.example.com"
 */
When(/^(?:I |we )?add an HTTP monitor named "([^"]*)" for "([^"]*)"$/, async function (name, address) {
  await addMonitor(this, 'HTTP(s)', name, () => webship.fillField(this.page, 'URL', address, this));
});

/**
 * Pause, resume or delete a monitor from its page. A pause and a delete ask first, in the app's Confirm modal, which
 * the step answers Yes; then it waits for the page to say it is done (Resume, Pause, or the monitor gone from the
 * list).
 *
 * Example #1: When I pause the "Nowhere" monitor
 * Example #2: When I resume the "Nowhere" monitor
 * Example #3: When I delete the "Nightly backup" monitor
 * Example #4: And we pause the "Kuma itself" monitor
 * Example #5: And we resume the "Kuma itself" monitor
 */
When(/^(?:I |we )?(pause|resume|delete) the "([^"]*)" monitor$/, async function (action, name) {
  const page = this.page;
  await h.openMonitor(this, name);
  const button = (label) => page.getByRole('group').getByRole('button', { name: label, exact: true });
  if (action === 'pause') {
    if (await button('Resume').isVisible()) throw h.failure(page, `The "${name}" monitor is paused already.`);
    await button('Pause').click();
    await h.answer(page, 'Are you sure want to pause?');
    await button('Resume').waitFor({ timeout: h.WAIT.page });
  } else if (action === 'resume') {
    if (await button('Pause').isVisible()) throw h.failure(page, `The "${name}" monitor is not paused.`);
    await button('Resume').click();
    await button('Pause').waitFor({ timeout: h.WAIT.page });
  } else {
    await button('Delete').click();
    await h.answer(page, 'Are you sure want to delete this monitor?');
    const gone = await h.until(() => h.monitorItem(page, name).count(), (n) => n === 0, h.WAIT.page);
    if (gone) throw h.failure(page, `The "${name}" monitor is still in the monitor list after its deletion.`);
  }
});

/**
 * A monitor's state, on its badge: up, down, pending or under maintenance. A state comes at the monitor's next check
 * (or at a push): the step waits up to its interval ("Check every 60 seconds") and a margin.
 *
 * Example #1: Then the "Kuma itself" monitor should be up
 * Example #2: Then the "Nowhere" monitor should be down
 * Example #3: Then the "Payments API" monitor should be under maintenance
 * Example #4: And the "Checkout push" monitor should be up
 * Example #5: Then the "Queue worker" monitor should be pending
 */
Then(/^the "([^"]*)" monitor should be (up|down|pending|under maintenance)$/, async function (name, state) {
  const page = this.page;
  await h.openMonitor(this, name);
  const wanted = STATES[state];
  const budget = (await h.interval(page)) * 1000 + h.WAIT.check;
  const shown = await h.until(async () => (await h.badge(page).innerText()).trim(), (t) => t === wanted, budget);
  if (shown !== wanted) {
    throw h.failure(page, `Expected the "${name}" monitor to be ${state}, but its badge says "${shown || 'nothing'}" after ${Math.round(budget / 1000)} seconds.`);
  }
});

/**
 * A monitor is paused (its page offers Resume, and the monitor list greys it), or it is not.
 *
 * Example #1: Then the "Nowhere" monitor should be paused
 * Example #2: Then the "Nowhere" monitor should not be paused
 * Example #3: And the "Kuma itself" monitor should not be paused
 * Example #4: Then the "Payments API" monitor should be paused
 * Example #5: And the "Checkout push" monitor should not be paused
 */
Then(/^the "([^"]*)" monitor should (not )?be paused$/, async function (name, not) {
  const page = this.page;
  await h.openMonitor(this, name);
  const label = not ? 'Pause' : 'Resume';
  const shown = await h.until(() => page.getByRole('group').getByRole('button', { name: label, exact: true }).isVisible(), Boolean, h.WAIT.page);
  if (!shown) {
    throw h.failure(page, `Expected the "${name}" monitor ${not ? 'not ' : ''}to be paused, but it is${not ? '' : ' not'}.`, {
      hint: 'a paused monitor keeps the badge of its last state: its page offers Resume instead of Pause, and the monitor list greys it.',
    });
  }
});

/**
 * A monitor's uptime of the last 24 hours, as the monitor list shows it beside its name.
 *
 * Example #1: Then the 24-hour uptime of the "Kuma itself" monitor should be "100%"
 * Example #2: Then the 24-hour uptime of the "Nowhere" monitor should be "0%"
 * Example #3: And the 24-hour uptime of the "Payments API" monitor should be "100%"
 * Example #4: Then the 24-hour uptime of the "Checkout push" monitor should be "50%"
 * Example #5: And the 24-hour uptime of the "Nowhere" monitor should be "0%"
 */
Then(/^the 24-hour uptime of the "([^"]*)" monitor should be "([^"]*)"$/, async function (name, wanted) {
  const page = this.page;
  await h.openMonitor(this, name);
  const pill = h.monitorItem(page, name).locator('.badge').first();
  const shown = await h.until(async () => (await pill.innerText()).trim(), (t) => t === wanted, h.WAIT.page);
  if (shown !== wanted) {
    throw h.failure(page, `Expected the 24-hour uptime of the "${name}" monitor to be "${wanted}", but it is "${shown || 'nothing'}".`);
  }
});

/**
 * A monitor has had at least so many checks (heartbeats) on its page's bar: the step waits for them, up to that many
 * intervals (two minutes at most) and a margin.
 *
 * Example #1: Then the "Kuma itself" monitor should have at least 1 heartbeat
 * Example #2: Then the "Nowhere" monitor should have at least 2 heartbeats
 * Example #3: And the "Checkout push" monitor should have at least 1 heartbeat
 * Example #4: Then the "Payments API" monitor should have at least 3 heartbeats
 * Example #5: And the "Kuma itself" monitor should have at least 2 heartbeats
 */
Then(/^the "([^"]*)" monitor should have at least (\d+) heartbeats?$/, async function (name, count) {
  const page = this.page;
  await h.openMonitor(this, name);
  const wanted = Number(count);
  const budget = Math.min((await h.interval(page)) * 1000 * wanted, 120000) + h.WAIT.check;
  const seen = await h.until(() => h.heartbeats(page), (b) => b && b.checks >= wanted, budget);
  if (!seen || seen.checks < wanted) {
    throw h.failure(page, `Expected the "${name}" monitor to have at least ${wanted} heartbeat${wanted === 1 ? '' : 's'}, but it has ${seen ? seen.checks : 0}.`);
  }
});

/**
 * Push a heartbeat to a push monitor, as the job it watches does: up or down, with a message. The step reads the push
 * URL on the monitor's page and calls it; the state shows on the monitor's badge at once.
 *
 * Example #1: When the "Checkout push" monitor gets a push up
 * Example #2: When the "Checkout push" monitor gets a push down with the message "Queue full"
 * Example #3: And the "Nightly backup" monitor gets a push up with the message "Done in 4 minutes"
 * Example #4: When the "Cron job" monitor gets a push down
 * Example #5: And the "Checkout push" monitor gets a push up with the message "OK"
 */
When(/^the "([^"]*)" monitor gets a push (up|down)(?: with the message "([^"]*)")?$/, async function (name, state, message) {
  const page = this.page;
  await h.openMonitor(this, name);
  const link = page.getByRole('link', { name: /\/api\/push\// }).first();
  if (!(await link.count())) {
    throw h.failure(page, `The "${name}" monitor has no push URL: it is not a push monitor.`);
  }
  const address = new URL(await link.getAttribute('href'));
  address.searchParams.set('status', state);
  address.searchParams.set('msg', message || (state === 'up' ? 'OK' : 'Down'));
  address.searchParams.set('ping', '');
  const res = await page.request.get(address.toString());
  const body = await res.text();
  if (!res.ok() || !/"ok":\s*true/.test(body)) {
    throw h.failure(page, `The push to the "${name}" monitor was refused: ${res.status()} ${body.slice(0, 120)}.`);
  }
});
