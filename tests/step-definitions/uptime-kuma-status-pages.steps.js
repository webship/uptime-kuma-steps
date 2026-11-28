'use strict';

// Status pages and maintenance. A status page opens at /status/<its slug>, signed in or not: it says the state of its
// monitors on top and lists them in its groups. A maintenance is a row of the Maintenance page, named by its title; a
// manual one is active until it is paused, and a monitor it covers shows "Maintenance" from its next check.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./uptime-kuma-helpers');

// A status page reads its monitors over HTTP when it loads (and again every few minutes): a step that waits for a
// change loads it again, every few seconds, until it shows it or its budget (35 seconds: a check of 20 seconds and a
// margin) is spent.
async function waitOnStatusPage(page, read, ok, ms = 35000) {
  const end = Date.now() + ms;
  let value = await h.until(read, ok, 5000);
  while (!ok(value) && Date.now() < end) {
    await page.reload();
    value = await h.until(read, ok, 5000);
  }
  return value;
}

/**
 * Open a status page by its slug (its address is /status/<slug>), and wait until it shows its overall state.
 *
 * Example #1: When I open the "shop" status page
 * Example #2: When we open the "shop" status page
 * Example #3: And I open the "status" status page
 * Example #4: Given I open the "shop" status page
 * Example #5: When I open the "public" status page
 */
When(/^(?:I |we )?open the "([^"]*)" status page$/, async function (slug) {
  const page = this.page;
  await page.goto(h.url(this, `/status/${encodeURIComponent(slug)}`));
  try {
    await page.locator('.overall-status').waitFor({ timeout: h.WAIT.page });
  } catch {
    throw h.failure(page, `The "${slug}" status page did not open.`, {
      found: `"${(await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 120)}"`,
    });
  }
});

/**
 * The open status page says the overall state of its monitors: "All Systems Operational", "Partially Degraded
 * Service", "Degraded Service" or "Under Maintenance". It is loaded again until it says it.
 *
 * Example #1: Then the status page should say "Partially Degraded Service"
 * Example #2: Then the status page should say "All Systems Operational"
 * Example #3: And the status page should say "Under Maintenance"
 * Example #4: Then the status page should say "Degraded Service"
 * Example #5: And the status page should say "Partially Degraded Service"
 */
Then(/^the status page should say "([^"]*)"$/, async function (text) {
  const page = this.page;
  const overall = page.locator('.overall-status');
  const said = await waitOnStatusPage(page, async () => (await overall.innerText()).replace(/\s+/g, ' ').trim(), (t) => typeof t === 'string' && t === text);
  if (said !== text) {
    throw h.failure(page, `Expected the status page to say "${text}", but it says "${said || 'nothing'}".`);
  }
});

/**
 * The open status page lists a monitor by its name, with its uptime of 24 hours when the step gives one.
 *
 * Example #1: Then the status page should list the "Kuma itself" monitor
 * Example #2: Then the status page should list the "Nowhere" monitor with the uptime "0%"
 * Example #3: And the status page should list the "Kuma itself" monitor with the uptime "100%"
 * Example #4: Then the status page should not list the "Payments API" monitor
 * Example #5: And the status page should not list the "Checkout push" monitor
 */
Then(/^the status page should (not )?list the "([^"]*)" monitor(?: with the uptime "([^"]*)")?$/, async function (not, name, uptime) {
  const page = this.page;
  const row = page.locator('.item').filter({ has: page.locator('.item-name').filter({ hasText: new RegExp(`^\\s*${h.esc(name)}\\s*$`) }) });
  if (not) {
    const n = await h.until(() => row.count(), (c) => c === 0, 3000);
    if (n) throw h.failure(page, `Expected the status page not to list the "${name}" monitor, but it does.`);
    return;
  }
  const read = async () => ((await row.count()) ? (await row.first().locator('.badge').first().innerText().catch(() => '')).trim() : null);
  const shown = await waitOnStatusPage(page, read, (v) => v !== null && v !== undefined && (!uptime || v === uptime));
  if (shown === null || shown === undefined) {
    const names = await page.locator('.item-name').allInnerTexts().catch(() => []);
    throw h.failure(page, `Expected the status page to list the "${name}" monitor, but it does not.`, {
      found: names.map((n) => `"${n.trim()}"`).join(', ') || 'no monitor',
    });
  }
  if (uptime && shown !== uptime) {
    throw h.failure(page, `Expected the status page to list the "${name}" monitor with the uptime "${uptime}", but it shows "${shown}".`);
  }
});

