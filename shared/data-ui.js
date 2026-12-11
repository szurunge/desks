// Shared Settings card "Your data": where it is stored, space, backups, daily copies, erase.
// Also the quiet backup reminder for a desk's first page. Every desk uses these.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h;
  const st = () => PA.store;

  // Small async facts the card shows; loaded once, then the page re-renders.
  PA.ui.data = PA.ui.data || { loaded: false };
  PA.loadDataFacts = async function () {
    const ui = PA.ui.data;
    try {
      ui.lastBackupDays = await PA.backup.lastBackupDays();
      ui.storage = await PA.storageInfo();
      ui.daily = st().backend && st().backend.backups ? await st().backend.backups.list() : null;
    } catch (e) { /* facts are optional */ }
    ui.loaded = true;
  };
  const refresh = () => PA.loadDataFacts().then(() => PA.render());

  // Passphrase rules (platform.md 4): at least 4 words or 14 characters.
  PA.passphraseProblem = function (p) {
    const s = String(p || '');
    const words = s.trim().split(/\s+/).filter(Boolean).length;
    if (s.length >= 14 || words >= 4) return null;
    return 'Use at least 4 words or 14 characters. Example shape: four random words with spaces.';
  };

  function saveBackup(sealed) {
    if (!sealed) {
      PA.openForm({
        title: 'Save a plain backup',
        note: 'A plain backup is not locked. Anyone who gets the file can read all your data and papers. Use it only to move data to a computer you control.',
        fields: [],
        submitLabel: 'Save plain backup',
        onSubmit: () => PA.backup.save(null).then(done, failed),
      });
      return;
    }
    PA.openForm({
      title: 'Save a backup locked with a passphrase',
      note: 'The backup file holds all data and attached files, sealed with this passphrase. Nobody can open it without the passphrase, and it cannot be recovered. Write it down somewhere safe.',
      fields: [
        { key: 'p1', label: 'Passphrase', type: 'password', full: true },
        { key: 'p2', label: 'Type it again', type: 'password', full: true },
      ],
      submitLabel: 'Save backup',
      validate: (v) => PA.passphraseProblem(v.p1) || (v.p1 !== v.p2 ? 'The two passphrases are not the same.' : null),
      onSubmit: (v) => { PA.toast('Preparing the backup…'); PA.backup.save(v.p1).then(done, failed); },
    });
  }
  function done(res) {
    if (res.how !== 'cancelled') PA.toast('Backup saved' + (res.files ? ' with ' + res.files + ' files' : '') + '.');
    refresh();
  }
  function failed(e) { PA.toast('Backup failed: ' + (e && e.message ? e.message : e)); }

  function confirmRestore(opened) {
    const n = opened.files ? opened.files.size : 0;
    PA.openForm({
      title: 'Replace data on this device?',
      note: 'Everything in ' + PA.desk.title + ' on this device will be replaced by the backup from ' +
        PA.fmtDate(String(opened.created || '').slice(0, 10)) + ' (' + n + ' attached files). This cannot be undone.',
      fields: [],
      submitLabel: 'Replace my data',
      onSubmit: () => PA.backup.restore(opened).then(() => { PA.toast('Backup restored.'); refresh(); }, failed),
    });
  }

  async function restoreFrom(file) {
    try {
      if (/\.json$/i.test(file.name)) {
        await PA.backup.importJson(await file.text());
        PA.toast('Data imported.');
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const first = await PA.backup.read(bytes, null);
      if (!first.sealed) { confirmRestore(first); return; }
      let opened = null;
      PA.openForm({
        title: 'Open locked backup',
        note: 'Type the passphrase this backup was saved with.',
        fields: [{ key: 'p', label: 'Passphrase', type: 'password', full: true }],
        submitLabel: 'Open',
        validateBusy: 'Checking…',
        validate: async (v) => {
          try { opened = await PA.backup.read(bytes, v.p); return null; } catch (e) {
            return e && e.name === 'WrongKeyError' ? 'That passphrase does not open this backup.' : e.message || String(e);
          }
        },
        onSubmit: () => confirmRestore(opened),
      });
    } catch (e) {
      failed(e);
    }
  }

  function restoreDaily(day) {
    PA.openForm({
      title: 'Go back to ' + PA.fmtDate(day) + '?',
      note: 'The data will be replaced by the copy kept on ' + PA.fmtDate(day) + ' (from before that day’s first change). Attached files stay as they are.',
      fields: [],
      submitLabel: 'Go back',
      onSubmit: async () => {
        const doc = await st().backend.backups.get(day);
        st().data = PA.withDefaults(doc);
        st().save();
        PA.render();
        PA.toast('Data from ' + PA.fmtDate(day) + ' restored.');
      },
    });
  }

  function eraseAll() {
    PA.openForm({
      title: 'Erase all ' + PA.desk.title + ' data?',
      note: 'All data and attached files on this device are removed. This cannot be undone. Save a backup first if you may need it.',
      fields: [{ key: 'ok', label: 'Yes, erase everything on this device', type: 'checkbox' }],
      submitLabel: 'Erase',
      validate: (v) => (v.ok ? null : 'Tick the box to confirm.'),
      onSubmit: () => {
        const ids = Object.keys(st().data.files || {});
        st().data = PA.withDefaults(null);
        st().save();
        PA.files.cleanup(ids);
        PA.go(PA.desk.home);
        PA.render();
      },
    });
  }

  const pct = (a, b) => (a != null && b ? Math.round((a / b) * 100) : null);

  PA.dataCard = function () {
    const s = st(), ui = PA.ui.data, id = PA.desk.id;
    if (!ui.loaded && !ui.loading) { ui.loading = true; refresh(); }

    const where = s.mode === 'server'
      ? 'On this laptop: data/' + id + '.json, attached files in data/' + id + '-files/, one copy per day in data/backups/.'
      : s.mode === 'local'
        ? (PA.sync && PA.sync.role
          ? 'In the browser’s storage on this device. Sync also keeps a sealed copy in your private repository.'
          : 'On this device only, in the browser’s storage. Nothing leaves it.')
        : 'The data could not be read, so nothing is being saved.';

    const facts = [];
    if (ui.storage && ui.storage.usage != null) {
      facts.push('Space used on this device: ' + PA.files.sizeText(ui.storage.usage) +
        (ui.storage.quota ? ' of ' + PA.files.sizeText(ui.storage.quota) + ' available (' + pct(ui.storage.usage, ui.storage.quota) + '%)' : ''));
    }
    if (s.mode === 'local' && ui.storage && ui.storage.persisted === false) {
      facts.push('The browser may clear this storage when the phone runs low on space. Installing the app on the home screen makes it stay.');
    }
    const files = Object.keys(s.data.files || {}).length;
    facts.push('Attached files: ' + files);
    facts.push(ui.lastBackupDays == null ? 'Last full backup: never' : 'Last full backup: ' + PA.relDays(-ui.lastBackupDays));

    const picker = h('input', { type: 'file', accept: '.deskbackup,.json,application/json,application/octet-stream', hidden: true,
      onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreFrom(f); } });

    const daily = ui.daily && ui.daily.length
      ? h('div', null,
          h('h3', { class: 'small', text: 'Daily copies on this device' }),
          h('div', { class: 'row' }, ui.daily.map((day) => h('button', { class: 'btn', type: 'button', onclick: () => restoreDaily(day) }, PA.fmtDate(day)))),
          PA.note('A copy of the data as it was before the first change of each day, last 7 days. Tap one to go back to it.'))
      : null;

    return PA.card('Your data',
      h('p', { text: where }),
      h('ul', { class: 'facts' }, facts.map((f) => h('li', { class: 'small muted', text: f }))),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => saveBackup(true) }, 'Save backup'),
        h('button', { class: 'btn', type: 'button', onclick: () => saveBackup(false) }, 'Save plain backup'),
        h('button', { class: 'btn', type: 'button', onclick: () => picker.click() }, 'Restore from a backup'),
        h('button', { class: 'btn', type: 'button', onclick: eraseAll }, 'Erase all data'),
        PA.demo ? PA.demo.button() : null,
        picker),
      PA.note('“Save backup” makes one file with all data and attached files, locked with a passphrase. Keep it somewhere other than this device. A plain backup is not locked.'),
      daily);
  };

  // A quiet monthly reminder for a desk's first page. Null when not needed.
  PA.backupNudge = function () {
    const ui = PA.ui.data;
    if (!ui.loaded) { if (!ui.loading) { ui.loading = true; refresh(); } return null; }
    const days = ui.lastBackupDays;
    if (days != null && days < 30) return null;
    if (days == null && !Object.keys(st().data.files || {}).length && !(st().data.meta && st().data.meta.setupDone)) return null;
    return h('p', { class: 'note backup-nudge' },
      days == null ? 'No full backup yet. ' : 'Last full backup: ' + days + ' days ago. ',
      PA.link('settings', 'Save one in Settings'), '.');
  };
})();
