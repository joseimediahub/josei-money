// Storage: always saves on this device first (works offline), then syncs to
// Supabase when an account is set up and signed in, so iPhone, iPad and PC match.
import { createClient } from '@supabase/supabase-js';
import { SyncEngine } from './sync.js';

const CONF_KEY = 'josei-money-config';   // { url, anonKey } typed in Settings (only when the app was built without them)

const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

/** The online app's own project always wins, so an old address typed on one device can't leave it on another project. */
export const builtIn = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
export function getConfig() {
  if (builtIn) return { url: import.meta.env.VITE_SUPABASE_URL, anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY };
  const saved = read(CONF_KEY, null);
  return saved && saved.url && saved.anonKey ? saved : null;
}
export function setConfig(c) {
  if (!c) { try { localStorage.removeItem(CONF_KEY); } catch { /* ignore */ } return; }
  write(CONF_KEY, { url: c.url.trim().replace(/\/+$/, ''), anonKey: c.anonKey.trim() });
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Give up on a stuck connection, so it can never block the next try. */
function timedFetch(url, opts = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), String(url).includes('/functions/') ? 90000 : 20000);
  if (opts.signal) opts.signal.addEventListener('abort', () => c.abort());
  return fetch(url, { ...opts, signal: c.signal }).finally(() => clearTimeout(t));
}

/** Say in plain words why a sync didn't work. */
export function whyFailed(e, online = navigator.onLine) {
  const m = [e && e.message, e && e.code].filter(Boolean).join(' ') || String(e);
  if (!online) return 'You’re offline. It will sync when the internet is back.';
  if (/JWT|401|not authenticated|session/i.test(m)) return 'Your sign-in has ended. Sign in again in Settings.';
  if (/permission denied|row-level security|42501/i.test(m)) return 'The database refused access. Run supabase/schema.sql again.';
  if (/relation|does not exist|PGRST205|schema cache/i.test(m)) return 'The database tables are missing. Run supabase/schema.sql.';
  if (/storage space/i.test(m)) return m + '.';
  if (/fetch|network|load failed|abort|timed? ?out|\b5\d\d\b/i.test(m)) return 'Can’t reach the cloud. If this lasts, the Supabase project may be paused: open supabase.com and restore it.';
  return m;
}

export class Store {
  constructor({ onStatus = () => {}, onState = () => {}, onAuth = () => {} } = {}) {
    this.onStatus = onStatus; this.onAuth = onAuth;
    this.sb = null; this.user = null; this.error = '';
    this.timer = null; this.fails = 0;
    this.checked = false; // true once a sync has worked since the app was opened
    const table = () => this.sb.from('ledgers'), uid = () => this.user.id;
    const ok = r => { if (r.error) throw r.error; return r.data; };
    this.engine = new SyncEngine({
      storage: localStorage, onState,
      remote: {
        acct: () => getConfig().url + '|' + uid(),
        peek: async () => (ok(await table().select('updated_at').eq('user_id', uid()).maybeSingle()) || {}).updated_at,
        get: async () => ok(await table().select('data, updated_at').eq('user_id', uid()).maybeSingle()),
        insert: async data => {
          const r = await table().insert({ user_id: uid(), data, updated_at: new Date().toISOString() }).select('updated_at');
          return r.error && r.error.code === '23505' ? null : ok(r)[0].updated_at;
        },
        // Saves only if nobody else saved since we looked.
        update: async (data, was) => (ok(await table().update({ data, updated_at: new Date().toISOString() }).eq('user_id', uid()).eq('updated_at', was).select('updated_at'))[0] || {}).updated_at || null,
      },
    });
  }

  /** Data saved on this device (or null on first run). */
  loadLocal() { return this.engine.load(); }
  get lastSync() { return this.engine.meta().syncedAt || 0; }
  get dirty() { return this.engine.dirty; }

  /**
   * The person signed in on this device, from the saved sign-in. Known straight away and still known while the cloud
   * can't be reached, so an outage never looks like being signed out. Supabase removes it on a real sign-out.
   */
  savedUser() { const v = read(this.authKey, null); return (v && v.user) || null; }

  /** Set up the connection (no internet needed). */
  open() {
    const conf = getConfig();
    this.sb = null; this.user = null;
    if (!conf) return;
    try {
      this.authKey = 'sb-' + new URL(conf.url).hostname.split('.')[0] + '-auth-token';
      this.sb = createClient(conf.url, conf.anonKey, { auth: { storageKey: this.authKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }, global: { fetch: timedFetch } });
      this.user = this.savedUser();
      // Signed in or out later (another tab, an email link, back online, or the sign-in ran out).
      this.sb.auth.onAuthStateChange((_, session) => {
        const was = this.user && this.user.id; this.user = session ? session.user : this.savedUser();
        if (was !== (this.user && this.user.id)) setTimeout(() => this.onAuth(this.signedIn), 0);
      });
    } catch { this.sb = null; this.user = null; }
  }

