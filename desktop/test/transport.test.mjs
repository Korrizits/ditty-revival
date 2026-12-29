import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isPage, isPublishedLink, routeToEngine } from '../app/transport.mjs';

async function local(t, handler) {
  const dir = process.platform === 'win32' ? null : await mkdtemp('/tmp/ditty-transport-');
  const socketPath = dir ? join(dir,'app') : '\\\\.\\pipe\\ditty-test-'+randomUUID();
  const server = createServer(handler);
  await new Promise((resolve,reject)=>server.once('error',reject).listen(socketPath,resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    if (dir) await rm(dir,{recursive:true,force:true});
  });
  return request => routeToEngine({socketPath,key:'local-only'},request);
}

test('the studio and setup have separate private origins', async () => {
  assert.ok(isPage('ditty://studio/about#originals'));
  assert.ok(isPage('ditty://setup/', 'setup'));
  for (const url of ['ditty://setup/','http://studio/', 'ditty://evil@studio/', 'ditty://studio:80/',
    'file:///etc/', 'ditty://studio.example/','https://127.0.0.1/']) {
    assert.equal(isPage(url),false);
    assert.equal((await routeToEngine(null,{url})).status,403);
  }
});

test('only the app’s known HTTPS credit links can leave its window', () => {
  assert.ok(isPublishedLink('https://github.com/Gardanana/Nishiren-AI-Diffsinger'));
  assert.ok(isPublishedLink('https://creativecommons.org/licenses/by-nc-sa/4.0/'));
  for (const url of ['file:///tmp/','javascript:alert(1)','http://github.com/', 'https://github.com:8080/',
    'https://github.com.example/', 'https://github.com@other.example/', 'https://x@github.com/', '']) {
    assert.equal(isPublishedLink(url),false);
  }
});

test('video ranges, response headers and seekable binary data survive the private socket', async t => {
  const route = await local(t,(req,res) => {
    assert.equal(req.headers.range,'bytes=10-12');
    assert.equal(req.headers.authorization,undefined);
    assert.equal(req.headers.cookie,undefined);
    assert.equal(req.headers['x-api-key'],'local-only');
    assert.equal(req.url,'/featured.mp4?name=it%27s+ok');
    res.writeHead(206,{'content-type':'video/mp4','content-range':'bytes 10-12/22'});
    res.end(Buffer.from([255,128,0]));
  });
  const result = await route(new Request('ditty://studio/featured.mp4?name=it%27s+ok#skip',{
    headers:{range:'bytes=10-12',authorization:'private',cookie:'secret','x-api-key':'foreign'},
  }));
  assert.equal(result.status,206);
  assert.equal(result.headers.get('content-range'),'bytes 10-12/22');
  assert.equal(result.headers.get('content-type'),'video/mp4');
  assert.ok(!result.headers.has('transfer-encoding'));
  assert.deepEqual([...new Uint8Array(await result.arrayBuffer())],[255,128,0]);
});

test('large binary POSTs, HEAD and DELETE reach the existing routes unchanged', async t => {
  const route = await local(t,async (req,res) => {
    const chunks = [];
    for await (const piece of req) chunks.push(piece);
    if (req.method==='HEAD') return res.end();
    if (req.method==='DELETE') { res.writeHead(204); return res.end(); }
    assert.equal(req.method,'POST');
    assert.equal(req.headers['content-type'],'video/webm');
    res.end(Buffer.concat(chunks));
  });
  const url = 'ditty://studio/media/loop.mp4';
  const data = Buffer.alloc(270001,241);
  const response = await route(new Request(url,{method:'POST',body:data,headers:{'Content-Type':'video/webm'}}));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), data);
  assert.equal((await route(new Request(url,{method:'DELETE'}))).status,204);
  assert.equal((await route(new Request(url,{method:'HEAD'}))).body,null);
});

test('stopping an audition releases the matching private request', async t => {
  const cancel = new AbortController();
  const closed = Promise.withResolvers();
  const route = await local(t,(req,res) => {
    req.socket.once('close',closed.resolve);
    cancel.abort();
  });
  await assert.rejects(route(new Request('ditty://studio/song/play.wav',{signal:cancel.signal})),{name:'AbortError'});
  await closed.promise;
});