/**
 * The open status page shows a maintenance by its title (a banner above its groups), or does not.
 *
 * Example #1: Then the status page should show the maintenance "Database upgrade"
 * Example #2: Then the status page should not show the maintenance "Database upgrade"
 * Example #3: And the status page should show the maintenance "Network change"
 * Example #4: Then the status page should not show the maintenance "Network change"
 * Example #5: And the status page should show the maintenance "Database upgrade"
 */
Then(/^the status page should (not )?show the maintenance "([^"]*)"$/, async function (not, title) {
  const page = this.page;
  const banner = page.locator('.bg-maintenance').filter({ hasText: title });
  const n = await waitOnStatusPage(page, () => banner.count(), (c) => (not ? c === 0 : c > 0));
  if (not ? n > 0 : !n) {
    throw h.failure(page, `Expected the status page ${not ? 'not ' : ''}to show the maintenance "${title}", but it does${not ? '' : ' not'}.`);
  }
});

// The row of a maintenance on the Maintenance page, by its title.
async function maintenanceRow(world, title) {
  const page = world.page;
  if (!(await page.getByRole('heading', { level: 1, name: 'Maintenance' }).isVisible().catch(() => false))) {
    await page.goto(h.url(world, '/maintenance'));
  }
  await h.connected(page);
  const row = page.locator('.item').filter({ has: page.locator('.title').filter({ hasText: new RegExp(`^\\s*${h.esc(title)}\\s*$`) }) });
  if (!(await h.until(() => row.count(), (n) => n > 0, h.WAIT.page))) {
    const titles = await page.locator('.item .title').allInnerTexts().catch(() => []);
    throw h.failure(page, `Expected a maintenance "${title}" on the Maintenance page, but it has none.`, {
      found: titles.map((t) => `"${t.trim()}"`).join(', ') || 'no maintenance',
    });
  }
  return row.first();
}

// The state words of a maintenance's row, by the word a step uses.
const MAINTENANCE = { active: 'Under Maintenance', inactive: 'Inactive', scheduled: 'Scheduled', ended: 'Ended' };

/**
 * Start a manual maintenance (Resume on its row) or end it (Pause on its row, which the app asks first).
 *
 * Example #1: When I start the "Database upgrade" maintenance
 * Example #2: When I end the "Database upgrade" maintenance
 * Example #3: And we start the "Network change" maintenance
 * Example #4: And we end the "Network change" maintenance
 * Example #5: When I start the "Database upgrade" maintenance
 */
When(/^(?:I |we )?(start|end) the "([^"]*)" maintenance$/, async function (action, title) {
  const page = this.page;
  const row = await maintenanceRow(this, title);
  const label = action === 'start' ? 'Resume' : 'Pause';
  const button = row.getByRole('button').filter({ hasText: label });
  if (!(await button.count())) {
    const state = (await row.locator('.status').innerText().catch(() => '')).trim();
    throw h.failure(page, `The "${title}" maintenance cannot be ${action === 'start' ? 'started' : 'ended'}: it is "${state}".`);
  }
  await button.first().click();
  if (action === 'end') await h.answer(page, 'Are you sure want to pause?');
  const wanted = action === 'start' ? 'Under Maintenance' : 'Inactive';
  const shown = await h.until(async () => (await row.locator('.status').innerText()).trim(), (t) => t === wanted, h.WAIT.page);
  if (shown !== wanted) throw h.failure(page, `The "${title}" maintenance is "${shown}", not "${wanted}", after the step.`);
});

/**
 * A maintenance is active, inactive, scheduled or ended, as its row on the Maintenance page says.
 *
 * Example #1: Then the "Database upgrade" maintenance should be inactive
 * Example #2: Then the "Database upgrade" maintenance should be active
 * Example #3: And the "Network change" maintenance should be scheduled
 * Example #4: Then the "Network change" maintenance should be ended
 * Example #5: And the "Database upgrade" maintenance should be inactive
 */
Then(/^the "([^"]*)" maintenance should be (active|inactive|scheduled|ended)$/, async function (title, state) {
  const page = this.page;
  const row = await maintenanceRow(this, title);
  const wanted = MAINTENANCE[state];
  const shown = await h.until(async () => (await row.locator('.status').innerText()).trim(), (t) => t === wanted, h.WAIT.page);
  if (shown !== wanted) {
    throw h.failure(page, `Expected the "${title}" maintenance to be ${state}, but its row says "${shown || 'nothing'}".`);
  }
});
