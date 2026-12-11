// Settings card "Sync between devices" and its forms (platform.md 6). Uses PA.sync.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h;
  const S = () => PA.sync;
  const ui = (PA.ui.sync = PA.ui.sync || {});

  const errText = (e) => (e && e.name === 'WrongKeyError' ? 'Wrong passphrase.' : e && e.message ? e.message : String(e));
  const tokenField = (label, hint) => ({ key: 'token', label, type: 'password', full: true, autocomplete: 'off', hint });
  const repoField = { key: 'repo', label: 'Private repository', placeholder: 'owner/desk-' + (PA.desk ? PA.desk.id : 'life') + '-data', full: true, autocomplete: 'off',
    hint: 'A private GitHub repository only for this desk’s sealed data.' };
  const passField = (label, hint) => ({ key: 'passphrase', label: label || 'Passphrase', type: 'password', full: true, autocomplete: 'off', hint });

  async function refreshLists() {
    ui.changes = await S().changes();
    ui.conflicts = await S().conflicts();
    ui.loaded = true;
    PA.render();
  }

  function form(title, note, fields, submitLabel, action) {
    PA.openForm({
      title, note, fields, submitLabel, allowReadOnly: true,
      validateBusy: 'Working… this can take a few seconds.',
      validate: async (vals) => {
        try { await action(vals); return null; } catch (e) { return errText(e); }
      },
      onSubmit: () => { ui.loaded = false; PA.render(); },
    });
  }

  const createVault = () => form('Create a new vault',
    'For the first device only. This device’s data is sealed with the passphrase and sent to the repository. Nobody can open it without the passphrase, and nobody can recover a lost passphrase.',
    [repoField, tokenField('Access token (read and write)', 'A fine-grained token for this one repository with “Contents: Read and write”. It is kept on this device only.'),
      passField('Passphrase', 'At least 4 random words or 14 characters. Write it on paper and keep it at home.'),
      passField('Passphrase again')].map((f, i) => (i === 3 ? Object.assign({}, f, { key: 'again' }) : f)),
    'Create vault',
    async (v) => {
      if (v.passphrase !== v.again) throw new Error('The two passphrases are not the same.');
      await S().create(v);
      PA.toast('Vault created. This device is now in sync.');
    });

  const joinVault = () => form('Join an existing vault',
    'For every other device. A token with “Read and write” makes this an owner device; a “Read-only” token makes it a view-only device. Data already on this device is merged in.',
    [repoField, tokenField('Access token'), passField()],
    'Join',
    async (v) => { await S().join(v); PA.toast(S().role === 'viewer' ? 'Joined as a view-only device.' : 'Joined. This device is now in sync.'); });

  const joinInvite = () => form('Join with an invite code',
    'Paste the code you were given, and type the passphrase (it is never part of the code).',
    [{ key: 'code', label: 'Invite code', type: 'textarea', rows: 3, full: true }, passField()],
    'Join',
    async (v) => {
      const { repo, token } = S().readInvite(v.code);
      await S().join({ repo, token, passphrase: v.passphrase });
      PA.toast(S().role === 'viewer' ? 'Joined as a view-only device.' : 'Joined. This device is now in sync.');
    });

  const unlock = () => form('Unlock sync', 'The passphrase was changed on another device. Type the new one.',
    [passField()], 'Unlock', async (v) => { await S().unlock(v.passphrase); PA.toast('Sync unlocked.'); });

  const changePassphrase = () => form('Change the passphrase',
    'Every other device asks for the new passphrase once. Attached files are not uploaded again.',
    [passField('Current passphrase'), Object.assign(passField('New passphrase', 'At least 4 random words or 14 characters.'), { key: 'next' }),
      Object.assign(passField('New passphrase again'), { key: 'again' })],
    'Change passphrase',
    async (v) => {
      if (v.next !== v.again) throw new Error('The two new passphrases are not the same.');
      await S().changePassphrase(v.passphrase, v.next);
      PA.toast('Passphrase changed.');
    });

  function inviteCode() {
    form('Make an invite code',
      'Paste a token for the other device. For family who should only look, make a fine-grained token with “Contents: Read-only” on this repository. Share the code privately; send the passphrase separately (say it, do not text it).',
      [tokenField('Token for the other device')],
      'Make code',
      async (v) => {
        const code = S().inviteCode(null, v.token);
        setTimeout(() => showCode(code), 0);
      });
  }
  function showCode(code) {
    const box = h('textarea', { rows: 4, readonly: true, value: code, class: 'code-box' });
    const dlg = h('dialog', { class: 'modal' },
      h('form', { method: 'dialog' },
        h('h2', { text: 'Invite code' }),
        h('p', { class: 'small muted', text: 'Anyone with this code can read the sealed data, but needs the passphrase to open it. Close this when done.' }),
        box,
        h('div', { class: 'form-foot' },
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { await navigator.clipboard.writeText(code); PA.toast('Copied.'); } catch (e) { box.select(); }
          } }, 'Copy'),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn primary', type: 'submit' }, 'Close'))));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  async function syncNow() {
    await S().run();
    ui.loaded = false;
    PA.render();
  }

  async function downloadAll() {
    try {
      const n = await S().downloadAll((done, all) => { ui.progress = done + ' of ' + all; PA.render(); });
      ui.progress = null;
      PA.toast(n ? 'All ' + n + ' files are on this device.' : 'No attached files.');
    } catch (e) {
      ui.progress = null;
      PA.toast('Download stopped: ' + errText(e));
    }
    PA.render();
  }

  async function cloudSpace() {
    try { ui.cloud = await S().cloudInfo(); } catch (e) { ui.cloud = { error: errText(e) }; }
    PA.render();
  }

  async function compact() {
    if (!window.confirm('Keep only the current data in the repository and drop its old versions? This frees space. Your data on the devices is not changed.')) return;
    try { await S().compact(); PA.toast('Cloud history compacted.'); ui.cloud = null; } catch (e) { PA.toast('Could not compact: ' + errText(e)); }
    PA.render();
  }

  function disconnect() {
    PA.openForm({
      title: 'Turn off sync on this device', allowReadOnly: true,
      note: 'The token and key are removed from this device. The data on this device and in the repository stay as they are. You can join again later.',
      fields: [], submitLabel: 'Turn off',
      onSubmit: async () => { await S().disconnect(); PA.toast('Sync is off on this device.'); },
    });
  }

  const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const show = (v) => (v === undefined ? '(removed)' : typeof v === 'object' ? JSON.stringify(v).slice(0, 80) : String(v));

  PA.syncCard = function () {
    if (!PA.sync) return null;
    if (PA.store && PA.store.demo) {
      return PA.card('Sync between devices', PA.note('Sync is off in the demo, so demo data can never reach a real vault.'));
    }
    const s = S();
    const notCovered = PA.note('What the sealing does not cover: on each device the data is stored unsealed, so it works offline. The phone’s own lock screen protects it; keep the phone locked. The token is stored on the device; a stolen token alone gives only sealed data.');

    if (s.state === 'off') {
      return PA.card('Sync between devices',
        h('p', { text: 'Keep this desk the same on the laptop and phones. The data is sealed on the device with your passphrase before it goes to your private GitHub repository, so GitHub cannot read it.' }),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', type: 'button', onclick: createVault }, 'Create new vault'),
          h('button', { class: 'btn', type: 'button', onclick: joinVault }, 'Join existing vault'),
          h('button', { class: 'btn', type: 'button', onclick: joinInvite }, 'Join with invite code')),
        PA.note('Steps for the repository and token are in docs/setup-sync.md.'),
        notCovered);
    }

    // Reload the lists after every sync, including the automatic ones.
    if ((!ui.loaded || ui.listsAt !== s.lastSync) && !ui.loading) {
      ui.loading = true;
      ui.listsAt = s.lastSync;
      refreshLists().finally(() => { ui.loading = false; });
    }
    const owner = s.role === 'owner';
    const facts = [
      'Repository: ' + s.repo(),
      'This device: ' + (owner ? 'owner (can change data)' : 'view only'),
    ];
    if (ui.cloud) facts.push(ui.cloud.error ? 'Cloud space: ' + ui.cloud.error
      : 'Cloud space used: ' + PA.files.sizeText(ui.cloud.sizeKb * 1024) + (ui.cloud.commits != null ? ' · ' + ui.cloud.commits + ' saved versions' : '') +
        (ui.cloud.sizeKb > 500 * 1024 ? ' · Large: use “Compact cloud history”.' : ''));

    const conflicts = ui.conflicts || [];
    const changes = ui.changes || [];
    return PA.card('Sync between devices',
      h('p', { class: 'sync-line' }, h('strong', { text: s.statusText() || '' })),
      h('ul', { class: 'facts' }, facts.map((f) => h('li', { class: 'small muted', text: f }))),
      s.state === 'locked'
        ? h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: unlock }, 'Unlock'))
        : h('div', { class: 'row' },
            h('button', { class: 'btn primary', type: 'button', onclick: syncNow }, 'Sync now'),
            h('button', { class: 'btn', type: 'button', onclick: downloadAll }, ui.progress ? 'Downloading ' + ui.progress : 'Download all files'),
            owner ? h('button', { class: 'btn', type: 'button', onclick: inviteCode }, 'Invite code') : null,
            owner ? h('button', { class: 'btn', type: 'button', onclick: changePassphrase }, 'Change passphrase') : null),
      h('div', { class: 'row' },
        h('button', { class: 'btn-link', type: 'button', onclick: cloudSpace }, 'Cloud space used'),
        owner && !PA.isPhone() ? h('button', { class: 'btn-link', type: 'button', onclick: compact }, 'Compact cloud history') : null,
        h('button', { class: 'btn-link', type: 'button', onclick: disconnect }, 'Turn off sync on this device')),
      changes.length
        ? h('details', { class: 'sync-log' },
            h('summary', { text: 'What changed (last 30 days)' }),
            h('ul', null, changes.slice(0, 20).map((c) => h('li', { class: 'small' },
              h('span', { class: 'muted', text: when(c.at) + ' · ' }), c.lines.join('; ')))))
        : null,
      conflicts.length
        ? h('details', { class: 'sync-log' },
            h('summary', { text: 'Sync conflicts (' + conflicts.length + ')' }),
            PA.note('The same field was changed on two devices before they synced. The cloud value was kept; the value from this device is shown so you can put it back by hand.'),
            h('ul', null, conflicts.slice(0, 30).map((c) => h('li', { class: 'small' },
              h('span', { class: 'muted', text: when(c.at) + ' · ' + c.path + ': ' }),
              'kept ' + show(c.remote) + ', this device had ' + show(c.local)))),
            h('button', { class: 'btn small', type: 'button', onclick: async () => { await S().clearConflicts(); ui.loaded = false; } }, 'Clear list'))
        : null,
      notCovered);
  };

  // Slim banner on view-only devices.
  PA.readOnlyBanner = function () {
    if (!PA.sync || !PA.readOnly) return null;
    if (S().state === 'update-app') {
      return h('div', { class: 'banner', role: 'status' }, h('span', { text: S().message }));
    }
    const t = S().lastSync ? new Date(S().lastSync).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet';
    return h('div', { class: 'banner info', role: 'status' }, h('span', { text: 'Family view · updated ' + t }));
  };
})();
