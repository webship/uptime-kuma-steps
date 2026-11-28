'use strict';

// The dashboard: the monitor list (searched and filtered), the Quick Stats, the important events, and the toasts the
// app shows in a corner.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./uptime-kuma-helpers');

// The dashboard's home (/dashboard): its Quick Stats and its important events. A monitor's page has the list, not them.
async function home(world) {
  const page = world.page;
  const stats = page.getByRole('heading', { name: 'Quick Stats' });
  if (!(await stats.isVisible().catch(() => false))) {
    await page.goto(h.url(world, '/dashboard'));
  }
  await h.connected(page);
  try {
    await stats.waitFor({ timeout: h.WAIT.page });
  } catch {
    throw h.failure(page, 'Expected the dashboard with its Quick Stats, but the page shows none.', {
      hint: 'the dashboard is at /dashboard, signed in: sign in to the monitoring dashboard first.',
    });
  }
}

// The monitor list's search box.
const searchBox = (page) => page.getByRole('textbox', { name: 'Search monitored sites' });

/**
 * Search the monitor list: it shows the monitors whose name (or tag) has the text. An empty text shows them all.
 *
 * Example #1: When I search the monitors for "Kuma"
 * Example #2: When I search the monitors for ""
 * Example #3: And we search the monitors for "Payments"
 * Example #4: When I search the monitors for "push"
 * Example #5: And I search the monitors for "Nowhere"
 */
When(/^(?:I |we )?search the monitors for "([^"]*)"$/, async function (text) {
  const page = this.page;
  await h.connected(page);
  const box = searchBox(page);
  try {
    await box.waitFor({ timeout: h.WAIT.page });
  } catch {
    throw h.failure(page, 'Expected the monitor list and its search box, but the page shows none.');
  }
  await box.fill(text || '');
});

/**
 * Filter the monitor list by a state (Up, Down, Pending, Maintenance) or by Running or Paused, from its filter
 * dropdowns (the app's own, with no menu role). A second time, the same filter is taken off again.
 *
 * Example #1: When I filter the monitors by "Down"
 * Example #2: When I filter the monitors by "Paused"
 * Example #3: And we filter the monitors by "Up"
 * Example #4: When I filter the monitors by "Running"
 * Example #5: And I filter the monitors by "Maintenance"
 */
When(/^(?:I |we )?filter the monitors by "([^"]*)"$/, async function (word) {
  const page = this.page;
  await h.connected(page);
  const dropdowns = page.locator('.dropdown').filter({ has: page.locator('button.filter-dropdown-status') });
  const count = await dropdowns.count();
  const offered = [];
  for (let i = 0; i < count; i += 1) {
    const dropdown = dropdowns.nth(i);
    await dropdown.locator('button.filter-dropdown-status').click();
    const menu = dropdown.locator('ul.filter-dropdown-menu.open');
    await menu.waitFor({ timeout: h.WAIT.dialog }).catch(() => {});
    const items = menu.locator('.dropdown-item');
    const texts = (await items.allInnerTexts().catch(() => [])).map((t) => t.replace(/\s+/g, ' ').trim());
    offered.push(...texts.map((t) => t.replace(/\s+\d+$/, '')));
    const at = texts.findIndex((t) => new RegExp(`^${h.esc(word)}(\\s+\\d+)?$`).test(t));
    if (at >= 0) {
      await items.nth(at).click();
      await searchBox(page).focus();
      await menu.waitFor({ state: 'hidden', timeout: h.WAIT.dialog }).catch(() => {});
      return;
    }
    await searchBox(page).focus();
  }
  throw h.failure(page, `The filters of the monitor list offer no "${word}".`, {
    found: [...new Set(offered)].map((t) => `"${t}"`).join(', ') || 'no filter',
    hint: 'the filters offer the states (Up, Down, Pending, Maintenance), Running and Paused, and the tags, as the app writes them.',
  });
});

/**
 * The monitor list shows a monitor (by its name), or does not.
 *
 * Example #1: Then the monitor list should show "Kuma itself"
 * Example #2: Then the monitor list should not show "Nowhere"
 * Example #3: And the monitor list should show "Payments API"
 * Example #4: Then the monitor list should not show "Nightly backup"
 * Example #5: And the monitor list should show "Checkout push"
 */
Then(/^the monitor list should (not )?show "([^"]*)"$/, async function (not, name) {
  const page = this.page;
  await h.connected(page);
  const item = h.monitorItem(page, name);
  const shown = await h.until(() => item.filter({ visible: true }).count(), (n) => (not ? n === 0 : n > 0), h.WAIT.page);
  if (not ? shown > 0 : !shown) {
    const names = await page.locator('a.item .text-truncate:not(.flex-fill), a.item .info').allInnerTexts().catch(() => []);
    throw h.failure(page, `Expected the monitor list ${not ? 'not ' : ''}to show "${name}", but it does${not ? '' : ' not'}.`, {
      found: names.map((n) => `"${h.listedName(n)}"`).join(', ') || 'no monitor',
    });
  }
});

