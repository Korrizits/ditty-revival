import { request as httpRequest } from 'node:http';
import { Readable } from 'node:stream';

const publicSites = new Set([
  'github.com', 'www.youtube.com', 'web.archive.org', 'utaudb.cc',
  'creativecommons.org', 'jaevocalproject.weebly.com', 'vlbonnieutauvoice.carrd.co',
]);

export function isPage(url, host = 'studio') {
  const target = URL.parse(url);
  return target?.protocol === 'ditty:' && target.host === host && !target.username && !target.password;
}

export function isPublishedLink(url) {
  const target = URL.parse(url);
  return target?.protocol === 'https:' && publicSites.has(target.host) && !target.username && !target.password;
}

// Use a private socket, not an open TCP port. Keep the origin stable across
// launches for IndexedDB. Never forward credentials or arbitrary headers.
export function routeToEngine(connection, request) {
  return new Promise((resolve, reject) => {
    if (!isPage(request.url)) return resolve(new Response(null, {status:403}));
    const url = new URL(request.url);
    const headers = { 'x-api-key':connection.key };
    for (const key of ['range','content-type']) {
      if (request.headers.has(key)) headers[key] = request.headers.get(key);
    }
    const outgoing = httpRequest({
      socketPath:connection.socketPath, path:url.pathname+url.search,
      headers, method:request.method, signal:request.signal, agent:false,
    }, incoming => {
      const status = incoming.statusCode;
      const bodyless = request.method === 'HEAD' || [204,205,304].includes(status);
      const headers = new Headers(incoming.headers);
      for (const key of ['transfer-encoding','connection','keep-alive']) headers.delete(key);
      if (bodyless) incoming.resume();
      resolve(new Response(bodyless ? null : Readable.toWeb(incoming), {status, headers}));
    });
    outgoing.once('error', reject);
    if (!request.body) return outgoing.end();
    const source = Readable.fromWeb(request.body);
    source.once('error', error => outgoing.destroy(error));
    outgoing.once('close', () => source.destroy());
    source.pipe(outgoing);
  });
}
