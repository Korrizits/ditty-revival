const latest = 'https://api.github.com/repos/Korrizits/ditty-revival/releases/latest';
const stable = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

function newer(current, version) {
  if (!stable.test(current) || !stable.test(version)) return false;
  const a = current.split('.').map(Number), b = version.split('.').map(Number);
  return (b[0]-a[0] || b[1]-a[1] || b[2]-a[2])>0;
}

// This runs only for the standalone web server. Never forward request
// headers, a browser URL, or any part of the user's library to GitHub.
export function webUpdates(current, request = fetch, now = Date.now) {
  let next = 0, available = null, pending;
  async function refresh() {
    try {
      const response = await request(latest,{redirect:'error',signal:AbortSignal.timeout(8000)});
      if (!response.ok) throw Error('Release check unavailable');
      const release = await response.json();
      const version = release.tag_name?.slice(1);
      const name = 'Ditty-Revival-'+version+'-Web.zip';
      available = release.tag_name?.startsWith('v') && newer(current,version) &&
        release.draft===false && release.prerelease===false &&
        release.assets?.some(item=>item.name===name && item.state==='uploaded' && item.size>0)
        ? version : null;
      next = now()+86400000;
    } catch {
      next = now()+3600000;
    }
    return available;
  }
  return () => {
    if (now()<next) return Promise.resolve(available);
    return pending ??= refresh().finally(()=>{ pending = undefined; });
  };
}
