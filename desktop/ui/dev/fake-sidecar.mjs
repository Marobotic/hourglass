// Explicit development server. Never imported into the shipped bundle.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const token = 'hourglass-fixture-only';
const base = 'http://127.0.0.1:8931';
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.png':'image/png', '.woff2':'font/woff2' };
let seq = 0;
const waiters = new Set();
createServer(async (req, res) => {
  const url = new URL(req.url, base);
  const json = (data, status = 200) => { res.writeHead(status, { 'Content-Type':'application/json', 'Cache-Control':'no-store', 'Access-Control-Allow-Origin':req.headers.origin || '*' }); res.end(JSON.stringify(data)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin':req.headers.origin || '*', 'Access-Control-Allow-Headers':'Authorization, Content-Type', 'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS' }); return res.end(); }
  if (url.pathname === '/dev/connection') return json({ base, token });
  if (url.pathname === '/health') return json({ ok:true });
  if (url.pathname.startsWith('/api/')) {
    if (req.headers.authorization !== `Bearer ${token}`) return json({ error:'unauthorized' }, 401);
    const start = Date.now() - 37 * 60000, end = Date.now() + 23 * 60000;
    const active = { title:'Algorithms', course_name:'Algorithms', start_time:'09:00', end_time:'10:00', start_ms:start, end_ms:end, location:'Room 4.12', teacher:'Dr. Okafor', state:'live' };
    if (url.pathname === '/api/now') return json({ now:{ tz:'America/New_York' }, active, focus:active });
    if (url.pathname === '/api/app') return json({ settings:{ time_format:'24h' }, sync:{ state:'synced' }, account:{ email:'maro@example.com' } });
    if (url.pathname === '/api/courses/summary') return json([{ id:'algorithms', name:'Algorithms', color:'#B14242' }]);
    if (url.pathname === '/api/actions/search_notes') return json([{ id:'fixture', title:'Graph traversal' }]);
    if (url.pathname === '/api/window/show') { seq++; [...waiters].forEach(w => w()); return json({ started:false }); }
    if (url.pathname === '/api/window') {
      if (url.searchParams.has('since') && Number(url.searchParams.get('since')) === seq) await new Promise(done => {
        const wake = () => { clearTimeout(timer); waiters.delete(wake); done(); };
        const timer = setTimeout(wake,25000); waiters.add(wake); req.on('close',wake);
      });
      return json({ show_seq:seq, open:true });
    }
    return json({ ok:true });
  }
  try {
    const path = resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!path.startsWith(resolve(dist) + '/'.replace('/', process.platform === 'win32' ? '\\' : '/'))) return json({ error:'forbidden' },403);
    const data = await readFile(path); res.writeHead(200, { 'Content-Type':mime[extname(path)] || 'application/octet-stream' }); res.end(data);
  } catch { json({ error:'not found' },404); }
}).listen(8931,'127.0.0.1', () => console.log('Fixture preview: http://127.0.0.1:8931'));
