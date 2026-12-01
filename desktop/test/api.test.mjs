import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Api, reads } from '../ui/api.js';
import { desktopCors, desktopExecutable } from '../../core/node/desktop-window.js';

test('all QML read actions stay quiet; mutations announce exactly one revision', async () => {
  const server = createServer((req,res) => {
    assert.equal(req.headers.authorization,'Bearer test-token');
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({ ok:true }));
  });
  await new Promise(done => server.listen(0,'127.0.0.1',done));
  try {
    const api = new Api({ base:`http://127.0.0.1:${server.address().port}`, token:'test-token' });
    let changed = 0; api.addEventListener('changed',() => changed++);
    for (const action of reads) await api.action(action);
    assert.equal(api.revision,0); assert.equal(changed,0);
    await api.action('add_note',{ title:'Test' });
    assert.equal(api.revision,1); assert.equal(changed,1);
    await api.get('/api/now'); assert.equal(changed,1);
    await api.put('/api/settings',{ theme:'dark' }); await api.del('/api/notes/test');
    assert.equal(changed,3);
  } finally { server.closeAllConnections(); await new Promise(done => server.close(done)); }
});
test('HTTP errors reach callbacks and events without changing revision', async () => {
  const server = createServer((req,res) => { res.writeHead(409, { 'Content-Type':'application/json' }); res.end('{"error":"Conflict"}'); });
  await new Promise(done => server.listen(0,'127.0.0.1',done));
  try {
    const api = new Api({ base:`http://127.0.0.1:${server.address().port}` });
    const errors = []; api.addEventListener('error', e => errors.push(e.detail));
    await assert.rejects(api.post('/api/example',{}),/Conflict/);
    await api.post('/api/example',{},(data,message) => { assert.equal(data,null); assert.equal(message,'Conflict'); });
    assert.deepEqual(errors,['Conflict','Conflict']); assert.equal(api.revision,0);
  } finally { server.closeAllConnections(); await new Promise(done => server.close(done)); }
});
test('CORS permits only installed Tauri origins, including preflight', () => {
  for (const origin of ['tauri://localhost','http://tauri.localhost','https://tauri.localhost']) {
    const headers = {}; let status, ended = false;
    assert.equal(desktopCors({ method:'OPTIONS', headers:{ origin } }, { setHeader:(k,v) => headers[k]=v, writeHead:s => status=s, end:() => ended=true }),true);
    assert.equal(headers['Access-Control-Allow-Origin'],origin); assert.equal(status,204); assert.ok(ended);
  }
  assert.equal(desktopCors({ method:'OPTIONS', headers:{ origin:'https://example.com' } }, { setHeader:() => assert.fail() }),false);
  assert.equal(desktopExecutable('missing-install-directory'),null);
});
