'use strict';

// Signing in and out of the monitoring dashboard. Uptime Kuma has one account, its admin, made at its first run; a
// scenario names it by its handle in worldParameters.users (its password from the environment).

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./uptime-kuma-helpers');

// The token each account got on its first sign-in of the run, by the address of the app: Uptime Kuma keeps it in the
// page's local storage ("Remember me"), and a later scenario signs in with it at once.
const TOKENS = new Map();

/**
 * Sign in through the login form, the way a person does, then wait for the dashboard and its connection.
 *
 * Example #1: When I sign in to the monitoring dashboard as "admin"
 * Example #2: When we sign in to the monitoring dashboard as "admin"
 * Example #3: Given I sign in to the monitoring dashboard as "admin"
 * Example #4: And I sign in to the monitoring dashboard as "admin"
 * Example #5: When I sign in to the monitoring dashboard as "admin"
 */
When(/^(?:I |we )?sign in to the monitoring dashboard as "([^"]*)"$/, async function (handle) {
  await this.page.goto(h.url(this, '/dashboard'));
  await h.signInWithForm(this, handle);
  const token = await this.page.evaluate(() => localStorage.getItem('token')).catch(() => null);
  if (token) TOKENS.set(`${h.url(this, '')}|${handle}`, token);
});

/**
 * Be signed in, the fast way: with the token the account got on its first sign-in of the run (the app keeps it in the
 * page's local storage), else through the login form. The scenarios about signing in use the form step.
 *
 * Example #1: Given I am signed in to the monitoring dashboard as "admin"
 * Example #2: Given we are signed in to the monitoring dashboard as "admin"
 * Example #3: And I am signed in to the monitoring dashboard as "admin"
 * Example #4: Given I am signed in to the monitoring dashboard as "admin"
 * Example #5: And we are signed in to the monitoring dashboard as "admin"
 */
Given(/^(?:I am |we are )signed in to the monitoring dashboard as "([^"]*)"$/, async function (handle) {
  const page = this.page;
  const key = `${h.url(this, '')}|${handle}`;
  await page.goto(h.url(this, '/dashboard'));
  const token = TOKENS.get(key);
  if (token) {
    await page.evaluate((t) => localStorage.setItem('token', t), token);
    await page.reload();
    const signedIn = await h.until(() => h.dashboardLink(page).isVisible(), Boolean, h.WAIT.page);
    if (signedIn) { await h.connected(page); return; }
    TOKENS.delete(key);
  }
  await h.signInWithForm(this, handle);
  const fresh = await page.evaluate(() => localStorage.getItem('token')).catch(() => null);
  if (fresh) TOKENS.set(key, fresh);
});

/**
 * Sign out through the menu of the account (its letter, top right), and wait for the login form.
 *
 * Example #1: When I sign out of the monitoring dashboard
 * Example #2: When we sign out of the monitoring dashboard
 * Example #3: And I sign out of the monitoring dashboard
 * Example #4: Then I sign out of the monitoring dashboard
 * Example #5: When I sign out of the monitoring dashboard
 */
When(/^(?:I |we )?sign out of the monitoring dashboard$/, async function () {
  const page = this.page;
  await h.connected(page);
  // The account's menu opens from its letter; its last item is "Log out" on 2.x, "Logout" on 1.x.
  await page.locator('.profile-pic').first().click();
  await page.getByRole('button', { name: /^\s*(Log out|Logout)\s*$/ }).click();
  await h.loginForm(page).waitFor({ timeout: h.WAIT.page });
});

/**
 * The page shows the login form (signed out), or the dashboard (signed in).
 *
 * Example #1: Then I should be signed out of the monitoring dashboard
 * Example #2: Then I should be signed in to the monitoring dashboard
 * Example #3: And we should be signed out of the monitoring dashboard
 * Example #4: Then we should be signed in to the monitoring dashboard
 * Example #5: And I should be signed in to the monitoring dashboard
 */
Then(/^(?:I|we) should be signed (in to|out of) the monitoring dashboard$/, async function (where) {
  const page = this.page;
  const form = h.loginForm(page);
  const wanted = where === 'in to' ? 'in' : 'out';
  const state = await h.until(async () => {
    if (await h.dashboardLink(page).isVisible()) return 'in';
    if (await form.isVisible()) return 'out';
    return '';
  }, (v) => v === wanted, h.WAIT.page);
  if (state !== wanted) {
    throw h.failure(page, `Expected to be signed ${wanted === 'in' ? 'in to' : 'out of'} the monitoring dashboard, but the page shows ${state === 'in' ? 'the dashboard' : state === 'out' ? 'the login form' : 'neither the dashboard nor the login form'}.`);
  }
});

/**
 * The login form says why it refused a sign-in, in its alert.
 *
 * Example #1: Then the login form should say "Incorrect username or password."
 * Example #2: And the login form should say "Incorrect username or password."
 * Example #3: Then the login form should say "Incorrect username or password."
 * Example #4: And the login form should say "Incorrect username or password."
 * Example #5: Then the login form should say "Incorrect username or password."
 */
Then(/^the login form should say "([^"]*)"$/, async function (text) {
  const page = this.page;
  const alert = h.loginForm(page).getByRole('alert');
  const said = await h.until(() => alert.innerText(), (t) => typeof t === 'string' && t.includes(text), h.WAIT.page);
  if (!said || !said.includes(text)) {
    throw h.failure(page, `Expected the login form to say "${text}", but it says ${said ? `"${said.trim()}"` : 'nothing'}.`, {
      hint: 'the login form shows why it refused a sign-in in an alert under its fields.',
    });
  }
});