// The Quick Stats' headings, by the word a step uses.
const STATS = { up: 'Up', down: 'Down', 'under maintenance': 'Maintenance', unknown: 'Unknown', paused: 'Pause' };

/**
 * The dashboard's Quick Stats count so many monitors up, down, under maintenance, unknown or paused.
 *
 * Example #1: Then the dashboard should count 2 monitors up
 * Example #2: Then the dashboard should count 1 monitor down
 * Example #3: And the dashboard should count 0 monitors paused
 * Example #4: Then the dashboard should count 1 monitor under maintenance
 * Example #5: And the dashboard should count 0 monitors unknown
 */
Then(/^the dashboard should count (\d+) monitors? (up|down|under maintenance|unknown|paused)$/, async function (count, state) {
  const page = this.page;
  await home(this);
  const heading = page.getByRole('heading', { level: 3, name: STATS[state], exact: true });
  const num = heading.locator('xpath=following-sibling::*[contains(concat(" ", normalize-space(@class), " "), " num ")][1]');
  const shown = await h.until(async () => (await num.innerText()).trim(), (t) => t === String(count), h.WAIT.page);
  if (shown !== String(count)) {
    throw h.failure(page, `Expected the dashboard to count ${count} monitor${count === '1' ? '' : 's'} ${state}, but it counts ${shown || 'nothing'}.`, {
      hint: 'the Quick Stats of the dashboard count the monitors by their state: Up, Down, Maintenance, Unknown and Pause.',
    });
  }
});

/**
 * The dashboard's important events (the changes of state) show a text: a monitor's name, its state or its message.
 *
 * Example #1: Then the important events should show "Nowhere"
 * Example #2: Then the important events should show "connect ECONNREFUSED"
 * Example #3: And the important events should show "Kuma itself"
 * Example #4: Then the important events should show "No heartbeat in the time window"
 * Example #5: And the important events should show "Checkout push"
 */
Then(/^the important events should show "([^"]*)"$/, async function (text) {
  const page = this.page;
  await home(this);
  const table = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Message' }) }).first();
  const shown = await h.until(() => table.getByRole('row').filter({ hasText: text }).count(), (n) => n > 0, h.WAIT.page);
  if (!shown) {
    throw h.failure(page, `Expected the important events to show "${text}", but they do not.`, {
      found: (await table.getByRole('row').allInnerTexts().catch(() => [])).slice(1, 6).map((r) => `"${r.replace(/\s+/g, ' ').trim()}"`).join(', ') || 'no event',
    });
  }
});

/**
 * A toast (an alert in a corner) says a text: the success ones leave by themselves after about 5 seconds, the error
 * ones of down events stay until closed.
 *
 * Example #1: Then I should see the toast "Paused Successfully."
 * Example #2: Then I should see the toast "Added Successfully."
 * Example #3: And we should see the toast "Deleted Successfully."
 * Example #4: Then I should see the toast "Resumed Successfully."
 * Example #5: And I should see the toast "[Nowhere] [DOWN]"
 */
Then(/^(?:I|we) should see the toast "([^"]*)"$/, async function (text) {
  const page = this.page;
  const shown = await h.until(() => h.toast(page, text).count(), (n) => n > 0, h.WAIT.toast);
  if (!shown) {
    const toasts = await page.getByRole('alert').allInnerTexts().catch(() => []);
    throw h.failure(page, `Expected a toast "${text}", but the page shows none.`, {
      found: toasts.map((t) => `"${t.trim()}"`).join(', ') || 'no toast',
    });
  }
});

/**
 * Close a toast by its close button, and wait until it is gone.
 *
 * Example #1: When I close the toast "[Nowhere] [DOWN]"
 * Example #2: When we close the toast "Paused Successfully."
 * Example #3: And I close the toast "[Checkout push] [DOWN]"
 * Example #4: When I close the toast "Added Successfully."
 * Example #5: And we close the toast "Resumed Successfully."
 */
When(/^(?:I |we )?close the toast "([^"]*)"$/, async function (text) {
  const page = this.page;
  const t = h.toast(page, text).first();
  if (!(await h.until(() => t.isVisible(), Boolean, h.WAIT.toast))) {
    throw h.failure(page, `Expected a toast "${text}" to close, but the page shows none.`);
  }
  // The toast's close button is beside its alert, in the toast.
  await t.locator('xpath=..').getByRole('button', { name: 'close' }).first().click();
  await t.waitFor({ state: 'detached', timeout: h.WAIT.toast }).catch(() => {});
});
