// Files that leave the app: ZIP (store-only, hand-written), saving / sharing a file.
// Calendar files (PA.ics) and CSV tables (PA.csv), platform.md 8.
(function () {
  'use strict';
  const PA = window.PA;

  // ---------- CRC-32 ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // ---------- ZIP (method 0 = stored, no compression) ----------
  // entries: [{ name: 'doc.json', data: Uint8Array }]. Returns Uint8Array.
  function zip(entries, when) {
    const enc = new TextEncoder();
    const dt = when || new Date();
    const time = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1);
    const date = ((Math.max(1980, dt.getFullYear()) - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
    const parts = [], central = [];
    let offset = 0;
    for (const e of entries) {
      const name = enc.encode(e.name);
      const data = e.data;
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true); // names are UTF-8
      local.setUint16(8, 0, true);
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, data);

      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true);
      cd.setUint16(12, time, true);
      cd.setUint16(14, date, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, data.length, true);
      cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true);
      cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((a, p) => a + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return concat(parts.concat(central, [new Uint8Array(end.buffer)]));
  }

  function concat(parts) {
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  // Reads a store-only ZIP. Returns a Map name -> Uint8Array. Throws on anything else.
  function unzip(bytes) {
    const bad = (why) => new Error('Not a valid backup file (' + why + ').');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw bad('no end record');
    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    const out = new Map();
    for (let n = 0; n < count; n++) {
      if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) throw bad('broken directory');
      const method = view.getUint16(p + 10, true);
      const crc = view.getUint32(p + 16, true);
      const size = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const local = view.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      if (method !== 0) throw bad('compressed entries are not supported');
      if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw bad('broken entry');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (start + size > bytes.length) throw bad('cut short');
      const data = bytes.slice(start, start + size);
      if (crc32(data) !== crc) throw bad('damaged entry ' + name);
      out.set(name, data);
    }
    return out;
  }

  PA.zip = { zip, unzip, crc32, concat };

  // ---------- calendar file (.ics) ----------
  // events: [{ date: 'YYYY-MM-DD', title, note?, id?, kind?, repeat?: 'monthly'|'weekly'|'yearly' }]
  // -> all-day events with a reminder at 9:00 the day before. The phone's calendar app gives
  // the real reminders, offline; this app sends no notifications. The same record keeps the
  // same UID, so importing again updates an event instead of adding a copy (in most apps).
  const icsEsc = (x) => String(x == null ? '' : x).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsFold = (line) => {
    const out = [];
    let rest = line;
    while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ' ' + rest.slice(74); }
    out.push(rest);
    return out.join('\r\n');
  };
  const icsDay = (iso) => String(iso).replace(/-/g, '');
  const RRULE = { weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
  PA.icsText = function (events, prodName) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Desks//' + icsEsc(prodName || 'Desk') + '//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    (events || []).filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '')).forEach((e, i) => {
      lines.push('BEGIN:VEVENT',
        'UID:' + (e.repeat ? '' : icsDay(e.date) + '-') + String(e.id || i).replace(/[^A-Za-z0-9._-]/g, '') + '-' + String(e.kind || 'item').replace(/[^A-Za-z0-9._-]/g, '') + '@desks',
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + icsDay(e.date),
        'DTEND;VALUE=DATE:' + icsDay(PA.addDays(e.date, 1)),
        RRULE[e.repeat] ? 'RRULE:' + RRULE[e.repeat] : null,
        icsFold('SUMMARY:' + icsEsc(e.title)),
        e.note ? icsFold('DESCRIPTION:' + icsEsc(e.note)) : null,
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', icsFold('DESCRIPTION:' + icsEsc(e.title)), 'END:VALARM',
        'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.filter((l) => l != null).join('\r\n') + '\r\n';
  };
  PA.ics = (events, filename) => PA.saveFile(new Blob([PA.icsText(events, PA.desk && PA.desk.title)], { type: 'text/calendar' }), filename || 'dates.ics');

  // ---------- CSV ----------
  // rows: objects; columns: [{ label, get(row) }] -> CSV text (Excel-friendly, BOM for ₹).
  PA.csvText = function (rows, columns) {
    const cell = (v) => {
      let x = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(x) && !/^-?\d+(\.\d+)?$/.test(x)) x = "'" + x; // no formulas from typed text
      return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
    };
    return '\ufeff' + [columns.map((c) => cell(c.label)).join(',')]
      .concat((rows || []).map((r) => columns.map((c) => cell(c.get(r))).join(','))).join('\r\n') + '\r\n';
  };
  PA.csv = (rows, columns, filename) => PA.saveFile(new Blob([PA.csvText(rows, columns)], { type: 'text/csv' }), filename || 'table.csv');

  // ---------- saving a file ----------
  // On phones the share sheet (Save to Files / Drive / WhatsApp to self); elsewhere a download.
  PA.isPhone = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  PA.saveFile = async function (blob, filename) {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (PA.isPhone() && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
      }
    }
    const a = PA.h('a', { href: URL.createObjectURL(file), download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return 'downloaded';
  };
})();
