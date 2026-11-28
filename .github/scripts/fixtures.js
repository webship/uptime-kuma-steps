#!/usr/bin/env node
'use strict';

// The first run and the fixtures of a test site, through Uptime Kuma's own ways in: its first-run request for the
// database (2.x only: SQLite), then its socket API, the events its own pages send (setup, login, add, addTag,
// addMonitorTag, addStatusPage, saveStatusPage, addMaintenance, addMonitorMaintenance, addMaintenanceStatusPage,
// pauseMaintenance, setSettings, deleteMonitor). Both lines (1.23 and 2.x) take the same events. Run again, it adds
// what is missing and removes a monitor a run left; it is for the pack's own test sites.
//
//   node .github/scripts/fixtures.js http://127.0.0.1:8530
//
// The admin comes from the environment, never from a file: UPTIME_KUMA_ADMIN_PASSWORD (required) and
// UPTIME_KUMA_ADMIN_USER (default admin). Nothing secret is printed.
//
// What it makes (every HTTP check every 20 s, the shortest Uptime Kuma takes, and no retry):
//   Checkout push    a push monitor: the scenarios set its state through its push URL (a window of 60 s);
//   Kuma itself      an HTTP monitor on the app itself (http://localhost:3001 in its container): Up;
//   Nowhere          an HTTP monitor on a closed port (http://127.0.0.1:9): Down;
//   Payments API     an HTTP monitor on the app itself, which the maintenance below covers;
//   the tag "shop"   on Kuma itself and Checkout push;
//   Shop status      a status page (slug shop) with the group Services: Kuma itself and Nowhere;
//   Database upgrade a manual maintenance of Payments API, shown on Shop status, inactive.
// It also turns the update check off, so no "New Update" notice comes and goes under a test.

const crypto = require('crypto');
const { io } = require('socket.io-client');

const base = (process.argv[2] || '').replace(/\/+$/, '');
const username = process.env.UPTIME_KUMA_ADMIN_USER || 'admin';
const password = process.env.UPTIME_KUMA_ADMIN_PASSWORD;
if (!base || !password) {
  console.error('Usage: UPTIME_KUMA_ADMIN_PASSWORD=… node .github/scripts/fixtures.js <the site\'s address>');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (m) => console.log(m);

async function http(path, options = {}) {
  const res = await fetch(base + path, { redirect: 'manual', ...options });
  return { status: res.status, body: await res.text().catch(() => '') };
}

// 2.x asks for its database on its first page; 1.23 has no such page (404).
async function database() {
  const info = await http('/setup-database-info');
  let data = null;
  try { data = JSON.parse(info.body); } catch { /* the app's page: 1.x answers every address with it */ }
  if (info.status !== 200 || !data || typeof data !== 'object') return say('No database page: the 1.x line.');
  if (!data.needSetup) return say('The database is set up already.');
  const res = await http('/setup-database', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dbConfig: { type: 'sqlite' } }) });
  if (res.status >= 400) throw new Error(`/setup-database answered ${res.status}: ${res.body.slice(0, 120)}`);
  say('The database is SQLite; the server starts again.');
  // The app itself is up when its first page sends to its own pages (/setup, /dashboard), not to the database page.
  for (let i = 0; i < 90; i += 1) {
    await sleep(2000);
    const res = await fetch(`${base}/`, { redirect: 'manual' }).catch(() => null);
    const to = res ? (res.headers.get('location') || '') : '';
    if (res && res.status >= 300 && res.status < 400 && !/setup-database/.test(to)) return;
  }
  throw new Error('The app did not start after its database was chosen (180 s).');
}

function connect() {
  return new Promise((resolve, reject) => {
    const socket = io(base, { transports: ['websocket'], reconnection: true, timeout: 20000 });
    const state = { monitors: {}, maintenances: {}, statusPages: {} };
    socket.on('monitorList', (list) => { state.monitors = list || {}; });
    // 2.x sends the monitors it changes, not the whole list again.
    socket.on('updateMonitorIntoList', (list) => { state.monitors = { ...state.monitors, ...(list || {}) }; });
    socket.on('maintenanceList', (list) => { state.maintenances = list || {}; });
    socket.on('statusPageList', (list) => { state.statusPages = list || {}; });
    socket.on('info', (info) => { state.version = (info && info.version) || state.version; });
    socket.once('connect', () => resolve({ socket, state }));
    socket.once('connect_error', (e) => reject(new Error(`The socket did not connect: ${e.message}`)));
  });
}

function emit(socket, event, ...args) {
  return emitWithin(30000, socket, event, ...args);
}

