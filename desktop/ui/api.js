// Api.qml's transport contract, with promises and the original optional callbacks.
export const reads = Object.freeze(['whats_now', 'world_clock', 'get_schedule', 'list_courses', 'get_notes', 'search_notes', 'list_alarms', 'list_timers', 'note_versions', 'get_attendance', 'list_drive']);
export class Api extends EventTarget {
  constructor({ base = 'http://127.0.0.1:8931', token = '' } = {}) { super(); this.base = base; this.token = token; this.revision = 0; this.reads = reads; }
  async request(method, path, body, cb, readOnly = false) {
    let status = 0;
    try {
      const response = await fetch(this.base + path, { method, headers: { Authorization: `Bearer ${this.token}`, ...(body == null ? {} : { 'Content-Type': 'application/json' }) }, body: body == null ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000) });
      status = response.status;
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || `HTTP ${status}`);
      if (method !== 'GET' && !readOnly) { this.revision++; this.dispatchEvent(new Event('changed')); }
      cb?.(data);
      return data;
    } catch (error) {
      const message = status ? error.message : 'Hourglass service is not running';
      if (method !== 'GET' || status) this.dispatchEvent(new CustomEvent('error', { detail: message }));
      if (cb) { if (cb.length > 1) cb(null, message); return null; }
      throw new Error(message);
    }
  }
  get(path, cb) { return this.request('GET', path, null, cb); }
  post(path, body, cb) { return this.request('POST', path, body || {}, cb); }
  put(path, body, cb) { return this.request('PUT', path, body, cb); }
  del(path, cb) { return this.request('DELETE', path, null, cb); }
  action(name, args, cb) { return this.request('POST', `/api/actions/${name}`, args || {}, cb, reads.includes(name)); }
}
