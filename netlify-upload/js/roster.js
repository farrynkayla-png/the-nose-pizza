// ------------------------------------------------------------
// The Nose Pizza – monthly staff roster (no accounts, no server)
//
// roster.html  = the manager's planner. Everything is saved in that
//                browser only (localStorage).
// shifts.html  = the staff page. Without a link it's the "send my days"
//                form; with #r=... it shows the month's roster and the
//                swap helper.
//
// Information moves between people as WhatsApp messages with links:
//   staff   -> manager : roster.html#add=...   (name, days, dates off)
//   manager -> staff   : shifts.html#r=...     (the month's roster) + a PDF
//   staff   -> manager : roster.html#swap=...  (who's covering a shift)
// ------------------------------------------------------------
(() => {
  "use strict";

  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MAX_NAME = 40;
  const BUSY_FROM = 4; // Fri, Sat, Sun are busy shifts and are shared out evenly too
  const PAY_TYPES = { hour: "per hour", shift: "per shift", month: "per month" };
  const LEAVE_TYPES = { annual: "Annual leave", sick: "Sick leave", family: "Family responsibility", unpaid: "Unpaid leave" };
  // Spending categories, and the words that give them away when Dad types or talks
  const CATEGORIES = [
    { id: "ingredients", label: "Ingredients", icon: "🧀", words: ["flour", "cheese", "mozzarella", "tomato", "basil", "oil", "honey", "chilli", "pepperoni", "salami", "bacon", "ham", "mushroom", "olive", "avo", "egg", "cream", "mascarpone", "coffee", "sugar", "veg", "meat", "food", "makro", "checkers", "pick n pay", "woolworths", "spar", "food lover"] },
    { id: "wages", label: "Staff wages", icon: "👩‍🍳", words: ["wage", "salary", "salaries"] },
    { id: "packaging", label: "Boxes & packaging", icon: "📦", words: ["box", "packaging", "bags", "napkin", "serviette", "label", "container", "tubs"] },
    { id: "utilities", label: "Gas & electricity", icon: "🔥", words: ["gas", "electricity", "eskom", "prepaid", "power", "water", "wood"] },
    { id: "rent", label: "Rent", icon: "🏠", words: ["rent", "lease"] },
    { id: "repairs", label: "Repairs & equipment", icon: "🔧", words: ["repair", "fix", "oven", "fridge", "freezer", "plumber", "electrician", "equipment", "tools"] },
    { id: "cleaning", label: "Cleaning", icon: "🧽", words: ["cleaning", "soap", "bleach", "sanitiser", "sanitizer", "detergent", "cloths"] },
    { id: "marketing", label: "Marketing & printing", icon: "📣", words: ["marketing", "advert", "printing", "flyer", "sticker", "instagram", "facebook"] },
    { id: "tax", label: "SARS (PAYE & UIF)", icon: "🏛️", words: ["sars", "paye", "uif", "emp201", "tax"] },
    { id: "admin", label: "Phone, internet & admin", icon: "📱", words: ["phone", "airtime", "data", "internet", "wifi", "axxess", "storekit", "accountant", "bank", "fees"] },
    { id: "other", label: "Other", icon: "🧾", words: [] },
  ];
  const catOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
  const DEFAULT_TIME = "15:30–21:00";
  const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

  // ---------- helpers ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    let value;
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "value") value = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    if (value !== undefined) el.value = value;
    return el;
  }

  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };

  function toB64(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromB64(str) {
    let s = String(str).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  // Dates
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isISO = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isMonth = (s) => typeof s === "string" && /^\d{4}-\d{2}$/.test(s);
  const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const wdOf = (d) => (d.getDay() + 6) % 7; // 0 = Monday
  const mondayOf = (d) => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -wdOf(d));
  const monthOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const monthStart = (mk) => { const [y, m] = mk.split("-").map(Number); return new Date(y, m - 1, 1); };
  const addMonths = (mk, n) => { const d = monthStart(mk); d.setMonth(d.getMonth() + n); return monthOf(d); };
  const monthDates = (mk) => {
    const out = [];
    for (let d = monthStart(mk); monthOf(d) === mk; d = addDays(d, 1)) out.push(d);
    return out;
  };
  const monthLabel = (mk) => { const d = monthStart(mk); return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`; };
  const dayLabel = (d) => `${DAYS[wdOf(d)]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const shortDate = (s) => { const d = parseISO(s); return `${DAYS[wdOf(d)]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const today = () => iso(new Date());
  const weeksOf = (dates) => {
    const weeks = [];
    dates.forEach((d) => {
      const key = iso(mondayOf(d));
      if (!weeks.length || weeks[weeks.length - 1].key !== key) weeks.push({ key, dates: [] });
      weeks[weeks.length - 1].dates.push(d);
    });
    return weeks;
  };

  // Text
  const cleanName = (n) => String(n || "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
  const byName = (a, b) => a.name.localeCompare(b.name);
  const cleanDays = (d) => (Array.isArray(d)
    ? [...new Set(d.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort()
    : []);
  const cleanDates = (a) => (Array.isArray(a) ? [...new Set(a.filter(isISO))].sort().slice(-60) : []);
  const daysText = (days) => (days.length ? days.slice().sort().map((d) => DAYS[d]).join(", ") : "no days yet");
  const listJoin = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} or ${a[a.length - 1]}`);
  const plural = (n, word, many) => `${n} ${n === 1 ? word : many || `${word}s`}`;
  const sortShifts = (a, b) => a.day - b.day || a.time.localeCompare(b.time) || a.id - b.id;

  const pageUrl = (file) => new URL(file, location.href).href.split("#")[0];
  const waUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
  const shuffle = (a) => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    return b;
  };

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = h("textarea", { style: "position:fixed;top:0;opacity:0", "aria-hidden": "true" });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  // Re-render and put keyboard focus back on the same control
  function paint(app, build) {
    const key = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
    app.replaceChildren(...build().flat(Infinity).filter(Boolean));
    if (key) {
      const again = app.querySelector(`[data-key="${CSS.escape(key)}"]`);
      if (again) again.focus();
    }
  }

  const waButton = (label, text, extra) => h("a", Object.assign({ class: "btn", href: waUrl(text), target: "_blank", rel: "noopener" }, extra || {}), label);

  const cleanMoney = (n) => { const x = Math.round(Number(n) * 100) / 100; return Number.isFinite(x) ? x : null; };
  const rands = (n) => `R${(Math.round((n || 0) * 100) / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const hrs = (n) => `${Math.round((n || 0) * 100) / 100} h`;
  const longDate = (s) => { const d = parseISO(s); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
  // Payroll guide: SARS tax tables change every 1 March – update PAYROLL then
  const PAYROLL = {
    taxYear: "2025/26",
    uifCeiling: 17712, // UIF is 1% from the employee + 1% from the employer, on pay up to this per month
    brackets: [[0, 0, 0.18], [237100, 42678, 0.26], [370500, 77362, 0.31], [512800, 121475, 0.36], [673000, 179147, 0.39], [857900, 251258, 0.41], [1817000, 644489, 0.45]],
    rebate: 17235, // primary rebate (under 65)
  };
  function deductions(gross, hours, payType) {
    const r2 = (n) => Math.round(n * 100) / 100;
    // UIF doesn't apply to someone working 24 hours a month or less
    const uif = payType === "month" || hours > 24 ? r2(Math.min(gross, PAYROLL.uifCeiling) * 0.01) : 0;
    const annual = gross * 12;
    let tax = 0;
    for (let i = PAYROLL.brackets.length - 1; i >= 0; i--) {
      const [from, base, rate] = PAYROLL.brackets[i];
      if (annual > from) { tax = base + (annual - from) * rate; break; }
    }
    const paye = Math.max(0, r2((tax - PAYROLL.rebate) / 12));
    return { uif, uifEmployer: uif, paye, net: r2(gross - uif - paye) };
  }
  const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // "15:30–21:00" → 5.5
  function shiftHours(time) {
    const m = String(time || "").match(/(\d{1,2})(?:[:h.](\d{2}))?\s*[–—-]\s*(\d{1,2})(?:[:h.](\d{2}))?/);
    if (!m) return 0;
    const start = Number(m[1]) + Number(m[2] || 0) / 60;
    let end = Number(m[3]) + Number(m[4] || 0) / 60;
    if (end <= start) end += 12;
    return Math.round((end - start) * 100) / 100;
  }
  // "15:30–21:00" → { start: [15, 30], end: [21, 0] } (end may be past 24 for late shifts)
  function shiftClock(time) {
    const m = String(time || "").match(/(\d{1,2})(?:[:h.](\d{2}))?\s*[–—-]\s*(\d{1,2})(?:[:h.](\d{2}))?/);
    if (!m) return null;
    const s = Number(m[1]) * 60 + Number(m[2] || 0);
    let e = Number(m[3]) * 60 + Number(m[4] || 0);
    if (e <= s) e += 12 * 60;
    if (e <= s) e += 12 * 60;
    return { start: s, end: e };
  }

  // Clock-ins: { n: name, d: "2026-12-09", i: "15:28", o: "21:05" or "" while still clocked in }
  const CLOCK_KEY = "nose-clock";
  const isHM = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const hmMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const clockHours = (c) => {
    if (!isHM(c.i) || !isHM(c.o)) return 0;
    let mins = hmMin(c.o) - hmMin(c.i);
    if (mins < 0) mins += 24 * 60; // worked past midnight
    return Math.round((mins / 60) * 100) / 100;
  };
  const clockKey = (c) => `${c.n.toLowerCase()}|${c.d}|${c.i}`;
  function cleanClock(list) {
    const out = [];
    const seen = new Set();
    (Array.isArray(list) ? list : []).forEach((c) => {
      const n = cleanName(c && c.n);
      if (!n || !isISO(c.d) || !isHM(c.i)) return;
      const e = { n, d: c.d, i: c.i, o: isHM(c.o) ? c.o : "" };
      if (c.fix) e.fix = true; // changed by the manager: later clock links don't overwrite it
      if (c.del) e.del = true;
      if (seen.has(clockKey(e))) return;
      seen.add(clockKey(e));
      out.push(e);
    });
    return out.sort((a, b) => a.d.localeCompare(b.d) || a.i.localeCompare(b.i)).slice(-4000);
  }
  // A 4-digit PIN only stops casual peeking, so a small hash is enough
  function pinHash(name, pin) {
    let x = 2166136261;
    for (const ch of `nose|${name.toLowerCase()}|${pin}`) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; }
    return x.toString(36);
  }

  // Turns "Makro R1 250 flour and cheese" into an amount, a category, a date and a note
  function parseSpend(text) {
    const t = String(text || "").trim();
    const lower = t.toLowerCase();
    const num = "(\\d{1,3}(?:[ ,]\\d{3})+|\\d+)(?:\\.(\\d{1,2}))?";
    let amount = null;
    for (const re of [new RegExp(`(?:^|[^a-z])r\\s?${num}`), new RegExp(`${num}\\s*(?:rand|bucks)`), new RegExp(num)]) {
      const m = lower.match(re);
      if (m) { amount = Number(m[1].replace(/[ ,]/g, "") + (m[2] ? `.${m[2]}` : "")); break; }
    }
    let cat = "other";
    for (const c of CATEGORIES) {
      if (c.words.some((w) => new RegExp(`\\b${w}`).test(lower))) { cat = c.id; break; }
    }
    const date = /\byesterday\b/.test(lower) ? iso(addDays(new Date(), -1)) : today();
    const noteText = t
      .replace(/(^|\s)R\s?\d[\d ,.]*/i, " ")
      .replace(/\d[\d ,.]*\s*(rand|bucks)\b/i, " ")
      .replace(/\byesterday\b/i, " ")
      .replace(/\s{2,}/g, " ")
      .replace(/^[\s,.-]+|[\s,.-]+$/g, "")
      .slice(0, 160);
    return { amount, cat, date, note: noteText || t.slice(0, 160) };
  }

  function downloadCsv(filename, rows) {
    const cell = (c) => { const v = String(c == null ? "" : c); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    const csv = rows.map((r) => r.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = h("a", { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // A small "dates off" editor used on both pages
  function datesOff(list, onChange, keyPrefix, labelText) {
    const upcoming = list.filter((d) => d >= today());
    const input = h("input", { type: "date", min: today(), "aria-label": labelText, "data-key": `${keyPrefix}-date` });
    return h("div", { class: "off" },
      upcoming.length ? h("div", { class: "row off__chips" }, upcoming.map((d) => h("span", { class: "chip" }, shortDate(d),
        h("button", { type: "button", "aria-label": `Remove ${shortDate(d)}`, onclick: () => onChange(list.filter((x) => x !== d)) }, "×"))))
        : null,
      h("div", { class: "row" }, input,
        h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": `${keyPrefix}-add`, onclick: () => {
          if (isISO(input.value)) onChange(cleanDates([...list, input.value]));
          else input.focus();
        } }, "Add date")));
  }

  // ============================================================
  // Manager planner (roster.html)
  // ============================================================
  function manager(app) {
    const KEY = "nose-roster";

    // Default week: Tuesday to Sunday, 15:30–21:00, 2 people. Closed Mondays.
    const defaultShifts = () => [1, 2, 3, 4, 5, 6].map((d, i) => ({ id: i + 1, day: d, time: DEFAULT_TIME, need: 2 }));
    const blank = () => ({ v: 2, people: [], shifts: defaultShifts(), nextId: 7, rosters: {}, changed: 0, money: [], clock: [] });

    function sanitize(s) {
      if (!s || !Array.isArray(s.people)) return null;
      const people = [];
      s.people.forEach((p) => {
        const name = cleanName(p && p.name);
        if (!name || people.some((x) => sameName(x.name, name))) return;
        const max = Number(p.max);
        people.push({
          name,
          days: cleanDays(p.days),
          max: Number.isInteger(max) && max > 0 ? Math.min(max, 7) : null,
          off: cleanDates(p.off),
          role: String(p.role || "").slice(0, 40),
          start: isISO(p.start) ? p.start : "",
          payType: PAY_TYPES[p.payType] ? p.payType : "hour",
          rates: (Array.isArray(p.rates) ? p.rates : [])
            .filter((r) => r && isISO(r.from) && cleanMoney(r.amount) > 0)
            .map((r) => ({ from: r.from, amount: cleanMoney(r.amount), note: String(r.note || "").slice(0, 80) }))
            .sort((a, b) => a.from.localeCompare(b.from)),
          bonuses: (Array.isArray(p.bonuses) ? p.bonuses : [])
            .filter((b) => b && isISO(b.date) && cleanMoney(b.amount) > 0)
            .map((b) => ({ id: String(b.id || newId()), date: b.date, amount: cleanMoney(b.amount), note: String(b.note || "").slice(0, 80) })),
          leave: (Array.isArray(p.leave) ? p.leave : [])
            .filter((l) => l && isISO(l.from) && isISO(l.to) && l.to >= l.from && LEAVE_TYPES[l.type])
            .map((l) => ({ id: String(l.id || newId()), from: l.from, to: l.to, type: l.type, note: String(l.note || "").slice(0, 80) })),
          extra: (Array.isArray(p.extra) ? p.extra : [])
            .filter((x) => x && isISO(x.date) && Number.isFinite(Number(x.hours)) && Math.abs(Number(x.hours)) <= 24)
            .map((x) => ({ id: String(x.id || newId()), date: x.date, hours: Math.round(Number(x.hours) * 100) / 100, note: String(x.note || "").slice(0, 80) })),
        });
      });
      const v2 = s.v === 2 && Array.isArray(s.shifts);
      const shifts = v2
        ? s.shifts
          .map((x) => ({
            id: Number(x && x.id),
            day: Number(x && x.day),
            time: String((x && x.time) || "").slice(0, 30),
            need: Math.max(0, Math.min(9, Math.round(Number(x && x.need)) || 0)),
          }))
          .filter((x) => Number.isInteger(x.id) && Number.isInteger(x.day) && x.day >= 0 && x.day <= 6)
        : defaultShifts();
      const rosters = {};
      if (v2) {
        Object.entries(s.rosters && typeof s.rosters === "object" ? s.rosters : {}).forEach(([mk, r]) => {
          if (!isMonth(mk) || !r || typeof r.assign !== "object") return;
          const assign = {};
          Object.entries(r.assign).forEach(([k, names]) => {
            if (/^\d{4}-\d{2}-\d{2}\|\d+$/.test(k) && Array.isArray(names)) assign[k] = names.map(cleanName).filter(Boolean);
          });
          rosters[mk] = { assign, made: Number(r.made) || 0 };
        });
      }
      const nextId = Math.max(Number(s.nextId) || 1, ...shifts.map((x) => x.id + 1), 1);
      const money = (Array.isArray(s.money) ? s.money : [])
        .filter((e) => e && isISO(e.date) && cleanMoney(e.amount) > 0)
        .map((e) => ({
          id: String(e.id || newId()),
          date: e.date,
          amount: cleanMoney(e.amount),
          cat: CATEGORIES.some((c) => c.id === e.cat) ? e.cat : "other",
          note: String(e.note || "").slice(0, 160),
          staff: e.staff ? cleanName(e.staff) : "",
          month: isMonth(e.month) ? e.month : "",
        }))
        .slice(-5000);
      return { v: 2, people, shifts, nextId, rosters, changed: Number(s.changed) || 0, money, clock: cleanClock(s.clock) };
    }

    let state = (() => {
      try { const s = sanitize(JSON.parse(lsGet(KEY))); if (s) return s; } catch (e) { /* start fresh */ }
      return blank();
    })();
    const savedTab = lsGet(`${KEY}-tab`);
    let tab = ["roster", "team", "pay", "money", "shifts"].includes(savedTab) ? savedTab : (state.people.length ? "roster" : "team");
    // After the first week of a month, plan the next month
    let month = (() => { const now = new Date(); return now.getDate() > 7 ? addMonths(monthOf(now), 1) : monthOf(now); })();
    let note = "";
    let incoming = readIncoming();
    let pdf = null; // { mk, file, url } – the last PDF made, reused until the roster changes
    let makingPdf = false;

    function save() {
      if (!lsSet(KEY, JSON.stringify(state))) {
        note = "Heads up: this browser isn't letting the roster save. Use a normal (not private) window.";
      }
    }
    const touch = () => { state.changed = Date.now(); };
    const rosterChanged = () => { if (pdf) URL.revokeObjectURL(pdf.url); pdf = null; save(); };

    function readIncoming() {
      const p = new URLSearchParams(location.hash.slice(1));
      for (const type of ["add", "swap", "restore", "clock"]) {
        if (p.get(type)) {
          try { return { type, data: fromB64(p.get(type)) }; } catch (e) { return { type: "bad" }; }
        }
      }
      return null;
    }
    function clearIncoming() {
      incoming = null;
      history.replaceState(null, "", location.pathname + location.search);
    }

    const shiftsOn = (d) => state.shifts.filter((s) => s.day === d).sort(sortShifts);
    const person = (name) => state.people.find((p) => sameName(p.name, name));
    const canWork = (name, wd, ds) => { const p = person(name); return !!p && p.days.includes(wd) && !p.off.includes(ds); };
    const newPerson = (o) => Object.assign({ name: "", days: [], max: null, off: [], role: "", start: "", payType: "hour", rates: [], bonuses: [], leave: [], extra: [] }, o);

    // ---------- Hours, pay & leave ----------
    let profile = null; // name of the open staff profile
    let payMonth = monthOf(new Date());
    let moneyMonth = monthOf(new Date());

    const rateOn = (p, ds) => { const r = p.rates.filter((x) => x.from <= ds); return r.length ? r[r.length - 1] : null; };
    const openDay = (ds) => state.shifts.some((s) => s.need > 0 && s.day === wdOf(parseISO(ds)));
    const dayHours = (ds) => { const s = state.shifts.find((x) => x.need > 0 && x.day === wdOf(parseISO(ds))); return s ? shiftHours(s.time) : 0; };
    function leaveDates(l) {
      const out = [];
      for (let d = parseISO(l.from); iso(d) <= l.to && out.length < 400; d = addDays(d, 1)) out.push(iso(d));
      return out;
    }
    const leaveWorkdays = (l) => leaveDates(l).filter(openDay);

    // Shifts someone was rostered for between two dates (inclusive)
    function workedIn(p, from, to) {
      const out = [];
      Object.values(state.rosters).forEach((r) => Object.entries(r.assign).forEach(([k, names]) => {
        const [ds, id] = k.split("|");
        if (ds < from || ds > to || !names.some((n) => sameName(n, p.name))) return;
        const s = state.shifts.find((x) => x.id === Number(id));
        out.push({ ds, time: s ? s.time : "", hours: s ? shiftHours(s.time) : 0 });
      }));
      return out.sort((a, b) => a.ds.localeCompare(b.ds));
    }

    const r2 = (n) => Math.round(n * 100) / 100;
    const clockFor = (p, from, to) => state.clock.filter((c) => !c.del && sameName(c.n, p.name) && c.d >= from && c.d <= to);
    // The first day anyone clocked in: from then on a rostered day with no clock-in gets flagged
    const clockSince = () => { const c = state.clock.find((x) => !x.del); return c ? c.d : null; };

    // Each day worked. Clocked times win; without them (or with no clock-out yet) the roster's hours are used.
    function daysWorked(p, from, to) {
      const rostered = workedIn(p, from, to);
      const clocked = {};
      clockFor(p, from, to).forEach((c) => { (clocked[c.d] = clocked[c.d] || []).push(c); });
      const since = clockSince();
      return [...new Set([...rostered.map((s) => s.ds), ...Object.keys(clocked)])].sort().map((ds) => {
        const planned = rostered.filter((s) => s.ds === ds);
        const cs = clocked[ds] || [];
        const time = planned.map((s) => s.time).filter(Boolean).join(", ");
        const plannedHours = r2(planned.reduce((n, s) => n + s.hours, 0));
        if (cs.length && cs.every((c) => c.o)) {
          return { ds, time, plannedHours, count: Math.max(1, planned.length), hours: r2(cs.reduce((n, c) => n + clockHours(c), 0)), clock: cs, flag: planned.length ? "" : "extra" };
        }
        const flag = cs.length ? (ds < today() ? "open" : "now") : (since && ds >= since && ds < today() ? "noclock" : "");
        return { ds, time, plannedHours, count: planned.length, hours: plannedHours, clock: cs, flag };
      });
    }

    function payFor(p, mk) {
      const last = iso(monthDates(mk).slice(-1)[0]);
      const shifts = daysWorked(p, `${mk}-01`, last);
      const extra = p.extra.filter((x) => x.date.startsWith(mk));
      const leaveDays = p.leave.filter((l) => l.type !== "unpaid").flatMap(leaveWorkdays).filter((ds) => ds.startsWith(mk));
      const bonus = p.bonuses.filter((b) => b.date.startsWith(mk)).reduce((n, b) => n + b.amount, 0);
      let base = 0;
      let missing = false;
      const add = (ds, hours, count) => {
        const r = rateOn(p, ds);
        if (!r) { missing = true; return; }
        if (p.payType === "hour") base += hours * r.amount;
        else if (p.payType === "shift") base += count * r.amount;
      };
      if (p.payType === "month") {
        const r = rateOn(p, last);
        if (r) base = r.amount; else missing = true;
      } else {
        shifts.forEach((s) => add(s.ds, s.hours, s.count));
        extra.forEach((x) => add(x.date, x.hours, 0));
        leaveDays.forEach((ds) => add(ds, dayHours(ds), 1));
      }
      const hours = shifts.reduce((n, s) => n + s.hours, 0) + extra.reduce((n, x) => n + x.hours, 0);
      base = Math.round(base * 100) / 100;
      const total = Math.round((base + bonus) * 100) / 100;
      const count = shifts.reduce((n, s) => n + s.count, 0);
      const open = shifts.filter((s) => s.flag === "open").length;
      return Object.assign({ shifts, count, open, extra, leaveDays, hours, base, bonus, total, missing }, deductions(total, hours, p.payType));
    }

    // Leave balances (a guide based on the BCEA – check with your accountant)
    function balances(p, year) {
      const from = `${year}-01-01`;
      const to = `${year}-12-31`;
      const worked = new Set(workedIn(p, from, to).map((s) => s.ds)).size;
      const taken = (type, a, b) => p.leave.filter((l) => l.type === type).flatMap(leaveWorkdays).filter((ds) => ds >= a && ds <= b).length;
      const openDays = new Set(state.shifts.filter((s) => s.need > 0).map((s) => s.day)).size;
      return {
        worked,
        annualEarned: Math.floor((worked / 17) * 10) / 10,
        annualTaken: taken("annual", from, to),
        sickTaken: taken("sick", iso(addDays(new Date(), -365 * 3)), today()),
        sickGuide: Math.min(p.days.length || openDays, openDays) * 6,
        familyTaken: taken("family", from, to),
      };
    }

    // Leave also blocks those dates on the roster, and takes them off shifts already rostered
    function addLeave(p, l) {
      p.leave.push(l);
      p.leave.sort((a, b) => a.from.localeCompare(b.from));
      const dates = leaveDates(l);
      p.off = cleanDates([...p.off, ...dates.filter((d) => d >= today())]);
      let removed = 0;
      Object.values(state.rosters).forEach((r) => Object.entries(r.assign).forEach(([k, names]) => {
        if (!dates.includes(k.slice(0, 10))) return;
        const i = names.findIndex((n) => sameName(n, p.name));
        if (i >= 0) { names.splice(i, 1); removed += 1; }
      }));
      if (removed) rosterChanged(); else save();
      return removed;
    }
    function removeLeave(p, l) {
      p.leave = p.leave.filter((x) => x !== l);
      const stillOff = new Set(p.leave.flatMap(leaveDates));
      const freed = new Set(leaveDates(l).filter((d) => !stillOff.has(d)));
      p.off = p.off.filter((d) => !freed.has(d));
      save();
    }

    const paidEntry = (name, mk) => state.money.find((e) => e.month === mk && e.staff && sameName(e.staff, name));
    function markPaid(p, mk, amount) {
      const sars = p.name === "SARS";
      state.money.push({ id: newId(), date: today(), amount: cleanMoney(amount), cat: sars ? "tax" : "wages", note: sars ? `PAYE & UIF for ${monthLabel(mk)} (EMP201)` : `${p.name} – pay for ${monthLabel(mk)}`, staff: p.name, month: mk });
      save();
      note = `Marked ${p.name} as paid ✓ ${rands(amount)}`;
    }
    function undoPaid(e) {
      state.money = state.money.filter((x) => x !== e);
      save();
      note = `Undone – ${e.staff} is not marked as paid.`;
    }

    const monthNav = (mk, set, key) => h("div", { class: "weeknav" },
      h("button", { class: "btn btn--ghost btn--icon", type: "button", "data-key": `${key}-prev`, "aria-label": "Previous month", onclick: () => { set(addMonths(mk, -1)); render(); } }, "‹"),
      h("h2", { class: "weeknav__label", "aria-live": "polite" }, monthLabel(mk)),
      h("button", { class: "btn btn--ghost btn--icon", type: "button", "data-key": `${key}-next`, "aria-label": "Next month", onclick: () => { set(addMonths(mk, 1)); render(); } }, "›"));

    // Every shift in a month: one per date per shift
    function slotsFor(mk, r) {
      const out = [];
      monthDates(mk).forEach((date) => {
        const wd = wdOf(date);
        const ds = iso(date);
        shiftsOn(wd).forEach((s) => {
          const key = `${ds}|${s.id}`;
          if (s.need > 0 || (r && (r.assign[key] || []).length)) out.push({ key, date, ds, wd, s });
        });
      });
      return out;
    }

    function countsFor(mk) {
      const c = {};
      const busy = {};
      const r = state.rosters[mk];
      if (r) {
        Object.entries(r.assign).forEach(([k, names]) => {
          const wd = wdOf(parseISO(k.split("|")[0]));
          names.forEach((n) => { c[n] = (c[n] || 0) + 1; if (wd >= BUSY_FROM) busy[n] = (busy[n] || 0) + 1; });
        });
      }
      return { c, busy };
    }

    // The fair bit: hardest-to-fill shifts first, then the spot goes to whoever
    // can work and has the fewest shifts this month (then this week, then
    // Fri–Sun shifts, then last month). Ties are random so nobody is always first.
    function makeRoster(mk) {
      const hist = countsFor(addMonths(mk, -1)).c;
      const count = {};
      const busy = {};
      const week = {};
      const onDay = {};
      state.people.forEach((p) => { count[p.name] = 0; busy[p.name] = 0; });
      // Shifts in the months either side count towards weekly limits
      [addMonths(mk, -1), addMonths(mk, 1)].forEach((other) => {
        const r = state.rosters[other];
        if (!r) return;
        Object.entries(r.assign).forEach(([k, names]) => {
          const wk = iso(mondayOf(parseISO(k.split("|")[0])));
          names.forEach((n) => { week[`${n}|${wk}`] = (week[`${n}|${wk}`] || 0) + 1; });
        });
      });

      const assign = {};
      const slots = [];
      slotsFor(mk, null).forEach((sl) => { assign[sl.key] = []; for (let i = 0; i < sl.s.need; i++) slots.push(sl); });
      const freeFor = (sl) => state.people.filter((p) => p.days.includes(sl.wd) && !p.off.includes(sl.ds));
      const order = shuffle(slots).sort((a, b) => freeFor(a).length - freeFor(b).length);

      order.forEach((sl) => {
        const wk = iso(mondayOf(sl.date));
        const wc = (n) => week[`${n}|${wk}`] || 0;
        let c = freeFor(sl).filter((p) => !assign[sl.key].includes(p.name) && (p.max == null || wc(p.name) < p.max));
        const notYetToday = c.filter((p) => !onDay[`${p.name}|${sl.ds}`]);
        if (notYetToday.length) c = notYetToday;
        if (!c.length) return; // stays an open spot
        const isBusy = sl.wd >= BUSY_FROM;
        c = shuffle(c).sort((a, b) => count[a.name] - count[b.name]
          || wc(a.name) - wc(b.name)
          || (isBusy ? busy[a.name] - busy[b.name] : 0)
          || (hist[a.name] || 0) - (hist[b.name] || 0));
        const pick = c[0].name;
        assign[sl.key].push(pick);
        count[pick] += 1;
        week[`${pick}|${wk}`] = wc(pick) + 1;
        if (isBusy) busy[pick] += 1;
        onDay[`${pick}|${sl.ds}`] = 1;
      });

      state.rosters[mk] = { assign, made: Date.now() };
        // Keep two years, so hours and pay history stay available
      const cutoff = addMonths(monthOf(new Date()), -24);
      Object.keys(state.rosters).forEach((k) => { if (k < cutoff) delete state.rosters[k]; });
      rosterChanged();
    }

    function rosterLink(mk, r) {
      const slots = slotsFor(mk, r);
      const times = {};
      slots.forEach((sl) => { times[sl.s.id] = sl.s.time; });
      const off = {};
      state.people.forEach((p) => {
        const days = p.off.filter((d) => d.startsWith(mk)).map((d) => Number(d.slice(8)));
        if (days.length) off[p.name] = days;
      });
      const payload = {
        v: 2,
        m: mk,
        t: times,
        e: slots.map((sl) => [sl.date.getDate(), sl.s.id, r.assign[sl.key] || [], sl.s.need]),
        a: Object.fromEntries(state.people.map((p) => [p.name, p.days.join("")])),
        x: Object.fromEntries(state.people.filter((p) => p.max).map((p) => [p.name, p.max])),
        o: off,
      };
      return `${pageUrl("shifts.html")}#r=${toB64(payload)}`;
    }

    const shareText = (mk, r) => [
      `🍕 The Nose roster – ${monthLabel(mk)}`,
      "",
      "Tap to see your shifts. Can't make one? The same link helps you find someone to cover:",
      rosterLink(mk, r),
    ].join("\n");

    // ---------- PDF ----------
    function loadScript(src) {
      return new Promise((resolve, reject) => {
        if (window.jspdf) { resolve(); return; }
        const s = document.createElement("script");
        s.src = src;
        s.onload = resolve;
        s.onerror = reject;
        document.head.append(s);
      });
    }
    function loadImage(src) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          // Small JPEG on the green header keeps the PDF light for WhatsApp
          const c = document.createElement("canvas");
          c.height = 200;
          c.width = Math.round((200 * img.naturalWidth) / img.naturalHeight);
          const ctx = c.getContext("2d");
          ctx.fillStyle = "#0d7c38";
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          resolve({ data: c.toDataURL("image/jpeg", 0.9), w: c.width, h: c.height });
        };
        img.onerror = reject;
        img.src = src;
      });
    }

    async function buildPdf(mk, r) {
      await loadScript(JSPDF);
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const W = 297;
      const H = 210;
      const M = 10;
      const GREEN = [13, 124, 56];
      const CREAM = [249, 245, 230];
      const PAPER = [255, 253, 245];
      const LINE = [226, 218, 192];
      const MUTED = [110, 105, 95];
      const WARN = [160, 80, 0];

      doc.setFillColor(...CREAM);
      doc.rect(0, 0, W, H, "F");
      doc.setFillColor(...GREEN);
      doc.rect(0, 0, W, 24, "F");
      try {
        const logo = await loadImage("images/logo-wordmark-cream.png");
        const lh = 16;
        doc.addImage(logo.data, "JPEG", M, 4, (lh * logo.w) / logo.h, lh);
      } catch (e) { /* no logo – carry on */ }

      const active = state.shifts.filter((s) => s.need > 0);
      const times = [...new Set(active.map((s) => s.time).filter(Boolean))];
      const oneShiftADay = new Set(active.map((s) => s.day)).size === active.length;
      const sameTime = oneShiftADay && times.length === 1;

      doc.setTextColor(...CREAM);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(20);
      doc.text(`Staff roster – ${monthLabel(mk)}`, W - M, 13, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(sameTime ? `All shifts ${times[0]}` : "Shift times are in each box", W - M, 19.5, { align: "right" });

      const dates = monthDates(mk);
      const first = mondayOf(dates[0]);
      const rows = Math.ceil((wdOf(dates[0]) + dates.length) / 7);
      const top = 29;
      const headH = 7;
      const footH = 22;
      const cw = (W - 2 * M) / 7;
      const ch = (H - top - headH - footH) / rows;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...GREEN);
      DAYS_LONG.forEach((d, i) => doc.text(d, M + i * cw + cw / 2, top + 5, { align: "center" }));

      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.3);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < 7; col++) {
          const date = addDays(first, row * 7 + col);
          const x = M + col * cw;
          const y = top + headH + row * ch;
          const inMonth = monthOf(date) === mk;
          doc.setFillColor(...(inMonth ? PAPER : CREAM));
          doc.rect(x, y, cw, ch, "FD");
          if (!inMonth) continue;

          doc.setFont("helvetica", "bold");
          doc.setFontSize(11);
          doc.setTextColor(0, 0, 0);
          doc.text(String(date.getDate()), x + 2.5, y + 5.5);

          const ds = iso(date);
          const list = shiftsOn(col)
            .map((s) => ({ s, names: r.assign[`${ds}|${s.id}`] || [] }))
            .filter((o) => o.s.need > 0 || o.names.length);
          if (!list.length) {
            doc.setFont("helvetica", "italic");
            doc.setFontSize(9);
            doc.setTextColor(...MUTED);
            doc.text("Closed", x + 2.5, y + 11);
            continue;
          }
          let ty = y + 10.5;
          list.forEach(({ s, names }) => {
            if (!sameTime && s.time) {
              doc.setFont("helvetica", "bold");
              doc.setFontSize(7.5);
              doc.setTextColor(...MUTED);
              doc.text(s.time, x + 2.5, ty);
              ty += 3.6;
            }
            doc.setFont("helvetica", "normal");
            doc.setFontSize(9.5);
            doc.setTextColor(0, 0, 0);
            doc.splitTextToSize(names.join(", "), cw - 5).forEach((line) => { doc.text(line, x + 2.5, ty); ty += 4.2; });
            const open = s.need - names.length;
            if (open > 0) {
              doc.setFontSize(8.5);
              doc.setTextColor(...WARN);
              doc.text(`+${plural(open, "open spot")}`, x + 2.5, ty);
              ty += 4;
            }
          });
        }
      }

      const { c } = countsFor(mk);
      const fy = H - footH + 7;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...GREEN);
      doc.text("Shifts this month", M, fy);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(0, 0, 0);
      const summary = state.people.slice().sort(byName).map((p) => `${p.name} ${c[p.name] || 0}`).join("    ·    ");
      doc.text(doc.splitTextToSize(summary, W - 2 * M - 34), M + 33, fy);
      doc.setFontSize(9);
      doc.setTextColor(...MUTED);
      doc.text("Can't make a shift? Tap the roster link in the group chat to find someone to cover.", M, H - 6);

      return new File([doc.output("blob")], `The Nose roster - ${monthLabel(mk)}.pdf`, { type: "application/pdf" });
    }

    async function sharePdf(mk, r) {
      if (makingPdf) return;
      if (!pdf || pdf.mk !== mk) {
        makingPdf = true;
        render();
        try {
          const file = await buildPdf(mk, r);
          if (pdf) URL.revokeObjectURL(pdf.url);
          pdf = { mk, file, url: URL.createObjectURL(file) };
        } catch (e) {
          note = "Couldn't make the PDF. Check the internet connection and try again.";
        }
        makingPdf = false;
        if (!pdf) { render(); return; }
      }
      if (navigator.canShare && navigator.canShare({ files: [pdf.file] })) {
        try {
          await navigator.share({ files: [pdf.file], title: pdf.file.name });
        } catch (e) {
          if (e.name !== "AbortError") note = "Your PDF is ready – tap “Share the PDF” again, or download it below.";
        }
      } else {
        const a = h("a", { href: pdf.url, download: pdf.file.name });
        document.body.append(a);
        a.click();
        a.remove();
        note = "PDF downloaded – attach it in the staff WhatsApp group.";
      }
      render();
    }

    const go = (t) => { tab = t; lsSet(`${KEY}-tab`, t); render(); };
    const card = (...kids) => h("div", { class: "card" }, ...kids);

    // ---------- links people sent in ----------
    function incomingCard() {
      if (!incoming) return null;
      const ignore = h("button", { class: "btn btn--ghost", type: "button", onclick: () => { clearIncoming(); render(); } }, "Ignore");
      const bad = (msg) => h("div", { class: "card card--note" }, h("p", {}, msg),
        h("button", { class: "btn btn--ghost", type: "button", onclick: () => { clearIncoming(); render(); } }, "OK"));

      if (incoming.type === "add") {
        const d = incoming.data || {};
        const name = cleanName(d.n);
        const days = cleanDays(d.d);
        const max = Number.isInteger(d.m) && d.m > 0 ? Math.min(d.m, 7) : null;
        const off = cleanDates(d.o).filter((x) => x >= today());
        if (!name) return bad("That availability link didn't open properly. Ask them to send it again.");
        const existing = person(name);
        return h("div", { class: "card card--note" },
          h("h2", {}, existing ? `New days from ${name}` : `${name} wants to join the roster`),
          h("p", {}, `Can work: ${daysText(days)}${max ? ` · at most ${plural(max, "shift")} a week` : ""}`),
          off.length ? h("p", {}, `Can't work: ${off.map(shortDate).join(", ")}`) : null,
          h("div", { class: "row" },
            h("button", { class: "btn", type: "button", onclick: () => {
              if (existing) Object.assign(existing, { days, max, off: cleanDates([...existing.off, ...off]) });
              else state.people.push(newPerson({ name, days, max, off }));
              touch();
              save();
              clearIncoming();
              note = existing ? `Updated ${name}'s days.` : `Added ${name} to the team.`;
              go("team");
            } }, existing ? `Update ${name}` : `Add ${name}`),
            ignore));
      }

      if (incoming.type === "swap") {
        const d = incoming.data || {};
        const from = cleanName(d.f);
        const to = cleanName(d.t);
        const r = isMonth(d.m) ? state.rosters[d.m] : null;
        const key = typeof d.k === "string" ? d.k : "";
        const list = r && r.assign[key];
        if (!from || !to || !list) {
          return bad("That swap is for a roster that isn't on this device any more. Change it by hand on the Roster tab.");
        }
        const shift = state.shifts.find((s) => s.id === Number(key.split("|")[1]));
        const when = `${shortDate(key.split("|")[0])}${shift && shift.time ? ` (${shift.time})` : ""}`;
        return h("div", { class: "card card--note" },
          h("h2", {}, "Shift swap"),
          h("p", {}, `${to} is covering ${from}'s shift on ${when}.`),
          h("div", { class: "row" },
            h("button", { class: "btn", type: "button", onclick: () => {
              const fi = list.findIndex((n) => sameName(n, from));
              if (list.some((n) => sameName(n, to))) { if (fi >= 0) list.splice(fi, 1); }
              else if (fi >= 0) list[fi] = to;
              else list.push(to);
              rosterChanged();
              clearIncoming();
              month = d.m;
              note = "Roster updated. Share it again so everyone has the latest one.";
              go("roster");
            } }, "Update the roster"),
            ignore));
      }

      if (incoming.type === "restore") {
        const s = sanitize(incoming.data);
        if (!s) return bad("That backup link didn't open properly.");
        return h("div", { class: "card card--note" },
          h("h2", {}, "Load roster backup?"),
          h("p", {}, `${plural(s.people.length, "person", "people")}, ${plural(Object.keys(s.rosters).length, "saved month")}. This replaces the roster on this device.`),
          h("div", { class: "row" },
            h("button", { class: "btn", type: "button", onclick: () => {
              state = s;
              rosterChanged();
              clearIncoming();
              note = "Backup loaded.";
              go("roster");
            } }, "Load backup"),
            ignore));
      }

      if (incoming.type === "clock") {
        const d = incoming.data || {};
        const names = Array.isArray(d.n) ? d.n.map(cleanName) : [];
        const list = cleanClock((Array.isArray(d.l) ? d.l : []).map((x) => (Array.isArray(x) ? { n: names[x[0]], d: x[1], i: x[2], o: x[3] } : null)));
        if (!list.length) return bad("That clock link didn't have any times in it.");
        const have = new Set(state.clock.map(clockKey));
        const fresh = list.filter((c) => !have.has(clockKey(c))).length;
        const strangers = [...new Set(list.map((c) => c.n))].filter((n) => !person(n));
        return h("div", { class: "card card--note" },
          h("h2", {}, "Clock times from the shop"),
          h("p", {}, `${plural(list.length, "clock-in")} from ${shortDate(list[0].d)} to ${shortDate(list[list.length - 1].d)}${fresh ? ` · ${fresh} new` : " · you've got these already"}.`),
          strangers.length ? h("p", { class: "small" }, `Not on the team here: ${strangers.join(", ")}. Their times are kept and count once you add them with the same name.`) : null,
          h("div", { class: "row" },
            h("button", { class: "btn", type: "button", onclick: () => {
              const n = mergeClock(list);
              save();
              clearIncoming();
              note = n ? `Clock times added. Pay now uses the real hours – check the Pay tab.` : "Nothing new – these times were already here.";
              go("pay");
            } }, "Add clock times"),
            ignore));
      }

      return bad("That link didn't open properly. Ask for it to be sent again.");
    }

    // ---------- Roster tab ----------
    function rosterTab() {
      const out = [];
      out.push(h("div", { class: "weeknav" },
        h("button", { class: "btn btn--ghost btn--icon", type: "button", "data-key": "prev", "aria-label": "Previous month",
          onclick: () => { month = addMonths(month, -1); render(); } }, "‹"),
        h("h2", { class: "weeknav__label", "aria-live": "polite" }, monthLabel(month)),
        h("button", { class: "btn btn--ghost btn--icon", type: "button", "data-key": "next", "aria-label": "Next month",
          onclick: () => { month = addMonths(month, 1); render(); } }, "›")));

      if (!state.people.length) {
        out.push(card(h("p", {}, "First add your team and the days they can work. The roster then fills itself in."),
          h("button", { class: "btn", type: "button", onclick: () => go("team") }, "Add your team")));
        return out;
      }
      if (!state.shifts.some((s) => s.need > 0)) {
        out.push(card(h("p", {}, "Set up your shifts first."),
          h("button", { class: "btn", type: "button", onclick: () => go("shifts") }, "Set up shifts")));
        return out;
      }

      let r = state.rosters[month];
      let auto = false;
      if (!r && month >= monthOf(new Date())) {
        makeRoster(month);
        r = state.rosters[month];
        auto = true;
      }
      if (!r) {
        out.push(h("div", { class: "card card--center" },
          h("p", {}, "No roster was made for this month."),
          h("button", { class: "btn", type: "button", onclick: () => { makeRoster(month); render(); } }, "Make one now")));
        return out;
      }

      const slots = slotsFor(month, r);
      const { c, busy } = countsFor(month);
      const open = slots.reduce((n, sl) => n + Math.max(0, sl.s.need - (r.assign[sl.key] || []).length), 0);

      if (auto) {
        out.push(h("div", { class: "card card--note" }, h("p", {}, "✨ Filled in for you, with everyone's shifts shared out evenly. Check it over, then share it.")));
      } else if (state.changed > r.made) {
        out.push(h("div", { class: "card card--note" },
          h("p", {}, "You've changed the team, days off or shifts since this roster was made."),
          h("button", { class: "btn btn--small", type: "button", onclick: () => {
            if (!confirm(`Redo ${monthLabel(month)} from scratch? Changes you made by hand will be lost.`)) return;
            makeRoster(month);
            note = "Roster redone.";
            render();
          } }, "Redo the month")));
      }

      // Share
      out.push(h("div", { class: "card share" },
        h("h2", {}, "Share with the team"),
        h("p", { class: "muted small" }, "Send the PDF to the staff group, then the link – it shows everyone their shifts and helps with swaps."),
        h("div", { class: "row" },
          h("button", { class: "btn", type: "button", "data-key": "pdf", "aria-busy": String(makingPdf), onclick: () => sharePdf(month, r) },
            makingPdf ? "Making the PDF…" : "📄 Share the PDF"),
          waButton("Send the link on WhatsApp", shareText(month, r), { class: "btn btn--ghost" })),
        pdf && pdf.mk === month ? h("p", { class: "small" }, h("a", { href: pdf.url, download: pdf.file.name }, "Download the PDF instead")) : null));

      if (open) {
        out.push(h("div", { class: "card card--warn" },
          h("p", {}, `${plural(open, "open spot")} – nobody else is free for ${open === 1 ? "it" : "them"}. Tap an open spot to pick someone anyway, or ask around.`)));
      }

      // The month, a week per card
      weeksOf(monthDates(month)).forEach((wk) => {
        const rows = [];
        wk.dates.forEach((date) => {
          slots.filter((sl) => sl.ds === iso(date)).forEach((sl) => rows.push(shiftRow(sl, r, c)));
        });
        if (!rows.length) return;
        out.push(h("div", { class: "card day-card" }, h("h3", {}, `Week of ${dayLabel(parseISO(wk.key))}`), rows));
      });

      // Fairness check
      const hist = countsFor(addMonths(month, -1)).c;
      const top = Math.max(1, ...state.people.map((p) => c[p.name] || 0));
      out.push(card(
        h("h2", {}, "Who's working how much"),
        h("div", { class: "fair" },
          state.people.slice().sort(byName).map((p) => h("div", { class: "fair__row" },
            h("span", { class: "fair__name" }, p.name),
            h("span", { class: "small muted" }, `${plural(c[p.name] || 0, "shift")} · ${busy[p.name] || 0} Fri–Sun · ${hist[p.name] || 0} last month`),
            h("span", { class: "bar", "aria-hidden": "true" }, h("span", { style: `width:${((c[p.name] || 0) / top) * 100}%` })))))));

      out.push(h("p", { class: "center" },
        h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "remake", onclick: () => {
          if (!confirm(`Make ${monthLabel(month)} again from scratch? Changes you made by hand will be lost.`)) return;
          makeRoster(month);
          note = "New roster made.";
          render();
        } }, "Make the month again")));
      return out;
    }

    function shiftRow(sl, r, counts) {
      const names = r.assign[sl.key] || (r.assign[sl.key] = []);
      const multi = shiftsOn(sl.wd).filter((s) => s.need > 0).length > 1;
      const when = `${dayLabel(sl.date)}${sl.s.time ? ` ${sl.s.time}` : ""}`;
      const chips = names.map((n, idx) => {
        const ok = canWork(n, sl.wd, sl.ds);
        return h("span", { class: `chip${ok ? "" : " chip--warn"}`, title: ok ? null : "Not usually free that day" },
          n,
          ok ? null : h("span", { class: "chip__flag" }, " (not free)"),
          h("button", { type: "button", "data-key": `rm-${sl.key}-${idx}`, "aria-label": `Take ${n} off ${when}`,
            onclick: () => { names.splice(idx, 1); rosterChanged(); render(); } }, "×"));
      });
      const spots = [];
      for (let i = names.length; i < sl.s.need; i++) {
        const others = state.people.filter((p) => !names.includes(p.name));
        const free = others.filter((p) => canWork(p.name, sl.wd, sl.ds)).sort((a, b) => (counts[a.name] || 0) - (counts[b.name] || 0));
        const notFree = others.filter((p) => !canWork(p.name, sl.wd, sl.ds));
        const opt = (p) => h("option", { value: p.name }, `${p.name} (${plural(counts[p.name] || 0, "shift")})`);
        spots.push(h("select", { class: "spot", "data-key": `spot-${sl.key}-${i}`, "aria-label": `Open spot on ${when}: choose someone`,
          onchange: (e) => { if (e.target.value) { names.push(e.target.value); rosterChanged(); render(); } } },
          h("option", { value: "" }, "Open spot – choose…"),
          free.length ? h("optgroup", { label: "Free that day" }, free.map(opt)) : null,
          notFree.length ? h("optgroup", { label: "Not free" }, notFree.map(opt)) : null));
      }
      return h("div", { class: "shift" },
        h("div", { class: "shift__time" }, dayLabel(sl.date), multi && sl.s.time ? h("span", { class: "shift__sub" }, sl.s.time) : null),
        h("div", { class: "shift__people" }, chips, spots));
    }

    // ---------- Team tab ----------
    function teamTab() {
      const out = [];
      const availLink = pageUrl("shifts.html");
      out.push(card(
        h("h2", {}, "Get everyone's days"),
        h("p", { class: "muted" }, "Send this link to the staff group. Each person ticks the days they can work, adds any dates they can't, and sends it back to you on WhatsApp. Tap the link in their message to add them here."),
        h("div", { class: "row" },
          waButton("Send on WhatsApp", `Hi team! 🍕 Please tap this link, tick the days you can work (and any dates you can't) and send it back to me:\n${availLink}`),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "copy-avail", onclick: async () => {
            note = (await copyText(availLink)) ? "Link copied." : `Couldn't copy. The link is ${availLink}`;
            render();
          } }, "Copy link"))));

      state.people.forEach((p, i) => {
        out.push(h("div", { class: "card person" },
          h("div", { class: "person__head" },
            h("div", {}, h("h3", {}, p.name), p.role ? h("p", { class: "small muted", style: "margin:0" }, p.role) : null),
            h("button", { class: "btn btn--ghost btn--small", type: "button", onclick: () => {
              if (!confirm(`Remove ${p.name} from the team? They'll stay on rosters you've already made.`)) return;
              state.people.splice(i, 1);
              touch();
              save();
              render();
            } }, "Remove")),
          h("p", { class: "small muted label", id: `days-${i}` }, "Days they can work"),
          h("div", { class: "days", role: "group", "aria-labelledby": `days-${i}` },
            DAYS.map((dn, d) => h("button", {
              type: "button", class: "day", "data-key": `day-${i}-${d}`, "aria-label": DAYS_LONG[d],
              "aria-pressed": String(p.days.includes(d)),
              onclick: () => {
                p.days = p.days.includes(d) ? p.days.filter((x) => x !== d) : cleanDays([...p.days, d]);
                touch();
                save();
                render();
              },
            }, dn))),
          h("label", { class: "row small max" }, "Most shifts a week",
            h("select", { "data-key": `max-${i}`, value: p.max ? String(p.max) : "", onchange: (e) => {
              p.max = e.target.value ? Number(e.target.value) : null;
              touch();
              save();
            } }, h("option", { value: "" }, "No limit"), [1, 2, 3, 4, 5, 6].map((n) => h("option", { value: String(n) }, String(n))))),
          h("p", { class: "small muted label" }, "Dates they can't work"),
          datesOff(p.off, (list) => { p.off = list; touch(); save(); render(); }, `off-${i}`, `Add a date ${p.name} can't work`),
          h("button", { class: "btn btn--small profile-link", type: "button", "data-key": `profile-${i}`, onclick: () => { profile = p.name; render(); window.scrollTo(0, 0); } }, "Profile, pay & leave ›")));
      });

      const input = h("input", { type: "text", id: "new-name", maxlength: String(MAX_NAME), placeholder: "First name", autocomplete: "off" });
      out.push(h("form", { class: "card", onsubmit: (e) => {
        e.preventDefault();
        const n = cleanName(input.value);
        if (!n) { input.focus(); return; }
        if (person(n)) { note = `${n} is already on the team.`; render(); return; }
        state.people.push(newPerson({ name: n }));
        touch();
        save();
        note = `Added ${n}. Now tap the days they can work.`;
        render();
      } },
        h("h2", {}, "Add someone yourself"),
        h("label", { for: "new-name", class: "small muted label" }, "Name"),
        h("div", { class: "row" }, input, h("button", { class: "btn", type: "submit" }, "Add"))));

      const clockLink = `${pageUrl("clock.html")}#setup=${toB64({ s: state.people.map((p) => p.name) })}`;
      const lastClock = state.clock.filter((c) => !c.del).slice(-1)[0];
      out.push(card(
        h("h2", {}, "🕒 Shop clock-in"),
        h("p", { class: "muted" }, "Keep an old phone or tablet at the front counter. Staff tap their name and a 4-digit PIN to clock in and out. Once a week, the manager sends the times here on WhatsApp and pay uses the real hours."),
        h("p", { class: "small muted" }, "Open this link on the shop phone to set it up. Send it again whenever someone joins or leaves."),
        h("div", { class: "row" },
          waButton("Send setup link", `🕒 The Nose shop clock – open this on the shop phone:\n${clockLink}`, { "data-key": "clock-wa" }),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "clock-copy", onclick: async () => {
            note = (await copyText(clockLink)) ? "Clock setup link copied." : "Couldn't copy the link.";
            render();
          } }, "Copy link")),
        lastClock ? h("p", { class: "small muted", style: "margin-top:10px" }, `Latest clock time here: ${lastClock.n}, ${shortDate(lastClock.d)} at ${lastClock.o || lastClock.i}.`) : null));

      out.push(card(
        h("h2", {}, "New phone?"),
        h("p", { class: "muted small" }, "The roster is saved on this device only. To move it, copy a backup link and open it on the new phone. Keep the link private – it has everyone's names and days."),
        h("button", { class: "btn btn--ghost", type: "button", "data-key": "backup", onclick: async () => {
          note = (await copyText(`${pageUrl("roster.html")}#restore=${toB64(state)}`)) ? "Backup link copied." : "Couldn't copy the backup link.";
          render();
        } }, "Copy backup link")));
      return out;
    }

    // ---------- Shifts tab ----------
    function shiftsTab() {
      const out = [
        h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "back-roster", style: "margin-bottom:14px", onclick: () => go("roster") }, "‹ Back to the roster"),
        card(h("p", { class: "muted" }, "Your normal week. Every month's roster is made from this. Closed on a day? Remove its shift.")),
      ];
      for (let d = 0; d < 7; d++) {
        const list = shiftsOn(d);
        out.push(h("div", { class: "card" },
          h("h3", {}, DAYS_LONG[d]),
          list.length ? list.map((s) => h("div", { class: "shift-edit" },
            h("input", { type: "text", value: s.time, maxlength: "30", placeholder: `Time, e.g. ${DEFAULT_TIME}`,
              "aria-label": `${DAYS_LONG[d]} shift time`, oninput: (e) => { s.time = e.target.value.slice(0, 30); touch(); save(); } }),
            h("div", { class: "stepper" },
              h("button", { type: "button", "data-key": `minus-${s.id}`, "aria-label": `One less person on ${DAYS_LONG[d]}`,
                onclick: () => { s.need = Math.max(0, s.need - 1); touch(); save(); render(); } }, "−"),
              h("span", { "aria-live": "polite" }, plural(s.need, "person", "people")),
              h("button", { type: "button", "data-key": `plus-${s.id}`, "aria-label": `One more person on ${DAYS_LONG[d]}`,
                onclick: () => { s.need = Math.min(9, s.need + 1); touch(); save(); render(); } }, "+")),
            h("button", { class: "btn btn--ghost btn--small", type: "button", "aria-label": `Remove this ${DAYS_LONG[d]} shift`,
              onclick: () => { state.shifts = state.shifts.filter((x) => x !== s); touch(); save(); render(); } }, "Remove")))
            : h("p", { class: "muted small" }, "Closed"),
          h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": `add-${d}`, onclick: () => {
            state.shifts.push({ id: state.nextId++, day: d, time: list.length ? "" : DEFAULT_TIME, need: list.length ? 1 : 2 });
            touch();
            save();
            render();
          } }, list.length ? "+ Add another shift" : "+ Open this day")));
      }
      return out;
    }

    // One day in a profile's hours list, with clock times and fixes
    const DAY_FLAGS = { open: ["No clock-out", true], now: ["Working now", false], noclock: ["Didn't clock in", true], extra: ["Not on the roster", false] };
    function dayRow(s) {
      const flag = DAY_FLAGS[s.flag];
      return h("li", { class: "worked" },
        h("span", { class: "history__date" }, shortDate(s.ds)),
        h("span", {}, s.clock.length ? `🕒 ${s.clock.map((c) => `${c.i}–${c.o || "?"}`).join(", ")}` : s.time),
        h("strong", {}, hrs(s.hours)),
        s.clock.length && s.time && s.flag !== "open" ? h("span", { class: "small muted" }, `rostered ${s.time}`) : null,
        flag ? h("span", { class: `tag${flag[1] ? " tag--warn" : ""}` }, flag[0]) : null,
        s.flag !== "open" ? null : s.clock.filter((c) => !c.o).map((c) => {
          const out = h("input", { type: "time", "aria-label": `Time they left on ${shortDate(c.d)}`, "data-key": `out-${clockKey(c)}` });
          return h("span", { class: "row worked__fix" }, h("span", { class: "small" }, "Left at"), out,
            h("button", { class: "btn btn--small", type: "button", onclick: () => {
              if (!isHM(out.value)) { out.focus(); return; }
              c.o = out.value;
              c.fix = true;
              save();
              note = `Clock-out saved: ${c.n} ${c.i}–${c.o} on ${shortDate(c.d)}.`;
              render();
            } }, "Save"));
        }),
        s.clock.length ? h("button", { class: "x", type: "button", "aria-label": `Delete the clock times on ${shortDate(s.ds)}`, onclick: () => {
          if (!confirm(`Delete the clock times on ${shortDate(s.ds)}? Pay goes back to the rostered hours for that day.`)) return;
          s.clock.forEach((c) => { c.del = true; c.fix = true; });
          save();
          render();
        } }, "×") : null);
    }

    // Adds clock times from the shop phone. Returns how many were new or completed.
    function mergeClock(list) {
      let changed = 0;
      const have = new Map(state.clock.map((c) => [clockKey(c), c]));
      cleanClock(list).forEach((c) => {
        const mine = have.get(clockKey(c));
        if (!mine) { delete c.fix; delete c.del; state.clock.push(c); have.set(clockKey(c), c); changed++; }
        else if (!mine.fix && !mine.o && c.o) { mine.o = c.o; changed++; }
      });
      if (changed) state.clock = cleanClock(state.clock);
      return changed;
    }
    // If the shop clock runs on this same phone, pick its times up directly
    function syncLocalClock() {
      try {
        const s = JSON.parse(lsGet(CLOCK_KEY));
        if (s && Array.isArray(s.log) && mergeClock(s.log)) save();
      } catch (e) { /* no clock on this device */ }
    }

    // ---------- Staff profile ----------
    function profileView(p) {
      const out = [];
      const year = new Date().getFullYear();
      out.push(h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "back-team", onclick: () => { profile = null; render(); } }, "‹ All staff"));

      // Details
      out.push(h("div", { class: "card", style: "margin-top:14px" },
        h("h2", {}, p.name),
        h("div", { class: "row" },
          h("label", { class: "field" }, h("span", { class: "small muted" }, "Role"),
            h("input", { type: "text", value: p.role, maxlength: "40", placeholder: "e.g. Pizza artist", oninput: (e) => { p.role = e.target.value.slice(0, 40); save(); } })),
          h("label", { class: "field" }, h("span", { class: "small muted" }, "Started on"),
            h("input", { type: "date", value: p.start, max: today(), onchange: (e) => { p.start = isISO(e.target.value) ? e.target.value : ""; save(); } })))));

      // Pay & increases
      const cur = rateOn(p, today());
      const amountIn = h("input", { type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Amount in rand", "aria-label": "New pay rate in rand" });
      const fromIn = h("input", { type: "date", value: today(), "aria-label": "From this date" });
      const noteIn = h("input", { type: "text", maxlength: "80", placeholder: "Note, e.g. yearly increase", "aria-label": "Note" });
      const history = p.rates.slice().reverse();
      out.push(h("div", { class: "card" },
        h("h3", {}, "💰 Pay"),
        h("div", { class: "row" },
          h("label", { class: "field" }, h("span", { class: "small muted" }, "Paid"),
            h("select", { value: p.payType, "data-key": "paytype", onchange: (e) => { p.payType = e.target.value; save(); render(); } },
              Object.entries(PAY_TYPES).map(([v, l]) => h("option", { value: v }, l)))),
          h("div", { class: "field" }, h("span", { class: "small muted" }, "Rate today"),
            h("strong", { class: "big" }, cur ? `${rands(cur.amount)} ${PAY_TYPES[p.payType]}` : "Not set yet"))),
        h("p", { class: "label" }, p.rates.length ? "Give an increase" : "Set their pay rate"),
        h("div", { class: "row" }, amountIn, fromIn),
        h("div", { class: "row", style: "margin-top:8px" }, noteIn,
          h("button", { class: "btn", type: "button", "data-key": "add-rate", onclick: () => {
            const amount = cleanMoney(amountIn.value);
            if (!(amount > 0) || !isISO(fromIn.value)) { amountIn.focus(); return; }
            const prev = rateOn(p, fromIn.value);
            p.rates = p.rates.filter((r) => r.from !== fromIn.value).concat({ from: fromIn.value, amount, note: noteIn.value.slice(0, 80) })
              .sort((a, b) => a.from.localeCompare(b.from));
            save();
            note = prev ? `${p.name}: ${rands(prev.amount)} → ${rands(amount)} from ${longDate(fromIn.value)}.` : "Pay rate saved.";
            render();
          } }, p.rates.length ? "Add increase" : "Save rate")),
        history.length ? h("ul", { class: "history" }, history.map((r, i) => {
          const older = history[i + 1];
          const pct = older ? Math.round(((r.amount - older.amount) / older.amount) * 1000) / 10 : null;
          return h("li", {},
            h("span", { class: "history__date" }, longDate(r.from)),
            h("strong", {}, rands(r.amount)),
            pct == null ? h("span", { class: "tag" }, "Starting rate") : h("span", { class: `tag${pct < 0 ? " tag--warn" : ""}` }, `${pct >= 0 ? "+" : ""}${pct}%`),
            r.note ? h("span", { class: "small muted" }, r.note) : null,
            h("button", { class: "x", type: "button", "aria-label": `Delete the ${rands(r.amount)} rate from ${longDate(r.from)}`, onclick: () => {
              if (!confirm(`Delete the ${rands(r.amount)} rate from ${longDate(r.from)}?`)) return;
              p.rates = p.rates.filter((x) => x !== r);
              save();
              render();
            } }, "×"));
        })) : null));

      // Hours this month
      const pay = payFor(p, payMonth);
      const xDate = h("input", { type: "date", value: today().startsWith(payMonth) ? today() : `${payMonth}-01`, "aria-label": "Date" });
      const xHours = h("input", { type: "number", step: "0.25", inputmode: "decimal", placeholder: "Hours, e.g. 1 or -0.5", "aria-label": "Extra hours (minus for less)" });
      const xNote = h("input", { type: "text", maxlength: "80", placeholder: "Why, e.g. stayed late", "aria-label": "Why" });
      out.push(h("div", { class: "card" },
        h("h3", {}, "⏱️ Hours & shifts"),
        monthNav(payMonth, (m) => { payMonth = m; }, "pm"),
        h("div", { class: "stats" },
          h("div", {}, h("strong", {}, String(pay.count)), h("span", {}, "shifts")),
          h("div", {}, h("strong", {}, hrs(pay.hours)), h("span", {}, "worked")),
          h("div", {}, h("strong", {}, String(pay.leaveDays.length)), h("span", {}, "paid leave days")),
          h("div", {}, h("strong", {}, rands(pay.total)), h("span", {}, "pay this month"))),
        pay.missing ? h("p", { class: "warn" }, "⚠️ Some days have no pay rate yet – set one above.") : null,
        pay.total > 0 ? h("div", { class: "slip" },
          h("div", {}, h("span", {}, "Gross pay"), h("strong", {}, rands(pay.total))),
          h("div", {}, h("span", {}, "UIF (1%)"), h("strong", {}, `− ${rands(pay.uif)}`)),
          h("div", {}, h("span", {}, "PAYE tax (estimate)"), h("strong", {}, `− ${rands(pay.paye)}`)),
          h("div", { class: "slip__net" }, h("span", {}, "Take-home pay"), h("strong", {}, rands(pay.net)))) : null,
        pay.open ? h("p", { class: "warn" }, `⚠️ ${p.name} didn't clock out on ${plural(pay.open, "day")}. Open the list below and add the time they left.`) : null,
        h("p", { class: "small muted" }, `Base ${rands(pay.base)}${pay.bonus ? ` + bonuses ${rands(pay.bonus)}` : ""}. Hours come from the shop clock when they clocked in and out, otherwise from the roster (swaps included), plus any changes below.`),
        pay.shifts.length ? h("details", { open: pay.open > 0 }, h("summary", {}, `See all ${plural(pay.shifts.length, "day")}`),
          h("ul", { class: "history" }, pay.shifts.map(dayRow))) : null,
        h("p", { class: "label" }, "Worked more or less than rostered?"),
        h("div", { class: "row" }, xDate, xHours),
        h("div", { class: "row", style: "margin-top:8px" }, xNote,
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "add-extra", onclick: () => {
            const hours = Number(xHours.value);
            if (!isISO(xDate.value) || !hours || Math.abs(hours) > 24) { xHours.focus(); return; }
            p.extra.push({ id: newId(), date: xDate.value, hours: Math.round(hours * 100) / 100, note: xNote.value.slice(0, 80) });
            save();
            note = `${hours > 0 ? "Added" : "Took off"} ${hrs(Math.abs(hours))} on ${shortDate(xDate.value)}.`;
            render();
          } }, "Add")),
        pay.extra.length ? h("ul", { class: "history" }, pay.extra.map((x) => h("li", {},
          h("span", { class: "history__date" }, shortDate(x.date)), h("strong", {}, `${x.hours > 0 ? "+" : ""}${hrs(x.hours)}`),
          x.note ? h("span", { class: "small muted" }, x.note) : null,
          h("button", { class: "x", type: "button", "aria-label": "Delete this change", onclick: () => { p.extra = p.extra.filter((y) => y !== x); save(); render(); } }, "×")))) : null));

      // Leave
      const b = balances(p, year);
      const lType = h("select", { "aria-label": "Type of leave" }, Object.entries(LEAVE_TYPES).map(([v, l]) => h("option", { value: v }, l)));
      const lFrom = h("input", { type: "date", value: today(), "aria-label": "First day" });
      const lTo = h("input", { type: "date", value: today(), "aria-label": "Last day" });
      const lNote = h("input", { type: "text", maxlength: "80", placeholder: "Note (optional)", "aria-label": "Note" });
      out.push(h("div", { class: "card" },
        h("h3", {}, "🌴 Leave"),
        h("div", { class: "stats" },
          h("div", {}, h("strong", {}, String(Math.max(0, Math.round((b.annualEarned - b.annualTaken) * 10) / 10))), h("span", {}, `annual days left (${b.annualEarned} earned, ${b.annualTaken} taken in ${year})`)),
          h("div", {}, h("strong", {}, String(b.sickTaken)), h("span", {}, `sick days in 3 years (guide: ~${b.sickGuide})`)),
          h("div", {}, h("strong", {}, `${b.familyTaken}/3`), h("span", {}, `family responsibility days in ${year}`))),
        h("p", { class: "small muted" }, "Annual leave builds up at 1 day for every 17 days worked (the BCEA guide). Check anything unusual with your accountant."),
        h("p", { class: "label" }, "Add leave"),
        h("div", { class: "row" }, lType),
        h("div", { class: "row", style: "margin-top:8px" },
          h("label", { class: "field" }, h("span", { class: "small muted" }, "From"), lFrom),
          h("label", { class: "field" }, h("span", { class: "small muted" }, "To"), lTo)),
        h("div", { class: "row", style: "margin-top:8px" }, lNote,
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "add-leave", onclick: () => {
            if (!isISO(lFrom.value) || !isISO(lTo.value) || lTo.value < lFrom.value) { lTo.focus(); return; }
            const removed = addLeave(p, { id: newId(), from: lFrom.value, to: lTo.value, type: lType.value, note: lNote.value.slice(0, 80) });
            note = `${LEAVE_TYPES[lType.value]} saved.${removed ? ` Took ${p.name} off ${plural(removed, "rostered shift")} – fill the open ${removed === 1 ? "spot" : "spots"} on the Roster tab.` : ""}`;
            render();
          } }, "Add leave")),
        p.leave.length ? h("ul", { class: "history" }, p.leave.slice().reverse().map((l) => h("li", {},
          h("span", { class: "history__date" }, l.from === l.to ? longDate(l.from) : `${shortDate(l.from)} – ${longDate(l.to)}`),
          h("span", { class: `tag${l.type === "unpaid" ? " tag--warn" : ""}` }, LEAVE_TYPES[l.type]),
          h("span", { class: "small muted" }, plural(leaveWorkdays(l).length, "work day")),
          l.note ? h("span", { class: "small muted" }, l.note) : null,
          h("button", { class: "x", type: "button", "aria-label": "Delete this leave", onclick: () => {
            if (!confirm("Delete this leave? (It won't put them back on the roster.)")) return;
            removeLeave(p, l);
            render();
          } }, "×")))) : null));

      // Bonuses
      const bAmount = h("input", { type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Amount in rand", "aria-label": "Bonus amount in rand" });
      const bDate = h("input", { type: "date", value: today(), "aria-label": "Date" });
      const bNote = h("input", { type: "text", maxlength: "80", placeholder: "What for, e.g. Christmas bonus", "aria-label": "What for" });
      out.push(h("div", { class: "card" },
        h("h3", {}, "🎁 Bonuses"),
        h("div", { class: "row" }, bAmount, bDate),
        h("div", { class: "row", style: "margin-top:8px" }, bNote,
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "add-bonus", onclick: () => {
            const amount = cleanMoney(bAmount.value);
            if (!(amount > 0) || !isISO(bDate.value)) { bAmount.focus(); return; }
            p.bonuses.push({ id: newId(), date: bDate.value, amount, note: bNote.value.slice(0, 80) });
            p.bonuses.sort((x, y) => x.date.localeCompare(y.date));
            save();
            note = `Bonus of ${rands(amount)} added to ${monthLabel(bDate.value.slice(0, 7))} pay.`;
            render();
          } }, "Add bonus")),
        p.bonuses.length ? h("ul", { class: "history" }, p.bonuses.slice().reverse().map((x) => h("li", {},
          h("span", { class: "history__date" }, longDate(x.date)), h("strong", {}, rands(x.amount)),
          x.note ? h("span", { class: "small muted" }, x.note) : null,
          h("button", { class: "x", type: "button", "aria-label": "Delete this bonus", onclick: () => {
            if (!confirm(`Delete the ${rands(x.amount)} bonus?`)) return;
            p.bonuses = p.bonuses.filter((y) => y !== x);
            save();
            render();
          } }, "×")))) : h("p", { class: "small muted" }, "No bonuses yet.")));
      return out;
    }

    // ---------- Pay tab: everyone's pay for a month ----------
    function payTab() {
      const out = [monthNav(payMonth, (m) => { payMonth = m; }, "pay")];
      if (!state.people.length) {
        out.push(card(h("p", {}, "Add your team first."), h("button", { class: "btn", type: "button", onclick: () => go("team") }, "Add your team")));
        return out;
      }
      const rows = state.people.slice().sort(byName).map((p) => ({ p, pay: payFor(p, payMonth), paid: paidEntry(p.name, payMonth) }));
      const total = rows.reduce((n, r) => n + r.pay.total, 0);
      const paidTotal = rows.reduce((n, r) => n + (r.paid ? r.paid.amount : 0), 0);
      const sum = (k) => Math.round(rows.reduce((n, r) => n + r.pay[k], 0) * 100) / 100;
      const sarsDue = Math.round((sum("paye") + sum("uif") + sum("uifEmployer")) * 100) / 100;
      const sarsPaid = paidEntry("SARS", payMonth);
      out.push(h("div", { class: "card" },
        h("div", { class: "stats" },
          h("div", {}, h("strong", {}, rands(total)), h("span", {}, "gross staff pay")),
          h("div", {}, h("strong", {}, rands(sum("net"))), h("span", {}, `take-home (${rands(paidTotal)} paid)`)),
          h("div", {}, h("strong", {}, String(rows.reduce((n, r) => n + r.pay.count, 0))), h("span", {}, "shifts")),
          h("div", {}, h("strong", {}, hrs(rows.reduce((n, r) => n + r.pay.hours, 0))), h("span", {}, "hours")))));
      if (sarsDue > 0 || sarsPaid) {
        out.push(h("div", { class: "card" },
          h("h3", {}, "🏛️ For SARS this month"),
          h("div", { class: "slip" },
            h("div", {}, h("span", {}, "PAYE (estimate)"), h("strong", {}, rands(sum("paye")))),
            h("div", {}, h("span", {}, "UIF – staff 1%"), h("strong", {}, rands(sum("uif")))),
            h("div", {}, h("span", {}, "UIF – The Nose 1%"), h("strong", {}, rands(sum("uifEmployer")))),
            h("div", { class: "slip__net" }, h("span", {}, "Total to pay SARS"), h("strong", {}, rands(sarsDue)))),
          h("p", { class: "small muted" }, `Declared and paid on the EMP201 by the 7th of ${monthLabel(addMonths(payMonth, 1))}. PAYE uses the ${PAYROLL.taxYear} tax tables – check them every March.`),
          h("div", { class: "row", style: "margin-top:10px" }, paidButton({ name: "SARS" }, payMonth, { net: sarsDue, total: sarsDue }, sarsPaid))));
      }
      if (rows.some((r) => r.pay.missing)) out.push(h("div", { class: "card card--warn" }, h("p", {}, "⚠️ Some people have no pay rate yet. Tap their name to set it.")));
      const openRows = rows.filter((r) => r.pay.open);
      if (openRows.length) {
        out.push(h("div", { class: "card card--warn" }, h("p", {}, `⚠️ Forgot to clock out: ${openRows.map((r) => `${r.p.name} (${r.pay.open})`).join(", ")}. Their rostered hours are used until you tap their name and add the time they left.`)));
      }
      out.push(h("div", { class: "card" }, rows.map(({ p, pay, paid }) => h("div", { class: "payrow" },
        h("button", { class: "payrow__name", type: "button", onclick: () => { profile = p.name; go("team"); window.scrollTo(0, 0); } },
          h("strong", {}, p.name), h("span", { class: "small muted" }, `${plural(pay.count, "shift")} · ${hrs(pay.hours)}${pay.leaveDays.length ? ` · ${plural(pay.leaveDays.length, "leave day")}` : ""}${pay.bonus ? ` · bonus ${rands(pay.bonus)}` : ""}`)),
        h("div", { class: "payrow__amount" }, pay.missing ? h("strong", {}, "No rate") : [h("strong", {}, rands(pay.net)), h("span", { class: "small muted" }, `of ${rands(pay.total)}`)]),
        paidButton(p, payMonth, pay, paid)))));
      out.push(h("div", { class: "row" },
        h("button", { class: "btn", type: "button", "data-key": "pay-csv", onclick: () => downloadCsv(`The Nose staff pay - ${monthLabel(payMonth)}.csv`, [
          ["Name", "Role", "Paid", "Rate today (R)", "Shifts", "Hours", "Paid leave days", "Base pay (R)", "Bonuses (R)", "Gross (R)", "UIF staff (R)", "UIF employer (R)", "PAYE estimate (R)", "Take-home (R)", "Marked paid on"],
          ...rows.map(({ p, pay, paid }) => {
            const r = rateOn(p, today());
            return [p.name, p.role, PAY_TYPES[p.payType], r ? r.amount.toFixed(2) : "", pay.count, pay.hours, pay.leaveDays.length, pay.base.toFixed(2), pay.bonus.toFixed(2), pay.total.toFixed(2), pay.uif.toFixed(2), pay.uifEmployer.toFixed(2), pay.paye.toFixed(2), pay.net.toFixed(2), paid ? paid.date : ""];
          }),
          ["Total", "", "", "", "", "", "", "", "", total.toFixed(2), sum("uif").toFixed(2), sum("uifEmployer").toFixed(2), sum("paye").toFixed(2), sum("net").toFixed(2), ""],
        ]) }, "⬇ Download spreadsheet")));
      out.push(h("p", { class: "small muted", style: "margin-top:16px" }, "UIF and PAYE here are a guide. Register The Nose for PAYE & UIF with SARS, and have your accountant (or a payroll app like SimplePay) check the first month and do payslips."));
      return out;
    }

    function paidButton(p, mk, pay, paid) {
      if (paid) {
        return h("button", { class: "btn btn--small paid", type: "button", "aria-label": `${p.name} paid ${rands(paid.amount)} on ${longDate(paid.date)}. Tap to undo.`, onclick: () => {
          if (!confirm(`Undo "paid" for ${p.name}?`)) return;
          undoPaid(paid);
          render();
        } }, `✓ Paid ${shortDate(paid.date).slice(4)}`);
      }
      if (!(pay.net > 0)) return h("span", { class: "small muted" }, "—");
      return h("button", { class: "btn btn--small btn--ghost", type: "button", "data-key": `paid-${p.name}`, onclick: () => {
        if (!confirm(`Mark ${p.name === "SARS" ? "SARS" : p.name} as paid ${rands(pay.net)} for ${monthLabel(mk)}?`)) return;
        markPaid(p, mk, pay.net);
        render();
      } }, "Mark paid");
    }

    // ---------- Money: spending tracker ----------
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let listening = false;
    let rec = null;
    let spendText = "";
    let spendDraft = null;

    function toggleMic() {
      if (listening && rec) { rec.stop(); return; }
      try {
        rec = new SR();
        rec.lang = "en-ZA";
        rec.interimResults = true;
        rec.continuous = false;
        const before = spendText.trim() ? `${spendText.trim()} ` : "";
        rec.onresult = (e) => {
          spendText = before + [...e.results].map((r) => r[0].transcript).join(" ");
          const box = app.querySelector("#spend-text");
          if (box) box.value = spendText;
        };
        rec.onerror = (e) => {
          note = e.error === "not-allowed" || e.error === "service-not-allowed"
            ? "The microphone is blocked. Allow it for this page, or tap the 🎤 on your keyboard instead."
            : "I didn't catch that. Try again, or type it.";
        };
        rec.onend = () => {
          listening = false;
          rec = null;
          if (spendText.trim()) spendDraft = parseSpend(spendText);
          render();
        };
        rec.start();
        listening = true;
      } catch (err) {
        listening = false;
        note = "Talking doesn't work in this browser – tap the 🎤 on your keyboard instead.";
      }
      render();
    }

    function moneyView(simple) {
      const out = [];
      const box = h("textarea", { id: "spend-text", class: "spend-box", rows: "3", placeholder: "e.g. Makro R1250 flour and cheese", value: spendText, oninput: (e) => { spendText = e.target.value; } });
      out.push(h("div", { class: "card card--spend" },
        h("h2", {}, "What did you spend?"),
        h("p", { class: "muted" }, SR
          ? "Tap 🎤 Talk and say it – or type it. Say how much and what it was for."
          : "Type it, or tap the 🎤 on your keyboard and say it. Say how much and what it was for."),
        h("label", { for: "spend-text", class: "sr-only" }, "What did you spend?"),
        box,
        h("div", { class: "row spend-actions" },
          SR ? h("button", { class: `btn btn--big btn--mic${listening ? " is-on" : ""}`, type: "button", "data-key": "mic", "aria-pressed": String(listening), onclick: toggleMic }, listening ? "⏹ Done talking" : "🎤 Talk") : null,
          h("button", { class: "btn btn--big btn--ghost", type: "button", "data-key": "next", onclick: () => {
            if (!spendText.trim()) { box.focus(); return; }
            spendDraft = parseSpend(spendText);
            render();
          } }, "Next →"))));
      if (spendDraft) out.push(draftCard());
      out.push(staffPayCard(simple));
      out.push(monthMoneyCard());
      return out;
    }

    function draftCard() {
      const d = spendDraft;
      return h("div", { class: "card card--note", id: "draft" },
        h("h2", {}, "Is this right?"),
        h("label", { class: "label", for: "draft-amount" }, "How much (R)"),
        h("input", { type: "number", id: "draft-amount", class: "big-input", inputmode: "decimal", step: "0.01", min: "0", value: d.amount != null ? String(d.amount) : "", oninput: (e) => { d.amount = cleanMoney(e.target.value); } }),
        h("p", { class: "label" }, "What was it for? Tap one"),
        h("div", { class: "cats" }, CATEGORIES.map((c) => h("button", { type: "button", class: "cat", "data-key": `cat-${c.id}`, "aria-pressed": String(d.cat === c.id), onclick: () => { d.cat = c.id; render(); } }, `${c.icon} ${c.label}`))),
        h("label", { class: "label", for: "draft-note" }, "Note"),
        h("input", { type: "text", id: "draft-note", value: d.note, maxlength: "160", oninput: (e) => { d.note = e.target.value; } }),
        h("label", { class: "label", for: "draft-date" }, "Date"),
        h("input", { type: "date", id: "draft-date", value: d.date, max: today(), onchange: (e) => { if (isISO(e.target.value)) d.date = e.target.value; } }),
        h("div", { class: "row", style: "margin-top:20px" },
          h("button", { class: "btn btn--big", type: "button", "data-key": "save-spend", onclick: () => {
            if (!(d.amount > 0)) { note = "Please put in how much it was."; render(); return; }
            const e = { id: newId(), date: d.date, amount: d.amount, cat: d.cat, note: String(d.note || "").slice(0, 160), staff: "", month: "" };
            state.money.push(e);
            save();
            spendDraft = null;
            spendText = "";
            moneyMonth = e.date.slice(0, 7);
            note = `Saved ✓ ${rands(e.amount)} – ${catOf(e.cat).label}`;
            render();
            window.scrollTo(0, 0);
          } }, "✓ Save"),
          h("button", { class: "btn btn--big btn--ghost", type: "button", onclick: () => { spendDraft = null; render(); } }, "Cancel")));
    }

    function staffPayCard(simple) {
      const mk = moneyMonth;
      const rows = state.people.slice().sort(byName)
        .map((p) => ({ p, pay: payFor(p, mk), paid: paidEntry(p.name, mk) }))
        .filter((r) => r.pay.total > 0 || r.paid);
      return h("div", { class: "card" },
        h("h2", {}, `👩‍🍳 Staff pay – ${monthLabel(mk)}`),
        rows.length
          ? h("div", {}, rows.map(({ p, pay, paid }) => h("div", { class: "payrow" },
            h("div", { class: "payrow__name" }, h("strong", {}, p.name), h("span", { class: "small muted" }, `${plural(pay.count, "shift")} · ${hrs(pay.hours)}`)),
            h("strong", { class: "payrow__amount" }, rands(paid ? paid.amount : pay.net)),
            paidButton(p, mk, pay, paid))))
          : h("p", { class: "muted" }, simple
            ? "Nothing to pay yet for this month."
            : "Nothing worked out yet – set pay rates on each person's profile (Team tab)."),
        h("p", { class: "small muted", style: "margin-top:10px" }, "Tap “Mark paid” when you've paid someone – it's added to the spending below."));
    }

    function monthMoneyCard() {
      const mk = moneyMonth;
      const list = state.money.filter((e) => e.date.startsWith(mk)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
      const total = list.reduce((n, e) => n + e.amount, 0);
      const byCat = CATEGORIES.map((c) => ({ c, sum: list.filter((e) => e.cat === c.id).reduce((n, e) => n + e.amount, 0) }))
        .filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum);
      const top = Math.max(1, ...byCat.map((x) => x.sum));
      const days = [...new Set(list.map((e) => e.date))];
      return h("div", { class: "card" },
        monthNav(mk, (m) => { moneyMonth = m; }, "money"),
        h("div", { class: "stats" },
          h("div", {}, h("strong", {}, rands(total)), h("span", {}, "spent this month")),
          h("div", {}, h("strong", {}, String(list.length)), h("span", {}, list.length === 1 ? "entry" : "entries"))),
        byCat.length ? h("div", { class: "fair", style: "margin:18px 0" }, byCat.map(({ c, sum }) => h("div", { class: "fair__row" },
          h("span", { class: "fair__name" }, `${c.icon} ${c.label}`),
          h("span", { class: "small muted" }, rands(sum)),
          h("span", { class: "bar", "aria-hidden": "true" }, h("span", { style: `width:${(sum / top) * 100}%` }))))) : h("p", { class: "muted" }, "Nothing written down for this month yet."),
        days.map((ds) => h("div", { class: "spend-day" },
          h("h3", {}, shortDate(ds)),
          list.filter((e) => e.date === ds).map((e) => h("div", { class: "spend" },
            h("span", { class: "spend__icon", "aria-hidden": "true" }, catOf(e.cat).icon),
            h("div", { class: "spend__what" }, h("span", {}, e.note || catOf(e.cat).label), h("span", { class: "small muted" }, catOf(e.cat).label)),
            h("strong", {}, rands(e.amount)),
            h("button", { class: "x", type: "button", "aria-label": `Delete ${rands(e.amount)} ${e.note}`, onclick: () => {
              if (!confirm(`Delete ${rands(e.amount)} – ${e.note || catOf(e.cat).label}?`)) return;
              state.money = state.money.filter((x) => x !== e);
              save();
              note = "Deleted.";
              render();
            } }, "×"))))),
        h("div", { class: "row", style: "margin-top:18px" },
          h("button", { class: "btn", type: "button", "data-key": "money-csv", onclick: () => downloadCsv(`The Nose spending - ${monthLabel(mk)}.csv`, [
            ["Date", "Category", "What", "Amount (R)", "Staff", "Pay for month"],
            ...list.slice().reverse().map((e) => [e.date, catOf(e.cat).label, e.note, e.amount.toFixed(2), e.staff, e.month ? monthLabel(e.month) : ""]),
            ["", "", "Total", total.toFixed(2), "", ""],
          ]) }, "⬇ Download spreadsheet"),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "money-csv-all", onclick: () => downloadCsv("The Nose spending - everything.csv", [
            ["Date", "Category", "What", "Amount (R)", "Staff", "Pay for month"],
            ...state.money.slice().sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.date, catOf(e.cat).label, e.note, e.amount.toFixed(2), e.staff, e.month ? monthLabel(e.month) : ""]),
          ]) }, "Everything")));
    }

    // Dad's simple page (money.html): just the money, big and clear
    function renderMoneyPage() {
      paint(app, () => {
        const parts = [
          h("h1", {}, "Money"),
          h("p", { class: "lead" }, "Write down what you spend – or just say it. Saved on this phone."),
          note ? h("div", { class: "toast", role: "status" }, note) : null,
          moneyView(true),
          h("p", { class: "center", style: "margin-top:24px" }, h("a", { href: "roster.html", class: "btn btn--ghost" }, "Staff roster & pay →")),
        ];
        note = "";
        return parts;
      });
      if (spendDraft) { const d = app.querySelector("#draft"); if (d && !document.activeElement.closest("#draft")) d.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }

    function render() {
      if (document.body.dataset.view === "money") { renderMoneyPage(); return; }
      paint(app, () => {
        const parts = [
          h("h1", {}, "Staff roster"),
          h("p", { class: "lead" }, "Everyone sends their days, the month fills itself in fairly, and swaps get sorted on WhatsApp. Saved on this device only."),
          note ? h("div", { class: "toast", role: "status" }, note) : null,
          incomingCard(),
          h("div", { class: "tabs", role: "tablist", "aria-label": "Roster sections" },
            [["roster", "Roster"], ["team", `Team (${state.people.length})`], ["pay", "Pay"], ["money", "Money"]].map(([id, label]) =>
              h("button", { type: "button", role: "tab", "data-key": `tab-${id}`, "aria-selected": String(tab === id || (id === "roster" && tab === "shifts")), onclick: () => { profile = null; go(id); } }, label))),
          tab === "roster" ? h("p", { class: "center", style: "margin:-6px 0 14px" }, h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "open-shifts", onclick: () => go("shifts") }, "⚙ Shift times")) : null,
          h("section", { role: "tabpanel" },
            tab === "roster" ? rosterTab()
              : tab === "team" ? (profile && person(profile) ? profileView(person(profile)) : teamTab())
                : tab === "pay" ? payTab()
                  : tab === "money" ? moneyView(false)
                    : shiftsTab()),
        ];
        note = "";
        return parts;
      });
    }

    window.addEventListener("hashchange", () => { incoming = readIncoming(); render(); window.scrollTo(0, 0); });
    syncLocalClock();
    // roster.html and money.html share the same records: pick up changes made in the other page
    window.addEventListener("storage", (e) => {
      if (e.key === CLOCK_KEY) { syncLocalClock(); render(); return; }
      if (e.key !== KEY || !e.newValue) return;
      try { const s2 = sanitize(JSON.parse(e.newValue)); if (s2) { state = s2; render(); } } catch (err) { /* ignore */ }
    });
    render();
  }

  // ============================================================
  // Staff page (shifts.html)
  // ============================================================
  function staff(app) {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get("r")) {
      let data = null;
      try { data = cleanRoster(fromB64(p.get("r"))); } catch (e) { data = null; }
      if (data) { rosterView(app, data); return; }
      app.replaceChildren(h("h1", {}, "Hmm, that didn't work"),
        h("p", { class: "lead" }, "That roster link didn't open properly or is an old one. Ask for the latest link."));
      return;
    }
    availForm(app);
  }

  function cleanRoster(r) {
    if (!r || r.v !== 2 || !isMonth(r.m) || !Array.isArray(r.e) || typeof r.a !== "object") return null;
    const times = r.t && typeof r.t === "object" ? r.t : {};
    const start = monthStart(r.m);
    const entries = r.e
      .filter((x) => Array.isArray(x) && x.length >= 4)
      .map(([dom, id, names, need]) => {
        const date = new Date(start.getFullYear(), start.getMonth(), Number(dom));
        return {
          key: `${iso(date)}|${Number(id)}`,
          id: Number(id),
          date,
          ds: iso(date),
          wd: wdOf(date),
          time: String(times[id] || "").slice(0, 30),
          names: Array.isArray(names) ? names.map(cleanName).filter(Boolean) : [],
          need: Math.max(0, Math.min(9, Number(need) || 0)),
        };
      })
      .filter((x) => Number.isInteger(x.id) && monthOf(x.date) === r.m)
      .sort((a, b) => a.date - b.date || a.time.localeCompare(b.time));
    const avail = {};
    Object.entries(r.a).forEach(([n, d]) => { const name = cleanName(n); if (name) avail[name] = cleanDays(String(d).split("")); });
    const max = {};
    Object.entries(r.x && typeof r.x === "object" ? r.x : {}).forEach(([n, m]) => { if (Number.isInteger(m) && m > 0) max[cleanName(n)] = m; });
    const off = {};
    Object.entries(r.o && typeof r.o === "object" ? r.o : {}).forEach(([n, d]) => { if (Array.isArray(d)) off[cleanName(n)] = d.map(Number); });
    return { m: r.m, entries, avail, max, off };
  }

  function availForm(app) {
    let name = lsGet("nose-staff-name") || "";
    let days = [];
    let off = [];
    try { days = cleanDays(JSON.parse(lsGet("nose-staff-days") || "[]")); } catch (e) { days = []; }
    try { off = cleanDates(JSON.parse(lsGet("nose-staff-off") || "[]")).filter((d) => d >= today()); } catch (e) { off = []; }
    let max = "";
    let error = "";

    const message = () => {
      const n = cleanName(name);
      const link = `${pageUrl("roster.html")}#add=${toB64({ n, d: days, m: max ? Number(max) : null, o: off })}`;
      return [
        "Hi! Here are my days for the roster 🍕",
        `Name: ${n}`,
        `Days I can work: ${daysText(days)}`,
        max ? `Most shifts a week: ${max}` : null,
        off.length ? `Dates I can't work: ${off.map(shortDate).join(", ")}` : null,
        "",
        "Tap to add me to the roster:",
        link,
      ].filter((x) => x !== null).join("\n");
    };

    function render() {
      paint(app, () => {
        const send = waButton("Send on WhatsApp", message(), { class: "btn btn--big", "data-key": "send", onclick: (e) => {
          if (!cleanName(name)) { e.preventDefault(); error = "Pop your name in first."; render(); app.querySelector("#staff-name").focus(); return; }
          if (!days.length) { e.preventDefault(); error = "Tick at least one day you can work."; render(); return; }
          lsSet("nose-staff-name", cleanName(name));
          lsSet("nose-staff-days", JSON.stringify(days));
          lsSet("nose-staff-off", JSON.stringify(off));
        } });
        const input = h("input", { type: "text", id: "staff-name", value: name, maxlength: String(MAX_NAME), autocomplete: "given-name", placeholder: "Your first name",
          oninput: (e) => { name = e.target.value; send.href = waUrl(message()); } });
        return [
          h("div", { class: "hello" },
            h("img", { class: "hello__pizza", src: "images/pizza-toss.png", alt: "", width: "72", height: "72" }),
            h("h1", {}, "When can you work?")),
          h("p", { class: "lead" }, "Tick the days you can usually work and send them to the manager. Nothing is saved online – this just writes the WhatsApp message for you."),
          h("div", { class: "card" },
            h("label", { for: "staff-name", class: "label" }, "Your name"),
            input,
            h("p", { class: "label", id: "staff-days" }, "Days you can work"),
            h("div", { class: "days", role: "group", "aria-labelledby": "staff-days" },
              DAYS.map((dn, d) => h("button", {
                type: "button", class: "day", "data-key": `day-${d}`, "aria-label": DAYS_LONG[d], "aria-pressed": String(days.includes(d)),
                onclick: () => { days = days.includes(d) ? days.filter((x) => x !== d) : cleanDays([...days, d]); error = ""; render(); },
              }, dn))),
            h("label", { class: "label", for: "staff-max" }, "Most shifts you'd like a week"),
            h("select", { id: "staff-max", "data-key": "max", value: max, onchange: (e) => { max = e.target.value; send.href = waUrl(message()); } },
              h("option", { value: "" }, "As many as you can give me"),
              [1, 2, 3, 4, 5, 6].map((n) => h("option", { value: String(n) }, String(n)))),
            h("p", { class: "label" }, "Any dates you can't work? (optional)"),
            datesOff(off, (list) => { off = list; render(); }, "off", "Add a date you can't work"),
            error ? h("p", { class: "error", role: "alert" }, error) : null,
            h("div", { class: "row send-row" }, send)),
          h("p", { class: "small muted center" }, "Your days change? Just send it again."),
        ];
      });
    }
    render();
  }

  // A calendar file of someone's shifts, with a reminder an hour before each one
  function shiftsIcs(name, entries) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const at = (date, mins) => {
      const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, mins);
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    };
    const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const who = name.toLowerCase().replace(/[^a-z0-9]/g, "") || "staff";
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//The Nose Pizza//Roster//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:The Nose shifts"];
    entries.forEach((e) => {
      const t = shiftClock(e.time);
      lines.push("BEGIN:VEVENT", `UID:${e.key.replace("|", "-")}-${who}@thenosepizza.co.za`, `DTSTAMP:${stamp}`);
      if (t) lines.push(`DTSTART:${at(e.date, t.start)}`, `DTEND:${at(e.date, t.end)}`);
      else lines.push(`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(addDays(e.date, 1))}`);
      lines.push("SUMMARY:🍕 Shift at The Nose", "LOCATION:155 Main Road\\, Walmer\\, Gqeberha",
        "DESCRIPTION:Remember to clock in at the counter when you arrive.",
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Shift at The Nose", t ? "TRIGGER:-PT1H" : "TRIGGER:PT8H", "END:VALARM", "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return `${lines.join("\r\n")}\r\n`;
  }
  function addToCalendar(name, entries, mk) {
    const url = URL.createObjectURL(new Blob([shiftsIcs(name, entries)], { type: "text/calendar;charset=utf-8" }));
    // iPhones open the file straight into Calendar; other phones download it, then tap to add
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const a = h("a", ios ? { href: url } : { href: url, download: `the-nose-shifts-${mk}.ics` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function rosterView(app, R) {
    const names = [...new Set([...Object.keys(R.avail), ...R.entries.flatMap((e) => e.names)])].sort((a, b) => a.localeCompare(b));
    let me = lsGet("nose-staff-me") || "";
    if (!names.includes(me)) me = "";
    let helpFor = null;
    let cover = "";
    const counts = {};
    R.entries.forEach((e) => e.names.forEach((n) => { counts[n] = (counts[n] || 0) + 1; }));
    const when = (e) => `${dayLabel(e.date)}${e.time ? ` (${e.time})` : ""}`;
    const isOld = monthOf(new Date()) > R.m;
    const weekCount = (n, date) => {
      const wk = iso(mondayOf(date));
      return R.entries.filter((e) => iso(mondayOf(e.date)) === wk && e.names.includes(n)).length;
    };
    const full = (n, date) => (R.max[n] && weekCount(n, date) >= R.max[n] ? 1 : 0);

    function helpPanel(e) {
      const working = new Set(R.entries.filter((x) => x.ds === e.ds).flatMap((x) => x.names));
      const free = Object.keys(R.avail)
        .filter((n) => n !== me && R.avail[n].includes(e.wd) && !(R.off[n] || []).includes(e.date.getDate()) && !working.has(n))
        .sort((a, b) => full(a, e.date) - full(b, e.date) || (counts[a] || 0) - (counts[b] || 0));
      const others = names.filter((n) => n !== me && !e.names.includes(n) && !free.includes(n));
      const ask = `Hi team 🍕 Can anyone cover my shift on ${when(e)}?${free.length ? ` ${listJoin(free)} – the roster says you're free that day 🙏` : " 🙏"}`;

      const swapText = () => [
        "Shift swap 🍕",
        `${cover} is covering my shift on ${when(e)}.`,
        `– ${me}`,
        "",
        "Tap to update the roster:",
        `${pageUrl("roster.html")}#swap=${toB64({ m: R.m, k: e.key, f: me, t: cover })}`,
      ].join("\n");
      const tell = waButton("Tell the manager", cover ? swapText() : "", { class: "btn btn--ghost", "data-key": "tell", onclick: (ev) => {
        if (!cover) { ev.preventDefault(); app.querySelector("#cover").focus(); }
      } });
      const opt = (n) => h("option", { value: n }, n);

      return h("div", { class: "help" },
        h("p", {}, free.length
          ? "No stress, it happens. These people are free that day and not working yet:"
          : "No stress, it happens. Nobody else is marked free that day, so let the manager know as soon as you can."),
        free.length ? h("ul", { class: "free-list" }, free.map((n) => h("li", {}, h("strong", {}, n),
          ` · ${plural(counts[n] || 0, "shift")} this month${full(n, e.date) ? " (asked for no more that week)" : ""}`))) : null,
        h("div", { class: "row" }, waButton("Ask the staff group", ask)),
        h("label", { class: "label", for: "cover" }, "Found someone to cover?"),
        h("div", { class: "row" },
          h("select", { id: "cover", "data-key": "cover", value: cover, onchange: (ev) => {
            cover = ev.target.value;
            tell.href = cover ? waUrl(swapText()) : waUrl("");
          } },
            h("option", { value: "" }, "Choose who's covering"),
            free.length ? h("optgroup", { label: "Free that day" }, free.map(opt)) : null,
            others.length ? h("optgroup", { label: "Everyone else" }, others.map(opt)) : null),
          tell),
        h("p", { class: "small muted" }, "The manager taps the link in your message and the roster updates."));
    }

    function render() {
      paint(app, () => {
        const mine = R.entries.filter((e) => e.names.includes(me));
        const upcoming = mine.filter((e) => e.ds >= today());
        const out = [
          h("h1", {}, "The roster"),
          h("p", { class: "lead" }, monthLabel(R.m)),
          isOld ? h("div", { class: "card card--warn" }, h("p", {}, "This roster is for a month that's over. Ask for the latest one.")) : null,
          h("div", { class: "card" },
            h("label", { class: "label", for: "me" }, "Who are you?"),
            h("select", { id: "me", "data-key": "me", value: me, onchange: (ev) => {
              me = ev.target.value;
              lsSet("nose-staff-me", me);
              helpFor = null;
              cover = "";
              render();
            } }, h("option", { value: "" }, "Pick your name"), names.map((n) => h("option", { value: n }, n)))),
        ];

        if (me) {
          const list = isOld ? mine : upcoming;
          out.push(h("div", { class: "card card--mine" },
            h("h2", {}, list.length ? `Your shifts, ${me}` : `No ${isOld ? "" : "more "}shifts for you this month, ${me}`),
            list.length ? h("p", { class: "small muted" }, `${plural(mine.length, "shift")} in ${monthLabel(R.m).split(" ")[0]}`) : null,
            !isOld && upcoming.length ? h("div", { class: "cal" },
              h("button", { class: "btn", type: "button", "data-key": "calendar", onclick: () => addToCalendar(me, upcoming, R.m) }, "📅 Add my shifts to my calendar"),
              h("p", { class: "small muted" }, "Your phone reminds you an hour before each shift. If the roster changes, tap again.")) : null,
            list.map((e) => h("div", { class: "mine" },
              h("div", { class: "mine__row" },
                h("strong", {}, when(e)),
                h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": `cant-${e.key}`, "aria-expanded": String(helpFor === e.key),
                  onclick: () => { helpFor = helpFor === e.key ? null : e.key; cover = ""; render(); } }, "Can't make it?")),
              helpFor === e.key ? helpPanel(e) : null))));
        }

        const multi = new Set(R.entries.map((e) => e.ds)).size < R.entries.length;
        weeksOf(monthDates(R.m)).forEach((wk) => {
          const rows = R.entries.filter((e) => iso(mondayOf(e.date)) === wk.key);
          if (!rows.length) return;
          out.push(h("div", { class: "card day-card" },
            h("h3", {}, `Week of ${dayLabel(parseISO(wk.key))}`),
            rows.map((e) => {
              const open = e.need - e.names.length;
              return h("div", { class: `shift${e.ds < today() ? " shift--past" : ""}` },
                h("div", { class: "shift__time" }, dayLabel(e.date), multi && e.time ? h("span", { class: "shift__sub" }, e.time) : null),
                h("div", { class: "shift__people" },
                  e.names.map((n) => h("span", { class: `chip chip--plain${n === me ? " chip--me" : ""}` }, n)),
                  open > 0 ? h("span", { class: "chip chip--open" }, plural(open, "open spot")) : null));
            })));
        });
        return out;
      });
    }
    render();
  }

  // ============================================================
  // Shop clock (clock.html) – stays on a phone or tablet at the counter
  // ============================================================
  function clockStation(app) {
    const blankClock = () => ({ v: 1, staff: [], pins: {}, boss: "", log: [], sent: "" });
    let st = (() => {
      try {
        const s = JSON.parse(lsGet(CLOCK_KEY));
        if (s && Array.isArray(s.staff)) {
          return {
            v: 1,
            staff: [...new Set(s.staff.map(cleanName).filter(Boolean))],
            pins: s.pins && typeof s.pins === "object" ? s.pins : {},
            boss: typeof s.boss === "string" ? s.boss : "",
            log: cleanClock(s.log).map(({ n, d, i, o }) => ({ n, d, i, o })),
            sent: isISO(s.sent) ? s.sent : "",
          };
        }
      } catch (e) { /* start fresh */ }
      return blankClock();
    })();
    const save = () => lsSet(CLOCK_KEY, JSON.stringify(st));
    const pinKey = (n) => n.toLowerCase();

    let screen = { name: "home" }; // home | pin | done | boss | setup
    let entry = "";
    let firstPin = "";
    let message = "";
    let doneTimer = null;
    let setupNames = null;

    // Setup link from the roster: #setup=...
    (() => {
      const p = new URLSearchParams(location.hash.slice(1));
      if (!p.get("setup")) return;
      try {
        const d = fromB64(p.get("setup"));
        const names = [...new Set((Array.isArray(d.s) ? d.s : []).map(cleanName).filter(Boolean))];
        if (names.length) setupNames = names;
      } catch (e) { message = "That setup link didn't open properly. Send it again from the roster."; }
      history.replaceState(null, "", location.pathname + location.search);
    })();
    if (setupNames) screen = st.boss ? { name: "pin", who: "boss", then: "setup" } : { name: "setup" };

    // Someone's open clock-in (no clock-out yet), if it's from the last 16 hours
    function openFor(n) {
      const last = st.log.filter((c) => sameName(c.n, n)).slice(-1)[0];
      if (!last || last.o) return null;
      const started = parseISO(last.d);
      started.setMinutes(hmMin(last.i));
      return Date.now() - started.getTime() < 16 * 3600 * 1000 ? last : null;
    }
    const sinceText = (c) => (c.d === today() ? c.i : `${shortDate(c.d)} ${c.i}`);
    const durText = (c) => { const m = Math.round(clockHours(c) * 60); return `${Math.floor(m / 60)} h ${pad(m % 60)} min`; };

    function goHome() {
      clearTimeout(doneTimer);
      screen = { name: "home" };
      entry = "";
      firstPin = "";
      render();
    }

    function act(n) {
      const open = openFor(n);
      if (open) {
        open.o = nowHM();
        screen = { name: "done", n, c: open, out: true };
      } else {
        const c = { n, d: today(), i: nowHM(), o: "" };
        if (st.log.some((x) => clockKey(x) === clockKey(c))) { goHome(); return; } // double tap in the same minute
        st.log.push(c);
        screen = { name: "done", n, c, out: false };
      }
      st.log = st.log.slice(-3000);
      save();
      clearTimeout(doneTimer);
      doneTimer = setTimeout(goHome, 8000);
      render();
    }

    function undo() {
      const { c, out } = screen;
      if (out) c.o = "";
      else st.log = st.log.filter((x) => x !== c);
      save();
      message = out ? `${c.n} is clocked in again.` : `${c.n}'s clock-in was taken off.`;
      goHome();
    }

    function pinDone() {
      const who = screen.who;
      const boss = who === "boss";
      const stored = boss ? st.boss : st.pins[pinKey(who)];
      const hash = pinHash(boss ? "boss" : who, entry);
      if (!stored) {
        // Choosing a new PIN: type it twice
        if (!firstPin) { firstPin = entry; entry = ""; screen.error = ""; render(); return; }
        if (firstPin !== entry) { firstPin = ""; entry = ""; screen.error = "Those didn't match. Choose your PIN again."; render(); return; }
        if (boss) st.boss = hash; else st.pins[pinKey(who)] = hash;
        save();
        firstPin = "";
        entry = "";
        if (boss) { if (screen.then === "setup") saveSetup(); else { screen = { name: "boss" }; render(); } return; }
        act(who);
        return;
      }
      if (stored !== hash) { entry = ""; screen.error = "Wrong PIN – try again."; render(); return; }
      entry = "";
      if (boss) { if (screen.then === "setup") saveSetup(); else { screen = { name: "boss" }; render(); } return; }
      act(who);
    }

    function saveSetup() {
      st.staff = setupNames;
      setupNames = null;
      save();
      message = `Shop clock ready for ${plural(st.staff.length, "person", "people")}.`;
      goHome();
    }

    function press(k) {
      if (screen.name !== "pin") return;
      if (k === "back") entry = entry.slice(0, -1);
      else if (entry.length < 4) entry += k;
      screen.error = "";
      if (entry.length === 4) { pinDone(); return; }
      render();
    }

    function clockLinkText() {
      const from = st.sent ? iso(addDays(parseISO(st.sent), -3)) : iso(addDays(new Date(), -40));
      const list = st.log.filter((c) => c.d >= from);
      const names = [...new Set(list.map((c) => c.n))];
      const link = `${pageUrl("roster.html")}#clock=${toB64({ v: 1, n: names, l: list.map((c) => [names.indexOf(c.n), c.d, c.i, c.o]) })}`;
      return { count: list.length, text: [`🕒 Clock times from the shop (${plural(list.length, "clock-in")} since ${shortDate(from)})`, "", "Tap to add them to the roster:", link].join("\n") };
    }

    function pinPad() {
      const who = screen.who;
      const boss = who === "boss";
      const isNew = !(boss ? st.boss : st.pins[pinKey(who)]);
      const title = boss
        ? (isNew ? (firstPin ? "Type the manager PIN again" : "Choose a manager PIN") : "Manager PIN")
        : (isNew ? (firstPin ? "Type your new PIN again" : `Hi ${who}! Choose a 4-digit PIN`) : `Hi ${who}, your PIN`);
      const open = boss ? null : openFor(who);
      return [
        h("div", { class: "card card--center clock-pin" },
          h("h2", {}, title),
          !boss && !isNew ? h("p", { class: "muted" }, open ? `You'll clock out (in since ${sinceText(open)}).` : "You'll clock in.") : null,
          isNew && !firstPin ? h("p", { class: "small muted" }, boss ? "Only the manager should know this one." : "Keep it secret – it's how we know it's really you.") : null,
          h("div", { class: "pin-dots", "aria-live": "polite", "aria-label": `${entry.length} of 4 digits` },
            [0, 1, 2, 3].map((i) => h("span", { class: i < entry.length ? "on" : "" }))),
          screen.error ? h("p", { class: "error", role: "alert" }, screen.error) : null,
          h("div", { class: "keypad" },
            ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => h("button", { type: "button", "data-key": `k${k}`, onclick: () => press(k) }, k)),
            h("button", { type: "button", class: "keypad__cancel", "data-key": "kcancel", onclick: () => { setupNames = screen.then === "setup" ? null : setupNames; goHome(); } }, "Cancel"),
            h("button", { type: "button", "data-key": "k0", onclick: () => press("0") }, "0"),
            h("button", { type: "button", "data-key": "kback", "aria-label": "Delete", onclick: () => press("back") }, "⌫"))),
      ];
    }

    function homeScreen() {
      if (!st.staff.length) {
        return [
          h("h1", {}, "Shop clock"),
          h("div", { class: "card" },
            h("p", {}, "This phone isn't set up yet."),
            h("p", { class: "muted" }, "On the roster, go to Team → Shop clock-in → Send setup link, then open that link on this phone.")),
        ];
      }
      const here = st.staff.filter((n) => openFor(n));
      return [
        h("div", { class: "clock-now" }, h("strong", { id: "clock-time" }, nowHM()), h("span", { id: "clock-date" }, longDate(today()))),
        h("h1", { class: "center" }, "Tap your name"),
        h("div", { class: "clock-names" }, st.staff.slice().sort((a, b) => a.localeCompare(b)).map((n) => {
          const open = openFor(n);
          return h("button", { type: "button", class: `clock-name${open ? " is-in" : ""}`, "data-key": `name-${n}`, onclick: () => { screen = { name: "pin", who: n }; entry = ""; firstPin = ""; render(); } },
            h("strong", {}, n), h("span", {}, open ? `In since ${sinceText(open)}` : "Clock in"));
        })),
        h("p", { class: "center small muted" }, here.length ? `${plural(here.length, "person", "people")} in now` : "Nobody clocked in yet"),
        h("p", { class: "center" }, h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "boss", onclick: () => { screen = { name: "pin", who: "boss" }; entry = ""; firstPin = ""; render(); } }, "Manager")),
      ];
    }

    function doneScreen() {
      const { n, c, out } = screen;
      return [h("div", { class: `card card--center clock-done${out ? " is-out" : ""}`, role: "status" },
        h("p", { class: "clock-done__icon", "aria-hidden": "true" }, out ? "👋" : "🍕"),
        h("h2", {}, out ? `Bye ${n}!` : `Hi ${n}!`),
        h("p", { class: "big" }, out ? `Clocked out at ${c.o}` : `Clocked in at ${c.i}`),
        out ? h("p", { class: "muted" }, `${durText(c)} today. Thanks for your hard work!`) : h("p", { class: "muted" }, "Have a great shift."),
        h("div", { class: "row", style: "justify-content:center" },
          h("button", { class: "btn", type: "button", "data-key": "ok", onclick: goHome }, "Done"),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "undo", onclick: undo }, "Oops, undo")))];
    }

    function setupScreen() {
      return [
        h("h1", {}, "Set up the shop clock"),
        h("div", { class: "card" },
          h("p", {}, `This phone will clock in: ${setupNames.join(", ")}.`),
          h("p", { class: "muted small" }, "First, choose a manager PIN. You'll need it to send the times to the roster and to change the staff list."),
          h("button", { class: "btn btn--big", type: "button", "data-key": "setup-go", onclick: () => { screen = { name: "pin", who: "boss", then: "setup" }; entry = ""; firstPin = ""; render(); } }, "Choose manager PIN")),
      ];
    }

    function bossScreen() {
      const todays = st.log.filter((c) => c.d === today());
      const { count, text } = clockLinkText();
      const resetSel = h("select", { "aria-label": "Whose PIN to reset", "data-key": "reset-who" },
        h("option", { value: "" }, "Choose someone"), st.staff.filter((n) => st.pins[pinKey(n)]).map((n) => h("option", { value: n }, n)));
      return [
        h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "boss-back", onclick: goHome }, "‹ Back to clock-in"),
        h("div", { class: "card", style: "margin-top:14px" },
          h("h2", {}, "Send times to the roster"),
          h("p", { class: "muted" }, st.sent ? `Last sent ${longDate(st.sent)}.` : "Not sent yet."),
          count ? waButton(`Send ${plural(count, "clock-in")} on WhatsApp`, text, { class: "btn btn--big", "data-key": "send-times", onclick: () => { st.sent = today(); save(); setTimeout(render, 500); } })
            : h("p", { class: "small muted" }, "No clock times yet."),
          h("p", { class: "small muted" }, "Send it to the phone with the roster and tap the link there. Once a week is plenty. If the roster is on this same phone, it picks the times up by itself.")),
        h("div", { class: "card" },
          h("h3", {}, `Today (${todays.length})`),
          todays.length ? h("ul", { class: "history" }, todays.map((c) => h("li", {}, h("strong", {}, c.n), h("span", {}, `${c.i} – ${c.o || "still in"}`), c.o ? h("span", { class: "small muted" }, durText(c)) : null)))
            : h("p", { class: "small muted" }, "Nobody has clocked in today.")),
        h("div", { class: "card" },
          h("h3", {}, "Forgot their PIN?"),
          h("p", { class: "small muted" }, "Reset it and they choose a new one next time they tap their name."),
          h("div", { class: "row" }, resetSel,
            h("button", { class: "btn btn--ghost", type: "button", "data-key": "reset-pin", onclick: () => {
              if (!resetSel.value) return;
              delete st.pins[pinKey(resetSel.value)];
              save();
              message = `${resetSel.value}'s PIN was reset.`;
              render();
            } }, "Reset PIN"))),
        h("div", { class: "card" },
          h("h3", {}, "Tips for the shop phone"),
          h("ul", { class: "small" },
            h("li", {}, "Add this page to the home screen and keep it plugged in."),
            h("li", {}, "iPhone or iPad: turn on Guided Access (Settings → Accessibility) so it stays on this page."),
            h("li", {}, "Android: use App pinning (Settings → Security) for the same thing."),
            h("li", {}, "Forgot to clock out? Fix it in the roster: Team → their profile → Hours."))),
      ];
    }

    function render() {
      paint(app, () => {
        const body = screen.name === "pin" ? pinPad()
          : screen.name === "done" ? doneScreen()
            : screen.name === "boss" ? bossScreen()
              : screen.name === "setup" ? setupScreen()
                : homeScreen();
        const out = [message ? h("div", { class: "toast", role: "status" }, message) : null, body];
        message = "";
        return out;
      });
    }

    // Physical keyboard on the PIN pad
    document.addEventListener("keydown", (e) => {
      if (screen.name !== "pin") return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === "Backspace") { e.preventDefault(); press("back"); }
      else if (e.key === "Escape") goHome();
    });
    // Tick the clock, and drop back to the name list if someone walks away mid-PIN
    let idle = 0;
    document.addEventListener("pointerdown", () => { idle = 0; });
    document.addEventListener("keydown", () => { idle = 0; });
    setInterval(() => {
      const t = document.getElementById("clock-time");
      if (t) t.textContent = nowHM();
      idle += 1;
      if ((screen.name === "pin" && idle > 6) || (screen.name === "boss" && idle > 12)) goHome();
      if (screen.name === "home" && t && document.getElementById("clock-date").textContent !== longDate(today())) render();
    }, 10000);
    // Keep the screen awake where the browser allows it
    const wake = () => { if (navigator.wakeLock && document.visibilityState === "visible") navigator.wakeLock.request("screen").catch(() => {}); };
    document.addEventListener("visibilitychange", wake);
    wake();
    render();
  }

  // ---------- start ----------
  const app = document.getElementById("app");
  if (!app) return;
  if (document.body.dataset.page === "manager") manager(app);
  else if (document.body.dataset.page === "clock") clockStation(app);
  else staff(app);
})();