  /** Make sure the sign-in is still good, renewing it if needed. Throws when the cloud can't be reached. */
  async checkSession() {
    const { data, error } = await this.sb.auth.getSession();
    this.user = data.session ? data.session.user : this.savedUser();
    if (!data.session && this.user) throw error || new Error('Failed to fetch');
    return !!this.user;
  }

  /** Connect to Supabase if configured. Returns true when signed in. */
  async connect() {
    if (!this.sb) this.open();
    if (this.sb) try { await this.checkSession(); } catch { /* sync() says why */ }
    return this.signedIn;
  }
  get configured() { return !!this.sb; }
  get signedIn() { return !!this.user; }
  get email() { return this.user ? this.user.email : ''; }

  /** Email a link that signs this person in so they can choose a new password. */
  async resetPassword(email) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) throw error;
  }
  /** Set or change the password of the signed-in account. */
  async setPassword(password) {
    const { error } = await this.sb.auth.updateUser({ password });
    if (error) throw error;
  }
  /** Sign in with email and password. */
  async signIn(email, password) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.user = data.user;
  }
  /**
   * Create an account. Returns true when signed in straight away, or false when
   * Supabase first sends a confirmation email (tap its link once, then sign in).
   */
  async signUp(email, password) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) throw error;
    if (data.session) { this.user = data.user; return true; }
    return false;
  }
  /** Signs out on this device only. Your other devices stay signed in. */
  async signOut() {
    if (this.sb) await this.sb.auth.signOut({ scope: 'local' });
    try { localStorage.removeItem(this.authKey); } catch { /* ignore */ }
    this.user = null; this.error = '';
  }

  /** Save on this device now, and to the cloud shortly after. */
  save(state) {
    const ok = this.engine.save(state);
    if (!ok) { this.onStatus('Could not save', 'error'); return; }
    if (!this.signedIn) { this.onStatus(this.configured ? 'Not signed in' : 'Saved on this device', 'local'); return; }
    this.onStatus('Saving…', 'busy');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), 500);
  }

  /** Send and fetch changes. Returns true when this device and the cloud match. */
  async sync() {
    if (!this.signedIn) return false;
    clearTimeout(this.timer);
    try {
      if (!await this.checkSession()) { this.onStatus('Not signed in', 'local'); return false; }
      await this.engine.sync();
      this.fails = 0; this.error = ''; this.checked = true;
      this.onStatus('Synced', 'ok');
      return true;
    } catch (e) {
      this.error = whyFailed(e);
      this.onStatus(navigator.onLine ? 'Not synced' : 'Offline', 'warn');
      // Try again after 5s, 10s, 20s… up to 5 minutes.
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.sync(), Math.min(300000, 5000 * 2 ** this.fails++));
      return false;
    }
  }

  /** SMS alerts sent in by the iPhone Shortcut, not yet added. */
  async inbox() {
    if (!this.signedIn) return [];
    const { data, error } = await this.sb.from('inbox').select('id, text, created_at').eq('processed', false).order('created_at');
    if (error) return [];
    return data || [];
  }
  async markInbox(ids) {
    if (!this.signedIn || !ids.length) return;
    await this.sb.from('inbox').update({ processed: true }).in('id', ids);
  }

  /** Make a new key for the iPhone Shortcut. Only its hash is stored. */
  async newShortcutKey() {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const key = 'jm_' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    // One key per phone: making a key keeps the other phones' keys working (newest 5 kept).
    const { error } = await this.sb.from('inbox_keys').insert({ key_hash: await sha256(key), user_id: this.user.id });
    if (error) throw error;
    const { data: old } = await this.sb.from('inbox_keys').select('key_hash').eq('user_id', this.user.id).order('created_at', { ascending: false });
    const extra = (old || []).slice(5).map(r => r.key_hash);
    if (extra.length) await this.sb.from('inbox_keys').delete().in('key_hash', extra);
    return key;
  }
  /** Stop every Shortcut key (e.g. a phone was lost). */
  async clearShortcutKeys() {
    const { error } = await this.sb.from('inbox_keys').delete().eq('user_id', this.user.id);
    if (error) throw error;
  }
  inboxUrl() { const c = getConfig(); return c ? c.url + '/functions/v1/inbox' : ''; }

  /** Ask Claude through the `ask` edge function (keeps the API key off the phone). */
  async ask(body) {
    if (!this.signedIn) throw new Error('signin');
    const { data, error } = await this.sb.functions.invoke('ask', { body });
    if (error) {
      // Pass on the function's own reason (e.g. "credit balance is too low") when it sent one.
      try { const j = await error.context.json(); if (j && j.error) { const e = new Error(j.error); e.context = error.context; throw e; } } catch (e) { if (e && e.context) throw e; }
      throw error;
    }
    return data;
  }
}
