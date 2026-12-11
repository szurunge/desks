// Calendar file and CSV export for Property Desk, until shared/ has PA.ics and PA.csv
// (platform.md 8). Each is defined only when shared/ does not already provide it.
(function () {
  'use strict';
  const PA = window.PA;

  const esc = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = (line) => {
    const out = [];
    let rest = line;
    while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ' ' + rest.slice(74); }
    out.push(rest);
    return out.join('\r\n');
  };
  const day = (iso) => String(iso).replace(/-/g, '');

  // events: [{date: 'YYYY-MM-DD', title, note}] -> all-day events with a reminder at 9:00 the day before.
  // Text of a .ics file; the phone's calendar app gives the real reminders, offline.
  PA.icsText = function (events, prodName) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Desks//' + esc(prodName || 'Desk') + '//EN', 'CALSCALE:GREGORIAN'];
    events.filter((e) => e.date).forEach((e, i) => {
      lines.push('BEGIN:VEVENT',
        'UID:' + day(e.date) + '-' + (e.id || i) + '-' + esc(e.kind || 'item') + '@desks',
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + day(e.date),
        'DTEND;VALUE=DATE:' + day(PA.addDays(e.date, 1)),
        fold('SUMMARY:' + esc(e.title)),
        e.note ? fold('DESCRIPTION:' + esc(e.note)) : null,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', fold('DESCRIPTION:' + esc(e.title)), 'END:VALARM',
        'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.filter((l) => l != null).join('\r\n') + '\r\n';
  };
  if (!PA.ics) {
    PA.ics = (events, filename) => PA.saveFile(new Blob([PA.icsText(events, PA.desk && PA.desk.title)], { type: 'text/calendar' }), filename || 'dates.ics');
  }

  // rows: objects; columns: [{label, get}] -> CSV text (Excel-friendly, with a BOM for ₹).
  PA.csvText = function (rows, columns) {
    const cell = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '\ufeff' + [columns.map((c) => cell(c.label)).join(',')]
      .concat(rows.map((r) => columns.map((c) => cell(c.get(r))).join(','))).join('\r\n') + '\r\n';
  };
  if (!PA.csv) {
    PA.csv = (rows, columns, filename) => PA.saveFile(new Blob([PA.csvText(rows, columns)], { type: 'text/csv' }), filename || 'table.csv');
  }
})();
