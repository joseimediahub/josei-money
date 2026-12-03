// Storage: always saves on this device first (works offline), then syncs to
// Supabase when an account is set up and signed in, so iPhone, iPad and PC match.
import { createClient } from '@supabase/supabase-js';

const DATA_KEY = 'josei-money-v1';
const META_KEY = 'josei-money-meta';     // { updatedAt, syncedAt }
const CONF_KEY = 'josei-money-config';   // { url, anonKey } typed in Settings

const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export function getConfig() {
  const saved = read(CONF_KEY, null);
  if (saved && saved.url && saved.anonKey) return saved;
  const url = import.meta.env.VITE_SUPABASE_URL, anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}
export function setConfig(c) {
  if (!c) { try { localStorage.removeItem(CONF_KEY); } catch { /* ignore */ } return; }
  write(CONF_KEY, { url: c.url.trim().replace(/\/+$/, ''), anonKey: c.anonKey.trim() });
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export class Store {
  constructor({ onStatus = () => {} } = {}) {
    this.onStatus = onStatus;
    this.sb = null;
    this.user = null;
    this.timer = null;
    this.pushing = false;
    this.pending = null;
  }

  /** Data saved on this device (or null on first run). */
  loadLocal() { return read(DATA_KEY, null); }
  meta() { return read(META_KEY, { updatedAt: 0, syncedAt: 0 }); }

  /** Connect to Supabase if configured. Returns true when signed in. */
  async connect() {
    const conf = getConfig();
    if (!conf) { this.sb = null; this.user = null; return false; }
    try {
      this.sb = createClient(conf.url, conf.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      const { data } = await this.sb.auth.getSession();
      this.user = data.session ? data.session.user : null;
    } catch { this.sb = null; this.user = null; }
    return !!this.user;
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
  async signOut() { if (this.sb) await this.sb.auth.signOut(); this.user = null; }

  /** Save on this device now, and to the cloud shortly after. */
  save(state) {
    const ok = write(DATA_KEY, state);
    const m = this.meta(); m.updatedAt = Date.now(); write(META_KEY, m);
    if (!this.signedIn) { this.onStatus(ok ? 'Saved on this device' : 'Could not save', ok ? 'local' : 'error'); return; }
    this.pending = state;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.push(), 600);
    this.onStatus('Saving…', 'busy');
  }

  async push() {
    if (!this.signedIn || !this.pending || this.pushing) return;
    this.pushing = true;
    let state = this.pending; this.pending = null;
    try {
      let done = false;
      for (let tries = 0; tries < 5 && !done; tries++) {
        const { data: cur, error: e1 } = await this.sb.from('ledgers').select('data, updated_at').eq('user_id', this.user.id).maybeSingle();
        if (e1) throw e1;
        // Another phone or the tablet saved since this device last synced: combine, don't overwrite.
        if (cur && this.merge && Date.parse(cur.updated_at) > (this.meta().syncedAt || 0)) {
          state = this.merge(cur.data, state);
          write(DATA_KEY, state);
          if (this.onMerged) this.onMerged(state);
        }
        const at = new Date().toISOString();
        const res = cur
          // Only saves if nobody else saved in the meantime; otherwise go round again and combine.
          ? await this.sb.from('ledgers').update({ data: state, updated_at: at }).eq('user_id', this.user.id).eq('updated_at', cur.updated_at).select('user_id')
          : await this.sb.from('ledgers').insert({ user_id: this.user.id, data: state, updated_at: at }).select('user_id');
        if (res.error) { if (!cur && res.error.code === '23505') continue; throw res.error; }
        if (res.data && res.data.length) {
          done = true;
          const m = this.meta(); m.syncedAt = Date.parse(at); write(META_KEY, m);
        }
      }
      if (!done) { // fallback: plain save of the already-combined copy (never worse than before)
        const at = new Date().toISOString();
        const { error } = await this.sb.from('ledgers').upsert({ user_id: this.user.id, data: state, updated_at: at });
        if (error) throw error;
        const m = this.meta(); m.syncedAt = Date.parse(at); write(META_KEY, m);
      }
      this.onStatus('Synced', 'ok');
    } catch {
      this.pending = this.pending || state;
      this.onStatus(navigator.onLine ? 'Sync failed, will retry' : 'Offline, saved on this device', 'warn');
      setTimeout(() => this.push(), 15000);
    } finally {
      this.pushing = false;
      if (this.pending) this.push();
    }
  }

  get dirty() { return !!this.pending || this.pushing; }

  /**
   * Fetch the cloud copy. Returns { data, newer } where newer says the cloud copy
   * is newer than this device's last change (so it should replace local).
   */
  async pull() {
    if (!this.signedIn) return null;
    const { data, error } = await this.sb.from('ledgers').select('data, updated_at').eq('user_id', this.user.id).maybeSingle();
    if (error) throw error;
    if (!data) return { data: null, newer: false };
    const remoteAt = Date.parse(data.updated_at);
    const m = this.meta();
    const newer = remoteAt > (m.updatedAt || 0) || !m.updatedAt;
    const unsynced = m.syncedAt && m.updatedAt > m.syncedAt;
    const local = read(DATA_KEY, null);
    if (remoteAt > (m.syncedAt || 0) && unsynced && local && this.merge) {
      const merged = this.merge(data.data, local);
      write(DATA_KEY, merged); m.syncedAt = remoteAt; m.updatedAt = Date.now(); write(META_KEY, m);
      return { data: merged, newer: true, merged: true };
    }
    if (newer) { write(DATA_KEY, data.data); m.updatedAt = remoteAt; m.syncedAt = remoteAt; write(META_KEY, m); }
    return { data: data.data, newer };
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