function emitWithin(ms, socket, event, ...args) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event}: no answer in ${ms / 1000} s`)), ms);
    socket.emit(event, ...args, (res) => { clearTimeout(timer); resolve(res); });
  });
}

// A socket the app answers on: just after its first start the app can take a connection before it handles events,
// so a connection that does not answer needSetup in 10 s is closed and made again (six times at most).
async function connectAnswering() {
  for (let i = 1; ; i += 1) {
    const conn = await connect();
    try {
      const need = await emitWithin(10000, conn.socket, 'needSetup');
      return { ...conn, need };
    } catch (e) {
      conn.socket.close();
      if (i >= 6) throw e;
      say('The app does not answer yet; connecting again.');
      await sleep(3000);
    }
  }
}

async function until(test, what, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test()) return;
    await sleep(200);
  }
  throw new Error(`${what} did not come in ${ms / 1000} s`);
}

// A monitor as the add form of both lines makes it; 2.x adds columns of its own (conditions, the RabbitMQ nodes …),
// which take the form's defaults there.
const SINCE_2 = { conditions: [], rabbitmqNodes: [], rabbitmqUsername: '', rabbitmqPassword: '', gamedigToken: '', remote_browser: null, screenshot_delay: 0 };
const httpMonitor = (name, url) => ({
  type: 'http', name, url, method: 'GET', interval: 20, retryInterval: 20, resendInterval: 0, maxretries: 0, timeout: 16,
  notificationIDList: {}, ignoreTls: false, upsideDown: false, expiryNotification: false, maxredirects: 10,
  accepted_statuscodes: ['200-299'], dns_resolve_type: 'A', dns_resolve_server: '1.1.1.1', docker_container: '', docker_host: null,
  proxyId: null, mqttUsername: '', mqttPassword: '', mqttTopic: '', mqttSuccessMessage: '', authMethod: null,
  oauth_auth_method: 'client_secret_basic', httpBodyEncoding: 'json', kafkaProducerBrokers: [], kafkaProducerSaslOptions: { mechanism: 'None' },
  kafkaProducerSsl: false, kafkaProducerAllowAutoTopicCreation: false, gamedigGivenPortOnly: true, parent: null,
});

const pushMonitor = (name) => ({
  ...httpMonitor(name, 'https://'), type: 'push', interval: 60, retryInterval: 60,
  pushToken: crypto.randomBytes(24).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 32),
});

(async () => {
  await database();
  const { socket, state, need } = await connectAnswering();
  try {
    if (need === true) {
      const res = await emit(socket, 'setup', username, password);
      if (!res || !res.ok) throw new Error(`setup: ${res && res.msg}`);
      say(`The admin "${username}" is made.`);
    } else {
      say('The admin is there already.');
    }
    const login = await emit(socket, 'login', { username, password, token: '', remember: true });
    if (!login || !login.ok) throw new Error(`login: ${login && login.msg}`);
    await until(() => state.version, 'The server\'s version');
    say(`Uptime Kuma ${state.version}.`);
    await until(() => state.monitors && typeof state.monitors === 'object', 'The monitor list');
    await sleep(1000);

    const settings = await emit(socket, 'getSettings');
    if (settings && settings.ok && settings.data && settings.data.checkUpdate !== false) {
      const res = await emit(socket, 'setSettings', { ...settings.data, checkUpdate: false }, password);
      say(res && res.ok ? 'The update check is off.' : `setSettings: ${res && res.msg}`);
    }

    const byName = () => Object.fromEntries(Object.values(state.monitors).map((m) => [m.name, m]));
    const wanted = [
      pushMonitor('Checkout push'),
      httpMonitor('Kuma itself', 'http://localhost:3001'),
      httpMonitor('Nowhere', 'http://127.0.0.1:9'),
      httpMonitor('Payments API', 'http://localhost:3001'),
    ];
    for (const m of wanted) {
      if (byName()[m.name]) { say(`The monitor "${m.name}" is there already.`); continue; }
      const res = await emit(socket, 'add', /^[2-9]\./.test(state.version || '') ? { ...SINCE_2, ...m } : m);
      if (!res || !res.ok) throw new Error(`add ${m.name}: ${res && res.msg}`);
      say(`The monitor "${m.name}" is made (#${res.monitorID}).`);
    }
    await until(() => wanted.every((m) => byName()[m.name]), 'The new monitors in the list');
    // A test site starts the same each time: a monitor a run left (a scenario that stopped before it deleted its own)
    // goes.
    for (const m of Object.values(state.monitors)) {
      if (wanted.some((w) => w.name === m.name)) continue;
      const res = await emit(socket, 'deleteMonitor', m.id);
      if (!res || !res.ok) throw new Error(`deleteMonitor ${m.name}: ${res && res.msg}`);
      delete state.monitors[m.id];
      say(`Removed the monitor "${m.name}", left by a run.`);
    }
    const id = (name) => byName()[name].id;

    // The tag "shop", on two monitors.
    const tags = await emit(socket, 'getTags');
    let shop = ((tags && tags.tags) || []).find((t) => t.name === 'shop');
    if (!shop) {
      const res = await emit(socket, 'addTag', { name: 'shop', color: '#059669' });
      if (!res || !res.ok) throw new Error(`addTag: ${res && res.msg}`);
      shop = res.tag;
      say('The tag "shop" is made.');
    }
    for (const name of ['Kuma itself', 'Checkout push']) {
      const has = (byName()[name].tags || []).some((t) => t.tag_id === shop.id || t.name === 'shop');
      if (has) continue;
      const res = await emit(socket, 'addMonitorTag', shop.id, id(name), '');
      if (!res || !res.ok) throw new Error(`addMonitorTag ${name}: ${res && res.msg}`);
      say(`"${name}" has the tag "shop".`);
    }

    // The status page "Shop status", with the group Services.
    const known = await emit(socket, 'getStatusPage', 'shop');
    if (!known || !known.ok) {
      const res = await emit(socket, 'addStatusPage', 'Shop status', 'shop');
      if (!res || !res.ok) throw new Error(`addStatusPage: ${res && res.msg}`);
      say('The status page "Shop status" is made (slug shop).');
    }
    const page = await http('/api/status-page/shop');
    const current = JSON.parse(page.body || '{}');
    const groups = (current.publicGroupList || []);
    if (!groups.some((g) => g.name === 'Services')) {
      const config = { ...(current.config || {}), slug: 'shop', title: 'Shop status', description: 'The services of the shop.', footerText: null, showPoweredBy: true, theme: 'light', domainNameList: [] };
      const list = [{ name: 'Services', monitorList: [{ id: id('Kuma itself') }, { id: id('Nowhere') }] }];
      const res = await emit(socket, 'saveStatusPage', 'shop', config, config.icon || '/icon.svg', list);
      if (!res || !res.ok) throw new Error(`saveStatusPage: ${res && res.msg}`);
      say('"Shop status" lists Kuma itself and Nowhere in its group Services.');
    }

    // The maintenance "Database upgrade": manual, of Payments API, on Shop status, inactive. Its monitors and its
    // status pages are set each run (the app replaces the lists), so a site made before has them too.
    await sleep(500);
    let maintenance = Object.values(state.maintenances).find((m) => m.title === 'Database upgrade');
    if (!maintenance) {
      const res = await emit(socket, 'addMaintenance', {
        title: 'Database upgrade', description: 'The payments database moves to a new server.', strategy: 'manual', active: 1,
        cron: '30 3 * * *', durationMinutes: 60, intervalDay: 1, dateRange: [], timeRange: [{ hours: 2, minutes: 0 }, { hours: 3, minutes: 0 }],
        weekdays: [], daysOfMonth: [], timezoneOption: 'SAME_AS_SERVER',
      });
      if (!res || !res.ok) throw new Error(`addMaintenance: ${res && res.msg}`);
      say('The maintenance "Database upgrade" is made.');
      await until(() => Object.values(state.maintenances).some((m) => m.title === 'Database upgrade'), 'The new maintenance in the list');
      maintenance = Object.values(state.maintenances).find((m) => m.title === 'Database upgrade');
    }
    const a = await emit(socket, 'addMonitorMaintenance', maintenance.id, [{ id: id('Payments API') }]);
    if (!a || !a.ok) throw new Error(`addMonitorMaintenance: ${a && a.msg}`);
    // The status page's id, which the socket gives (the public API does not).
    const sp = await emit(socket, 'getStatusPage', 'shop');
    if (!sp || !sp.ok || !sp.config || !sp.config.id) throw new Error(`getStatusPage: ${sp && sp.msg}`);
    const pageId = sp.config.id;
    const b = await emit(socket, 'addMaintenanceStatusPage', maintenance.id, [{ id: pageId }]);
    if (!b || !b.ok) throw new Error(`addMaintenanceStatusPage: ${b && b.msg}`);
    say('"Database upgrade" covers Payments API, and shows on Shop status.');
    await sleep(500);
    maintenance = Object.values(state.maintenances).find((m) => m.title === 'Database upgrade') || maintenance;
    if (maintenance.active) {
      const res = await emit(socket, 'pauseMaintenance', maintenance.id);
      if (!res || !res.ok) throw new Error(`pauseMaintenance: ${res && res.msg}`);
      say('"Database upgrade" is inactive.');
    } else {
      say('"Database upgrade" is inactive already.');
    }
    say(`The site is ready at ${base}.`);
  } finally {
    socket.close();
  }
})().catch((e) => { console.error(`The fixtures stopped: ${e.message}`); process.exit(1); });
