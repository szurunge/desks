// Blob store: where sealed data lives in the cloud (platform.md 5).
//
//   list()                          -> [{ path, version, size }]   (one request)
//   get(path, version)              -> Uint8Array
//   put(path, bytes, expected|null) -> { version }    throws BlobConflict if expected is stale
//   remove(path, version)
//   info()                          -> { canWrite, sizeKb, private }
//   commitCount()                   -> number (history length, for "Compact cloud history")
//   compact()                       -> keep only the current files, drop the history
//
// PA.githubStore({ repo: 'owner/name', token, branch }) talks to the GitHub REST API on a
// private repo. version = the git blob sha, so a stale version is refused (conflict check).
// PA.memoryBlobStore() keeps everything in memory, for tests.
(function () {
  'use strict';
  const PA = (window.PA = window.PA || {});

  class BlobConflict extends Error { constructor() { super('The cloud copy changed meanwhile.'); this.name = 'BlobConflict'; } }
  class CloudError extends Error {
    constructor(message, kind) { super(message); this.name = 'CloudError'; this.kind = kind; } // kind: offline | auth | access | limit | server
  }
  PA.BlobConflict = BlobConflict;
  PA.CloudError = CloudError;

  const API = 'https://api.github.com';
  const MESSAGE = 'desk sync';

  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  PA.parseRepo = function (text) {
    const m = String(text || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '').match(/^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
    return m ? m[1] + '/' + m[2] : null;
  };

  PA.githubStore = function (opts) {
    const repo = PA.parseRepo(opts.repo);
    if (!repo) throw new CloudError('Repository should look like owner/name.', 'access');
    const token = opts.token;
    const branch = opts.branch || 'main';
    const fetchFn = opts.fetch || ((...a) => fetch(...a));
    const base = API + '/repos/' + repo;

    async function call(method, path, body, accept) {
      let res;
      try {
        res = await fetchFn(base + path, {
          method,
          cache: 'no-store',
          headers: Object.assign(
            { Accept: accept || 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' },
            body ? { 'Content-Type': 'application/json' } : {}),
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (e) {
        throw new CloudError('No connection to GitHub.', 'offline');
      }
      if (res.ok) return res;
      if (res.status === 401) throw new CloudError('GitHub did not accept the token. It may be wrong, expired or deleted.', 'auth');
      if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') throw new CloudError('GitHub request limit reached. Try again in an hour.', 'limit');
      const err = new CloudError('GitHub answered ' + res.status + '.', res.status >= 500 ? 'server' : 'access');
      err.status = res.status;
      err.body = await res.text().catch(() => '');
      throw err;
    }

    const store = {
      repo,
      async info() {
        const r = await (await call('GET', '')).json();
        // r.permissions is the account's access, not the token's: a read-only fine-grained
        // token on your own repository still shows push: true. So ask GitHub to create a
        // branch pointing at a commit that does not exist. A token that may write gets 422
        // (invalid), one that may not gets 403. Nothing is written either way.
        let canWrite = !!(r.permissions && r.permissions.push);
        if (canWrite) {
          try {
            await call('POST', '/git/refs', { ref: 'refs/heads/desk-write-check', sha: '0'.repeat(40) });
          } catch (e) {
            if (e.kind === 'offline') throw e;
            // 422 = the commit is invalid, so writing was allowed; 403/404 = the token may not
            // write. 409 = the repository is empty (GitHub refuses every git call on it), so
            // the probe says nothing: keep the account's answer. A read-only token still
            // fails on its first write, and it cannot join an empty repository anyway.
            if (e.status !== 409) canWrite = e.status === 422;
          }
        }
        return { canWrite, sizeKb: r.size || 0, private: !!r.private, defaultBranch: r.default_branch };
      },
      async list() {
        try {
          const r = await (await call('GET', '/git/trees/' + encodeURIComponent(branch) + '?recursive=1')).json();
          return (r.tree || []).filter((t) => t.type === 'blob').map((t) => ({ path: t.path, version: t.sha, size: t.size }));
        } catch (e) {
          // An empty repository (no commits yet) or no branch yet: nothing stored.
          if (e.status === 409 || e.status === 404) {
            await store.info(); // still throws if the repository itself cannot be reached
            return [];
          }
          throw e;
        }
      },
      async get(path, version) {
        const res = await call('GET', '/git/blobs/' + version, null, 'application/vnd.github.raw+json');
        return new Uint8Array(await res.arrayBuffer());
      },
      async put(path, bytes, expected) {
        const body = { message: MESSAGE, content: b64(bytes), branch };
        if (expected) body.sha = expected;
        try {
          const r = await (await call('PUT', '/contents/' + path, body)).json();
          return { version: r.content.sha };
        } catch (e) {
          if (e.status === 409 || e.status === 422) throw new BlobConflict();
          throw e;
        }
      },
      async remove(path, version) {
        try {
          await call('DELETE', '/contents/' + path, { message: MESSAGE, sha: version, branch });
        } catch (e) {
          if (e.status === 404) return;
          if (e.status === 409 || e.status === 422) throw new BlobConflict();
          throw e;
        }
      },
      async commitCount() {
        const res = await call('GET', '/commits?per_page=1&sha=' + encodeURIComponent(branch));
        const link = res.headers.get('link') || '';
        const m = link.match(/[?&]page=(\d+)>; rel="last"/);
        return m ? Number(m[1]) : (await res.json()).length;
      },
      // One new commit with the current tree and no parent; the branch is moved to it.
      async compact() {
        const ref = await (await call('GET', '/git/ref/heads/' + encodeURIComponent(branch))).json();
        const head = await (await call('GET', '/git/commits/' + ref.object.sha)).json();
        const fresh = await (await call('POST', '/git/commits', { message: 'desk sync: history compacted', tree: head.tree.sha, parents: [] })).json();
        await call('PATCH', '/git/refs/heads/' + encodeURIComponent(branch), { sha: fresh.sha, force: true });
        return { commit: fresh.sha };
      },
    };
    return store;
  };

  PA.memoryBlobStore = function () {
    const files = new Map(); // path -> { version, bytes }
    let n = 0, commits = 0;
    const store = {
      repo: 'memory/test',
      calls: 0,
      offline: false,
      readOnly: false,
      files,
      check() { store.calls += 1; if (store.offline) throw new CloudError('No connection to GitHub.', 'offline'); },
      async info() { store.check(); return { canWrite: !store.readOnly, sizeKb: 1, private: true }; },
      async list() { store.check(); return Array.from(files, ([path, f]) => ({ path, version: f.version, size: f.bytes.length })); },
      async get(path, version) {
        store.check();
        const f = files.get(path);
        if (!f || f.version !== version) throw new CloudError('GitHub answered 404.', 'access');
        return f.bytes.slice();
      },
      async put(path, bytes, expected) {
        store.check();
        if (store.readOnly) throw new CloudError('GitHub answered 403.', 'access');
        const cur = files.get(path);
        if ((cur ? cur.version : null) !== (expected || null)) throw new BlobConflict();
        n += 1; commits += 1;
        const version = 'v' + n;
        files.set(path, { version, bytes: new Uint8Array(bytes) });
        return { version };
      },
      async remove(path, version) {
        store.check();
        const cur = files.get(path);
        if (!cur) return;
        if (cur.version !== version) throw new BlobConflict();
        files.delete(path);
        commits += 1;
      },
      async commitCount() { store.check(); return commits; },
      async compact() { store.check(); commits = 1; return { commit: 'c' }; },
    };
    return store;
  };
})();
