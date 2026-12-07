// Test harness for Node's built-in runner (`npm test`). No extra dependencies:
// project files are transpiled with the app's own babel-preset-expo, and native
// modules are replaced with small in-memory fakes. Tests never touch a device
// or real user data.
const path = require('path');
const Module = require('module');
const babel = require('@babel/core');

const ROOT = path.resolve(__dirname, '..');

// ── In-memory AsyncStorage ──────────────────────────────────────────────────────
const store = new Map();
const AsyncStorage = {
  getItem: async (k) => (store.has(k) ? store.get(k) : null),
  setItem: async (k, v) => { store.set(k, String(v)); },
  removeItem: async (k) => { store.delete(k); },
  multiGet: async (keys) => keys.map((k) => [k, store.has(k) ? store.get(k) : null]),
  multiSet: async (pairs) => { pairs.forEach(([k, v]) => store.set(k, String(v))); },
  multiRemove: async (keys) => { keys.forEach((k) => store.delete(k)); },
  clear: async () => { throw new Error('AsyncStorage.clear() must never be called'); },
};

const MOCKS = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage },
  'react-native': { Alert: { alert() {} }, Linking: { openURL() {} } },
  'expo-file-system/legacy': {},
  'expo-sharing': {},
};

const origLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (Object.prototype.hasOwnProperty.call(MOCKS, request)) return MOCKS[request];
  return origLoad.call(this, request, parent, isMain);
};

const transform = (filename) => babel.transformFileSync(filename, {
  babelrc: false,
  configFile: false,
  presets: ['babel-preset-expo'],
  caller: { name: 'node-test', supportsStaticESM: false, platform: 'android' },
}).code;

const origJs = Module._extensions['.js'];
Module._extensions['.js'] = function compile(m, filename) {
  const inProject = filename.startsWith(ROOT + path.sep)
    && !filename.includes(`${path.sep}node_modules${path.sep}`)
    && !filename.includes(`${path.sep}tests${path.sep}`);
  if (inProject) return m._compile(transform(filename), filename);
  return origJs(m, filename);
};

// Load a fresh copy of an app module (module-level state reset between tests).
function loadFresh(relPath) {
  const full = path.join(ROOT, relPath);
  Object.keys(require.cache).forEach((k) => {
    if (k.startsWith(ROOT + path.sep) && !k.includes('node_modules') && !k.includes(`${path.sep}tests${path.sep}`)) delete require.cache[k];
  });
  return require(full);
}

function resetStore(entries = {}) {
  store.clear();
  Object.entries(entries).forEach(([k, v]) => store.set(k, v));
}

// Realistic wallet written by a pre-currency (≤ v3.0.2) installation.
const LEGACY_WALLET = Object.freeze({
  onboardingDone: 'true',
  transactions: JSON.stringify([
    { id: '1', type: 'expense', amount: -500, category: 'Food', note: 'Lunch', date: '2026-12-01T10:00:00.000Z' },
    { id: '2', type: 'income', amount: 30000.5, category: 'Salary', note: '', date: '2026-12-01T09:00:00.000Z' },
    { id: 'bill_b1_2026-12', type: 'expense', amount: -499, category: 'Bills', note: 'Netflix', date: '2026-12-02T09:00:00.000Z' },
  ]),
  monthlyBudget: '30000',
  savingsGoals: JSON.stringify([{ id: 'g', name: 'Trip', target: 100000, savedAmount: 2500 }]),
  categoryBudgets: JSON.stringify({ Food: 5000, Travel: 2000 }),
  bills_v2: JSON.stringify([{ id: 'b1', name: 'Netflix', amount: 499, paidMonths: { '2026-12': { txId: 'bill_b1_2026-12' } } }]),
  savings_v1: JSON.stringify([{ id: 's', amount: 1000, type: 'deposit' }]),
  hideBalanceFeature: 'false',
  dailySpendLimit: '1500',
  appTheme: 'dark',
  pinEnabled: 'true',
  cards_meta_v2: JSON.stringify([{ id: 'c1', holderName: 'RAHUL SHARMA', expiry: '12/29', type: 'VISA', last4: '4242' }]),
});

module.exports = { ROOT, store, AsyncStorage, loadFresh, resetStore, LEGACY_WALLET };
