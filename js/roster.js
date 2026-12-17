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
  // Team notes (family only): what each person is strong at or still working on
  const SKILLS = [
    { id: "open", label: "Open (stretch bases)", icon: "🫓" },
    { id: "top", label: "Top", icon: "🍅" },
    { id: "oven", label: "Oven", icon: "🔥", key: true },
    { id: "leadcut", label: "Lead cutter", icon: "✂️" },
    { id: "cut", label: "Cut & box", icon: "📦" },
    { id: "pack", label: "Pack orders", icon: "🛍️" },
    { id: "front", label: "Front of house", icon: "😊", key: true },
    { id: "dough", label: "Dough", icon: "🥣", key: true },
    { id: "prep", label: "Prep", icon: "🔪" },
    { id: "clean", label: "Cleaning", icon: "🧽" },
    { id: "stock", label: "Stock & closing", icon: "🔑" },
    { id: "lead", label: "Can run a shift", icon: "⭐" },
    { id: "train", label: "Good at training others", icon: "🎓" },
  ];
  // Who each shift needs, by station. A person with no Team notes yet can stand in for any of them.
  // Refills are everyone's job. The lead cutter also takes orders and helps front of house.
  const ROLES = {
    foh: { label: "Front of house", icon: "😊", skills: ["front"] },
    leadcut: { label: "Lead cutter", icon: "✂️", skills: ["leadcut"] },
    cut: { label: "Cutter", icon: "📦", skills: ["cut", "leadcut"] },
    opener: { label: "Opener & oven", icon: "🔥", skills: ["open", "oven"], all: true }, // one person stretches the bases and runs the oven
    top: { label: "Topper", icon: "🍅", skills: ["top"] },
  };
  const QUIET_CREW = { foh: 1, leadcut: 1, opener: 1, top: 1 };
  const BUSY_CREW = { foh: 1, leadcut: 1, cut: 1, opener: 2, top: 1 }; // the two openers share the oven
  const CREW_DEFAULT = { 1: QUIET_CREW, 2: QUIET_CREW, 3: BUSY_CREW, 4: BUSY_CREW, 5: BUSY_CREW }; // Tue–Wed, Thu–Sat (0 = Monday)
  function cleanCrew(x) {
    const out = {};
    if (!x || typeof x !== "object") return JSON.parse(JSON.stringify(CREW_DEFAULT));
    for (let d = 0; d < 7; d++) {
      const c = x[d] || x[String(d)];
      if (!c || typeof c !== "object") continue;
      const day = {};
      Object.keys(ROLES).forEach((r) => { const n = Math.round(Number(c[r])); if (n > 0) day[r] = Math.min(n, 4); });
      if (Object.keys(day).length) out[d] = day;
    }
    return out;
  }
  // Jobs at the end of each shift: one list per station (done by whoever is on that station),
  // and general chores shared out fairly among everyone on the shift. Change them on Roster → Shifts.
  const JOBS_DEFAULT = {
    everyOpen: ["Clock in on the iPad", "Wash your hands, apron on, hair tied back",
      "Spray and wipe every surface before food goes on it", "Floor clear and dry, bins empty with new bags",
      "Hand basin: soap and paper towel stocked", "5-minute huddle with the shift lead"],
    topOpen: ["Dough containers out on the dough table", "Semolina out and the dough cutters ready", "Fill the topping station for tonight from the cold room", "Pizza sauce and grated cheese ready", "Order slip rail clear and ready"],
    cutOpen: ["Avo fridge on, avos and tzatziki in", "Check the meat stock and slice enough on the meat slicer for the shift",
      "Cut and portion the gorgonzola, feta and four cheeses; cut the avos", "Boards, knives and spoons out; olive oil and origanum out",
      "Boxes ready for the rush"],
    fohOpen: ["Count the float into the till", "Card machine on, charged, with paper", "Order printer on, with paper",
      "Tables, counter and menus clean; drinks fridge full", "Ask the kitchen what's sold out tonight"],
    top: ["Wipe out the dough containers with dry cloths and put them back under the dough table",
      "Clean the work table, sift the semolina and put it back in its container for the next day",
      "Clean the dough cutters and put them back on the shelf under the station"],
    cut: ["Wipe down and clean out the avo fridge, and put everything back in the cold room (the fridge is off when we're not serving)",
      "Wash the chopping boards with soap, dry them and put them back under the counter",
      "Refill the olive oil and origanum and put them neatly under the counter for the next shift",
      "Clean the avo knives, chopping boards and spoons"],
    ovenOpen: ["Clean out the ash before lighting the fire", "Mop or wipe the oven floor", "Check the oven temperature: it must be 400–420 °C"],
    oven: ["Clean all the oven tools and put them back on the magnet holder", "Refill the wood so it's ready for the next day"],
    foh: ["Cash-up: count the till cash, take out the float, and write the cash total (and any difference from the till) on the cash-up slip",
      "Print the card machine's end-of-day total and check it matches the card sales on the till",
      "Send a photo of the cash-up slip and card total to Eppie, Farryn or Gabbi on WhatsApp, and put the cash bag in the safe",
      "Wipe down the tables, counter and menus",
      "Restock the drinks fridge for the next shift"],
    general: ["Clean up the cannoli station and put all the ricotta in the cold room",
      "Close all the toppings in airtight containers",
      "Take out the trash and put new bags in the bins",
      "Sweep the kitchen",
      "Microfibre mop the kitchen (after the sweep)",
      "Wipe down the surfaces with spray"],
  };
  const JOB_LISTS = [
    ["everyOpen", "🙋 Everyone – when you arrive", []],
    ["ovenOpen", "🔥 Ovens – when you arrive", ["opener"]],
    ["topOpen", "🍅 Opening & topping – when you arrive", ["opener", "top"]],
    ["cutOpen", "✂️ Cutting station – when you arrive", ["leadcut", "cut"]],
    ["fohOpen", "😊 Front of house – when you arrive", ["foh"]],
    ["top", "🍅 Opening & topping – closing", ["opener", "top"]],
    ["cut", "✂️ Cutting station – closing", ["leadcut", "cut"]],
    ["oven", "🔥 Ovens – closing", ["opener"]],
    ["foh", "😊 Front of house – closing", ["foh"]],
    ["general", "🧹 Everyone – shared out fairly", []],
  ];
  function cleanJobs(x) {
    const out = {};
    JOB_LISTS.forEach(([k]) => {
      const a = x && Array.isArray(x[k]) ? x[k] : JOBS_DEFAULT[k];
      out[k] = a.map((t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, 160)).filter(Boolean).slice(0, 20);
    });
    return out;
  }
  const cleanSkills = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => SKILLS.some((k) => k.id === x)))];
  // Training nights: the quietest open nights (Tue and Wed going by card sales, Jun–Nov 2026).
  // Worked out again from the Money tab when it has enough days. Figures: README, not here (this file is public).
  const TRAINING_DEFAULT = [1, 2]; // Tue, Wed (0 = Monday)
  const LEAVE_TYPES = { annual: "Annual leave", sick: "Sick leave", family: "Family responsibility", unpaid: "Unpaid leave" };
  // Spending categories, and the words that give them away when Dad types or talks
  // These match the columns in the bookkeeping workbook ("Working document"), in the same order
  // (Casual work comes before wages so "casual wages" counts as casual; both go in the Staff column)
  const CATEGORIES = [
    { id: "ingredients", label: "Ingredients", icon: "🧀", col: "Ingredients", words: ["flour", "cheese", "mozzarella", "tomato", "basil", "olive oil", "honey", "chilli", "pepperoni", "salami", "bacon", "ham", "mushroom", "olive", "avo", "egg", "cream", "mascarpone", "sugar", "veg", "meat", "food", "makro", "checkers", "pick n pay", "woolworths", "spar", "food lover", "through the rainbow", "avoland", "econofoods", "gourmet gecko", "milkwood", "niche", "pick fruit", "ingredient"] },
    { id: "consumables", label: "Boxes, cleaning & consumables", icon: "📦", col: "Consumables", words: ["box", "packaging", "bags", "napkin", "serviette", "label", "container", "tubs", "foil", "gloves", "cleaning", "soap", "bleach", "sanitiser", "sanitizer", "detergent", "cloths", "consumable"] },
    { id: "casual", label: "Casual work", icon: "🙋", col: "Staff", words: ["casual", "piece job", "piecejob", "day worker", "temp worker", "extra hands"] },
    { id: "wages", label: "Staff wages", icon: "👩‍🍳", col: "Staff", words: ["wage", "salary", "salaries"] },
    { id: "tax", label: "SARS – PAYE, UIF & SDL", icon: "🏛️", col: "PAYE", words: ["paye", "uif", "emp201", "sdl", "skills levy"] },
    { id: "coida", label: "Compensation Fund (COIDA)", icon: "🦺", col: "Other", words: ["coida", "compensation fund", "compensation commissioner", "workmen"] },
    { id: "welfare", label: "Staff meals & treats", icon: "☕", col: "Staff wellfare", words: ["staff lunch", "staff meal", "staff coffee", "staff treat", "welfare", "mcdonald", "kauai", "seattle"] },
    { id: "utilities", label: "Electricity, water & gas", icon: "🔥", col: "Electricity", words: ["gas", "easigas", "lpg", "electricity", "eskom", "prepaid", "power", "water", "municipality", "nmbm", "wood"] },
    { id: "rent", label: "Rent", icon: "🏠", col: "Rent", words: ["rent", "lease", "algoa auctioneers"] },
    { id: "repairs", label: "Repairs & maintenance", icon: "🔧", col: "R&M", words: ["repair", "fix", "plumber", "electrician", "builders", "maintenance", "hardware"] },
    { id: "equipment", label: "Equipment", icon: "🍳", col: "equipment", words: ["oven", "fridge", "freezer", "equipment", "machine", "cayro"] },
    { id: "kitchen", label: "Kitchen ware", icon: "🥄", col: "Kitchen ware", words: ["pots", "pans", "knife", "knives", "utensil", "trays", "kitchen ware", "kitchenware"] },
    { id: "fuel", label: "Fuel", icon: "⛽", col: "fuel", words: ["petrol", "diesel", "fuel", "engen", "shell", "sasol", "astron", "caltex"] },
    { id: "vehicles", label: "Vehicle costs", icon: "🚗", col: "Vehicles", words: ["tyre", "car service", "licence", "car wash", "vehicle", "toll"] },
    { id: "computer", label: "Computer & apps", icon: "💻", col: "Computer", words: ["tabletpos", "tablet pos", "storekit", "canva", "laptop", "computer", "software", "subscription", "google workspace"] },
    { id: "internet", label: "Phone & internet", icon: "📱", col: "internet", words: ["axxess", "rain", "airtime", "data", "wifi", "internet", "telkom", "vodacom", "mtn", "phone"] },
    { id: "bank", label: "Bank fees", icon: "🏦", col: "Bank fees", words: ["bank fee", "bank charge", "capitec fee", "card fee", "yoco fee", "service fee"] },
    { id: "accounting", label: "Accountant & admin", icon: "🧮", col: "Accounting", words: ["accountant", "accounting", "afb", "webbs", "fun acc", "bookkeep", "cipc", "admin"] },
    { id: "insurance", label: "Insurance", icon: "🛡️", col: "Insurance", words: ["insurance", "omsure"] },
    { id: "marketing", label: "Advertising", icon: "📣", col: "Advertising", words: ["advert", "marketing", "printing", "flyer", "sticker", "instagram", "facebook", "meta ads"] },
    { id: "stationery", label: "Stationery", icon: "✏️", col: "stationery", words: ["stationery", "pens", "paper", "printer ink", "toner"] },
    { id: "uniform", label: "Uniforms", icon: "👕", col: "uniform", words: ["uniform", "apron", "t-shirt"] },
    { id: "vatpay", label: "SARS – VAT", icon: "🧾", col: "SARS", words: ["vat201", "sars vat", "vat payment", "pay vat", "paid vat"] },
    { id: "itax", label: "SARS – income tax", icon: "📑", col: "SARS", words: ["provisional", "income tax", "irp6", "itr14", "company tax"] },
    { id: "loan", label: "Loan", icon: "💳", col: "Loan", words: ["loan"] },
    { id: "cheryl", label: "CL Angileri", icon: "👩", col: "CL Angileri", words: [] },
    { id: "other", label: "Other", icon: "🧾", col: "Other", words: [] },
  ];
  // Older entries used a few other names
  const OLD_CATS = { packaging: "consumables", cleaning: "consumables", transport: "fuel", admin: "internet" };
  const catOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
  // The categories you use most (and most lately) first; the rest stay in the workbook's order
  function catsByUse(entries) {
    const now = Date.now(), score = {};
    entries.forEach((e) => {
      if (e.kind !== "out" || !e.cat) return;
      const days = (now - Date.parse(e.date)) / 864e5;
      score[e.cat] = (score[e.cat] || 0) + (days <= 30 ? 3 : days <= 90 ? 1 : 0.2);
    });
    return CATEGORIES.map((c, i) => [c, score[c.id] || 0, i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0]);
  }
  // These never have VAT on them, and the last two aren't costs (VAT and company tax aren't spending)
  // Staff meals: SARS doesn't let you claim VAT on entertainment
  // Petrol and diesel are zero-rated
  const NO_VAT = ["wages", "casual", "tax", "coida", "vatpay", "itax", "loan", "cheryl", "welfare", "fuel"];
  const NOT_COSTS = ["vatpay", "itax", "loan", "cheryl"];
  const TAX_CATS = ["tax", "vatpay", "itax"];
  // The bookkeeping workbook's expense columns, in order (VAT comes after Accounting)
  const BOOK_COLS = ["Bank fees", "Staff wellfare", "Ingredients", "Consumables", "stationery", "fuel", "Vehicles", "Computer", "R&M", "internet", "equipment", "uniform", "Rent", "Kitchen ware", "Staff", "PAYE", "Insurance", "CL Angileri", "Electricity", "Accounting", "VAT", "SARS", "Loan", "Advertising", "Cellphone", "transport", "Interest paid", "Other"];
  // How AFB groups the costs in the annual financial statements (Detailed Income Statement), by category
  const AFS_LINES = [
    ["Cost of sales", [["Purchases – ingredients", ["ingredients"]], ["Purchases – boxes, cleaning & consumables", ["consumables"]]]],
    ["Administrative expenses", [["Accounting fees", ["accounting"]], ["Bank charges", ["bank"]], ["Computer expenses", ["computer"]], ["Telecommunication", ["internet"]]]],
    ["Other expenses", [["Advertising", ["marketing"]], ["Electricity and water", ["utilities"]], ["Employee costs – salaries", ["wages", "casual"]], ["Entertainment (staff meals & treats)", ["welfare"]],
      ["Insurance", ["insurance"]], ["Motor vehicle expenses (fuel & car)", ["fuel", "vehicles"]], ["Operating lease expenses (rent)", ["rent"]], ["Printing and stationery", ["stationery"]],
      ["Repairs and maintenance (incl. kitchen ware)", ["repairs", "kitchen"]], ["Staff uniforms", ["uniform"]], ["Compensation Commissioner (COIDA)", ["coida"]], ["Other", ["other"]]]],
  ];
  const AFS_OTHER = [
    ["Bought for the business – equipment (an asset, not an expense)", ["equipment"]],
    ["Paid to SARS – PAYE, UIF & SDL (EMP201)", ["tax"]],
    ["Paid to SARS – VAT", ["vatpay"]],
    ["Paid to SARS – income tax", ["itax"]],
    ["Loan", ["loan"]],
    ["CL Angileri", ["cheryl"]],
  ];
  // Where money comes in from
  const INCOME = [
    { id: "storekit", label: "Online orders (Storekit)", icon: "🛒" },
    { id: "card", label: "Card machine", icon: "💳" },
    { id: "cash", label: "Cash", icon: "💵" },
    { id: "events", label: "Events & catering", icon: "🎉" },
    { id: "shop", label: "Shop & gifts", icon: "🎁" },
    { id: "otherin", label: "Other money in", icon: "💰" },
  ];
  const incOf = (id) => INCOME.find((c) => c.id === id) || INCOME[INCOME.length - 1];
  const VAT_RATE = 0.15;
  const vatInside = (amount) => Math.round(((amount || 0) * VAT_RATE / (1 + VAT_RATE)) * 100) / 100;
  const FAMILY = ["Eppie", "Cheryl", "Farryn", "Gabbi"];
  const REPEATS = { "": "Just once", w1: "Every week", w2: "Every 2 weeks", m1: "Every month", m2: "Every 2 months", m3: "Every 3 months", m6: "Every 6 months" };
  const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";
  const DEFAULT_TIME = "15:30–21:00";
  const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
  const SHEETJS = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
  const QRGEN = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"; // draws the shop clock's QR code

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
  const waUrl = (text) => `https://wa.me/?text=${encodeURIComponent(packLinks(text))}`;
  const shuffle = (a) => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    return b;
  };

  // ---------- shorter links ----------
  // A roster link carries the whole month, so it gets very long (3,000+ characters) and WhatsApp chokes on it.
  // Long link values are squeezed with deflate – about 4× shorter. A squeezed value starts with "." (plain ones never do).
  const b64ToBytes = (v) => { let x = String(v).replace(/-/g, "+").replace(/_/g, "/"); while (x.length % 4) x += "="; return Uint8Array.from(atob(x), (c) => c.charCodeAt(0)); };
  const bytesToB64 = (u8) => { let bin = ""; u8.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const squeeze = async (u8, how) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(how)).arrayBuffer());
  const packed = new Map(); // long value -> squeezed value ("" while it's being made)
  const LONG_LINK = /(https?:\/\/[^\s#]+#)([a-z]+)=([A-Za-z0-9_-]{160,})/g;
  function packLinks(text) {
    if (typeof CompressionStream !== "function") return text;
    return String(text).replace(LONG_LINK, (all, head, key, val) => {
      if (!packed.has(val)) {
        packed.set(val, "");
        squeeze(b64ToBytes(val), new CompressionStream("deflate-raw")).then((u8) => {
          const short = `.${bytesToB64(u8)}`;
          packed.set(val, short);
          // Swap it into any WhatsApp button already on screen
          document.querySelectorAll("a[href]").forEach((a) => { if (a.href.includes(val)) a.href = a.href.split(val).join(short); });
        }).catch(() => packed.delete(val));
      }
      return packed.get(val) ? `${head}${key}=${packed.get(val)}` : all;
    });
  }
  const isPacked = () => /[#&][a-z]+=\./.test(location.hash);
  async function unpackHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    for (const [k, v] of [...p]) {
      if (v.startsWith(".")) p.set(k, bytesToB64(await squeeze(b64ToBytes(v.slice(1)), new DecompressionStream("deflate-raw"))));
    }
    history.replaceState(null, "", `${location.pathname}${location.search}#${p.toString()}`);
  }

  async function copyText(text) {
    text = packLinks(text);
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
    sdlRate: 0.01, // Skills Development Levy: 1% of all pay, paid by the business, once yearly pay is over R500 000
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

  // Loads a script from a CDN once, only when it's needed
  const libs = {};
  function loadLib(src) {
    if (!libs[src]) {
      libs[src] = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = src;
        el.onload = resolve;
        el.onerror = () => { delete libs[src]; reject(new Error("load")); };
        document.head.append(el);
      });
    }
    return libs[src];
  }
  // A QR code as an <svg> (needs QRGEN loaded)
  function qrSvg(text, label) {
    const qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const box = h("div", { class: "qr", role: "img", "aria-label": label });
    box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    return box;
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

  // ---------- SARS: VAT periods and income tax ----------
  // VAT categories: A = two months ending Jan, Mar, May…; B = ending Feb, Apr, Jun…; C = every month
  const VAT_CYCLES = { A: "Every 2 months – ending Jan, Mar, May, Jul, Sep, Nov (Category A)", B: "Every 2 months – ending Feb, Apr, Jun, Aug, Oct, Dec (Category B)", C: "Every month (Category C)" };
  function vatPeriod(ds, cycle) {
    const d = parseISO(ds);
    const m = d.getMonth();
    let start = m;
    let len = 2;
    if (cycle === "C") len = 1;
    else if (cycle === "A") start = m % 2 === 0 ? m - 1 : m; // ends in Jan (0), Mar (2)…
    else start = m % 2 === 1 ? m - 1 : m; // B: ends in Feb (1), Apr (3)…
    const from = new Date(d.getFullYear(), start, 1);
    const to = new Date(d.getFullYear(), start + len, 0);
    // Pay on eFiling by the last working day of the next month
    let due = new Date(to.getFullYear(), to.getMonth() + 2, 0);
    while (wdOf(due) > 4) due = addDays(due, -1);
    const label = len === 1 ? `${MONTHS_LONG[from.getMonth()]} ${from.getFullYear()}` : `${MONTHS[from.getMonth()]} ${from.getFullYear() !== to.getFullYear() ? `${from.getFullYear()} ` : ""}– ${MONTHS[to.getMonth()]} ${to.getFullYear()}`;
    return { from: iso(from), to: iso(to), end: monthOf(to), due: iso(due), label };
  }
  const BIZ_TYPES = {
    sbc: "Pty Ltd – small business corporation (lower tax; ask AFB if it qualifies)",
    company: "Pty Ltd – standard company tax 27%",
    sole: "Sole owner – taxed on Eppie's own tax return",
  };
  // Estimated yearly income tax on a profit (2025/26 rates)
  function incomeTax(profit, type) {
    const p = Math.max(0, profit || 0);
    if (type === "company") return Math.round(p * 0.27);
    if (type === "sbc") {
      if (p <= 95750) return 0;
      if (p <= 365000) return Math.round((p - 95750) * 0.07);
      if (p <= 550000) return Math.round(18848 + (p - 365000) * 0.21);
      return Math.round(57698 + (p - 550000) * 0.27);
    }
    let tax = 0;
    for (let i = PAYROLL.brackets.length - 1; i >= 0; i--) {
      const [from, base, rate] = PAYROLL.brackets[i];
      if (p > from) { tax = base + (p - from) * rate; break; }
    }
    return Math.max(0, Math.round(tax - PAYROLL.rebate));
  }

  // ---------- Public holidays & busy days (for planning staff 3 months ahead) ----------
  const HOLIDAYS = {
    "2026-01-01": "New Year's Day", "2026-03-21": "Human Rights Day", "2026-04-03": "Good Friday", "2026-04-06": "Family Day",
    "2026-04-27": "Freedom Day", "2026-05-01": "Workers' Day", "2026-06-16": "Youth Day", "2026-08-10": "Women's Day (Monday off)",
    "2026-09-24": "Heritage Day", "2026-12-16": "Day of Reconciliation", "2026-12-25": "Christmas Day", "2026-12-26": "Day of Goodwill",
    "2027-01-01": "New Year's Day", "2027-03-22": "Human Rights Day (Monday off)", "2027-03-26": "Good Friday", "2027-03-29": "Family Day",
    "2027-04-27": "Freedom Day", "2027-05-01": "Workers' Day", "2027-06-16": "Youth Day", "2027-08-09": "Women's Day",
    "2027-09-24": "Heritage Day", "2027-12-16": "Day of Reconciliation", "2027-12-25": "Christmas Day", "2027-12-27": "Day of Goodwill (Monday off)",
    "2028-01-01": "New Year's Day", "2028-03-21": "Human Rights Day", "2028-04-14": "Good Friday", "2028-04-17": "Family Day",
    "2028-04-27": "Freedom Day", "2028-05-01": "Workers' Day", "2028-06-16": "Youth Day", "2028-08-09": "Women's Day",
    "2028-09-25": "Heritage Day (Monday off)", "2028-12-16": "Day of Reconciliation", "2028-12-25": "Christmas Day", "2028-12-26": "Day of Goodwill",
  };
  // Days that are usually busy for a pizza place
  function busyDays(year) {
    const nthSunday = (month, n) => { let d = new Date(year, month, 1); while (d.getDay() !== 0) d = addDays(d, 1); return iso(addDays(d, 7 * (n - 1))); };
    return {
      [`${year}-02-14`]: "Valentine's Day",
      [nthSunday(4, 2)]: "Mother's Day",
      [nthSunday(5, 3)]: "Father's Day",
      [`${year}-10-31`]: "Halloween",
      [`${year}-12-24`]: "Christmas Eve",
      [`${year}-12-31`]: "New Year's Eve",
    };
  }
  function comingUp(days) {
    const from = today();
    const to = iso(addDays(new Date(), days));
    const y = new Date().getFullYear();
    const all = Object.assign({}, busyDays(y), busyDays(y + 1));
    const out = [];
    Object.entries(HOLIDAYS).forEach(([ds, name]) => { if (ds >= from && ds <= to) out.push({ ds, name, holiday: true }); });
    Object.entries(all).forEach(([ds, name]) => { if (ds >= from && ds <= to && !HOLIDAYS[ds]) out.push({ ds, name, holiday: false }); });
    return out.sort((a, b) => a.ds.localeCompare(b.ds));
  }

  // ---------- To-do cards (like Google Keep) ----------
  const TODO_COLORS = {
    "": ["White", "#ffffff"], red: ["Red", "#f9b8b1"], orange: ["Orange", "#f8cfa6"], yellow: ["Yellow", "#fff3a3"],
    green: ["Green", "#d6f0c4"], teal: ["Teal", "#bde5d9"], blue: ["Blue", "#cde2f2"], purple: ["Purple", "#ddcdea"],
    pink: ["Pink", "#f9d6e0"], brown: ["Brown", "#e9ddcb"], grey: ["Grey", "#e6e6e9"],
  };
  const PRIORITIES = { "": "Normal", high: "⭐ Important", urgent: "🔥 Urgent" };
  const DEFAULT_LABELS = ["Shop", "Admin", "Staff", "Suppliers", "Money", "Events", "Personal"];
  const isRemind = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s);

  // ---------- Calendar ----------
  const EVENT_KINDS = {
    meeting: ["🗣", "Family meeting"],
    work: ["🎉", "Work event"],
    staff: ["👩‍🍳", "Staff"],
    supplier: ["🚚", "Supplier / delivery"],
    other: ["📌", "Other"],
  };

  // ---------- Receipts: read a photo ----------
  // [pattern, name, category, has VAT] – shops and The Nose's regular suppliers (from the Mar–Sep 2026 books)
  const SUPPLIER_LIST = [
    ["through (the )?rainbow", "Through the Rainbow", "ingredients", true], ["econo ?foods", "Econofoods", "ingredients", true],
    ["milkwood", "Milkwood", "ingredients", false], ["key ?pac?k", "Keypak", "consumables", true], ["gourt?met gecko", "Gourmet Gecko", "ingredients", true],
    ["gastro", "Gastro Foods", "ingredients", false], ["\\bniche\\b", "Niche", "ingredients", true], ["pick ?fruit", "Pick Fruit", "ingredients", false],
    ["avolands?", "Avoland", "ingredients", false], ["food ?lover", "Food Lover's Market", "ingredients", true], ["makro", "Makro", "ingredients", true],
    ["superspar", "Superspar", "ingredients", true], ["pick ?n ?pay|\\bpnp\\b", "Pick n Pay", "ingredients", true], ["checkers", "Checkers", "ingredients", true],
    ["shoprite", "Shoprite", "ingredients", true], ["\\bspar\\b", "Spar", "ingredients", true], ["woolworths", "Woolworths", "ingredients", true],
    ["\\bboxer\\b", "Boxer", "ingredients", true], ["omsure", "Omsure", "insurance", true], ["algoa auctioneers", "Algoa Auctioneers", "rent", true],
    ["155 main r", "155 Main Road", "rent", true], ["capitec", "Capitec", "bank", true], ["tablet ?pos", "TabletPOS", "computer", true],
    ["istore", "iStore", "computer", true], ["storekit", "Storekit", "computer", true], ["canva", "Canva", "computer", true],
    ["nmbm|municipality|nelson mandela bay", "NMBM", "utilities", true], ["easigas", "Easigas", "utilities", true], ["afrox", "Afrox", "utilities", true],
    ["braai wood|hoppies", "Hoppies Braai Wood", "consumables", false], ["cayro", "Cayro", "equipment", true],
    ["afb", "AFB Accounting", "accounting", true], ["webbs", "Webbs Admin", "accounting", false],
    ["builders", "Builders", "repairs", true], ["cashbuild", "Cashbuild", "repairs", true], ["leroy merlin", "Leroy Merlin", "repairs", true],
    ["billys electrical", "Billys Electrical", "repairs", true], ["biggs plumbing", "Biggs Plumbing", "repairs", true], ["wd milne", "WD Milne", "repairs", true],
    ["kulungile", "Kulungile Welding", "repairs", true], ["\\brain\\b", "Rain", "internet", true], ["axxess", "Axxess", "internet", true],
    ["vodacom", "Vodacom", "internet", true], ["telkom", "Telkom", "internet", true], ["takealot", "Takealot", "stationery", true],
    ["engen", "Engen", "fuel", false], ["\\bshell\\b", "Shell", "fuel", false], ["sasol", "Sasol", "fuel", false],
    ["astron|caltex", "Astron Energy", "fuel", false], ["\\bbp\\b", "BP", "fuel", false], ["clicks", "Clicks", "consumables", true],
    ["dis-?chem", "Dis-Chem", "consumables", true], ["\\bgame\\b", "Game", "equipment", true], ["bidfood", "Bidfood", "ingredients", true],
    ["mc ?donald", "McDonald's", "welfare", false], ["kauai", "Kauai", "welfare", false], ["seattle", "Seattle Coffee", "welfare", false],
  ];
  const SUPPLIERS = SUPPLIER_LIST.map(([re, name]) => [re, name]);
  const SUPPLIER_CAT = Object.fromEntries(SUPPLIER_LIST.map(([, name, cat]) => [name, cat]));
  const SUPPLIER_NO_VAT = new Set(SUPPLIER_LIST.filter((x) => !x[3]).map((x) => x[1]));

  // Amounts with cents: 1 250.00, 1,250.00, 1250,00, R1250.00 (not 15.00%)
  function amountsIn(line) {
    const out = [];
    const re = /(\d{1,3}(?:[ ,]\d{3})+|\d+)[.,](\d{2})(?![\d%]|\s?%)/g;
    let m;
    while ((m = re.exec(line))) out.push(Number(`${m[1].replace(/[ ,]/g, "")}.${m[2]}`));
    return out;
  }

  function findDate(text) {
    const mon = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const tries = [
      [/\b(20\d{2})[/.-](\d{1,2})[/.-](\d{1,2})\b/g, (m) => [m[1], m[2], m[3]]],
      [/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/g, (m) => [m[3], m[2], m[1]]],
      [/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(20\d{2}|\d{2})\b/gi, (m) => [m[3].length === 2 ? `20${m[3]}` : m[3], mon[m[2].toLowerCase()], m[1]]],
      [/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})\b/g, (m) => [`20${m[3]}`, m[2], m[1]]],
    ];
    const latest = iso(addDays(new Date(), 1));
    const earliest = iso(addDays(new Date(), -400));
    for (const [re, parts] of tries) {
      for (const m of text.matchAll(re)) {
        const [y, mo, d] = parts(m).map(Number);
        const dt = new Date(y, mo - 1, d);
        if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) continue;
        const ds = iso(dt);
        if (ds <= latest && ds >= earliest) return ds > today() ? today() : ds;
      }
    }
    return "";
  }

  // Turns the text read off a till slip into the amount, VAT, shop and date
  function parseReceipt(text) {
    const lines = String(text || "").split(/\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    const low = lines.map((l) => l.toLowerCase());
    const all = low.join("\n");
    const vatNoLine = (l) => /vat\s*(reg|no\b|nr|num|#)|reg(istration)?\s*(no|nr)|co\.?\s*reg|\b4\d{9}\b/.test(l);
    const skipLine = (l) => /tender|change\b|rounding|saving|discount|cashback|points|balance\s*(avail|remain)/.test(l);

    // Total: the biggest amount on a "total" line (not subtotal / VAT / excl lines)
    let amount = null;
    low.forEach((l, i) => {
      if (!/\b(total|amount due|amount payable|balance due|to pay|totaal|grand)\b/.test(l)) return;
      if (/sub\s*-?\s*total|excl|total\s*(vat|tax|items?|qty|savings?|discount)|vat\s*total|no\.? of items/.test(l) || skipLine(l)) return;
      const a = amountsIn(lines[i]);
      if (a.length) amount = Math.max(amount || 0, a[a.length - 1]);
    });
    if (amount == null) { // no "total" line: use what went on the card, or the biggest amount
      low.forEach((l, i) => {
        if (!/card|visa|master|debit|credit|eft|paid|amount/.test(l) || vatNoLine(l)) return;
        const a = amountsIn(lines[i]);
        if (a.length) amount = Math.max(amount || 0, ...a);
      });
    }
    if (amount == null) {
      low.forEach((l, i) => { if (!vatNoLine(l) && !skipLine(l)) { const a = amountsIn(lines[i]); if (a.length) amount = Math.max(amount || 0, ...a); } });
    }

    // VAT: an amount on a VAT/tax line that makes sense for the total
    let vat = null;
    let vatFound = false;
    const most = amount ? vatInside(amount) + 0.5 : Infinity;
    const vatCands = [];
    low.forEach((l, i) => {
      if (!/\bvat\b|\btax\b|\bbtw\b|\b15(\.0+)?\s?%/.test(l) || /tax invoice|vat\s*(reg|no\b|nr|num|#)|incl\.? vat\s*$/.test(l)) return;
      amountsIn(lines[i]).forEach((a) => { if (a > 0 && a <= most) vatCands.push(a); });
    });
    if (vatCands.length) {
      const full = amount ? vatInside(amount) : null;
      const close = full != null ? vatCands.find((a) => Math.abs(a - full) <= 1) : null;
      vat = close != null ? close : Math.max(...vatCands);
      vatFound = true;
    }
    const vatNoM = all.match(/\b4\d{9}\b/);

    // The shop: a name we know, otherwise the first proper line at the top
    let supplier = "";
    for (const [re, name] of SUPPLIERS) { if (new RegExp(re, "i").test(all)) { supplier = name; break; } }
    if (!supplier) {
      const top = lines.slice(0, 6).find((l) => /[a-z]{3,}/i.test(l) && !/tax invoice|invoice|receipt|welcome|slip|copy|tel|phone|fax|date|till|cashier|vat|www|@/i.test(l));
      if (top) supplier = top.replace(/[^\w &'.-]/g, "").trim().slice(0, 40);
    }

    // What it was for: the shop first, then the words on the slip
    let cat = SUPPLIER_CAT[supplier] || "";
    if (!cat) {
      let best = 0;
      CATEGORIES.forEach((c) => {
        if (TAX_CATS.includes(c.id) || c.id === "wages") return;
        const hits = c.words.filter((w) => new RegExp(`\\b${w}`).test(all)).length;
        if (hits > best) { best = hits; cat = c.id; }
      });
    }
    return { amount, vat, vatFound, vatNo: vatNoM ? vatNoM[0] : "", supplier, date: findDate(all), cat: cat || "ingredients" };
  }

  // Photo → a smaller JPEG to keep (and a sharper grey copy for reading)
  function loadPhoto(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("not a photo")); };
      img.src = url;
    });
  }
  function photoCanvas(img, longest, grey) {
    const scale = Math.min(longest / Math.max(img.naturalWidth, img.naturalHeight), grey ? 2.5 : 1);
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext("2d");
    if (grey) ctx.filter = "grayscale(1) contrast(1.6) brightness(1.1)";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  function keepPhoto(img) {
    const c = photoCanvas(img, 1400, false);
    let q = 0.65;
    let data = c.toDataURL("image/jpeg", q);
    while (data.length > 650000 && q > 0.3) { q -= 0.1; data = c.toDataURL("image/jpeg", q); }
    return data;
  }

  // Receipt photos on this phone (used until family logins are on)
  const localReceipts = (() => {
    let opening = null;
    const open = () => opening || (opening = new Promise((resolve, reject) => {
      const r = indexedDB.open("nose-receipts", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("r");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }));
    const run = async (mode, fn) => {
      const dbh = await open();
      return new Promise((resolve, reject) => {
        const t = dbh.transaction("r", mode);
        const req = fn(t.objectStore("r"));
        t.oncomplete = () => resolve(req && req.result);
        t.onerror = () => reject(t.error);
      });
    };
    return {
      put: (id, v) => run("readwrite", (st) => st.put(v, id)),
      get: (id) => run("readonly", (st) => st.get(id)),
      del: (id) => run("readwrite", (st) => st.delete(id)),
    };
  })();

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
    // sdl: payroll is over R500 000 a year (R818 736 in the 2026 financial statements), so SDL applies.
    // coida: Compensation Fund rate in % of pay – about 1% going by the 2026 statements; the real rate is on the COIDA assessment.
    const defaultSettings = () => ({ vatCycle: "B", bizType: "sbc", yearEnd: 2, family: FAMILY.slice(), labels: DEFAULT_LABELS.slice(), sdl: true, coida: 1, grace: 5, crew: cleanCrew(null), jobs: cleanJobs(null) });
    const blank = () => ({ v: 2, people: [], shifts: defaultShifts(), nextId: 7, rosters: {}, changed: 0, money: [], clock: [], todos: [], meetings: [], settings: defaultSettings() });
    const cleanText = (t, n) => String(t == null ? "" : t).replace(/\s+/g, " ").trim().slice(0, n);
    const cleanLong = (t, n) => String(t == null ? "" : t).replace(/\r/g, "").trim().slice(0, n);
    function cleanSettings(x) {
      const d = defaultSettings();
      if (!x || typeof x !== "object") return d;
      const fam = Array.isArray(x.family) ? [...new Set(x.family.map(cleanName).map((n) => (n === "Gabby" ? "Gabbi" : n)).filter(Boolean))].slice(0, 12) : [];
      return {
        vatCycle: VAT_CYCLES[x.vatCycle] ? x.vatCycle : d.vatCycle,
        bizType: BIZ_TYPES[x.bizType] ? x.bizType : d.bizType,
        yearEnd: Number.isInteger(x.yearEnd) && x.yearEnd >= 1 && x.yearEnd <= 12 ? x.yearEnd : d.yearEnd,
        family: fam.length ? fam : d.family,
        labels: Array.isArray(x.labels) ? [...new Set(x.labels.map((l) => cleanText(l, 30)).filter(Boolean))].slice(0, 30) : d.labels,
        sdl: typeof x.sdl === "boolean" ? x.sdl : d.sdl,
        coida: Number.isFinite(Number(x.coida)) && Number(x.coida) >= 0 && Number(x.coida) <= 10 && x.coida !== "" && x.coida != null ? Math.round(Number(x.coida) * 100) / 100 : d.coida,
        grace: [0, 5, 10, 15].includes(x.grace) ? x.grace : d.grace, // minutes before someone counts as late or early
        crew: x.crew === undefined ? d.crew : cleanCrew(x.crew), // stations each shift needs, by day
        jobs: cleanJobs(x.jobs), // closing jobs
      };
    }
    function cleanMoneyEntry(e) {
      if (!e || !isISO(e.date) || !(cleanMoney(e.amount) > 0)) return null;
      const kind = e.kind === "in" ? "in" : "out";
      const amount = cleanMoney(e.amount);
      const vat = e.vat == null || e.vat === "" ? null : cleanMoney(e.vat);
      return {
        id: String(e.id || newId()),
        date: e.date,
        kind,
        amount,
        vat: vat != null && vat >= 0 && vat <= amount ? vat : null,
        cat: kind === "in" ? (INCOME.some((c) => c.id === e.cat) ? e.cat : "otherin") : (CATEGORIES.some((c) => c.id === (OLD_CATS[e.cat] || e.cat)) ? (OLD_CATS[e.cat] || e.cat) : "other"),
        note: cleanText(e.note, 160),
        supplier: cleanText(e.supplier, 60),
        vatNo: /^4\d{9}$/.test(String(e.vatNo || "")) ? String(e.vatNo) : "",
        receipt: !!e.receipt,
        staff: e.staff ? cleanName(e.staff) : "",
        month: isMonth(e.month) ? e.month : "",
        by: e.by ? cleanName(e.by) : "",
        imp: e.imp ? String(e.imp).slice(0, 120) : "", // came from a Yoco or bank statement – stops it being added twice
      };
    }
    function cleanTodo(t) {
      const text = cleanText(t && t.text, 200);
      if (!text) return null;
      return {
        id: String(t.id || newId()),
        text,
        owner: t.owner ? cleanName(t.owner) : "", // "" = the shared list
        by: t.by ? cleanName(t.by) : "",
        at: Number(t.at) || 0,
        due: isISO(t.due) ? t.due : "",
        event: t.event ? String(t.event).slice(0, 40) : "", // a calendar event this is for
        label: cleanText(t.label, 30), // category
        color: TODO_COLORS[t.color] ? t.color : "",
        priority: PRIORITIES[t.priority] && t.priority ? t.priority : "",
        items: (Array.isArray(t.items) ? t.items : []).filter((i) => i && cleanText(i.text, 150))
          .map((i) => ({ id: String(i.id || newId()), text: cleanText(i.text, 150), done: !!i.done })).slice(0, 80), // a checklist ("New list")
        remind: isRemind(t.remind) ? t.remind : "", // "2026-12-10T09:00"
        repeat: REPEATS[t.repeat] ? t.repeat : "",
        done: !!t.done,
        doneAt: Number(t.doneAt) || 0,
        doneBy: t.doneBy ? cleanName(t.doneBy) : "",
        touched: Number(t.touched) || Number(t.at) || 0,
        stuck: !!t.stuck,
        updates: (Array.isArray(t.updates) ? t.updates : [])
          .filter((u) => u && cleanText(u.text, 300))
          .map((u) => ({ at: Number(u.at) || 0, by: u.by ? cleanName(u.by) : "", text: cleanLong(u.text, 300) }))
          .slice(-40),
      };
    }
    function cleanMeeting(m) {
      if (!m || !["topic", "meeting", "event"].includes(m.type)) return null;
      const base = { id: String(m.id || newId()), type: m.type, by: m.by ? cleanName(m.by) : "", at: Number(m.at) || 0 };
      if (m.type === "event") {
        const title = cleanText(m.title, 120);
        if (!title || !isISO(m.date)) return null;
        return Object.assign(base, {
          title, date: m.date,
          time: isHM(m.time) ? m.time : "",
          end: isHM(m.time) && isHM(m.end) ? m.end : "",
          kind: EVENT_KINDS[m.kind] ? m.kind : "work",
          where: cleanText(m.where, 120),
          who: (Array.isArray(m.who) ? m.who : []).map(cleanName).filter(Boolean).slice(0, 12),
          note: cleanLong(m.note, 1000),
          staff: !!m.staff,
        });
      }
      if (m.type === "topic") {
        const text = cleanText(m.text, 200);
        return text ? Object.assign(base, { text, done: !!m.done, meeting: m.meeting ? String(m.meeting) : "" }) : null;
      }
      return Object.assign(base, {
        date: isISO(m.date) ? m.date : today(),
        who: (Array.isArray(m.who) ? m.who : []).map(cleanName).filter(Boolean).slice(0, 12),
        notes: (Array.isArray(m.notes) ? m.notes : []).filter((n) => n && cleanText(n.topic, 200))
          .map((n) => ({ topic: cleanText(n.topic, 200), note: cleanLong(n.note, 2000) })).slice(0, 60),
        extra: cleanLong(m.extra, 4000),
        actions: (Array.isArray(m.actions) ? m.actions : []).map((a) => cleanText(a, 220)).filter(Boolean).slice(0, 60),
      });
    }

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
          // Shop clock: added without being asked to clock in yet (invite them later from Team)
          noClock: p.noClock === true,
          invited: isISO(p.invited) ? p.invited : "",
          // Team notes (family only – the roster is only open to family logins)
          good: cleanSkills(p.good),
          next: cleanSkills(p.next).filter((x) => !cleanSkills(p.good).includes(x)), // to train on next
          learning: p.learning === true,
          tnote: cleanLong(p.tnote, 300),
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
            prep: !!(x && x.prep), // a daytime kitchen prep shift: kitchen hands only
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
          // Who got which shared chore on each shift (kept so it doesn't reshuffle)
          const jobs = {};
          Object.entries(r.jobs && typeof r.jobs === "object" ? r.jobs : {}).forEach(([k, j]) => {
            if (!assign[k] || !j || typeof j.on !== "string" || !Array.isArray(j.c)) return;
            // Each chore is { t: the job, n: who } (Firestore can't keep arrays inside arrays)
            const c = j.c.filter((x) => x && typeof x === "object").map((x) => ({ t: String(x.t || "").slice(0, 160), n: cleanName(x.n) })).filter((x) => x.t && x.n).slice(0, 20);
            if (c.length) jobs[k] = { on: j.on.slice(0, 600), c };
          });
          if (Object.keys(jobs).length) rosters[mk].jobs = jobs;
        });
      }
      const nextId = Math.max(Number(s.nextId) || 1, ...shifts.map((x) => x.id + 1), 1);
      const list = (a, fn) => (Array.isArray(a) ? a : []).map(fn).filter(Boolean).sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
      return {
        v: 2, people, shifts, nextId, rosters, changed: Number(s.changed) || 0,
        money: list(s.money, cleanMoneyEntry),
        clock: cleanClock(s.clock),
        todos: list(s.todos, cleanTodo),
        meetings: list(s.meetings, cleanMeeting),
        settings: cleanSettings(s.settings),
      };
    }

    const readLocal = () => { try { return sanitize(JSON.parse(lsGet(KEY))); } catch (e) { return null; } };
    // Family logins: when Firebase is set up, everything is shared through the family account
    const cloud = window.NoseCloud && window.NoseCloud.configured ? window.NoseCloud : null;
    let state = cloud ? blank() : (readLocal() || blank());
    let cloudStatus = cloud ? "loading" : "off"; // loading | signedout | denied | who | ready | error
    let user = null;
    let users = []; // [{ id, name, email }] – who has logged in
    let me = cloud ? "" : (lsGet("nose-me") || "");
    let last = null; // what the family account holds, to send only what changed
    let stopWatch = null;
    let settled = false; // this login's first full load has been handled
    let loginNote = "";
    const savedTab = lsGet(`${KEY}-tab`);
    let tab = ["roster", "team", "hours", "pay", "money", "shifts"].includes(savedTab) ? savedTab : (state.people.length ? "roster" : "team");
    // After the first week of a month, plan the next month
    let month = (() => { const now = new Date(); return now.getDate() > 7 ? addMonths(monthOf(now), 1) : monthOf(now); })();
    let note = "";
    let incoming = readIncoming();
    let pdf = null; // { mk, file, url } – the last PDF made, reused until the roster changes
    let makingPdf = false;

    const splitState = (st) => { const { money, todos, meetings, ...rest } = st; return { rest, money, todos, meetings }; };
    const COLS = ["money", "todos", "meetings"];
    function remember(st) {
      const p = splitState(st);
      const out = { roster: JSON.stringify(p.rest) };
      COLS.forEach((c) => { out[c] = new Map(p[c].map((x) => [x.id, JSON.stringify(x)])); });
      return out;
    }
    function cloudSave() {
      const p = splitState(state);
      const jobs = [];
      const rj = JSON.stringify(p.rest);
      if (rj !== last.roster) {
        last.roster = rj;
        jobs.push(Promise.resolve().then(() => cloud.setRoster(JSON.parse(rj))));
      }
      COLS.forEach((col) => {
        const prev = last[col];
        const next = new Map();
        const puts = [];
        p[col].forEach((x) => { const j = JSON.stringify(x); next.set(x.id, j); if (prev.get(x.id) !== j) puts.push(JSON.parse(j)); });
        const dels = [...prev.keys()].filter((id) => !next.has(id));
        last[col] = next;
        if (puts.length || dels.length) jobs.push(cloud.apply(col, puts, dels));
      });
      Promise.all(jobs).catch((err) => {
        if (last) last.roster = ""; // try the roster again on the next save
        note = err && err.code === "permission-denied" ? "This login isn't allowed to change the records." : "Couldn't save to the family account. Check the internet and try again.";
        render();
      });
    }
    // Adds records from another copy (an old phone, a backup) without losing anything here
    function mergeIn(src, everything) {
      const byId = (a, b) => { const have = new Set(a.map((x) => x.id)); return a.concat(b.filter((x) => !have.has(x.id))); };
      const base = everything ? Object.assign({}, src) : Object.assign({}, state);
      base.money = byId(state.money, src.money);
      base.todos = byId(state.todos, src.todos);
      base.meetings = byId(state.meetings, src.meetings);
      if (!everything) {
        base.people = state.people.concat(src.people.filter((p) => !person(p.name)));
        base.clock = cleanClock(state.clock.concat(src.clock));
        Object.entries(src.rosters).forEach(([mk, r]) => { if (!state.rosters[mk]) base.rosters = Object.assign({}, base.rosters, { [mk]: r }); });
      }
      return sanitize(base);
    }
    // Records on this phone from before the family logins
    function leftovers() {
      if (!cloud || lsGet(`${KEY}-moved`)) return null;
      const local = readLocal();
      if (!local) return null;
      const have = (a) => new Set(a.map((x) => x.id));
      const m = have(state.money); const t = have(state.todos);
      const count = local.money.filter((x) => !m.has(x.id)).length + local.todos.filter((x) => !t.has(x.id)).length
        + local.people.filter((p) => !person(p.name)).length;
      return count ? { local, count } : null;
    }

    function startCloud() {
      cloudStatus = "loading";
      render();
      cloud.start().then(() => {
        cloud.onUser((u) => {
          if (stopWatch) { stopWatch(); stopWatch = null; }
          user = u;
          last = null;
          settled = false;
          users = [];
          me = "";
          state = blank();
          if (!u) { cloudStatus = "signedout"; render(); return; }
          cloudStatus = "loading";
          render();
          const parts = {};
          stopWatch = cloud.watch((part, val) => {
            parts[part] = val;
            if (["roster", "money", "todos", "meetings", "users"].every((k) => k in parts)) gotCloud(parts);
          }, (err) => {
            cloudStatus = err && err.code === "permission-denied" ? "denied" : "error";
            render();
          });
        });
      }).catch(() => { cloudStatus = "error"; render(); });
    }
    function gotCloud(parts) {
      const before = JSON.stringify([users, me, cloudStatus]);
      users = parts.users.map((u) => ({ id: u.id, name: cleanName(u.name), email: String(u.email || "") })).filter((u) => u.name);
      const mine = users.find((u) => u.id === user.uid);
      me = mine ? mine.name : "";
      const next = sanitize(Object.assign(blank(), parts.roster || {}, { money: parts.money, todos: parts.todos, meetings: parts.meetings }));
      const first = !last;
      last = remember(next);
      if (first && !parts.roster) last.roster = "";
      // Our own saves come straight back: only redraw when something really changed (keeps typing and messages intact)
      const changed = first || JSON.stringify(next) !== JSON.stringify(sanitize(state));
      if (changed) state = next;
      cloudStatus = me ? "ready" : "who";
      // Clock-ins from staff phones (QR on the shop iPad) become clock times on the roster
      const fromShop = me && parts.punches ? mergeClock(punchesToClock(parts.punches)) : 0;
      if (!changed && !fromShop && settled && before === JSON.stringify([users, me, cloudStatus])) return;
      if (fromShop && settled) save();
      if (!settled && me) {
        settled = true;
        // First time on this phone: move its old records into the family account if the account is empty
        const local = readLocal();
        if (!parts.roster && !lsGet(`${KEY}-moved`) && local && (local.people.length || local.money.length || local.todos.length)) {
          state = mergeIn(local, true);
          lsSet(`${KEY}-moved`, "1");
          note = "Moved this phone's records into the family account ✓";
        }
        syncLocalClock();
        save();
      }
      render();
    }

    function save() {
      if (cloud) { if (cloudStatus === "ready" && last) cloudSave(); return; }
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
    // Kitchen hands (role says "kitchen") do the daytime prep shifts; everyone else the serving shifts
    const isKitchen = (p) => /kitchen/i.test(p.role || "");
    const fits = (p, sh) => (sh && sh.prep ? isKitchen(p) : !isKitchen(p));
    const canWork = (name, wd, ds, sh) => { const p = person(name); return !!p && p.days.includes(wd) && !p.off.includes(ds) && (!sh || fits(p, sh)); };
    const newPerson = (o) => Object.assign({ name: "", days: [], max: null, off: [], role: "", start: "", payType: "hour", rates: [], bonuses: [], leave: [], extra: [], noClock: false, invited: "", good: [], next: [], learning: false, tnote: "" }, o);

    // ---------- Hours, pay & leave ----------
    let profile = null; // name of the open staff profile
    let notesOpen = false; // the family-only Team notes page
    let showMix = lsGet(`${KEY}-mix`) !== "0"; // team mix hints on the roster
    let training = TRAINING_DEFAULT; // the quiet nights, worked out when the roster is drawn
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
      const kinds = {
        SARS: ["tax", `PAYE, UIF & SDL for ${monthLabel(mk)} (EMP201)`],
        "SARS VAT": ["vatpay", `VAT up to ${monthLabel(mk)} (VAT201)`],
        "SARS income tax": ["itax", `Provisional tax (IRP6) – ${monthLabel(mk)}`],
      };
      const [cat, what] = kinds[p.name] || ["wages", `${p.name} – pay for ${monthLabel(mk)}`];
      state.money.push(cleanMoneyEntry({ id: newId(), date: today(), kind: "out", amount: cleanMoney(amount), vat: 0, cat, note: what, staff: p.name, month: mk, by: me }));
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
    // Staggered starts: all the serving shifts on one day work as one team. The stations, the
    // shift lead and the closing jobs go by everyone on that day, and show on the day's first shift.
    function teamSlots(sl) {
      return shiftsOn(sl.wd).filter((s) => !s.prep && s.need > 0).map((s) => ({ key: `${sl.ds}|${s.id}`, date: sl.date, ds: sl.ds, wd: sl.wd, s }));
    }
    function dayTeam(sl, r, assign) {
      const a = assign || (r && r.assign) || {};
      const list = sl.s.prep ? [] : teamSlots(sl);
      if (!list.some((x) => x.key === sl.key)) return { first: true, slot: sl, key: sl.key, names: (a[sl.key] || []).slice(), size: 1 };
      return { first: list[0].key === sl.key, slot: list[0], key: list[0].key, names: [...new Set(list.flatMap((x) => a[x.key] || []))], size: list.length };
    }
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
      const freeFor = (sl) => state.people.filter((p) => p.days.includes(sl.wd) && !p.off.includes(sl.ds) && fits(p, sl.s));
      const order = shuffle(slots).sort((a, b) => freeFor(a).length - freeFor(b).length);

      order.forEach((sl) => {
        const wk = iso(mondayOf(sl.date));
        const wc = (n) => week[`${n}|${wk}`] || 0;
        const onTeam = sl.s.prep ? assign[sl.key] : dayTeam(sl, null, assign).names; // staggered shifts overlap: one of them each
        let c = freeFor(sl).filter((p) => !onTeam.includes(p.name) && (p.max == null || wc(p.name) < p.max));
        const notYetToday = c.filter((p) => !onDay[`${p.name}|${sl.ds}`]);
        if (notYetToday.length) c = notYetToday;
        if (!c.length) return; // stays an open spot
        const isBusy = sl.wd >= BUSY_FROM;
        // Someone who covers a station still missing counts as two shifts "fresher", so skills win
        // unless it would make the shares clearly unfair
        const roles = sl.s.prep ? [] : crewFor(sl.wd);
        const on = dayTeam(sl, null, assign).names.map(person).filter(Boolean);
        const shortNow = roles.length ? fillRoles(on, roles).short.length : 0;
        const gain = {};
        c.forEach((p) => { gain[p.name] = roles.length && !blankNotes(p) && fillRoles([...on, p], roles).short.length < shortNow ? 2 : 0; });
        c = shuffle(c).sort((a, b) => (count[a.name] - gain[a.name]) - (count[b.name] - gain[b.name])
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
    const loadedScripts = {};
    function loadScript(src) {
      if (!loadedScripts[src]) {
        loadedScripts[src] = new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src;
          s.onload = resolve;
          s.onerror = () => { delete loadedScripts[src]; reject(new Error("load")); };
          document.head.append(s);
        });
      }
      return loadedScripts[src];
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
      // The built-in PDF fonts only know Western letters: one dash or emoji outside them turns a whole line into
      // spaced-out gibberish that runs over the next box. Swap or drop anything they can't draw.
      const safe = (v) => [...String(v).replace(/[\u2012-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, "...").replace(/\u0141/g, "L").replace(/\u0142/g, "l")]
        .map((c) => (c.charCodeAt(0) <= 255 ? c : c.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))
        .join("").replace(/[^\x20-\x7e\xa0-\xff]/g, "").replace(/ {2,}/g, " ").trim();
      const drawText = doc.text.bind(doc);
      const split = doc.splitTextToSize.bind(doc);
      doc.text = (v, ...rest) => drawText(Array.isArray(v) ? v.map(safe) : safe(v), ...rest);
      doc.splitTextToSize = (v, ...rest) => split(safe(v), ...rest);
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
      // Footer: everyone's shift count, sized so it never runs into the line under it
      const { c } = countsFor(mk);
      const summary = state.people.slice().sort(byName).map((p) => `${p.name} ${c[p.name] || 0}`).join("   ·   ");
      let sumSize = 9.5;
      let sumLines;
      for (;;) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(sumSize);
        sumLines = doc.splitTextToSize(summary, W - 2 * M - 34);
        if (sumLines.length <= 2 || sumSize <= 7) break;
        sumSize -= 0.5;
      }
      const sumLineH = sumSize * 0.42;
      const footH = 14 + sumLines.length * sumLineH;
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
          // Lay the box out, shrinking the writing until it fits inside (busy days, long names, several shifts)
          const layout = (k) => {
            const ops = [];
            list.forEach(({ s, names }) => {
              if (!sameTime && s.time) ops.push({ text: s.time, font: "bold", size: 7.5 * k, color: MUTED, lh: 3.5 * k });
              doc.setFont("helvetica", "normal");
              doc.setFontSize(9.5 * k);
              doc.splitTextToSize(names.join(", "), cw - 5).forEach((line) => ops.push({ text: line, font: "normal", size: 9.5 * k, color: [0, 0, 0], lh: 4.1 * k }));
              const open = s.need - names.length;
              if (open > 0) ops.push({ text: `+${plural(open, "open spot")}`, font: "normal", size: 8.5 * k, color: WARN, lh: 3.8 * k });
            });
            return { ops, height: ops.reduce((t, o) => t + o.lh, 0) };
          };
          const room = ch - 7 - 1.5;
          let k = 1;
          let lay = layout(k);
          while (lay.height > room && k > 0.55) { k -= 0.05; lay = layout(k); }
          let ty = y + 7;
          for (const o of lay.ops) {
            if (ty + o.lh > y + ch - 1) break; // still too much: stop at the box edge rather than write over the next day
            ty += o.lh;
            doc.setFont("helvetica", o.font);
            doc.setFontSize(o.size);
            doc.setTextColor(...o.color);
            doc.text(o.text, x + 2.5, ty);
          }
        }
      }

      const fy = H - footH + 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...GREEN);
      doc.text("Shifts this month", M, fy);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(sumSize);
      doc.setTextColor(0, 0, 0);
      sumLines.forEach((line, i) => doc.text(line, M + 33, fy + i * sumLineH));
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
          h("p", {}, `${plural(s.people.length, "person", "people")}, ${plural(Object.keys(s.rosters).length, "saved month")}. ${cloud ? "This replaces the team and rosters in the family account (money and to-dos are added, nothing is deleted)." : "This replaces the roster on this device."}`),
          h("div", { class: "row" },
            h("button", { class: "btn", type: "button", onclick: () => {
              state = cloud ? mergeIn(s, true) : s;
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
      const tn = trainingDays();
      training = tn.days;
      const hasNotes = state.people.some((p) => p.good.length || p.next.length || p.learning);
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
          waButton("🔗 Send the link", shareText(month, r), { class: "btn btn--ghost", "data-key": "send-link", onclick: async (e) => {
            // Phones: the share menu, so it can go straight to the staff group. Computers: WhatsApp Web via the link itself.
            if (!navigator.share || !matchMedia("(pointer: coarse)").matches) return;
            e.preventDefault();
            try { await navigator.share({ text: packLinks(shareText(month, r)) }); } catch (err) {
              if (err.name !== "AbortError") { window.open(waUrl(shareText(month, r)), "_blank"); }
            }
          } }),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "copy-link", onclick: async () => {
            note = (await copyText(shareText(month, r))) ? "Link copied – paste it in the staff group." : "Couldn't copy the link.";
            render();
          } }, "Copy the link")),
        pdf && pdf.mk === month ? h("p", { class: "small" }, h("a", { href: pdf.url, download: pdf.file.name }, "Download the PDF instead")) : null));

      if (open) {
        out.push(h("div", { class: "card card--warn" },
          h("p", {}, `${plural(open, "open spot")} – nobody else is free for ${open === 1 ? "it" : "them"}. Tap an open spot to pick someone anyway, or ask around.`)));
      }

      // Shifts whose number of people doesn't match the stations they need
      const offCount = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, list: shiftsOn(d).filter((x) => x.need > 0 && !x.prep), size: crewFor(d).length }))
        .filter((x) => x.size && x.list.length && x.list.reduce((t, sh) => t + sh.need, 0) !== x.size);
      if (offCount.length) {
        out.push(h("div", { class: "card card--warn" },
          h("p", {}, `The stations need ${offCount.map((x) => `${x.size} on ${DAYS[x.d]}`).join(", ")}, but the shifts are set to ${offCount.map((x) => `${x.list.map((sh) => sh.need).join(" + ")} on ${DAYS[x.d]}`).join(", ")}.`),
          h("div", { class: "row" },
            h("button", { class: "btn btn--small", type: "button", "data-key": "match-crew", onclick: () => {
              // One shift: it takes the whole team. Staggered: the later shifts keep theirs, the first takes the rest
              offCount.forEach((x) => { const later = x.list.slice(1).reduce((t, sh) => t + sh.need, 0); x.list[0].need = Math.max(1, x.size - later); });
              touch();
              save();
              note = "Shifts now match the stations. Redo the month to fill the new spots.";
              render();
            } }, "Match the shifts"),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => go("shifts") }, "Change the stations"))));
      }

      // Training nights and the family-only team mix
      if (training.length || hasNotes) {
        out.push(h("div", { class: "card mix-key" },
          training.length ? h("p", { class: "small", style: "margin:0" }, `🎓 Training nights: ${training.map((d) => DAYS_LONG[d]).join(" and ")} – the quietest nights${tn.fromData ? " going by the card and cash sales in Money" : " (card sales, Jun–Nov 2026)"}. Put new staff on these first; Friday is the busiest.`) : null,
          hasNotes ? h("div", { class: "row", style: "margin-top:8px" },
            h("span", { class: "small muted" }, "🔒 Team mix hints from your Team notes (only family see this page)."),
            h("button", { class: "btn btn--small btn--ghost", type: "button", "data-key": "mix-toggle", "aria-pressed": String(showMix), onclick: () => { showMix = !showMix; lsSet(`${KEY}-mix`, showMix ? "1" : "0"); render(); } }, showMix ? "Hide hints" : "Show hints")) : null));
      }

      // The month, a week per card
      weeksOf(monthDates(month)).forEach((wk) => {
        const rows = [];
        wk.dates.forEach((date) => {
          slots.filter((sl) => sl.ds === iso(date)).forEach((sl) => rows.push(shiftRow(sl, r, c)));
        });
        if (!rows.length) return;
        const weekSlots = slots.filter((sl) => !sl.s.prep && wk.dates.some((d) => iso(d) === sl.ds) && dayTeam(sl, r).first && dayTeam(sl, r).names.length);
        out.push(h("div", { class: "card day-card" }, h("h3", {}, `Week of ${dayLabel(parseISO(wk.key))}`), rows,
          weekSlots.length ? h("div", { class: "row", style: "margin-top:10px" },
            waButton("📋 Send this week's jobs", jobsText(weekSlots, r, false), { class: "btn btn--small btn--ghost", "data-key": `week-jobs-${wk.key}` })) : null));
      });

      if (jobsDirty) { jobsDirty = false; save(); }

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
      const team = dayTeam(sl, r);
      const when = `${dayLabel(sl.date)}${sl.s.time ? ` ${sl.s.time}` : ""}`;
      const chips = names.map((n, idx) => {
        const ok = canWork(n, sl.wd, sl.ds, sl.s);
        return h("span", { class: `chip${ok ? "" : " chip--warn"}`, title: ok ? null : "Not usually free that day" },
          n,
          ok ? null : h("span", { class: "chip__flag" }, " (not free)"),
          h("button", { type: "button", "data-key": `rm-${sl.key}-${idx}`, "aria-label": `Take ${n} off ${when}`,
            onclick: () => { names.splice(idx, 1); rosterChanged(); render(); } }, "×"));
      });
      const spots = [];
      for (let i = names.length; i < sl.s.need; i++) {
        const others = state.people.filter((p) => !names.includes(p.name) && (sl.s.prep || !team.names.includes(p.name)));
        // Someone who covers a station the shift is short of goes first
        const short = !sl.s.prep && crewFor(sl.wd).length ? fillRoles(team.names.map(person).filter(Boolean), crewFor(sl.wd)).short : [];
        const fills = (p) => (blankNotes(p) ? "" : short.find((r) => canDo(p, r)) || "");
        const free = others.filter((p) => canWork(p.name, sl.wd, sl.ds, sl.s)).sort((a, b) => !fills(a) - !fills(b) || (counts[a.name] || 0) - (counts[b.name] || 0));
        const notFree = others.filter((p) => !canWork(p.name, sl.wd, sl.ds, sl.s));
        const opt = (p) => h("option", { value: p.name }, `${p.name} (${plural(counts[p.name] || 0, "shift")})${fills(p) ? ` – ${roleText(fills(p))}` : ""}`);
        spots.push(h("select", { class: "spot", "data-key": `spot-${sl.key}-${i}`, "aria-label": `Open spot on ${when}: choose someone`,
          onchange: (e) => { if (e.target.value) { names.push(e.target.value); rosterChanged(); render(); } } },
          h("option", { value: "" }, "Open spot – choose…"),
          free.length ? h("optgroup", { label: "Free that day" }, free.map(opt)) : null,
          notFree.length ? h("optgroup", { label: "Not free" }, notFree.map(opt)) : null));
      }
      const mix = showMix && !sl.s.prep && team.first ? teamMix(team.names, sl.wd) : { warn: [], tips: [], lineup: [] };
      const jobs = sl.s.prep || !team.first ? null : closingFor(sl, r);
      return h("div", { class: "shift" },
        h("div", { class: "shift__time" }, dayLabel(sl.date), multi && sl.s.time ? h("span", { class: "shift__sub" }, sl.s.time) : null,
          sl.s.prep ? h("span", { class: "shift__sub shift__train" }, "🥣 kitchen prep") : null,
          !sl.s.prep && !team.first ? h("span", { class: "shift__sub" }, `joins the ${team.slot.s.time || "first"} team`) : null,
          !sl.s.prep && team.first && training.includes(sl.wd) ? h("span", { class: "shift__sub shift__train", title: "A quiet night – good for training new staff" }, "🎓 training night") : null),
        h("div", { class: "shift__people" }, chips, spots,
          mix.lineup.length ? h("p", { class: "shift__lineup" }, mix.lineup.join(" · ")) : null,
          mix.warn.length || mix.tips.length ? h("ul", { class: "shift__mix" }, mix.warn.map((m) => h("li", {}, m)), mix.tips.map((m) => h("li", { class: "shift__tip" }, m))) : null,
          jobs && jobs.lines.length ? h("details", { class: "shift__jobs" },
            h("summary", { class: "small" }, "🧹 Closing jobs"),
            h("ul", {}, jobs.lines.map((l) => h("li", { class: "small" }, l))),
            waButton("Send tonight's checklist", jobsText([sl], r, true), { class: "btn btn--small btn--ghost", "data-key": `jobs-wa-${sl.key}` })) : null));
    }

    // The quietest open nights, from daily card and cash takings in Money (last 6 months);
    // until there are at least 6 days of takings for every open night, Tue and Wed
    function trainingDays() {
      const open = [...new Set(state.shifts.filter((x) => x.need > 0).map((x) => x.day))];
      const from = iso(addDays(new Date(), -183));
      const byDate = {};
      state.money.forEach((e) => { if (e.kind === "in" && (e.cat === "card" || e.cat === "cash") && e.date >= from) byDate[e.date] = (byDate[e.date] || 0) + e.amount; });
      const per = {};
      Object.entries(byDate).forEach(([d, v]) => { const wd = wdOf(parseISO(d)); (per[wd] = per[wd] || []).push(v); });
      const median = (a) => { const b = a.slice().sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
      if (open.length < 3 || !open.every((d) => (per[d] || []).length >= 6)) return { days: TRAINING_DEFAULT.filter((d) => open.includes(d)), fromData: false };
      return { days: open.slice().sort((a, b) => median(per[a]) - median(per[b])).slice(0, 2).sort(), fromData: true };
    }

    // ---------- Closing jobs ----------
    const STATIONS = [
      { label: "🔥 Ovens", roles: ["opener"], lists: [["ovenOpen", "When you arrive"], ["oven", "Closing"]] },
      { label: "🍅 Opening & topping", roles: ["opener", "top"], lists: [["topOpen", "When you arrive"], ["top", "Closing"]] }, // shared: openers and toppers help each other
      { label: "✂️ Cutting station", roles: ["leadcut", "cut"], lists: [["cutOpen", "When you arrive"], ["cut", "Closing"]] },
      { label: "😊 Front of house", roles: ["foh"], lists: [["fohOpen", "When you arrive"], ["foh", "Closing"]] },
    ];
    let jobsDirty = false;
    // The shared chores for one shift, given out so that over the month everyone does about the
    // same number, and each chore goes round. Kept on the roster so it doesn't reshuffle.
    function shareChores(sl, r) {
      const team = dayTeam(sl, r);
      const names = team.names;
      sl = team.slot;
      const list = state.settings.jobs.general;
      if (!names.length || !list.length) return [];
      r.jobs = r.jobs || {};
      const on = names.slice().sort().join("|");
      const had = r.jobs[sl.key];
      if (had && had.on === on && had.c.length === list.length && had.c.every((x, i) => x.t === list[i])) return had.c.map((x) => [x.t, x.n]);
      const total = {}, same = {};
      Object.entries(r.jobs).forEach(([k, j]) => { if (k !== sl.key) j.c.forEach(({ t: c, n }) => { total[n] = (total[n] || 0) + 1; same[`${n}|${c}`] = (same[`${n}|${c}`] || 0) + 1; }); });
      const tonight = {};
      const c = shuffle(list.slice()).map((chore) => {
        const pick = shuffle(names.slice()).sort((a, b) => (tonight[a] || 0) - (tonight[b] || 0)
          || (total[a] || 0) - (total[b] || 0) || (same[`${a}|${chore}`] || 0) - (same[`${b}|${chore}`] || 0))[0];
        tonight[pick] = (tonight[pick] || 0) + 1;
        total[pick] = (total[pick] || 0) + 1;
        return [chore, pick];
      }).sort((x, y) => list.indexOf(x[0]) - list.indexOf(y[0]));
      r.jobs[sl.key] = { on, c: c.map(([t, n]) => ({ t, n })) };
      jobsDirty = true;
      return c;
    }
    // Who is on each station, going by the line-up from Team notes
    function stationsOf(sl, r) {
      const ps = dayTeam(sl, r).names.map(person).filter(Boolean);
      const roles = crewFor(sl.wd);
      const at = {};
      if (roles.length) { const { who } = fillRoles(ps, roles); roles.forEach((role, i) => { if (who[i]) (at[role] = at[role] || []).push(who[i].name); }); }
      return STATIONS.map((st) => ({ st, who: [...new Set(st.roles.flatMap((ro) => at[ro] || []))] }));
    }
    // The shift lead: someone marked "Can run a shift", or else a family member on the shift
    function leadOf(names) {
      const ps = names.map(person).filter(Boolean);
      const lead = ps.find((p) => p.good.includes("lead")) || ps.find((p) => state.settings.family.some((f) => sameName(f, p.name)));
      return lead ? lead.name : "";
    }
    function closingFor(sl, r) {
      const names = dayTeam(sl, r).names;
      if (!names.length) return { lines: [] };
      const J = state.settings.jobs;
      const lines = stationsOf(sl, r).filter(({ st }) => st.lists.some(([k]) => J[k].length))
        .map(({ st, who }) => `${st.label}: ${who.length ? who.join(" & ") : "whoever is on it"}`);
      shareChores(sl, r).forEach(([c, n]) => lines.push(`🧹 ${n}: ${c}`));
      const lead = leadOf(names);
      lines.push(`📣 ${lead || "The shift lead"} runs the huddle, counts mistakes and sends the end-of-shift report`);
      lines.push(`✅ ${lead || "The shift lead"} checks it's all done before anyone leaves`);
      return { lines };
    }
    // WhatsApp checklist: one shift in full, or a week with the station lists once at the end
    function jobsText(list, r, full) {
      const J = state.settings.jobs;
      const ticks = (a) => a.map((t) => `☐ ${t}`).join("\n");
      const stationBlock = (st) => st.lists.filter(([k]) => J[k].length).map(([k, when]) => `${when ? `${when}:\n` : ""}${ticks(J[k])}`).join("\n");
      const out = [];
      if (full) {
        const sl = list[0];
        out.push(`🧹 Shift checklist – ${dayLabel(sl.date)}`, "When you arrive: get your station ready. At closing: clean your station, do your shared job, and the shift lead ticks it all off before anyone leaves.", "");
        if (J.everyOpen.length) out.push("*🙋 Everyone – when you arrive*", ticks(J.everyOpen), "");
        stationsOf(sl, r).forEach(({ st, who }) => {
          const block = stationBlock(st);
          if (block) out.push(`*${st.label} – ${who.length ? who.join(" & ") : "whoever is on it"}*`, block, "");
        });
        const c = shareChores(sl, r);
        if (c.length) out.push("*🧹 Shared jobs*", c.map(([t, n]) => `☐ ${t} – ${n}`).join("\n"), "");
        out.push(`✅ Shift lead: ${leadOf(dayTeam(sl, r).names) || "whoever is leading tonight"}`,
          "📣 5-minute huddle before opening, ❌ count every mistake, and 🌙 send the end-of-shift report (cash-up, mistakes, closing jobs) here:",
          pageUrl("lead.html"));
        return out.join("\n");
      }
      out.push(`📋 Closing jobs – week of ${dayLabel(list[0].date)}`, "");
      list.forEach((sl) => {
        out.push(`*${dayLabel(sl.date)}*`);
        const st = stationsOf(sl, r).filter(({ who }) => who.length).map(({ st: x, who }) => `${x.label}: ${who.join(" & ")}`);
        if (st.length) out.push(st.join(" · "));
        shareChores(sl, r).forEach(([t, n]) => out.push(`☐ ${n} – ${t}`));
        out.push(`✅ Checks it all: ${leadOf(dayTeam(sl, r).names) || "the shift lead"}`, "");
      });
      out.push("*What each station does when you arrive and at closing*");
      if (J.everyOpen.length) out.push("", "🙋 Everyone – when you arrive", ticks(J.everyOpen));
      STATIONS.forEach((st) => { const block = stationBlock(st); if (block) out.push("", st.label, block); });
      return out.join("\n");
    }

    // ---------- Who does what on a shift ----------
    const blankNotes = (p) => !p.good.length && !p.next.length;
    const canDo = (p, role) => blankNotes(p) || (ROLES[role].all ? ROLES[role].skills.every((k) => p.good.includes(k)) : ROLES[role].skills.some((k) => p.good.includes(k)));
    // The stations a shift on this day needs, e.g. ["foh", "leadcut", "opener", "top"]
    const crewFor = (wd) => { const c = state.settings.crew[wd] || {}; return Object.keys(ROLES).flatMap((r) => Array(c[r] || 0).fill(r)); };
    // Best way to cover the stations with the people on: who takes which, and what's left uncovered
    function fillRoles(ps, roles) {
      let best = { n: -1, who: [] };
      const who = roles.map(() => null);
      const used = new Set();
      const go = (i, n) => {
        if (n + (roles.length - i) <= best.n) return;
        if (i === roles.length) { best = { n, who: who.slice() }; return; }
        // People with notes first, so the line-up names the real strengths
        for (const p of ps.slice().sort((x, y) => blankNotes(x) - blankNotes(y))) {
          if (used.has(p) || !canDo(p, roles[i])) continue;
          used.add(p); who[i] = p;
          go(i + 1, n + 1);
          used.delete(p); who[i] = null;
        }
        go(i + 1, n);
      };
      go(0, 0);
      return { who: best.who, short: roles.filter((r, i) => !best.who[i]) };
    }
    const roleText = (r) => `${ROLES[r].icon} ${ROLES[r].label.toLowerCase()}`;

    // What a shift is missing, going by the family's Team notes. Someone with no notes yet counts
    // as able to do anything, so a blank profile never sets off a warning.
    // On training nights it also pairs people with someone who can show them a station.
    function teamMix(names, wd) {
      const ps = names.map(person).filter(Boolean);
      const warn = [], tips = [];
      let lineup = [];
      if (!ps.length) return { warn, tips, lineup };
      const roles = crewFor(wd);
      const missing = (ids) => !ps.some((p) => blankNotes(p) || ids.some((k) => p.good.includes(k)));
      if (roles.length) {
        const { who, short } = fillRoles(ps, roles);
        lineup = roles.map((r, i) => (who[i] ? `${ROLES[r].icon} ${who[i].name}` : null)).filter(Boolean);
        const counted = {};
        short.forEach((r) => { counted[r] = (counted[r] || 0) + 1; });
        if (short.length) warn.push(`⚠️ Short: ${Object.entries(counted).map(([r, n]) => `${n > 1 ? `${n} × ` : ""}${roleText(r)}`).join(", ")}`);
      } else {
        SKILLS.filter((k) => k.key).forEach((k) => { if (missing([k.id])) warn.push(`⚠️ No one on for ${k.icon} ${k.label.toLowerCase()}`); });
      }
      if (SKILLS.some((k) => k.id === "dough") && roles.length && missing(["dough"])) warn.push("⚠️ No one on who can make 🥣 dough");
      const learners = ps.filter((p) => p.learning);
      learners.forEach((p) => {
        if (wd >= BUSY_FROM && !training.includes(wd)) warn.push(`🌱 ${p.name} is still learning – ${DAYS_LONG[wd]} is a busy night`);
      });
      if (learners.length >= 2 && learners.length * 2 >= ps.length) warn.push("🌱 Half the shift or more is still learning");
      if (training.includes(wd)) {
        ps.forEach((p) => p.next.forEach((id) => {
          const coach = ps.find((q) => q !== p && q.good.includes(id));
          if (coach) tips.push(`🎯 ${p.name} can practise ${SKILLS.find((k) => k.id === id).label.toLowerCase()} with ${coach.name}`);
        }));
      }
      return { warn, tips: tips.slice(0, 3), lineup };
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
      out.push(h("div", { class: "card notes-link" },
        h("div", {}, h("h2", { style: "margin:0" }, "🔒 Team notes"), h("p", { class: "small muted", style: "margin:4px 0 0" }, "Family only: what each person is strong at or still learning, so every shift has a strong mix.")),
        h("button", { class: "btn btn--small", type: "button", "data-key": "open-notes", onclick: () => { notesOpen = true; render(); window.scrollTo(0, 0); } }, "Open ›")));
      const notInvited = state.people.filter((p) => p.noClock);

      state.people.forEach((p, i) => {
        out.push(h("div", { class: "card person" },
          h("div", { class: "person__head" },
            h("div", {}, h("h3", {}, p.name), p.role ? h("p", { class: "small muted", style: "margin:0" }, p.role) : null,
              p.noClock ? h("p", { class: "small muted", style: "margin:2px 0 0" }, "📱 Not asked to clock in yet")
                : p.invited ? h("p", { class: "small muted", style: "margin:2px 0 0" }, `📱 Clock-in invite sent ${shortDate(p.invited)}`) : null),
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
          h("div", { class: "row", style: "margin-top:12px" },
            h("button", { class: "btn btn--small profile-link", type: "button", "data-key": `profile-${i}`, onclick: () => { profile = p.name; render(); window.scrollTo(0, 0); } }, "Profile, pay & leave ›"),
            p.noClock ? waButton("📱 Invite to clock in", clockInvite(p.name), { class: "btn btn--small btn--ghost", "data-key": `invite-${i}`, onclick: () => { markInvited([p]); } }) : null)));
      });

      const input = h("input", { type: "text", id: "new-name", maxlength: String(MAX_NAME), placeholder: "First name", autocomplete: "off" });
      const many = h("textarea", { id: "new-names", rows: "6", placeholder: "One name per line, e.g.\nKiara\nThulani\nBrenda – casual" });
      const later = h("input", { type: "checkbox", id: "new-later", checked: true });
      // "Name – role" or "Name (role)": the role is optional
      const addNames = (lines) => {
        const added = [], had = [];
        lines.forEach((line) => {
          // Split at " – ", " - ", "(" or ",", so a name like Anne-Marie stays whole
          const m = String(line).match(/^(.*?)(?:\s+[–-]\s+|\s*\(|\s*,\s*)(.*?)\)?\s*$/) || [null, line, ""];
          const n = cleanName(m[1]);
          if (!n) return;
          if (person(n)) { had.push(n); return; }
          state.people.push(newPerson({ name: n, role: m[2] ? cleanText(m[2], 40) : "", noClock: later.checked }));
          added.push(n);
        });
        if (added.length) { touch(); save(); }
        note = (added.length ? `Added ${added.join(", ")}. Now tap the days they can work, or send them the "Get everyone's days" link.` : "Nobody new to add.")
          + (had.length ? ` Already on the team: ${had.join(", ")}.` : "");
        render();
      };
      out.push(h("form", { class: "card", onsubmit: (e) => {
        e.preventDefault();
        if (!cleanName(input.value) && !many.value.trim()) { input.focus(); return; }
        addNames([input.value, ...many.value.split("\n")]);
      } },
        h("h2", {}, "Add someone yourself"),
        h("label", { for: "new-name", class: "small muted label" }, "Name"),
        h("div", { class: "row" }, input, h("button", { class: "btn", type: "submit" }, "Add")),
        h("details", { style: "margin-top:12px" },
          h("summary", { class: "small" }, "Add several at once"),
          h("label", { for: "new-names", class: "small muted label" }, "One name per line. Add a role after a dash if you like."),
          many,
          h("button", { class: "btn btn--small", type: "submit", style: "margin-top:8px" }, "Add them all")),
        h("label", { class: "row small", style: "margin-top:12px" }, later, "Don't ask them to clock in yet – invite them later")));

      const clockLink = `${pageUrl("clock.html")}#setup=${toB64({ s: state.people.filter((p) => !p.noClock).map((p) => p.name) })}`;
      const lastClock = state.clock.filter((c) => !c.del).slice(-1)[0];
      if (cloud) {
        const qrLink = `${pageUrl("clock.html")}#qr`;
        const resetSel = h("select", { "aria-label": "Whose clock PIN to reset", "data-key": "qrpin-who" }, h("option", { value: "" }, "Choose someone"), state.people.slice().sort(byName).map((p) => h("option", { value: p.name }, p.name)));
        out.push(card(
          h("h2", {}, "📱 Shop clock – QR on the iPad"),
          h("p", { class: "muted" }, "The shop iPad shows a QR code that changes every minute. Staff scan it with their own phone on the restaurant Wi-Fi, tap their name and type their PIN. The time comes from Firebase, not their phone, and the times land here by themselves – see the Hours tab."),
          h("p", { class: "small muted" }, "On the shop iPad, open this link in Safari, sign in with the shop's Gmail, and add it to the home screen:"),
          h("div", { class: "row" },
            h("a", { class: "btn", href: qrLink, target: "_blank", rel: "noopener" }, "Open the QR screen"),
            h("button", { class: "btn btn--ghost", type: "button", "data-key": "qr-copy", onclick: async () => { note = (await copyText(qrLink)) ? "QR screen link copied." : "Couldn't copy the link."; render(); } }, "Copy link")),
          notInvited.length ? [
            h("h3", { style: "margin-top:16px" }, `Not asked to clock in yet (${notInvited.length})`),
            h("p", { class: "small muted" }, `${notInvited.map((p) => p.name).join(", ")}. They're on the roster but not on the iPad's list. When you're ready, send the how-to and they show up on the iPad.`),
            h("div", { class: "row" },
              waButton("📱 Invite them all", clockInvite(""), { class: "btn btn--ghost", "data-key": "invite-all", onclick: () => { markInvited(notInvited); } }))] : null,
          h("h3", { style: "margin-top:16px" }, "Forgot their PIN?"),
          h("p", { class: "small muted" }, "Reset it and they choose a new one the next time they scan."),
          h("div", { class: "row" }, resetSel,
            h("button", { class: "btn btn--ghost", type: "button", "data-key": "qrpin-reset", onclick: async () => {
              if (!resetSel.value || !confirm(`Reset ${resetSel.value}'s clock PIN?`)) return;
              const who = resetSel.value;
              try { await cloud.delPin(who); note = `${who}'s PIN was reset. They choose a new one next time they scan.`; } catch (e) { note = "Couldn't reset it – check the internet."; }
              render();
            } }, "Reset PIN"))));
      }
      out.push(card(
        h("h2", {}, cloud ? "🕒 No Wi-Fi? The counter-phone clock" : "🕒 Shop clock-in"),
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
        h("h2", {}, cloud ? "Backup" : "New phone?"),
        h("p", { class: "muted small" }, cloud
          ? "Everything is saved in the family account. A backup link is a spare copy – keep it private, it has everyone's pay."
          : "The roster is saved on this device only. To move it, copy a backup link and open it on the new phone. Keep the link private – it has everyone's names, pay and money."),
        h("button", { class: "btn btn--ghost", type: "button", "data-key": "backup", onclick: async () => {
          note = (await copyText(`${pageUrl("roster.html")}#restore=${toB64(state)}`)) ? "Backup link copied." : "Couldn't copy the backup link.";
          render();
        } }, "Copy backup link")));
      return out;
    }

    // ---------- Clock-in invites ----------
    const clockInvite = (name) => `Hi${name ? ` ${name}` : " team"}! 🍕 From now on you clock in and out at The Nose with your own phone:\n`
      + "1. Connect to the restaurant Wi-Fi.\n"
      + "2. Open your camera and scan the QR code on the iPad at the counter.\n"
      + "3. Tap your name and choose a 4-digit PIN (keep it to yourself).\n"
      + "When you leave, scan it again to clock out.";
    // Opening WhatsApp counts as the invite: they show up on the iPad from now on
    function markInvited(list) {
      list.forEach((p) => { p.noClock = false; p.invited = today(); });
      touch();
      save();
      setTimeout(render, 0);
    }

    // ---------- Team notes (family only) ----------
    function teamNotesView() {
      const out = [h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "back-team", onclick: () => { notesOpen = false; render(); } }, "‹ All staff")];
      out.push(card(
        h("h2", {}, "🔒 Team notes"),
        h("p", { class: "muted" }, "Tap a station once for 💪 can do it well, again for 🎯 train next, and again to clear it. The roster then warns when a shift has no one for the oven, dough or front of house, and on training nights pairs people up to practise."),
        h("p", { class: "small muted" }, "Only family logins can open this. It's never in the roster PDF, the staff link or the clock. Keep it about the work – staff can ask to see what's written about them.")));
      if (!state.people.length) { out.push(card(h("p", {}, "Add the team first."))); return out; }
      const team = state.people.slice().sort(byName);
      const nights = trainingDays().days.map((d) => DAYS_LONG[d]).join(" and ");
      // Who can do what: one row per person, one column per station
      out.push(h("div", { class: "card" },
        h("h3", {}, "Who can do what"),
        h("div", { class: "htable-wrap" }, h("table", { class: "htable skill-grid" },
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Name"), SKILLS.map((k) => h("th", { scope: "col", title: k.label }, h("span", { "aria-hidden": "true" }, k.icon), h("span", { class: "sr-only" }, k.label))))),
          h("tbody", {}, team.map((p) => h("tr", {},
            h("th", { scope: "row" }, p.name, p.learning ? " 🌱" : ""),
            SKILLS.map((k) => h("td", { class: p.good.includes(k.id) ? "sk-good" : p.next.includes(k.id) ? "sk-next" : "" }, p.good.includes(k.id) ? "💪" : p.next.includes(k.id) ? "🎯" : "")))),
            h("tr", { class: "skill-grid__total" }, h("th", { scope: "row" }, "Can do it"), SKILLS.map((k) => h("td", {}, String(team.filter((p) => p.good.includes(k.id)).length))))))),
        h("p", { class: "small muted", style: "margin-top:8px" }, SKILLS.map((k) => `${k.icon} ${k.label}`).join(" · "))));
      // Gaps: stations only one person (or nobody) can do
      const gaps = SKILLS.map((k) => ({ k, can: team.filter((p) => p.good.includes(k.id)), learn: team.filter((p) => p.next.includes(k.id)) }))
        .filter((g) => g.can.length <= 1 && (g.k.key || g.learn.length || g.can.length));
      if (gaps.length) {
        out.push(h("div", { class: "card card--warn" },
          h("h3", {}, "Gaps to close"),
          h("ul", { class: "tips" }, gaps.map((g) => h("li", {},
            `${g.k.icon} ${g.k.label}: ${g.can.length ? `only ${g.can[0].name}` : "nobody yet"}`,
            g.learn.length ? ` – training next: ${g.learn.map((p) => p.name).join(", ")}` : " – pick someone to train")))));
      }
      // Practice plan: who learns what, from whom, on the quiet nights
      const plan = team.filter((p) => p.next.length).map((p) => h("li", {}, h("strong", {}, p.name), ": ",
        p.next.map((id) => { const k = SKILLS.find((x) => x.id === id); const coach = team.filter((q) => q !== p && q.good.includes(id)).map((q) => q.name); return `${k.icon} ${k.label}${coach.length ? ` (with ${coach.slice(0, 2).join(" or ")})` : ""}`; }).join(", ")));
      if (plan.length) {
        out.push(card(
          h("h3", {}, "🎯 Practice plan"),
          h("p", { class: "small muted" }, `Give people time to practise on the quiet nights (${nights}): put them on the same shift as someone who can show them, and the roster points out the pairs.`),
          h("ul", { class: "tips" }, plan)));
      }
      team.forEach((p) => {
        const id = p.name.replace(/\W+/g, "-");
        out.push(h("div", { class: "card team-note" },
          h("h3", {}, p.name, p.role ? h("span", { class: "small muted" }, ` · ${p.role}`) : null),
          h("div", { class: "skills", role: "group", "aria-label": `${p.name}'s stations` }, SKILLS.map((k) => {
            const st = p.good.includes(k.id) ? "good" : p.next.includes(k.id) ? "next" : "";
            return h("button", { type: "button", class: `skill${st ? ` skill--${st}` : ""}`, "data-key": `sk-${id}-${k.id}`,
              "aria-label": `${k.label}: ${st === "good" ? "can do it well" : st === "next" ? "train next" : "not set"}`,
              onclick: () => {
                if (st === "") p.good = [...p.good, k.id];
                else if (st === "good") { p.good = p.good.filter((x) => x !== k.id); p.next = [...p.next, k.id]; }
                else p.next = p.next.filter((x) => x !== k.id);
                save();
                render();
              } }, st === "good" ? "💪 " : st === "next" ? "🎯 " : "", `${k.icon} ${k.label}`);
          })),
          h("label", { class: "row small", style: "margin-top:10px" },
            h("input", { type: "checkbox", "data-key": `learn-${id}`, checked: p.learning, onchange: (e) => { p.learning = e.target.checked; save(); render(); } }),
            "🌱 Still learning (new or in training)"),
          h("label", { class: "small muted label", for: `tn-${id}` }, "Notes"),
          h("textarea", { id: `tn-${id}`, rows: "2", maxlength: "300", "data-key": `tn-${id}`, placeholder: "e.g. Always on time, checks stock before the shift", value: p.tnote,
            onchange: (e) => { p.tnote = cleanLong(e.target.value, 300); save(); } })));
      });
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
            h("label", { class: "small row", title: "Daytime kitchen prep: only people whose role says kitchen hand" },
              h("input", { type: "checkbox", "data-key": `prep-${s.id}`, checked: !!s.prep, onchange: (e) => { s.prep = e.target.checked; touch(); save(); render(); } }), "🥣 Kitchen prep"),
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
      // Stations each shift needs, by day
      const openDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => shiftsOn(d).some((x) => x.need > 0));
      out.push(h("div", { class: "card" },
        h("h2", {}, "Stations on each shift"),
        h("p", { class: "muted small" }, "Who each shift needs. The roster fills these from Team notes and warns when a shift is short. Refills are everyone's job; the lead cutter also takes orders and helps front of house."),
        openDays.map((d) => {
          const c = state.settings.crew[d] || {};
          const total = crewFor(d).length;
          return h("div", { class: "crew-day" },
            h("h3", {}, DAYS_LONG[d], h("span", { class: "small muted" }, total ? ` · ${plural(total, "person", "people")}` : " · no stations set")),
            h("div", { class: "crew-roles" }, Object.entries(ROLES).map(([r, role]) => h("label", { class: "small crew-role" },
              `${role.icon} ${role.label}`,
              h("select", { "data-key": `crew-${d}-${r}`, value: String(c[r] || 0), onchange: (e) => {
                const day = Object.assign({}, state.settings.crew[d] || {});
                const n = Number(e.target.value);
                if (n) day[r] = n; else delete day[r];
                state.settings.crew = Object.assign({}, state.settings.crew, { [d]: day });
                if (!Object.keys(day).length) delete state.settings.crew[d];
                save();
                render();
              } }, [0, 1, 2, 3, 4].map((n) => h("option", { value: String(n) }, String(n))))))));
        })));
      // Closing jobs, one per line
      out.push(h("div", { class: "card" },
        h("h2", {}, "Opening & closing jobs"),
        h("p", { class: "muted small" }, "One job per line. The \"when you arrive\" lists are done at the start of every shift. Station jobs go to whoever is on that station; the shared jobs are given out fairly, so over a month everyone does about the same. Each week's roster card has a button to send the week's jobs on WhatsApp, and each shift has tonight's checklist."),
        JOB_LISTS.map(([k, label]) => h("div", { class: "jobs-edit" },
          h("label", { class: "label", for: `jobs-${k}` }, label),
          h("textarea", { id: `jobs-${k}`, rows: String(Math.max(2, state.settings.jobs[k].length + 1)), "data-key": `jobs-${k}`, value: state.settings.jobs[k].join("\n"),
            onchange: (e) => { state.settings.jobs = cleanJobs(Object.assign({}, state.settings.jobs, { [k]: e.target.value.split("\n") })); save(); render(); } }))),
        h("button", { class: "btn btn--small btn--ghost", type: "button", "data-key": "jobs-reset", style: "margin-top:10px", onclick: () => {
          if (!confirm("Put all the opening and closing jobs back to the original lists?")) return;
          state.settings.jobs = cleanJobs(null);
          save();
          render();
        } }, "Back to the original lists")));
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

    // ---------- Hours tab: the roster against the shop clock ----------
    let hoursPeriod = lsGet("nose-hours-period") === "week" ? "week" : "month";
    let hoursMonth = monthOf(new Date());
    let hoursWeek = iso(mondayOf(new Date()));
    const minText = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)} min` : `${m} min`);
    const hoursRange = () => (hoursPeriod === "week"
      ? { from: hoursWeek, to: iso(addDays(parseISO(hoursWeek), 6)), label: `Week of ${longDate(hoursWeek)}`, file: `week of ${hoursWeek}` }
      : { from: `${hoursMonth}-01`, to: iso(monthDates(hoursMonth).slice(-1)[0]), label: monthLabel(hoursMonth), file: monthLabel(hoursMonth) });

    // One line per person per day they were rostered or clocked in: what was planned, what the clock says, what gets paid
    function attendance(p, from, to) {
      const grace = state.settings.grace;
      return daysWorked(p, from, to).map((s) => {
        const planned = s.time ? s.time.split(", ").map(shiftClock).filter(Boolean) : [];
        const ins = s.clock.map((c) => hmMin(c.i));
        const outs = s.clock.filter((c) => c.o).map((c) => { const m = hmMin(c.o); return m < hmMin(c.i) ? m + 24 * 60 : m; });
        const allOut = s.clock.length && s.clock.every((c) => c.o);
        let late = 0;
        let early = 0;
        if (planned.length && ins.length) late = Math.max(0, Math.min(...ins) - Math.min(...planned.map((x) => x.start)));
        if (planned.length && allOut) early = Math.max(0, Math.max(...planned.map((x) => x.end)) - Math.max(...outs));
        if (late <= grace) late = 0;
        if (early <= grace) early = 0;
        const clocked = r2(s.clock.reduce((n, c) => n + clockHours(c), 0));
        const status = s.flag === "noclock" ? (p.noClock ? "" : "missed") : s.flag === "extra" ? "unrostered" : s.flag === "open" ? "open" : s.flag === "now" ? "now" : "";
        return { p, ds: s.ds, time: s.time, planned: s.plannedHours, shifts: planned.length, clock: s.clock, clocked, pay: s.hours, late, early, status };
      });
    }
    function hoursSummary(p, from, to) {
      const days = attendance(p, from, to);
      const extra = r2(p.extra.filter((x) => x.date >= from && x.date <= to).reduce((n, x) => n + x.hours, 0));
      const count = (f) => days.filter(f).length;
      const sum = (f) => days.reduce((n, d) => n + f(d), 0);
      return {
        p, days, extra,
        shifts: sum((d) => d.shifts),
        planned: r2(sum((d) => d.planned)),
        clocked: r2(sum((d) => d.clocked)),
        pay: r2(sum((d) => d.pay) + extra),
        lateN: count((d) => d.late), lateMin: sum((d) => d.late),
        earlyN: count((d) => d.early), earlyMin: sum((d) => d.early),
        missed: count((d) => d.status === "missed"),
        missedHours: r2(sum((d) => (d.status === "missed" ? d.pay : 0))),
        unrostered: count((d) => d.status === "unrostered"),
        open: count((d) => d.status === "open"),
      };
    }
    const STATUS_TEXT = { missed: "Didn't clock in (paid from the roster)", unrostered: "Not on the roster", open: "No clock-out (paid from the roster)", now: "Working now" };
    function issuesOf(d) {
      const out = [];
      if (d.status && d.status !== "now") out.push(STATUS_TEXT[d.status]);
      if (d.late) out.push(`${minText(d.late)} late (in ${d.clock.map((c) => c.i).sort()[0]}, rostered ${d.time})`);
      if (d.early) out.push(`left ${minText(d.early)} early (out ${d.clock.map((c) => c.o).sort().slice(-1)[0]}, rostered ${d.time})`);
      return out;
    }

    function hoursCsvSummary(rows, range) {
      return [
        ["Name", "Role", "Pay type", "Rate (R)", "From", "To", "Rostered shifts", "Rostered hours", "Clocked hours", "Manual hour changes", "Hours to pay", "Times late", "Minutes late", "Times left early", "Minutes left early", "Missed shifts (no clock-in)", "Hours paid without a clock-in", "Shifts not on the roster", "Missing clock-outs"],
        ...rows.map((r) => {
          const rate = rateOn(r.p, range.to);
          return [r.p.name, r.p.role, PAY_TYPES[r.p.payType], rate ? rate.amount.toFixed(2) : "", range.from, range.to, r.shifts, r.planned, r.clocked, r.extra, r.pay, r.lateN, r.lateMin, r.earlyN, r.earlyMin, r.missed, r.missedHours, r.unrostered, r.open];
        }),
      ];
    }
    function hoursCsvDetail(rows) {
      const lines = rows.flatMap((r) => [
        ...r.days.map((d) => [d.ds, iso(mondayOf(parseISO(d.ds))), r.p.name, d.time, d.clock.map((c) => c.i).join(" / "), d.clock.map((c) => c.o || "").join(" / "), d.planned, d.clocked, d.pay, d.late, d.early, issuesOf(d).join("; ")]),
        ...r.p.extra.filter((x) => x.date >= rows.from && x.date <= rows.to).map((x) => [x.date, iso(mondayOf(parseISO(x.date))), r.p.name, "", "", "", 0, 0, x.hours, 0, 0, `Manual change${x.note ? `: ${x.note}` : ""}`]),
      ]).sort((a, b) => a[0].localeCompare(b[0]) || a[2].localeCompare(b[2]));
      return [["Date", "Week starting", "Name", "Rostered", "Clock in", "Clock out", "Rostered hours", "Clocked hours", "Hours to pay", "Minutes late", "Minutes left early", "Notes"], ...lines];
    }

    function hoursTab() {
      const range = hoursRange();
      const out = [
        h("div", { class: "tabs tabs--small", role: "tablist", "aria-label": "Week or month", style: "max-width:260px;margin:0 auto 12px" },
          [["week", "Week"], ["month", "Month"]].map(([id, label]) => h("button", { type: "button", role: "tab", "data-key": `hp-${id}`, "aria-selected": String(hoursPeriod === id), onclick: () => { hoursPeriod = id; lsSet("nose-hours-period", id); render(); } }, label))),
        hoursPeriod === "week"
          ? h("div", { class: "weeknav" },
            h("button", { class: "btn btn--ghost btn--icon", type: "button", "data-key": "hw-prev", "aria-label": "Previous week", onclick: () => { hoursWeek = iso(addDays(parseISO(hoursWeek), -7)); render(); } }, "‹"),
            h("h2", { class: "weeknav__label", "aria-live": "polite" }, range.label),
            h("button", { class: "btn btn--ghost btn--icon", type: "button", "data-key": "hw-next", "aria-label": "Next week", onclick: () => { hoursWeek = iso(addDays(parseISO(hoursWeek), 7)); render(); } }, "›"))
          : monthNav(hoursMonth, (m) => { hoursMonth = m; }, "hm"),
      ];
      if (!state.people.length) {
        out.push(card(h("p", {}, "Add your team first."), h("button", { class: "btn", type: "button", onclick: () => go("team") }, "Add your team")));
        return out;
      }
      const rows = state.people.slice().sort(byName).map((p) => hoursSummary(p, range.from, range.to)).filter((r) => r.days.length || r.extra);
      rows.from = range.from;
      rows.to = range.to;
      const tot = (k) => r2(rows.reduce((n, r) => n + r[k], 0));
      const anyClock = state.clock.some((c) => !c.del && c.d >= range.from && c.d <= range.to);
      out.push(h("div", { class: "card" },
        h("div", { class: "stats" },
          h("div", {}, h("strong", {}, hrs(tot("planned"))), h("span", {}, "rostered")),
          h("div", {}, h("strong", {}, hrs(tot("clocked"))), h("span", {}, "clocked")),
          h("div", {}, h("strong", {}, hrs(tot("pay"))), h("span", {}, "to pay")),
          h("div", {}, h("strong", {}, String(tot("lateN") + tot("earlyN") + tot("missed") + tot("unrostered") + tot("open"))), h("span", {}, "things to check"))),
        anyClock ? null : h("p", { class: "small muted" }, "No clock times in this period yet, so hours come from the roster."),
        range.to >= today() ? h("p", { class: "small muted" }, `Includes ${hrs(r2(rows.reduce((n, r) => n + r.days.filter((d) => d.ds >= today() && !d.clock.length).reduce((m, d) => m + d.pay, 0), 0)))} rostered from today on that hasn't been worked yet.`) : null));
      if (!rows.length) { out.push(card(h("p", { class: "muted" }, "Nobody was rostered or clocked in during this period."))); return out; }

      // Per person
      out.push(h("div", { class: "card" },
        h("h3", {}, "Hours per person"),
        h("div", { class: "htable-wrap" }, h("table", { class: "htable" },
          h("thead", {}, h("tr", {}, ["Name", "Shifts", "Rostered", "Clocked", "To pay", "Late", "Left early", "Missed", "Extra", "No out"].map((t) => h("th", { scope: "col" }, t)))),
          h("tbody", {}, rows.map((r) => h("tr", {},
            h("th", { scope: "row" }, h("button", { class: "linkish", type: "button", onclick: () => { profile = r.p.name; go("team"); window.scrollTo(0, 0); } }, r.p.name)),
            h("td", {}, r.shifts), h("td", {}, r.planned), h("td", {}, r.clocked), h("td", {}, h("strong", {}, r.pay)),
            h("td", { class: r.lateN ? "bad" : "" }, r.lateN ? `${r.lateN} (${r.lateMin}m)` : "–"),
            h("td", { class: r.earlyN ? "bad" : "" }, r.earlyN ? `${r.earlyN} (${r.earlyMin}m)` : "–"),
            h("td", { class: r.missed ? "bad" : "" }, r.missed || "–"),
            h("td", {}, r.unrostered || "–"),
            h("td", { class: r.open ? "bad" : "" }, r.open || "–")))),
          h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Total"), h("td", {}, tot("shifts")), h("td", {}, tot("planned")), h("td", {}, tot("clocked")), h("td", {}, h("strong", {}, tot("pay"))),
            h("td", {}, tot("lateN") || "–"), h("td", {}, tot("earlyN") || "–"), h("td", {}, tot("missed") || "–"), h("td", {}, tot("unrostered") || "–"), h("td", {}, tot("open") || "–"))))),
        h("p", { class: "small muted" }, `"To pay" uses the clock when someone clocked in and out, otherwise the roster, plus manual changes on their profile. Late and early count only past ${state.settings.grace} minutes.`)));

      // Week by week, in month view
      if (hoursPeriod === "month") {
        const weeks = weeksOf(monthDates(hoursMonth)).map((w) => ({ key: w.key, from: iso(w.dates[0]), to: iso(w.dates[w.dates.length - 1]) }));
        out.push(h("div", { class: "card" },
          h("h3", {}, "Hours to pay, week by week"),
          h("div", { class: "htable-wrap" }, h("table", { class: "htable" },
            h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Name"), weeks.map((w) => h("th", { scope: "col" }, shortDate(w.from).slice(4))), h("th", { scope: "col" }, "Month"))),
            h("tbody", {}, rows.map((r) => h("tr", {}, h("th", { scope: "row" }, r.p.name),
              weeks.map((w) => { const x = hoursSummary(r.p, w.from, w.to).pay; return h("td", {}, x || "–"); }),
              h("td", {}, h("strong", {}, r.pay))))))),
          h("p", { class: "small muted" }, "Weeks start on Monday; the first and last weeks are cut at the month's edges.")));
      }

      // Things to check
      const issues = rows.flatMap((r) => r.days.map((d) => ({ d, list: issuesOf(d) })).filter((x) => x.list.length)).sort((a, b) => a.d.ds.localeCompare(b.d.ds) || a.d.p.name.localeCompare(b.d.p.name));
      out.push(h("div", { class: issues.length ? "card card--warn" : "card" },
        h("h3", {}, issues.length ? `Things to check (${issues.length})` : "Nothing to check 🎉"),
        issues.length ? h("ul", { class: "history" }, issues.map(({ d, list }) => h("li", {},
          h("strong", {}, `${shortDate(d.ds)} · ${d.p.name}`), h("span", {}, list.join(" · "))))) : h("p", { class: "small muted" }, "Everyone on the roster clocked in and out on time."),
        tot("missedHours") ? h("p", { class: "small" }, `${hrs(tot("missedHours"))} is paid from the roster on days with no clock-in. If they didn't work, take the day off the roster (or add a minus hours change on their profile).`) : null,
        h("label", { class: "small", style: "display:flex;gap:8px;align-items:center;margin-top:10px" }, "Count as late or early after",
          h("select", { "data-key": "grace", onchange: (e) => { state.settings.grace = Number(e.target.value); save(); render(); } },
            [0, 5, 10, 15].map((m) => h("option", { value: String(m), selected: state.settings.grace === m }, `${m} min`))))));

      // Export
      out.push(h("div", { class: "card" },
        h("h3", {}, "⬇ For payroll and the bookkeeper"),
        h("p", { class: "small muted" }, "Spreadsheets (CSV) that open in Excel, Google Sheets or a payroll app's import. Names and hours only – no ID or bank numbers."),
        h("div", { class: "row" },
          h("button", { class: "btn", type: "button", "data-key": "hours-csv", onclick: () => downloadCsv(`The Nose hours - ${range.file}.csv`, hoursCsvSummary(rows, range)) }, "Hours per person"),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "hours-csv-days", onclick: () => downloadCsv(`The Nose timesheet - ${range.file}.csv`, hoursCsvDetail(rows)) }, "Day-by-day timesheet"))));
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
      const sdl = state.settings.sdl ? Math.round(total * PAYROLL.sdlRate * 100) / 100 : 0;
      const coida = Math.round(total * (state.settings.coida / 100) * 100) / 100;
      const sarsDue = Math.round((sum("paye") + sum("uif") + sum("uifEmployer") + sdl) * 100) / 100;
      const sarsPaid = paidEntry("SARS", payMonth);
      out.push(h("div", { class: "card" },
        h("div", { class: "stats" },
          h("div", {}, h("strong", {}, rands(total)), h("span", {}, "gross staff pay")),
          h("div", {}, h("strong", {}, rands(sum("net"))), h("span", {}, `take-home (${rands(paidTotal)} paid)`)),
          h("div", {}, h("strong", {}, String(rows.reduce((n, r) => n + r.pay.count, 0))), h("span", {}, "shifts")),
          h("div", {}, h("strong", {}, hrs(rows.reduce((n, r) => n + r.pay.hours, 0))), h("span", {}, "hours")))));
      if (sarsDue > 0 || sarsPaid || coida > 0) {
        out.push(h("div", { class: "card" },
          h("h3", {}, "🏛️ For SARS this month"),
          h("div", { class: "slip" },
            h("div", {}, h("span", {}, "PAYE (estimate)"), h("strong", {}, rands(sum("paye")))),
            h("div", {}, h("span", {}, "UIF – staff 1%"), h("strong", {}, rands(sum("uif")))),
            h("div", {}, h("span", {}, "UIF – The Nose 1%"), h("strong", {}, rands(sum("uifEmployer")))),
            state.settings.sdl ? h("div", {}, h("span", {}, "SDL (skills levy) – The Nose 1%"), h("strong", {}, rands(sdl))) : null,
            h("div", { class: "slip__net" }, h("span", {}, "Total to pay SARS"), h("strong", {}, rands(sarsDue)))),
          h("p", { class: "small muted" }, `Declared and paid on the EMP201 by the 7th of ${monthLabel(addMonths(payMonth, 1))}. PAYE uses the ${PAYROLL.taxYear} tax tables – check them every March.`),
          coida > 0 ? h("p", { class: "small" }, `🦺 COIDA (Compensation Fund): put about ${rands(coida)} aside for this month (${state.settings.coida}% of pay). It isn't paid to SARS – it's paid once a year to the Department of Employment and Labour after the Return of Earnings (by 31 May).`) : null,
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
          ["Name", "Role", "Paid", "Rate today (R)", "Shifts", "Hours", "Paid leave days", "Base pay (R)", "Bonuses (R)", "Gross (R)", "UIF staff (R)", "UIF employer (R)", "PAYE estimate (R)", "Take-home (R)", "SDL employer (R)", "COIDA set aside (R)", "Marked paid on"],
          ...rows.map(({ p, pay, paid }) => {
            const r = rateOn(p, today());
            return [p.name, p.role, PAY_TYPES[p.payType], r ? r.amount.toFixed(2) : "", pay.count, pay.hours, pay.leaveDays.length, pay.base.toFixed(2), pay.bonus.toFixed(2), pay.total.toFixed(2), pay.uif.toFixed(2), pay.uifEmployer.toFixed(2), pay.paye.toFixed(2), pay.net.toFixed(2),
              (state.settings.sdl ? pay.total * PAYROLL.sdlRate : 0).toFixed(2), (pay.total * state.settings.coida / 100).toFixed(2), paid ? paid.date : ""];
          }),
          ["Total", "", "", "", "", "", "", "", "", total.toFixed(2), sum("uif").toFixed(2), sum("uifEmployer").toFixed(2), sum("paye").toFixed(2), sum("net").toFixed(2), sdl.toFixed(2), coida.toFixed(2), ""],
        ]) }, "⬇ Download spreadsheet")));
      out.push(h("p", { class: "small muted", style: "margin-top:16px" }, "UIF, PAYE, SDL and COIDA here are a guide. Register The Nose for PAYE & UIF with SARS, and have your accountant (or a payroll app like SimplePay) check the first month and do payslips."));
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
        if (!confirm(`Mark ${p.name} as paid ${rands(pay.net)}${p.name.startsWith("SARS ") ? "" : ` for ${monthLabel(mk)}`}?`)) return;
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
    let importDraft = null; // a Yoco or bank statement being checked before it goes into the books

    // ---------- Voice: one microphone for every box ----------
    let micKey = "";
    let micStop = null; // finishes the current recording, even if the phone never says it has stopped
    // Phones send what they heard in pieces, and some (Android Chrome, iPhone Safari) repeat the
    // whole sentence in every piece. Join them without saying anything twice.
    const joinHeard = (parts) => parts.reduce((all, p) => {
      p = String(p || "").trim();
      if (!p) return all;
      const a = all.toLowerCase(), b = p.toLowerCase();
      if (!all || b.startsWith(a)) return p;
      if (a.endsWith(b)) return all;
      return `${all} ${p}`;
    }, "");
    const MIC_ERRORS = {
      "not-allowed": "The microphone is blocked for this page. On iPhone: Settings → Apps → Safari → Microphone → Allow (or in Chrome: the 🔒 next to the address → Microphone). Or tap the 🎤 on your keyboard instead.",
      "service-not-allowed": "This phone won't let the page listen. On iPhone, switch on Settings → Siri → Talk & Type to Siri / Dictation, then try again. Or tap the 🎤 on your keyboard instead.",
      "audio-capture": "No microphone found. Tap the 🎤 on your keyboard instead, or type it.",
      network: "Talking needs internet. Check the Wi-Fi or data, or tap the 🎤 on your keyboard instead.",
      "no-speech": "I didn't hear anything. Tap 🎤 Talk and start speaking straight away.",
      "language-not-supported": "This phone can't listen in South African English. Tap the 🎤 on your keyboard instead.",
    };
    function listen(key, getText, setText, onEnd) {
      if (micKey) { if (micStop) micStop(); return; }
      let r, heard = false, done = false, quiet = 0, failsafe = 0;
      const before = getText().trim() ? `${getText().trim()} ` : "";
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(quiet);
        clearTimeout(failsafe);
        micKey = "";
        micStop = null;
        listening = false;
        rec = null;
        try { r.onresult = r.onerror = r.onend = null; r.abort(); } catch (e) { /* already stopped */ }
        if (onEnd) onEnd();
        render();
      };
      // Stop by itself after a short pause, once something has been said
      const waitForQuiet = (ms) => { clearTimeout(quiet); quiet = setTimeout(() => { try { r.stop(); } catch (e) { finish(); } failsafe = setTimeout(finish, 1500); }, ms); };
      try {
        r = rec = new SR();
        r.lang = "en-ZA";
        r.interimResults = true;
        r.continuous = true; // a pause to think doesn't cut you off
        r.onresult = (e) => {
          heard = true;
          const t = before + joinHeard([...e.results].map((x) => x[0] && x[0].transcript));
          setText(t);
          const box = app.querySelector(`[data-mic-box="${key}"]`);
          if (box) box.value = t;
          waitForQuiet(2500);
        };
        r.onerror = (e) => {
          if (e.error === "aborted") return;
          if (e.error === "no-speech" && heard) return;
          note = MIC_ERRORS[e.error] || "I didn't catch that. Try again, or type it.";
          finish();
        };
        r.onend = finish;
        r.start();
        micKey = key;
        listening = true;
        micStop = () => { try { r.stop(); } catch (e) { finish(); return; } failsafe = setTimeout(finish, 1500); };
        waitForQuiet(9000); // nothing said at all
      } catch (err) {
        micKey = "";
        micStop = null;
        listening = false;
        rec = null;
        note = "Talking doesn't work in this browser – tap the 🎤 on your keyboard instead.";
      }
      render();
    }
    const micButton = (key, getText, setText, onEnd, big) => (SR
      ? h("button", { class: `btn${big ? " btn--big" : " btn--small btn--ghost"} btn--mic${micKey === key ? " is-on" : ""}`, type: "button", "data-key": `mic-${key}`, "aria-pressed": String(micKey === key), onclick: () => listen(key, getText, setText, onEnd) }, micKey === key ? "⏹ Done talking" : "🎤 Talk")
      : null);

    const sumOf = (list, fn) => Math.round(list.reduce((n, x) => n + fn(x), 0) * 100) / 100;
    const exVat = (e) => e.amount - (e.vat || 0);
    const DAY = 864e5;
    const ago = (ms) => {
      if (!ms) return "";
      const d = Math.floor((Date.now() - ms) / DAY);
      return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 7 ? `${d} days ago` : d < 14 ? "a week ago" : `${Math.floor(d / 7)} weeks ago`;
    };
    const family = () => {
      const names = (cloud ? users.map((u) => u.name) : []).concat(state.settings.family);
      const out = [];
      names.forEach((n) => { if (n && !out.some((x) => sameName(x, n))) out.push(n); });
      return out.length ? out : FAMILY.slice();
    };
    const officeUrl = (tabId) => `${pageUrl("money.html")}#${tabId}`;

    // ---------- Who's who ----------
    let otherName = "";
    function whoCard() {
      const taken = cloud ? users.filter((u) => u.id !== (user && user.uid)).map((u) => u.name) : [];
      const choices = state.settings.family.filter((n) => !taken.some((t) => sameName(t, n)));
      const pick = (n) => {
        const name = cleanName(n);
        if (!name) return;
        if (cloud) {
          cloud.setMe(user.uid, { name, email: user.email || "" }).catch(() => { note = "Couldn't save your name. Check the internet."; render(); });
        } else {
          me = name;
          lsSet("nose-me", name);
          render();
        }
      };
      return h("div", { class: "card card--note" },
        h("h2", {}, "Which one are you?"),
        h("p", { class: "muted" }, cloud ? "So your to-dos and updates have your name on them." : "So this phone knows whose to-do list to show."),
        h("div", { class: "cats" }, choices.map((n) => h("button", { type: "button", class: "cat", "data-key": `me-${n}`, onclick: () => pick(n) }, n))),
        h("div", { class: "row", style: "margin-top:12px" },
          h("input", { type: "text", "aria-label": "Someone else – your name", placeholder: "Someone else? Your name", maxlength: String(MAX_NAME), value: otherName, oninput: (e) => { otherName = e.target.value; } }),
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => pick(otherName) }, "That's me")));
    }

    // ---------- Logins ----------
    let loginEmail = "";
    function gate() {
      if (!cloud) return null;
      if (cloudStatus === "ready") return null;
      if (cloudStatus === "who") return [whoCard()];
      if (cloudStatus === "loading") return [h("div", { class: "card card--center" }, h("p", { class: "muted" }, "Opening the family records…"))];
      if (cloudStatus === "error") {
        return [h("div", { class: "card card--center" },
          h("h2", {}, "Can't reach the family records"),
          h("p", { class: "muted" }, "Check the internet (Wi-Fi or data) and try again."),
          h("button", { class: "btn", type: "button", onclick: () => location.reload() }, "Try again"))];
      }
      if (cloudStatus === "denied") {
        return [h("div", { class: "card card--center" },
          h("h2", {}, "Not on the family list"),
          h("p", {}, `${(user && user.email) || "This account"} can't open these records. Sign in with the email that was added, or ask Farryn to add this one.`),
          h("button", { class: "btn", type: "button", onclick: () => cloud.signOut() }, "Sign out"))];
      }
      return [h("div", { class: "card card--center" },
        h("h2", {}, "Sign in"),
        h("p", { class: "muted" }, "Only for the family. You only need to do this once on each phone."),
        h("button", { class: "btn btn--big", type: "button", "data-key": "google", onclick: async () => {
          loginNote = "";
          try { await cloud.signInGoogle(); } catch (e) {
            loginNote = e && /popup-closed|cancelled-popup/.test(e.code || "") ? "" : "That didn't work. Try again, or get an email link below.";
            render();
          }
        } }, "Sign in with Google"),
        h("details", { style: "margin-top:20px;text-align:left" },
          h("summary", {}, "No Google account? Get a sign-in link by email"),
          h("div", { class: "row", style: "margin-top:10px" },
            h("input", { type: "email", autocomplete: "email", "aria-label": "Your email", placeholder: "Your email", value: loginEmail, oninput: (e) => { loginEmail = e.target.value.trim(); } }),
            h("button", { class: "btn", type: "button", onclick: async () => {
              if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(loginEmail)) { loginNote = "Please type your email address."; render(); return; }
              try { await cloud.sendLink(loginEmail); loginNote = `Sent! Open the email on this phone and tap the link.`; } catch (e) { loginNote = "Couldn't send the email. Try again in a minute."; }
              render();
            } }, "Email me a link"))),
        loginNote ? h("p", { class: "error", role: "status" }, loginNote) : null)];
    }
    function accountLine() {
      if (cloud && user && cloudStatus !== "denied") {
        return h("p", { class: "small muted center", style: "margin-top:24px" },
          `Signed in as ${me || ""} (${user.email || "no email"}) · `,
          h("button", { class: "linkish", type: "button", onclick: () => { if (confirm("Sign out on this phone?")) cloud.signOut(); } }, "Sign out"));
      }
      if (!cloud) {
        return h("p", { class: "small muted center", style: "margin-top:24px" },
          `Saved on this phone only (family logins aren't switched on yet)${me ? ` · This phone is ${me} · ` : ""}`,
          me ? h("button", { class: "linkish", type: "button", onclick: () => { me = ""; lsSet("nose-me", ""); render(); } }, "Change") : null);
      }
      return null;
    }
    function leftoversCard() {
      const l = leftovers();
      if (!l) return null;
      return h("div", { class: "card card--note" },
        h("h2", {}, "Old records on this phone"),
        h("p", {}, `This phone has ${plural(l.count, "record")} from before the family logins (spending, to-dos or team). Add them to the family account?`),
        h("div", { class: "row" },
          h("button", { class: "btn", type: "button", onclick: () => { state = mergeIn(l.local, false); lsSet(`${KEY}-moved`, "1"); save(); note = "Added ✓"; render(); } }, "Add them"),
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => { lsSet(`${KEY}-moved`, "1"); render(); } }, "No thanks")));
    }

    // ---------- To-do lists ----------
    let todoList = ["mine", "shared", "all"].includes(lsGet("nose-todo-view")) ? lsGet("nose-todo-view") : "mine";
    let todoText = "";
    let todoFor = null; // null = follow the list you're looking at
    let todoDue = "";
    let todoRepeat = "";
    let todoListMode = false; // "New list" (a checklist) instead of a single to-do
    let todoItems = [];
    let todoItemText = "";
    let todoRemind = "";
    let todoEvent = "";
    let todoColor = "";
    let todoLabel = "";
    let todoPriority = "";
    let labelFilter = "";
    let itemText = "";
    let openTodo = "";
    let updText = "";

    const isMine = (t) => !!me && !!t.owner && sameName(t.owner, me);
    const isStale = (t) => !t.done && Date.now() - (t.touched || t.at) > 7 * DAY;
    const dueText = (ds) => {
      if (!ds) return "";
      if (ds < today()) return `overdue – was ${shortDate(ds)}`;
      if (ds === today()) return "due today";
      if (ds === iso(addDays(new Date(), 1))) return "due tomorrow";
      return `due ${shortDate(ds)}`;
    };
    const RANK = { urgent: 0, high: 1, "": 2 };
    const todoSort = (a, b) => RANK[a.priority || ""] - RANK[b.priority || ""] || (a.due || "9999").localeCompare(b.due || "9999") || b.at - a.at;
    function nextDue(ds, rep) {
      const d = parseISO(ds || today());
      const n = Number(rep.slice(1));
      if (rep[0] === "w") return iso(addDays(d, 7 * n));
      let x = new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
      if (x.getDate() !== d.getDate()) x = new Date(d.getFullYear(), d.getMonth() + n + 1, 0);
      return iso(x);
    }
    function newTodo(o) {
      const now = Date.now();
      return Object.assign({ id: newId(), text: "", owner: "", by: me || "", at: now, due: "", event: "", label: "", color: "", priority: "", items: [], remind: "", repeat: "", done: false, doneAt: 0, doneBy: "", touched: now, stuck: false, updates: [] }, o);
    }
    function doneTodo(t) {
      Object.assign(t, { done: true, doneAt: Date.now(), doneBy: me || "", touched: Date.now(), stuck: false });
      if (t.repeat) {
        const due = nextDue(t.due && t.due > today() ? t.due : today(), t.repeat);
        state.todos.push(newTodo({ text: t.text, owner: t.owner, repeat: t.repeat, due, label: t.label, color: t.color, priority: t.priority, items: t.items.map((i) => ({ id: newId(), text: i.text, done: false })) }));
        note = `Done ✓ It's back on the list for ${shortDate(due)}.`;
      } else note = "Done ✓ Nice one!";
      save();
    }
    function updateTodo(t, text, extra) {
      t.updates.push({ at: Date.now(), by: me || "", text });
      t.touched = Date.now();
      Object.assign(t, extra || {});
      save();
    }
    const quote = (list) => list.slice(0, 3).map((t) => `"${t.text}"`).join(", ") + (list.length > 3 ? "…" : "");
    function weeklyMessage() {
      const lines = ["The Nose – weekly check-in ✅", ""];
      family().forEach((n) => {
        const open = state.todos.filter((t) => !t.done && t.owner && sameName(t.owner, n));
        if (!open.length) return;
        const stale = open.filter(isStale);
        lines.push(`${n}: ${plural(open.length, "thing")} on the go${stale.length ? ` – any news on ${quote(stale)}?` : ""}`);
      });
      const urgent = state.todos.filter((t) => !t.done && t.priority === "urgent");
      if (urgent.length) lines.push("", `🔥 Urgent: ${urgent.map((t) => `${t.text} (${t.owner || "shared"})`).join(", ")}`);
      const shared = state.todos.filter((t) => !t.done && !t.owner);
      if (shared.length) lines.push("", `Shared list – nobody's taken these yet: ${quote(shared)}`);
      const done = state.todos.filter((t) => t.done && Date.now() - t.doneAt < 7 * DAY);
      if (done.length) lines.push("", `Done this week 🎉 ${done.slice(0, 6).map((t) => t.text).join(", ")}`);
      lines.push("", `Update yours here: ${officeUrl("todo")}`);
      return lines.join("\n");
    }

    function checkinCard() {
      if (!me) return null;
      const wk = iso(mondayOf(new Date()));
      if (lsGet("nose-checkin") === wk) return null;
      const mine = state.todos.filter((t) => isMine(t) && isStale(t)).sort(todoSort);
      const nobody = state.todos.filter((t) => !t.done && !t.owner && Date.now() - t.at > 7 * DAY);
      if (!mine.length && !nobody.length) return null;
      const small = (label, fn, ghost) => h("button", { class: `btn btn--small${ghost ? " btn--ghost" : ""}`, type: "button", onclick: () => { fn(); render(); } }, label);
      return h("div", { class: "card card--note checkin" },
        h("h2", {}, `👋 Weekly check-in, ${me}`),
        mine.length ? h("p", {}, `${mine.length === 1 ? "This hasn't" : "These haven't"} had an update in over a week. How's it going?`) : null,
        mine.map((t) => h("div", { class: "checkin__item" },
          h("strong", {}, t.text),
          h("span", { class: "small muted" }, `${t.updates.length ? "last update" : "added"} ${ago(t.touched || t.at)}${t.due ? ` · ${dueText(t.due)}` : ""}`),
          h("div", { class: "row" },
            small("✓ Done", () => doneTodo(t)),
            small("👍 Still on it", () => { updateTodo(t, "Still on it"); note = "Thanks – noted ✓"; }, true),
            small("💬 Add an update", () => { openTodo = t.id; updText = ""; todoList = "mine"; setTimeout(() => { const el = app.querySelector(`#upd-${t.id}`); if (el) { el.scrollIntoView({ block: "center" }); el.focus(); } }, 50); }, true),
            small("😬 Stuck", () => { updateTodo(t, "Stuck – needs help", { stuck: true }); note = "Marked as stuck – it'll come up at the next meeting."; }, true),
            small("🗑 Drop it", () => { if (confirm(`Drop "${t.text}"?`)) { state.todos = state.todos.filter((x) => x !== t); save(); } }, true)))),
        nobody.length ? h("p", { style: "margin-top:14px" }, "On the shared list for over a week – nobody's taken these yet:") : null,
        nobody.map((t) => h("div", { class: "checkin__item" },
          h("strong", {}, t.text),
          h("div", { class: "row" }, small("🙋 I'll take it", () => { t.owner = me; updateTodo(t, `${me} is taking this on`); note = "It's on your list now ✓"; })))),
        h("div", { class: "row", style: "margin-top:14px" },
          waButton("📲 Send everyone's check-in", weeklyMessage(), { class: "btn btn--small btn--ghost" }),
          h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { lsSet("nose-checkin", wk); render(); } }, "Hide until next week")));
    }

    // ---------- Computer layout: two columns. On a phone it's one column, in the same order as before ----------
    // Items wrapped as { side: node } go in the left column; everything else in the main column.
    function split(list) {
      const side = [];
      const main = [];
      list.forEach((x, i) => {
        const isSide = x && typeof x === "object" && !x.nodeType && !Array.isArray(x) && "side" in x;
        const node = isSide ? x.side : x;
        if (node == null || node === false || (Array.isArray(node) && !node.flat(Infinity).some(Boolean))) return;
        (isSide ? side : main).push(h("div", { class: "split__item", style: `order:${i}` }, node));
      });
      if (!side.length) return h("div", { class: "split split--one" }, main);
      return h("div", { class: "split" }, h("div", { class: "split__side" }, side), h("div", { class: "split__main" }, main));
    }
    const S = (node) => ({ side: node });

    // ---------- To-do cards: lists, categories, colours, deadlines, reminders, events ----------
    const nowStamp = () => `${today()}T${nowHM()}`;
    const remindText = (r) => {
      const ds = r.slice(0, 10);
      const day = ds === today() ? "today" : ds === iso(addDays(new Date(), 1)) ? "tomorrow" : shortDate(ds);
      return `${day} ${r.slice(11)}`;
    };
    const remindDue = (t) => !t.done && t.remind && t.remind <= nowStamp();
    const soonEvents = () => events().filter((e) => e.date >= iso(addDays(new Date(), -7))).sort((a, b) => a.date.localeCompare(b.date));
    function remindToPhone(t) {
      downloadIcs(eventsIcs([{ id: `r-${t.id}`, date: t.remind.slice(0, 10), time: t.remind.slice(11), end: "", title: t.text, icon: "🔔", where: "", alarm: "PT0M",
        note: t.items.map((i) => `${i.done ? "☑" : "☐"} ${i.text}`).join("\n") }]), "the-nose-reminder.ics");
    }
    // Linking to an event gives it a deadline the day before, if it has none
    function linkEvent(t, id) {
      t.event = id;
      const e = id ? state.meetings.find((m) => m.id === id) : null;
      if (e && !t.due) t.due = e.date > today() ? iso(addDays(parseISO(e.date), -1)) : e.date;
    }
    function priorityPick(current, pick, key) {
      return h("div", { class: "cats", role: "group", "aria-label": "Priority" }, Object.entries(PRIORITIES).map(([k, l]) =>
        h("button", { type: "button", class: "cat cat--small", "data-key": `${key}-p-${k || "normal"}`, "aria-pressed": String(current === k), onclick: () => pick(k) }, l)));
    }
    function colorDots(current, pick, key) {
      return h("div", { class: "colors", role: "group", "aria-label": "Colour" }, Object.entries(TODO_COLORS).map(([k, [name, hex]]) =>
        h("button", { type: "button", class: "color", "data-key": `${key}-c-${k || "none"}`, style: `background:${hex}`, "aria-label": name, "aria-pressed": String(current === k), title: name, onclick: () => pick(k) }, current === k ? "✓" : "")));
    }
    function labelSelect(current, pick, id) {
      return h("select", { id, class: "select--small", onchange: (e) => {
        let v = e.target.value;
        if (v === "+") {
          v = cleanText(window.prompt("Name of the new category (e.g. Christmas, Repairs)") || "", 30);
          if (v && !state.settings.labels.some((l) => sameName(l, v))) state.settings.labels.push(v);
        }
        pick(v && v !== "+" ? (state.settings.labels.find((l) => sameName(l, v)) || v) : "");
      } },
      h("option", { value: "" }, "No category"),
      [...new Set([...state.settings.labels, current].filter(Boolean))].map((l) => h("option", { value: l, selected: current === l }, `🏷 ${l}`)),
      h("option", { value: "+" }, "＋ New category…"));
    }
    function eventSelect(current, pick, id) {
      const list = soonEvents();
      const cur = current ? state.meetings.find((m) => m.id === current) : null;
      if (cur && !list.includes(cur)) list.unshift(cur);
      return h("select", { id, class: "select--small", onchange: (e) => pick(e.target.value) },
        h("option", { value: "" }, list.length ? "Not for an event" : "No events on the calendar yet"),
        list.map((e) => h("option", { value: e.id, selected: current === e.id }, `📅 ${e.title} (${shortDate(e.date)})`)));
    }

    function todoRow(t, inEvent) {
      const open = openTodo === t.id;
      const overdue = t.due && t.due < today() && !t.done;
      const who = t.owner ? (isMine(t) ? "You" : t.owner) : "Shared";
      const ev = t.event ? state.meetings.find((m) => m.id === t.event) : null;
      const left = t.items.filter((i) => !i.done).length;
      const meta = [who, t.done ? `done ${ago(t.doneAt)}${t.doneBy ? ` by ${t.doneBy}` : ""}` : dueText(t.due), t.repeat && !t.done ? REPEATS[t.repeat].toLowerCase() : "",
        t.items.length && !t.done ? `${t.items.length - left} of ${t.items.length} ticked` : "",
        !t.done ? (t.updates.length ? `updated ${ago(t.touched)}` : `added ${ago(t.at)}${t.by && !sameName(t.by, me || "") ? ` by ${t.by}` : ""}`) : ""].filter(Boolean).join(" · ");
      const chips = [
        t.priority && !t.done ? h("span", { class: `chip chip--${t.priority}` }, PRIORITIES[t.priority]) : null,
        t.label ? h("span", { class: "chip" }, `🏷 ${t.label}`) : null,
        ev && !inEvent ? h("span", { class: "chip" }, `📅 ${ev.title} · ${shortDate(ev.date)}`) : null,
        t.remind && !t.done ? h("span", { class: `chip${remindDue(t) ? " chip--due" : ""}` }, `🔔 ${remindText(t.remind)}`) : null,
        t.stuck && !t.done ? h("span", { class: "chip chip--warn" }, "stuck") : null,
        overdue ? h("span", { class: "chip chip--warn" }, "overdue") : null,
      ].filter(Boolean);
      return h("div", { class: `todo${t.color ? ` todo--${t.color}` : ""}${t.priority && !t.done ? ` todo--p-${t.priority}` : ""}${t.items.length ? " todo--list" : ""}${t.done ? " is-done" : ""}${open ? " is-open" : ""}`, id: `todo-${t.id}` },
        h("div", { class: "todo__line" },
          h("button", { class: "todo__tick", type: "button", "data-key": `tick-${t.id}`, "aria-label": t.done ? `Not done: ${t.text}` : `Done: ${t.text}`, onclick: () => {
            if (t.done) { t.done = false; t.touched = Date.now(); save(); } else doneTodo(t);
            render();
          } }, t.done ? "✓" : ""),
          h("button", { class: "todo__main", type: "button", "aria-expanded": String(open), "data-key": `open-${t.id}`, onclick: () => { openTodo = open ? "" : t.id; updText = ""; itemText = ""; render(); } },
            h("span", { class: "todo__text" }, t.text),
            h("span", { class: "small muted" }, meta))),
        t.items.length ? h("ul", { class: "todo__items" }, t.items.map((i) => h("li", {},
          h("label", { class: `todo__item${i.done ? " is-done" : ""}` },
            h("input", { type: "checkbox", "data-key": `item-${i.id}`, checked: i.done, disabled: t.done, onchange: () => {
              i.done = !i.done;
              t.touched = Date.now();
              if (!t.done && t.items.every((x) => x.done)) note = "Whole list ticked ✓ Tap the circle to mark it done.";
              save();
              render();
            } }),
            h("span", {}, i.text))))) : null,
        chips.length ? h("div", { class: "chips" }, chips) : null,
        open ? todoDetail(t) : null);
    }

    function todoDetail(t) {
      const others = family().filter((n) => !t.owner || !sameName(n, t.owner));
      const touch = () => { t.touched = Date.now(); save(); render(); };
      const addItem = () => {
        const x = cleanText(itemText, 150);
        if (!x) return;
        t.items.push({ id: newId(), text: x, done: false });
        itemText = "";
        touch();
      };
      return h("div", { class: "todo__detail" },
        t.updates.length ? h("ul", { class: "history" }, t.updates.slice().reverse().map((u) => h("li", {},
          h("span", { class: "history__date" }, `${u.by || "Someone"} · ${ago(u.at)}`), h("span", {}, u.text)))) : null,
        !t.done ? [
          // The list
          t.items.length ? h("ul", { class: "todo__edit-items" }, t.items.map((i) => h("li", {}, h("span", {}, i.text),
            h("button", { class: "x", type: "button", "aria-label": `Remove ${i.text}`, onclick: () => { t.items = t.items.filter((x) => x !== i); touch(); } }, "×")))) : null,
          h("div", { class: "row" },
            h("input", { type: "text", maxlength: "150", "data-key": `additem-${t.id}`, "aria-label": "Add a list item", placeholder: t.items.length ? "＋ List item" : "☑ Make it a list – first item", value: itemText,
              oninput: (e) => { itemText = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") addItem(); } }),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: addItem }, "＋")),
          h("label", { class: "label", for: `upd-${t.id}` }, "What's the latest?"),
          h("textarea", { id: `upd-${t.id}`, rows: "2", "data-mic-box": `upd-${t.id}`, "data-key": `upd-${t.id}`, value: updText, oninput: (e) => { updText = e.target.value; } }),
          h("div", { class: "row", style: "margin-top:8px" },
            h("button", { class: "btn btn--small", type: "button", "data-key": `upd-save-${t.id}`, onclick: () => {
              const x = cleanLong(updText, 300);
              if (!x) { app.querySelector(`#upd-${t.id}`).focus(); return; }
              updateTodo(t, x, { stuck: false });
              updText = "";
              note = "Update saved ✓";
              render();
            } }, "Save update"),
            micButton(`upd-${t.id}`, () => updText, (v) => { updText = v; }),
            !t.stuck ? h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { updateTodo(t, "Stuck – needs help", { stuck: true }); note = "Marked as stuck – it'll come up at the next meeting."; render(); } }, "😬 I'm stuck") : null),
          h("div", { class: "row", style: "margin-top:12px" },
            !t.owner && me ? h("button", { class: "btn btn--small", type: "button", onclick: () => { t.owner = me; updateTodo(t, `${me} is taking this on`); note = "It's on your list now ✓"; render(); } }, "🙋 I'll take it") : null,
            t.owner ? h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { t.owner = ""; updateTodo(t, "Moved to the shared list"); note = "Moved to the shared list."; render(); } }, "↩ Put on the shared list") : null,
            others.length ? h("select", { class: "select--small", "aria-label": "Give it to someone", onchange: (e) => {
              if (!e.target.value) return;
              t.owner = e.target.value;
              updateTodo(t, `Given to ${t.owner}`);
              note = `It's on ${t.owner}'s list now.`;
              render();
            } }, h("option", { value: "" }, "Give it to…"), others.map((n) => h("option", { value: n }, n))) : null),
          h("div", { class: "todo__fields" },
            h("div", { class: "field" }, h("label", { class: "small", for: `due-${t.id}` }, "📅 Deadline"),
              h("input", { type: "date", id: `due-${t.id}`, value: t.due, onchange: (e) => { t.due = isISO(e.target.value) ? e.target.value : ""; touch(); } })),
            h("div", { class: "field" }, h("label", { class: "small", for: `rem-${t.id}` }, "🔔 Reminder"),
              h("input", { type: "datetime-local", id: `rem-${t.id}`, value: t.remind, onchange: (e) => { t.remind = isRemind(e.target.value) ? e.target.value : ""; touch(); } })),
            h("div", { class: "field" }, h("label", { class: "small", for: `rep-${t.id}` }, "Repeat"),
              h("select", { id: `rep-${t.id}`, onchange: (e) => { t.repeat = e.target.value; save(); render(); } },
                Object.entries(REPEATS).map(([k, v]) => h("option", { value: k, selected: t.repeat === k }, v)))),
            h("div", { class: "field" }, h("label", { class: "small", for: `lab-${t.id}` }, "Category"), labelSelect(t.label, (v) => { t.label = v; touch(); }, `lab-${t.id}`)),
            h("div", { class: "field" }, h("label", { class: "small", for: `evl-${t.id}` }, "For an event"), eventSelect(t.event, (v) => { linkEvent(t, v); touch(); }, `evl-${t.id}`))),
          h("p", { class: "label" }, "Priority"),
          priorityPick(t.priority, (k) => { t.priority = k; touch(); }, t.id),
          h("p", { class: "label" }, "Colour"),
          colorDots(t.color, (k) => { t.color = k; touch(); }, t.id),
          t.remind ? h("div", { class: "row", style: "margin-top:10px" },
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => remindToPhone(t) }, "📲 Put the reminder on my phone"),
            h("span", { class: "small muted" }, "So your phone buzzes at that time.")) : null,
        ] : null,
        h("div", { class: "row", style: "margin-top:12px" },
          waButton("📲 WhatsApp it", `${t.text}${t.items.length ? `\n${t.items.map((i) => `${i.done ? "☑" : "☐"} ${i.text}`).join("\n")}` : ""}${t.due ? `\n(${dueText(t.due)})` : ""}\n${t.owner ? `On ${t.owner}'s list` : "On the shared list"}: ${officeUrl("todo")}`, { class: "btn btn--small btn--ghost" }),
          h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => {
            if (!confirm(`Delete "${t.text}"?`)) return;
            state.todos = state.todos.filter((x) => x !== t);
            save();
            openTodo = "";
            note = "Deleted.";
            render();
          } }, "🗑 Delete")));
    }

    function addTodoCard() {
      const owner = todoFor === null ? (todoList === "shared" || !me ? "" : me) : todoFor;
      const options = [["", "🤝 Shared"], ...family().map((n) => [n, me && sameName(n, me) ? `Me (${n})` : n])];
      const addItem = () => {
        const x = cleanText(todoItemText, 150);
        if (!x) return;
        todoItems.push(x);
        todoItemText = "";
        render();
        const el = app.querySelector("#todo-item");
        if (el) el.focus();
      };
      return h("div", { class: `card card--spend todo-new${todoColor ? ` todo--${todoColor}` : ""}` },
        h("div", { class: "row" },
          h("h2", { style: "margin:0" }, todoListMode ? "New list" : "Add a to-do"),
          h("div", { class: "tabs tabs--small", role: "tablist", "aria-label": "To-do or list", style: "margin:0 0 0 auto" },
            [[false, "📝 To-do"], [true, "☑ New list"]].map(([v, l]) => h("button", { type: "button", role: "tab", "data-key": `mode-${v}`, "aria-selected": String(todoListMode === v), onclick: () => { todoListMode = v; render(); } }, l)))),
        h("label", { class: "sr-only", for: "todo-text" }, todoListMode ? "List name" : "What needs doing?"),
        h("textarea", { id: "todo-text", class: "spend-box", rows: todoListMode ? "1" : "2", "data-mic-box": "todo", "data-key": "todo-text", maxlength: "200", placeholder: todoListMode ? "List name, e.g. Christmas stock order" : "e.g. Order pizza boxes", value: todoText, oninput: (e) => { todoText = e.target.value; } }),
        todoListMode ? [
          todoItems.length ? h("ul", { class: "todo__edit-items" }, todoItems.map((x, i) => h("li", {}, h("span", {}, `☐ ${x}`),
            h("button", { class: "x", type: "button", "aria-label": `Remove ${x}`, onclick: () => { todoItems.splice(i, 1); render(); } }, "×")))) : null,
          h("div", { class: "row", style: "margin-top:8px" },
            h("input", { id: "todo-item", type: "text", maxlength: "150", "data-key": "todo-item", "aria-label": "List item", placeholder: "＋ List item (press Enter for the next one)", value: todoItemText,
              oninput: (e) => { todoItemText = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } } }),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: addItem }, "＋")),
        ] : null,
        h("p", { class: "label" }, "Whose list?"),
        h("div", { class: "cats" }, options.map(([v, l]) => h("button", { type: "button", class: "cat", "data-key": `for-${v || "shared"}`, "aria-pressed": String(sameName(owner, v)), onclick: () => { todoFor = v; render(); } }, l))),
        h("p", { class: "label" }, "Priority"),
        priorityPick(todoPriority, (k) => { todoPriority = k; render(); }, "new"),
        h("p", { class: "label" }, "Colour"),
        colorDots(todoColor, (k) => { todoColor = k; render(); }, "new"),
        h("div", { class: "todo__fields", style: "margin-top:12px" },
          h("div", { class: "field" }, h("label", { class: "small", for: "todo-label" }, "Category"), labelSelect(todoLabel, (v) => { todoLabel = v; render(); }, "todo-label")),
          h("div", { class: "field" }, h("label", { class: "small", for: "todo-due" }, "📅 Deadline"),
            h("input", { type: "date", id: "todo-due", value: todoDue, onchange: (e) => { todoDue = isISO(e.target.value) ? e.target.value : ""; } })),
          h("div", { class: "field" }, h("label", { class: "small", for: "todo-remind" }, "🔔 Reminder"),
            h("input", { type: "datetime-local", id: "todo-remind", value: todoRemind, onchange: (e) => { todoRemind = isRemind(e.target.value) ? e.target.value : ""; } })),
          h("div", { class: "field" }, h("label", { class: "small", for: "todo-repeat" }, "Repeat (e.g. reorder boxes)"),
            h("select", { id: "todo-repeat", onchange: (e) => { todoRepeat = e.target.value; } }, Object.entries(REPEATS).map(([k, v]) => h("option", { value: k, selected: todoRepeat === k }, v)))),
          h("div", { class: "field" }, h("label", { class: "small", for: "todo-event" }, "For an event"), eventSelect(todoEvent, (v) => { todoEvent = v; render(); }, "todo-event"))),
        h("div", { class: "row spend-actions" },
          micButton("todo", () => todoText, (v) => { todoText = v; }, null, true),
          h("button", { class: "btn btn--big", type: "button", "data-key": "todo-add", onclick: () => {
            const text = cleanText(todoText, 200);
            if (!text) { app.querySelector("#todo-text").focus(); return; }
            const pending = cleanText(todoItemText, 150);
            const items = (todoListMode ? [...todoItems, pending].filter(Boolean) : []).map((x) => ({ id: newId(), text: x, done: false }));
            const t = newTodo({ text, owner, due: todoDue, repeat: todoRepeat, label: todoLabel, color: todoColor, priority: todoPriority, items, remind: todoRemind });
            linkEvent(t, todoEvent);
            state.todos.push(t);
            save();
            const reminded = t.remind;
            todoText = ""; todoDue = ""; todoRepeat = ""; todoFor = null; todoItems = []; todoItemText = ""; todoRemind = ""; todoEvent = ""; todoColor = ""; todoLabel = ""; todoPriority = "";
            note = `${owner ? `Added to ${me && sameName(owner, me) ? "your" : `${owner}'s`} list ✓` : "Added to the shared list ✓"}${reminded ? " Open it to put the reminder on your phone." : ""}`;
            render();
          } }, "＋ Add")));
    }

    // Reminders whose time has come
    function remindersCard() {
      const due = state.todos.filter((t) => remindDue(t) && (!t.owner || isMine(t) || !me)).sort((a, b) => a.remind.localeCompare(b.remind));
      if (!due.length) return null;
      return h("div", { class: "card card--note" },
        h("h2", {}, "🔔 Reminders"),
        due.map((t) => h("div", { class: "checkin__item" },
          h("strong", {}, t.text),
          h("span", { class: "small muted" }, `${remindText(t.remind)} · ${t.owner || "shared"}${t.due ? ` · ${dueText(t.due)}` : ""}`),
          h("div", { class: "row" },
            h("button", { class: "btn btn--small", type: "button", onclick: () => { doneTodo(t); t.remind = ""; save(); render(); } }, "✓ Done"),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { t.remind = `${iso(addDays(new Date(), 1))}T${t.remind.slice(11)}`; save(); note = "Reminding you again tomorrow."; render(); } }, "⏰ Tomorrow"),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { t.remind = ""; save(); render(); } }, "Dismiss")))));
    }

    function todoView() {
      const out = [];
      if (!me) out.push(S(whoCard()));
      out.push(S(remindersCard()));
      out.push(S(checkinCard()));
      out.push(S(addTodoCard()));
      const inLabel = (t) => !labelFilter || t.label === labelFilter;
      const allOpen = state.todos.filter((t) => !t.done);
      const open = allOpen.filter(inLabel);
      const lists = { mine: open.filter(isMine), shared: open.filter((t) => !t.owner), all: open };
      out.push(h("div", { class: "tabs tabs--small", role: "tablist", "aria-label": "Which list" },
        [["mine", "Mine"], ["shared", "Shared"], ["all", "Everyone"]].map(([id, l]) => h("button", { type: "button", role: "tab", "aria-selected": String(todoList === id), "data-key": `tl-${id}`, onclick: () => { todoList = id; lsSet("nose-todo-view", id); todoFor = null; render(); } }, `${l} (${lists[id].length})`))));
      const used = [...new Set(allOpen.map((t) => t.label).filter(Boolean))];
      if (used.length || labelFilter) {
        out.push(h("div", { class: "cats label-filter", role: "group", "aria-label": "Category" },
          h("button", { type: "button", class: "cat cat--small", "aria-pressed": String(!labelFilter), onclick: () => { labelFilter = ""; render(); } }, "All"),
          [...new Set([...used, labelFilter].filter(Boolean))].map((l) => h("button", { type: "button", class: "cat cat--small", "data-key": `lf-${l}`, "aria-pressed": String(labelFilter === l), onclick: () => { labelFilter = labelFilter === l ? "" : l; render(); } },
            `🏷 ${l} (${allOpen.filter((t) => t.label === l).length})`))));
      }
      const empty = { mine: "Nothing on your list. Take something from the shared list, or add one above.", shared: "The shared list is empty.", all: "Nothing to do – enjoy it! 🍕" };
      if (todoList === "all") {
        const groups = [["Shared", open.filter((t) => !t.owner)], ...family().map((n) => [n, open.filter((t) => t.owner && sameName(t.owner, n))])];
        const strays = open.filter((t) => t.owner && !family().some((n) => sameName(n, t.owner)));
        if (strays.length) groups.push(["Others", strays]);
        const shown = groups.filter(([, l]) => l.length);
        out.push(shown.length ? shown.map(([name, l]) => [h("h3", { class: "keep__head" }, `${name} (${l.length})`), h("div", { class: "keep" }, l.sort(todoSort).map((t) => todoRow(t)))])
          : h("div", { class: "card" }, h("p", { class: "muted" }, labelFilter ? `Nothing in ${labelFilter}.` : empty.all)));
      } else {
        const l = lists[todoList].sort(todoSort);
        out.push(l.length ? h("div", { class: "keep" }, l.map((t) => todoRow(t))) : h("div", { class: "card" }, h("p", { class: "muted" }, labelFilter ? `Nothing in ${labelFilter}.` : empty[todoList])));
      }
      const done = state.todos.filter((t) => t.done && inLabel(t) && (todoList === "all" || (todoList === "mine" ? isMine(t) : !t.owner))).sort((a, b) => b.doneAt - a.doneAt);
      if (done.length) out.push(h("details", { class: "card" }, h("summary", {}, `Done (${done.length})`), done.slice(0, 40).map((t) => todoRow(t))));
      out.push(S(peakCard()));
      if (!cloud) out.push(S(h("p", { class: "small muted" }, "Until family logins are switched on, these to-dos are only on this phone.")));
      return out;
    }

    // ---------- Public holidays coming up ----------
    function peakCard() {
      const list = comingUp(100);
      if (!list.length) return null;
      const open = lsGet("nose-peak-open") !== "0";
      return h("details", { class: "card fold", open, ontoggle: (e) => { lsSet("nose-peak-open", e.target.open ? "1" : "0"); } },
        h("summary", {}, h("h2", {}, "📅 Coming up – plan staff early"),
          h("span", { class: "small muted fold__peek" }, `${list.length} in the next 3 months · next: ${list[0].name}, ${shortDate(list[0].ds)}`)),
        h("p", { class: "small muted" }, "Public holidays and busy days in the next 3 months. Ask now who wants these days off so you're not short. Anyone who works a public holiday gets double pay (or an extra day's pay if they normally work it)."),
        h("ul", { class: "history" }, list.map((d) => {
          const has = state.todos.some((t) => !t.done && t.text.includes(d.name) && t.text.startsWith("Plan staff"));
          return h("li", {},
            h("span", { class: "history__date" }, shortDate(d.ds)),
            h("span", {}, d.name, " ", h("span", { class: d.holiday ? "tag" : "tag tag--warn" }, d.holiday ? "public holiday" : "busy day")),
            has ? h("span", { class: "small muted", style: "margin-left:auto" }, "on the list ✓") : h("button", { class: "btn btn--small btn--ghost", style: "margin-left:auto", type: "button", onclick: () => {
              state.todos.push(newTodo({ text: `Plan staff for ${d.name} (${shortDate(d.ds)})`, owner: "", due: iso(addDays(parseISO(d.ds), -42)) }));
              save();
              note = "Added to the shared list – due 6 weeks before.";
              render();
            } }, "＋ To-do"));
        })));
    }

    // ---------- Meetings ----------
    let topicText = "";
    let meeting = null; // the meeting that's happening: { date, who, notes: {id: text}, keep: {id: true}, extra, actions: [] }
    let actionText = "";
    let actionFor = "";
    function meetingText(m) {
      const lines = [`The Nose – meeting ${longDate(m.date)}${m.who.length ? ` (${m.who.join(", ")})` : ""}`, ""];
      m.notes.forEach((n) => { lines.push(`• ${n.topic}${n.note ? `\n  ${n.note.replace(/\n/g, "\n  ")}` : ""}`); });
      if (m.extra) lines.push("", m.extra);
      if (m.actions.length) lines.push("", "To do:", ...m.actions.map((a) => `☐ ${a}`));
      return lines.join("\n");
    }
    function meetingsView() {
      if (meeting) return meetingRun();
      const out = [];
      const topics = state.meetings.filter((m) => m.type === "topic" && !m.done).sort((a, b) => a.at - b.at);
      const stuck = state.todos.filter((t) => !t.done && t.stuck);
      const next = events().filter((e) => e.kind === "meeting" && e.date >= today()).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))[0];
      out.push(S(h("div", { class: "card row" },
        h("span", {}, next ? ["📅 Next meeting: ", h("strong", {}, evWhen(next))] : "📅 No meeting planned yet."),
        h("button", { class: "btn btn--small btn--ghost", style: "margin-left:auto", type: "button", onclick: () => {
          officeTab = "cal";
          lsSet("nose-office-tab", "cal");
          history.replaceState(null, "", "#cal");
          if (next) { calMonth = next.date.slice(0, 7); calDay = next.date; evOpen = next.id; }
          else evDraft = { id: "", title: "Family meeting", date: today(), time: "", end: "", kind: "meeting", where: "", who: family().slice(), note: "", staff: false };
          render();
          window.scrollTo(0, 0);
        } }, next ? "See it" : "＋ Plan one"))));
      out.push(S(h("div", { class: "card card--spend" },
        h("h2", {}, "🗣 To talk about next time"),
        h("p", { class: "muted" }, "Think of something? Pop it here so it's not forgotten."),
        topics.length ? h("ul", { class: "history" }, topics.map((t) => h("li", {},
          h("span", {}, t.text, h("span", { class: "small muted" }, ` – ${t.by || "someone"}, ${ago(t.at)}`)),
          h("button", { class: "x", type: "button", "aria-label": `Remove ${t.text}`, onclick: () => { if (confirm(`Remove "${t.text}"?`)) { state.meetings = state.meetings.filter((x) => x !== t); save(); render(); } } }, "×")))) : null,
        h("label", { class: "sr-only", for: "topic-text" }, "Something to talk about"),
        h("textarea", { id: "topic-text", rows: "2", "data-mic-box": "topic", "data-key": "topic-text", maxlength: "200", placeholder: "e.g. Should we open on Mondays in December?", value: topicText, oninput: (e) => { topicText = e.target.value; }, style: "margin-top:10px" }),
        h("div", { class: "row", style: "margin-top:8px" },
          h("button", { class: "btn", type: "button", "data-key": "topic-add", onclick: () => {
            const text = cleanText(topicText, 200);
            if (!text) { app.querySelector("#topic-text").focus(); return; }
            state.meetings.push({ id: newId(), type: "topic", text, by: me || "", at: Date.now(), done: false, meeting: "" });
            save();
            topicText = "";
            note = "Added for the next meeting ✓";
            render();
          } }, "＋ Add"),
          micButton("topic", () => topicText, (v) => { topicText = v; })),
        stuck.length ? h("p", { class: "small", style: "margin-top:12px" }, `😬 Stuck to-dos to bring up too: ${stuck.map((t) => `"${t.text}" (${t.owner || "shared"})`).join(", ")}`) : null)));
      out.push(S(h("div", { class: "card card--center" },
        h("button", { class: "btn btn--big", type: "button", "data-key": "meet-start", onclick: () => {
          meeting = { date: today(), who: me ? [me] : [], notes: {}, keep: {}, extra: "", actions: [] };
          render();
          window.scrollTo(0, 0);
        } }, "▶ Start a meeting"),
        h("p", { class: "small muted", style: "margin-top:10px" }, "Go through the list, write what you decided, and turn jobs into to-dos."))));
      const past = state.meetings.filter((m) => m.type === "meeting").sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
      if (past.length) {
        out.push(h("h2", { class: "past-head" }, "Past meetings"));
        past.slice(0, 30).forEach((m) => out.push(h("details", { class: "card" },
          h("summary", {}, `${longDate(m.date)}${m.who.length ? ` – ${m.who.join(", ")}` : ""}`),
          m.notes.map((n) => h("div", { class: "meet-note" }, h("strong", {}, n.topic), n.note ? h("p", { class: "pre" }, n.note) : null)),
          m.extra ? h("p", { class: "pre" }, m.extra) : null,
          m.actions.length ? [h("p", { class: "label" }, "To-dos from this meeting"), h("ul", {}, m.actions.map((a) => h("li", {}, a)))] : null,
          h("div", { class: "row", style: "margin-top:10px" },
            waButton("📲 Share the notes", meetingText(m), { class: "btn btn--small btn--ghost" }),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { if (confirm("Delete these meeting notes?")) { state.meetings = state.meetings.filter((x) => x !== m); save(); render(); } } }, "🗑 Delete")))));
      }
      return out;
    }
    function meetingRun() {
      const m = meeting;
      const topics = state.meetings.filter((x) => x.type === "topic" && !x.done).sort((a, b) => a.at - b.at);
      const stuck = state.todos.filter((t) => !t.done && t.stuck);
      const addAction = (text, owner) => {
        state.todos.push(newTodo({ text, owner }));
        m.actions.push(`${text} → ${owner || "shared list"}`);
        save();
        note = `To-do added for ${owner || "the shared list"} ✓`;
      };
      const out = [h("div", { class: "card card--note" },
        h("h2", {}, `Meeting – ${longDate(m.date)}`),
        h("p", { class: "label" }, "Who's here?"),
        h("div", { class: "cats" }, family().map((n) => h("button", { type: "button", class: "cat", "aria-pressed": String(m.who.includes(n)), onclick: () => { m.who = m.who.includes(n) ? m.who.filter((x) => x !== n) : [...m.who, n]; render(); } }, n))))];
      if (!topics.length && !stuck.length) out.push(h("div", { class: "card" }, h("p", { class: "muted" }, "Nothing on the list – just write your notes below.")));
      topics.forEach((t) => out.push(h("div", { class: "card" },
        h("h3", {}, t.text), t.by ? h("p", { class: "small muted" }, `From ${t.by}`) : null,
        h("label", { class: "sr-only", for: `mn-${t.id}` }, `Notes on ${t.text}`),
        h("textarea", { id: `mn-${t.id}`, rows: "3", "data-key": `mn-${t.id}`, "data-mic-box": `mn-${t.id}`, placeholder: "What did you decide?", value: m.notes[t.id] || "", oninput: (e) => { m.notes[t.id] = e.target.value; } }),
        h("div", { class: "row", style: "margin-top:8px" },
          micButton(`mn-${t.id}`, () => m.notes[t.id] || "", (v) => { m.notes[t.id] = v; }),
          h("select", { class: "select--small", "aria-label": `Make "${t.text}" a to-do for`, onchange: (e) => {
            if (e.target.value === "-") return;
            addAction(t.text, e.target.value);
            render();
          } }, h("option", { value: "-" }, "＋ Make it a to-do for…"), h("option", { value: "" }, "The shared list"), family().map((n) => h("option", { value: n }, n))),
          h("label", { class: "small check" }, h("input", { type: "checkbox", checked: !!m.keep[t.id], onchange: (e) => { m.keep[t.id] = e.target.checked; } }), " Keep for next time")))));
      if (stuck.length) {
        out.push(h("div", { class: "card" }, h("h3", {}, "😬 Stuck to-dos"),
          stuck.map((t) => h("div", { class: "checkin__item" }, h("strong", {}, t.text), h("span", { class: "small muted" }, `${t.owner || "Shared"} · ${t.updates.length ? t.updates[t.updates.length - 1].text : ""}`),
            h("div", { class: "row" },
              h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { updateTodo(t, "Talked about it at the meeting", { stuck: false }); render(); } }, "Sorted it out"))))));
      }
      out.push(h("div", { class: "card" },
        h("h3", {}, "Anything else?"),
        h("label", { class: "sr-only", for: "meet-extra" }, "Other notes"),
        h("textarea", { id: "meet-extra", rows: "4", "data-key": "meet-extra", "data-mic-box": "meet-extra", value: m.extra, oninput: (e) => { m.extra = e.target.value; } }),
        h("div", { class: "row", style: "margin-top:8px" }, micButton("meet-extra", () => m.extra, (v) => { m.extra = v; })),
        h("p", { class: "label" }, "New to-do from the meeting"),
        h("div", { class: "row" },
          h("input", { type: "text", "aria-label": "New to-do", placeholder: "e.g. Get quotes for new oven", value: actionText, oninput: (e) => { actionText = e.target.value; } }),
          h("select", { class: "select--small", "aria-label": "For", onchange: (e) => { actionFor = e.target.value; } }, h("option", { value: "" }, "Shared list"), family().map((n) => h("option", { value: n, selected: actionFor === n }, n))),
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => { const x = cleanText(actionText, 200); if (!x) return; addAction(x, actionFor); actionText = ""; render(); } }, "＋ Add")),
        m.actions.length ? h("ul", { style: "margin-top:10px" }, m.actions.map((a) => h("li", {}, a))) : null));
      out.push(h("div", { class: "row" },
        h("button", { class: "btn btn--big", type: "button", "data-key": "meet-finish", onclick: () => {
          const rec2 = cleanMeeting({ id: newId(), type: "meeting", date: m.date, who: m.who, by: me || "", at: Date.now(),
            notes: topics.map((t) => ({ topic: t.text, note: m.notes[t.id] || "" })), extra: m.extra, actions: m.actions });
          state.meetings.push(rec2);
          topics.forEach((t) => { if (!m.keep[t.id]) { t.done = true; t.meeting = rec2.id; } });
          save();
          meeting = null;
          note = "Meeting saved ✓ Share the notes from Past meetings.";
          render();
          window.scrollTo(0, 0);
        } }, "✓ Finish & save"),
        h("button", { class: "btn btn--big btn--ghost", type: "button", onclick: () => { if (confirm("Stop without saving the notes? (To-dos you added stay.)")) { meeting = null; render(); } } }, "Cancel")));
      return out;
    }

    // ---------- Money: spending, receipts, money in ----------
    let scan = null; // { msg } while a receipt is being read
    let incomeDraft = null;
    let viewing = null; // { e, img } – a receipt photo on screen
    const receiptStore = {
      put: (id, v) => (cloud ? cloud.putReceipt(id, v) : localReceipts.put(id, v)),
      get: (id) => (cloud ? cloud.getReceipt(id) : localReceipts.get(id)),
      del: (id) => (cloud ? cloud.delReceipt(id) : localReceipts.del(id)),
    };

    async function scanReceipt(file) {
      scan = { msg: "Getting the photo ready…" };
      spendDraft = null;
      render();
      try {
        const img = await loadPhoto(file);
        const photo = keepPhoto(img);
        scan.msg = "Reading the receipt… (the first time takes a little longer)";
        render();
        await loadScript(TESSERACT);
        const worker = await window.Tesseract.createWorker("eng", 1, {
          logger: (m) => {
            if (m.status !== "recognizing text") return;
            const bar = app.querySelector("#scan-bar");
            if (bar) bar.style.width = `${Math.round(m.progress * 100)}%`;
          },
        });
        await worker.setParameters({ tessedit_pageseg_mode: "4" });
        const { data } = await worker.recognize(photoCanvas(img, 2200, true));
        await worker.terminate();
        const r = parseReceipt(data.text);
        spendDraft = {
          amount: r.amount, cat: r.cat, date: r.date || today(), note: r.supplier || "", supplier: r.supplier, vatNo: r.vatNo,
          vat: r.vatFound ? r.vat : null, vatMode: r.vatFound ? "custom" : "15", photo, readOk: r.amount != null, vatRead: r.vatFound, text: data.text,
        };
        learnDraft(spendDraft, data.text);
      } catch (err) {
        note = "Couldn't read that photo. Try again in good light, or type it in.";
        spendDraft = null;
      }
      scan = null;
      render();
    }

    // Remembers how each supplier was filed last time (category, VAT or not)
    function learnDraft(d, text) {
      const low = String(text || "").toLowerCase();
      if (!d.supplier) {
        const known = [...new Set(state.money.filter((e) => e.supplier).map((e) => e.supplier))].sort((a, b) => b.length - a.length);
        d.supplier = known.find((n) => n.length > 2 && low.includes(n.toLowerCase())) || "";
        if (!d.supplier) { for (const [re, name] of SUPPLIERS) { if (new RegExp(re, "i").test(low)) { d.supplier = name; break; } } }
      }
      if (!d.supplier) return;
      const prev = state.money.filter((e) => e.kind === "out" && e.supplier && sameName(e.supplier, d.supplier)).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (prev) {
        d.cat = prev.cat;
        if (!d.vatRead) { d.vatMode = (prev.vat || 0) > 0 ? "15" : "none"; d.vat = null; }
      } else if (SUPPLIER_CAT[d.supplier]) {
        d.cat = SUPPLIER_CAT[d.supplier];
        if (!d.vatRead) { d.vatMode = NO_VAT.includes(d.cat) || SUPPLIER_NO_VAT.has(d.supplier) ? "none" : "15"; d.vat = null; }
      }
    }
    const draftVat = (d) => (d.vatMode === "none" ? 0 : d.vatMode === "custom" ? (d.vat || 0) : vatInside(d.amount));

    function moneyView(simple) {
      const S = simple ? (node) => ({ side: node }) : (node) => node;
      const out = [];
      const box = h("textarea", { id: "spend-text", class: "spend-box", rows: "3", "data-mic-box": "spend", placeholder: "e.g. Makro R1250 flour and cheese", value: spendText, oninput: (e) => { spendText = e.target.value; } });
      out.push(S(h("div", { class: "card card--spend" },
        h("h2", {}, "What did you spend?"),
        h("input", { type: "file", id: "receipt-file", class: "sr-only", accept: "image/*", tabindex: "-1", onchange: (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) scanReceipt(f); } }),
        h("button", { class: "btn btn--big btn--wide", type: "button", "data-key": "scan", disabled: !!scan, onclick: () => app.querySelector("#receipt-file").click() }, "📷 Scan a receipt"),
        h("p", { class: "muted", style: "margin-top:14px" }, SR
          ? "No slip? Tap 🎤 Talk and say it – or type it. Say how much and what it was for."
          : "No slip? Type it, or tap the 🎤 on your keyboard and say it. Say how much and what it was for."),
        h("label", { for: "spend-text", class: "sr-only" }, "What did you spend?"),
        box,
        h("div", { class: "row spend-actions" },
          micButton("spend", () => spendText, (v) => { spendText = v; }, () => { if (spendText.trim()) { spendDraft = parseSpend(spendText); fixDraft(); learnDraft(spendDraft, spendText); } }, true),
          h("button", { class: "btn btn--big btn--ghost", type: "button", "data-key": "next", onclick: () => {
            if (!spendText.trim()) { box.focus(); return; }
            spendDraft = parseSpend(spendText);
            fixDraft();
            learnDraft(spendDraft, spendText);
            render();
          } }, "Next →")))));
      if (scan) {
        out.push(S(h("div", { class: "card card--note", role: "status" },
          h("p", {}, scan.msg),
          h("span", { class: "bar", "aria-hidden": "true" }, h("span", { id: "scan-bar", style: "width:3%" })))));
      }
      if (spendDraft) out.push(S(draftCard()));
      out.push(S(incomeCard()));
      out.push(S(importCard()));
      out.push(staffPayCard(simple));
      out.push(monthMoneyCard());
      out.push(savingsCard(moneyMonth));
      return out;
    }
    // Typed or spoken spending: guess the VAT from the category
    function fixDraft() {
      if (!spendDraft || spendDraft.vatMode) return;
      Object.assign(spendDraft, { vatMode: NO_VAT.includes(spendDraft.cat) ? "none" : "15", vat: null, supplier: "", vatNo: "" });
    }

    function draftCard() {
      const d = spendDraft;
      const vatBox = h("input", { type: "number", id: "draft-vat", inputmode: "decimal", step: "0.01", min: "0", value: d.amount ? draftVat(d).toFixed(2) : "",
        oninput: (e) => { d.vatMode = "custom"; d.vat = cleanMoney(e.target.value); } });
      return h("div", { class: "card card--note", id: "draft" },
        h("h2", {}, "Is this right?"),
        d.photo ? h("div", { class: "receipt-peek" },
          h("img", { src: d.photo, alt: "The receipt photo" }),
          h("p", { class: "small" }, d.readOk
            ? "I read this off the slip – check the amount and VAT against the paper. The photo is kept with it."
            : "I couldn't find the total on this one – please type it in. The photo is kept with it.")) : null,
        h("label", { class: "label", for: "draft-amount" }, "How much (R) – the total you paid"),
        h("input", { type: "number", id: "draft-amount", class: "big-input", inputmode: "decimal", step: "0.01", min: "0", value: d.amount != null ? String(d.amount) : "",
          oninput: (e) => { d.amount = cleanMoney(e.target.value); if (d.vatMode === "15") vatBox.value = d.amount ? vatInside(d.amount).toFixed(2) : ""; } }),
        h("p", { class: "label" }, "What was it for? Tap one"),
        h("div", { class: "cats" }, catsByUse(state.money).map((c) => h("button", { type: "button", class: "cat", "data-key": `cat-${c.id}`, "aria-pressed": String(d.cat === c.id), onclick: () => {
          d.cat = c.id;
          if (NO_VAT.includes(c.id)) d.vatMode = "none";
          else if (d.vatMode === "none") d.vatMode = "15";
          render();
        } }, `${c.icon} ${c.label}`))),
        h("p", { class: "label" }, "VAT"),
        h("div", { class: "cats" },
          [["15", "Has VAT (15%)"], ["none", "No VAT"]].map(([k, l]) => h("button", { type: "button", class: "cat", "data-key": `vat-${k}`, "aria-pressed": String(d.vatMode === k || (k === "15" && d.vatMode === "custom")), onclick: () => { d.vatMode = k; d.vat = null; render(); } }, l))),
        d.vatMode !== "none" ? h("div", { class: "row", style: "margin-top:10px" },
          h("label", { class: "small", for: "draft-vat" }, d.vatRead && d.vatMode === "custom" ? "VAT on the slip (R)" : "VAT inside the total (R)"), vatBox) : null,
        h("p", { class: "small muted", style: "margin-top:6px" }, "Only claim VAT back with a tax invoice that shows the shop's VAT number. Keep the paper slip too."),
        h("label", { class: "label", for: "draft-supplier" }, "Shop or supplier"),
        h("input", { type: "text", id: "draft-supplier", maxlength: "60", value: d.supplier || "", placeholder: "e.g. Makro", oninput: (e) => { d.supplier = e.target.value; } }),
        h("label", { class: "label", for: "draft-note" }, "Note"),
        h("input", { type: "text", id: "draft-note", value: d.note, maxlength: "160", oninput: (e) => { d.note = e.target.value; } }),
        h("label", { class: "label", for: "draft-date" }, "Date"),
        h("input", { type: "date", id: "draft-date", value: d.date, max: today(), onchange: (e) => { if (isISO(e.target.value)) d.date = e.target.value; } }),
        h("div", { class: "row", style: "margin-top:20px" },
          h("button", { class: "btn btn--big", type: "button", "data-key": "save-spend", onclick: async () => {
            if (!(d.amount > 0)) { note = "Please put in how much it was."; render(); return; }
            const vat = Math.min(draftVat(d), d.amount);
            const e = cleanMoneyEntry({ id: newId(), date: d.date, kind: "out", amount: d.amount, vat, cat: d.cat, note: d.note, supplier: d.supplier, vatNo: d.vatNo, receipt: !!d.photo, by: me });
            if (d.photo) {
              try { await receiptStore.put(e.id, { img: d.photo, at: Date.now(), text: String(d.text || "").slice(0, 4000) }); } catch (err) { e.receipt = false; note = "Saved, but the photo couldn't be kept."; }
            }
            state.money.push(e);
            save();
            spendDraft = null;
            spendText = "";
            moneyMonth = e.date.slice(0, 7);
            if (!note) note = `Saved ✓ ${rands(e.amount)} – ${catOf(e.cat).label}`;
            render();
            window.scrollTo(0, 0);
          } }, "✓ Save"),
          h("button", { class: "btn btn--big btn--ghost", type: "button", onclick: () => { spendDraft = null; render(); } }, "Cancel")));
    }

    // ---------- Bring in a Yoco export or a Capitec statement ----------
    const IMPORT_HELP = {
      yoco: "Yoco app or portal → Sales / Transactions → pick the dates → Export (CSV or Excel).",
      bank: "Capitec Business → the account → Transactions or Statements → pick the dates → download as CSV or Excel (not PDF).",
    };
    function parseAnyDate(v) {
      if (v instanceof Date && !isNaN(v)) return iso(v);
      const t = String(v == null ? "" : v).trim();
      let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
      if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
      m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/); // South African order: day/month/year
      if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
      m = t.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})/i);
      if (m) { const mi = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase()); if (mi >= 0) return `${m[3]}-${pad(mi + 1)}-${pad(Number(m[1]))}`; }
      return "";
    }
    function parseAmount(v) {
      if (typeof v === "number") return Number.isFinite(v) ? v : null;
      let t = String(v == null ? "" : v).trim();
      if (!t) return null;
      const neg = /^\(.*\)$/.test(t) || /^-|-$|\bdr\b/i.test(t);
      t = t.replace(/[()]|r(?=\s?\d)|zar|\bdr\b|\bcr\b/gi, "").replace(/\s/g, "").replace(/-/g, "");
      if (/,\d{1,2}$/.test(t) && !t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
      t = t.replace(/,/g, "");
      const n = Number(t);
      return Number.isFinite(n) && t !== "" ? (neg ? -n : n) : null;
    }
    // Shortens "POS Purchase 1234*5678 MAKRO PE 01 Dec" to something readable
    function cleanBankText(d) {
      return String(d || "").replace(/\b(pos|card|cheque card|debit card)?\s*purchase\b[:\s-]*/i, "").replace(/\b(debit order|immediate payment|payment to|payment|eft|transfer to|recurring)\b[:\s-]*/gi, "")
        .replace(/\b\d{4,}\*+\d+\b|\*{2,}\d+|\b\d{6,}\b/g, "").replace(/\s{2,}/g, " ").trim().slice(0, 60);
    }
    async function readStatement(file) {
      if (/\.pdf$/i.test(file.name)) { note = "PDF statements can't be read yet – download it as CSV or Excel instead."; render(); return; }
      await loadScript(SHEETJS);
      const X = window.XLSX;
      const isText = /\.(csv|txt)$/i.test(file.name) || /text|csv/.test(file.type);
      const wb = isText ? X.read(await file.text(), { type: "string", raw: true }) : X.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const grid = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
      // Find the header row: the first one with a date column and an amount column
      const hi = grid.slice(0, 25).findIndex((r) => r.some((c) => /date/i.test(c)) && r.some((c) => /amount|money in|money out|credit|debit|gross|total/i.test(c)));
      if (hi < 0) { note = "I couldn't find the date and amount columns in that file. Is it the CSV or Excel export?"; render(); return; }
      const head = grid[hi].map((c) => String(c).trim().toLowerCase());
      const col = (...res) => { for (const re of res) { const i = head.findIndex((c) => re.test(c)); if (i >= 0) return i; } return -1; };
      const c = {
        date: col(/^transaction date/, /^date/, /date/), desc: col(/^description$/, /description/, /narrative|details|reference|merchant|item|product/),
        inn: col(/money in|credit|deposit/), out: col(/money out|debit|withdrawal/), amt: col(/^amount|gross|sale amount|total amount|^total$/),
        fee: col(/fee/), status: col(/status|state/), type: col(/^type|transaction type/),
      };
      const isYoco = /yoco/i.test(file.name) || (c.fee >= 0 && head.some((x) => /net|payout|card/.test(x)) && c.inn < 0 && c.out < 0);
      const lines = grid.slice(hi + 1).map((r) => ({
        date: parseAnyDate(r[c.date]), desc: c.desc >= 0 ? String(r[c.desc] || "").trim() : "",
        inn: c.inn >= 0 ? parseAmount(r[c.inn]) : null, out: c.out >= 0 ? parseAmount(r[c.out]) : null, amt: c.amt >= 0 ? parseAmount(r[c.amt]) : null,
        fee: c.fee >= 0 ? parseAmount(r[c.fee]) : null, status: c.status >= 0 ? String(r[c.status] || "") : "", type: c.type >= 0 ? String(r[c.type] || "") : "",
      })).filter((l) => l.date);
      const rows = [];
      const add = (r) => rows.push({ id: newId(), on: true, why: "", vat: 0, supplier: "", ...r });
      if (isYoco) {
        const days = {};
        lines.forEach((l) => {
          if (/fail|declin|cancel|void|abandon|reject/i.test(l.status)) return;
          const amt = l.amt != null ? l.amt : (l.inn || 0) - Math.abs(l.out || 0);
          const refund = /refund|reversal/i.test(l.type) || amt < 0;
          const d = days[l.date] || (days[l.date] = { sales: 0, n: 0, fees: 0 });
          d.sales += refund ? -Math.abs(amt) : Math.abs(amt);
          d.n += refund ? 0 : 1;
          d.fees += Math.abs(l.fee || 0);
        });
        Object.keys(days).sort().forEach((ds) => {
          const d = days[ds];
          const sales = Math.round(d.sales * 100) / 100;
          const fees = Math.round(d.fees * 100) / 100;
          if (sales > 0) add({ date: ds, kind: "in", amount: sales, vat: vatInside(sales), cat: "card", note: `Yoco card sales (${plural(d.n, "sale")})`, imp: `yoco|${ds}` });
          if (fees > 0) add({ date: ds, kind: "out", amount: fees, vat: vatInside(fees), cat: "bank", supplier: "Yoco", note: "Yoco fees", imp: `yocofee|${ds}` });
        });
      } else {
        lines.forEach((l, i) => {
          let amt = l.inn || l.out ? (l.inn || 0) - Math.abs(l.out || 0) : l.amt;
          if (!amt) return;
          const desc = l.desc || "Bank";
          const low = desc.toLowerCase();
          const key = `bank|${l.date}|${amt.toFixed(2)}|${low.replace(/\s+/g, " ").slice(0, 50)}`;
          if (amt > 0) {
            const r = { date: l.date, kind: "in", amount: Math.round(amt * 100) / 100, cat: "otherin", note: cleanBankText(desc) || "Money in", imp: key };
            if (/yoco/.test(low)) Object.assign(r, { cat: "card", on: false, why: "Yoco payout – already counted from the Yoco file" });
            else if (/storekit|stripe|paystack|payfast|peach|ozow/.test(low)) r.cat = "storekit";
            else if (/cash/.test(low)) r.cat = "cash";
            else if (/transfer|trf|own acc|interest|reversal|refund/.test(low)) Object.assign(r, { on: false, why: "A transfer, refund or interest – not takings" });
            if (r.cat !== "otherin") r.vat = vatInside(r.amount);
            add(r);
          } else {
            const amount = Math.round(-amt * 100) / 100;
            const d = parseSpend(cleanBankText(desc));
            d.amount = amount;
            if (/\bsars\b/.test(low)) d.cat = /vat/.test(low) ? "vatpay" : /prov|irp6|income tax/.test(low) ? "itax" : "tax";
            else if (/salar|wage/.test(low)) d.cat = "wages";
            else if (/fee|charge|admin fee|monthly/.test(low) && /capitec|bank|fee/.test(low)) d.cat = "bank";
            d.vatMode = NO_VAT.includes(d.cat) ? "none" : "15";
            learnDraft(d, cleanBankText(desc));
            add({ date: l.date, kind: "out", amount, vat: draftVat(d), cat: d.cat, supplier: d.supplier || "", note: cleanBankText(desc) || "Bank payment", imp: key });
          }
          if (l.fee && Math.abs(l.fee) > 0) {
            const f = Math.round(Math.abs(l.fee) * 100) / 100;
            add({ date: l.date, kind: "out", amount: f, vat: vatInside(f), cat: "bank", supplier: "Capitec", note: "Bank fee", imp: `${key}|fee${i}` });
          }
        });
      }
      // Skip what's already in the books
      rows.forEach((r) => {
        if (state.money.some((e) => e.imp && e.imp === r.imp)) { r.on = false; r.why = "Already brought in"; return; }
        if (!r.on) return;
        const near = state.money.find((e) => e.kind === r.kind && !e.imp && Math.abs(e.amount - r.amount) < 0.01 && Math.abs(parseISO(e.date) - parseISO(r.date)) <= 3 * 864e5);
        if (near) { r.on = false; r.why = `Looks already added: ${near.supplier || near.note || catOf(near.cat).label}, ${shortDate(near.date)}`; }
      });
      if (!rows.length) { note = "I couldn't find any money in or out in that file."; render(); return; }
      importDraft = { src: isYoco ? "yoco" : "bank", name: file.name, rows };
      render();
      requestAnimationFrame(() => { const el = app.querySelector("#import"); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); });
    }
    function importCard() {
      const fileInput = h("input", { type: "file", id: "import-file", class: "sr-only", tabindex: "-1", accept: ".csv,.xlsx,.xls,.txt,.pdf,text/csv",
        onchange: async (e) => {
          const f = e.target.files && e.target.files[0];
          e.target.value = "";
          if (!f) return;
          try { await readStatement(f); } catch (err) { note = "Couldn't read that file – check the internet and that it's the CSV or Excel export."; render(); }
        } });
      if (!importDraft) {
        return h("div", { class: "card" },
          h("h2", {}, "📥 Bring in a statement"),
          h("p", { class: "small muted" }, "Once a week: download your Yoco sales and your Capitec statement, then add them here. I sort them into categories, skip anything that's already in, and you check before anything is saved."),
          fileInput,
          h("button", { class: "btn btn--wide", type: "button", "data-key": "import-pick", onclick: () => app.querySelector("#import-file").click() }, "📄 Choose the file (CSV or Excel)"),
          h("details", { class: "small", style: "margin-top:10px" }, h("summary", {}, "Where do I get them?"),
            h("p", {}, h("strong", {}, "Yoco: "), IMPORT_HELP.yoco), h("p", {}, h("strong", {}, "Capitec: "), IMPORT_HELP.bank)));
      }
      const d = importDraft;
      const on = d.rows.filter((r) => r.on);
      const tIn = sumOf(on.filter((r) => r.kind === "in"), (r) => r.amount);
      const tOut = sumOf(on.filter((r) => r.kind === "out"), (r) => r.amount);
      return h("div", { class: "card card--note", id: "import" },
        h("h2", {}, d.src === "yoco" ? "📥 Yoco sales – check and add" : "📥 Bank statement – check and add"),
        h("p", { class: "small muted" }, `${d.name} · ${plural(d.rows.length, "line")}. Untick anything that shouldn't go in, and fix a category if it's wrong.`),
        h("div", { class: "imp" }, d.rows.map((r) => h("div", { class: `imp__row${r.on ? "" : " is-off"}` },
          h("input", { type: "checkbox", checked: r.on, "aria-label": `Include ${r.note} ${rands(r.amount)}`, onchange: (e) => { r.on = e.target.checked; render(); } }),
          h("div", { class: "imp__what" },
            h("span", {}, `${shortDate(r.date)} · ${r.supplier && r.note && !r.note.toLowerCase().includes(r.supplier.toLowerCase()) ? `${r.supplier} – ${r.note}` : (r.supplier || r.note)}`),
            r.why ? h("span", { class: "small muted" }, r.why) : null,
            h("select", { class: "imp__cat", "aria-label": "Category", onchange: (e) => { r.cat = e.target.value; if (r.kind === "out") r.vat = NO_VAT.includes(r.cat) ? 0 : vatInside(r.amount); } },
              (r.kind === "in" ? INCOME : catsByUse(state.money)).map((c) => h("option", { value: c.id, selected: c.id === r.cat }, `${c.icon} ${c.label}`)))),
          h("strong", { class: r.kind === "in" ? "imp__in" : "" }, `${r.kind === "in" ? "+" : ""}${rands(r.amount)}`)))),
        h("p", { style: "margin-top:12px" }, `Adding ${plural(on.length, "line")}: ${rands(tIn)} in, ${rands(tOut)} out.`),
        h("p", { class: "small muted" }, "VAT is worked out as 15% inside the amount unless the category never has VAT. Keep the slips – SARS still needs them for VAT you claim."),
        h("div", { class: "row" },
          h("button", { class: "btn", type: "button", "data-key": "import-add", disabled: !on.length, onclick: () => {
            on.forEach((r) => {
              const e = cleanMoneyEntry({ id: newId(), date: r.date, kind: r.kind, amount: r.amount, vat: r.vat, cat: r.cat, supplier: r.supplier, note: r.note, by: me, imp: r.imp });
              if (e) state.money.push(e);
            });
            save();
            note = `Added ${plural(on.length, "line")} from ${d.src === "yoco" ? "Yoco" : "the bank statement"} ✓`;
            importDraft = null;
            render();
          } }, `✓ Add ${plural(on.length, "line")}`),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "import-cancel", onclick: () => { importDraft = null; render(); } }, "Cancel")));
    }

    function incomeCard() {
      if (!incomeDraft) {
        return h("div", { class: "card" },
          h("h2", {}, "💰 Money in"),
          h("p", { class: "muted" }, "Add the takings – every day, or once a week from Storekit and the card machine. Then you can see the profit and the VAT."),
          h("button", { class: "btn btn--big", type: "button", "data-key": "income-open", onclick: () => { incomeDraft = { amount: null, cat: "card", date: today(), note: "", vat: true }; render(); } }, "＋ Add money in"));
      }
      const d = incomeDraft;
      return h("div", { class: "card card--note", id: "income" },
        h("h2", {}, "💰 Money in"),
        h("label", { class: "label", for: "in-amount" }, "How much came in (R)"),
        h("input", { type: "number", id: "in-amount", class: "big-input", inputmode: "decimal", step: "0.01", min: "0", value: d.amount != null ? String(d.amount) : "", oninput: (e) => { d.amount = cleanMoney(e.target.value); } }),
        h("p", { class: "label" }, "From where?"),
        h("div", { class: "cats" }, INCOME.map((c) => h("button", { type: "button", class: "cat", "data-key": `in-${c.id}`, "aria-pressed": String(d.cat === c.id), onclick: () => { d.cat = c.id; render(); } }, `${c.icon} ${c.label}`))),
        h("label", { class: "label", for: "in-date" }, "Date (or the last day of the week it's for)"),
        h("input", { type: "date", id: "in-date", value: d.date, max: today(), onchange: (e) => { if (isISO(e.target.value)) d.date = e.target.value; } }),
        h("label", { class: "label", for: "in-note" }, "Note"),
        h("input", { type: "text", id: "in-note", maxlength: "160", placeholder: "e.g. Week of 8–14 Dec", value: d.note, oninput: (e) => { d.note = e.target.value; } }),
        h("label", { class: "small check", style: "margin-top:12px" }, h("input", { type: "checkbox", checked: d.vat, onchange: (e) => { d.vat = e.target.checked; } }), " Includes 15% VAT (food and drinks always do)"),
        h("div", { class: "row", style: "margin-top:18px" },
          h("button", { class: "btn btn--big", type: "button", "data-key": "in-save", onclick: () => {
            if (!(d.amount > 0)) { note = "Please put in how much came in."; render(); return; }
            const e = cleanMoneyEntry({ id: newId(), date: d.date, kind: "in", amount: d.amount, vat: d.vat ? vatInside(d.amount) : 0, cat: d.cat, note: d.note, by: me });
            state.money.push(e);
            save();
            incomeDraft = null;
            moneyMonth = e.date.slice(0, 7);
            note = `Saved ✓ ${rands(e.amount)} in – ${incOf(e.cat).label}`;
            render();
          } }, "✓ Save"),
          h("button", { class: "btn btn--big btn--ghost", type: "button", onclick: () => { incomeDraft = null; render(); } }, "Cancel")));
    }

    async function showReceipt(e) {
      viewing = { e, img: null, loading: true };
      render();
      try {
        const r = await receiptStore.get(e.id);
        viewing = { e, img: r && r.img, loading: false };
      } catch (err) { viewing = { e, img: null, loading: false }; }
      render();
    }
    function receiptViewer() {
      if (!viewing) return null;
      const { e, img, loading } = viewing;
      const close = () => { viewing = null; render(); };
      return h("div", { class: "viewer", role: "dialog", "aria-modal": "true", "aria-label": "Receipt photo", onclick: (ev) => { if (ev.target.classList.contains("viewer")) close(); } },
        h("div", { class: "viewer__box" },
          h("div", { class: "row", style: "justify-content:space-between" },
            h("strong", {}, `${e.supplier || e.note || catOf(e.cat).label} – ${rands(e.amount)}, ${shortDate(e.date)}`),
            h("button", { class: "btn btn--small btn--ghost", type: "button", "data-key": "viewer-close", onclick: close }, "Close")),
          loading ? h("p", { class: "muted" }, "Loading the photo…")
            : img ? [h("img", { src: img, alt: "Receipt" }), h("a", { class: "btn btn--small btn--ghost", href: img, download: `receipt ${e.date} ${(e.supplier || "").replace(/[^\w ]/g, "")}.jpg` }, "⬇ Save the photo")]
              : h("p", {}, "The photo isn't on this phone.")));
    }

    // The bookkeeping workbook layout: one row per slip, cost split into its column without VAT, VAT in its own column
    function bookSheet(mk) {
      const list = state.money.filter((e) => e.date.startsWith(mk)).sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "in" ? -1 : 1));
      const outs = list.filter((e) => e.kind === "out");
      const ins = list.filter((e) => e.kind === "in");
      const rows = [["Doc No", "Income", "Description", "Date", "Expenses", ...BOOK_COLS]];
      let doc = 0;
      list.forEach((e) => {
        const day = Number(e.date.slice(8));
        if (e.kind === "in") { rows.push(["", e.amount.toFixed(2), `Takings – ${incOf(e.cat).label}${e.note ? ` (${e.note})` : ""}`, day, "", ...BOOK_COLS.map(() => "")]); return; }
        doc += 1;
        const col = catOf(e.cat).col;
        rows.push([doc, "", e.supplier || e.note || catOf(e.cat).label, day, e.amount.toFixed(2),
          ...BOOK_COLS.map((c) => (c === "VAT" ? (e.vat ? e.vat.toFixed(2) : "") : c === col ? exVat(e).toFixed(2) : ""))]);
      });
      rows.push(["", sumOf(ins, (e) => e.amount).toFixed(2), "Total", "", sumOf(outs, (e) => e.amount).toFixed(2),
        ...BOOK_COLS.map((c) => (c === "VAT" ? sumOf(outs, (e) => e.vat || 0) : sumOf(outs.filter((e) => catOf(e.cat).col === c), exVat)).toFixed(2))]);
      rows.push(["VAT on sales", sumOf(ins, (e) => e.vat || 0).toFixed(2)]);
      return rows;
    }
    // The whole financial year as one Excel workbook, laid out like AFB's own working document:
    // a sheet per month (March, Apr, … Jan 27, Feb 27), a Summary sheet, and the year added up the way her financial statements are.
    const SHEET_MONTHS = ["Jan", "Feb", "March", "Apr", "May", "June", "July", "Aug", "Sept", "Oct", "Nov", "Dec"];
    async function accountantWorkbook() {
      await loadScript(SHEETJS);
      const X = window.XLSX;
      const fy = finYear(state.settings.yearEnd);
      const months = [];
      for (let m = monthOf(fy.start); m <= monthOf(fy.end); m = addMonths(m, 1)) months.push(m);
      const firstYear = fy.start.getFullYear();
      const sheetName = (m) => { const d = monthStart(m); return SHEET_MONTHS[d.getMonth()] + (d.getFullYear() > firstYear ? ` ${String(d.getFullYear()).slice(2)}` : ""); };
      const num = (v) => (v ? Math.round(v * 100) / 100 : null);
      const colName = (i) => X.utils.encode_col(i);
      // A formula with its answer stored too, so phones that don't recalculate still show the total
      const fx = (f, v) => ({ t: "n", f, v: Math.round((v || 0) * 100) / 100 });
      const colTotal = (rows, i) => rows.slice(1).reduce((n, r) => n + (typeof r[i] === "number" ? r[i] : 0), 0);
      const outsOf = (m) => state.money.filter((e) => e.kind === "out" && e.date.startsWith(m));
      const insOf = (m) => state.money.filter((e) => e.kind === "in" && e.date.startsWith(m));
      const colSum = (outs, c) => (c === "VAT" ? sumOf(outs, (e) => e.vat || 0) : sumOf(outs.filter((e) => catOf(e.cat).col === c), exVat));
      const book = X.utils.book_new();
      const widths = [{ wch: 7 }, { wch: 11 }, { wch: 28 }, { wch: 6 }, { wch: 11 }, ...BOOK_COLS.map(() => ({ wch: 11 }))];

      // One sheet per month, same columns as hers
      months.forEach((m) => {
        const list = state.money.filter((e) => e.date.startsWith(m)).sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "in" ? -1 : 1));
        const rows = [["Doc No", "Income", "Description", "Date", "Expenses", ...BOOK_COLS]];
        let doc = 0;
        list.forEach((e) => {
          const day = Number(e.date.slice(8));
          if (e.kind === "in") { rows.push([null, num(e.amount), `Takings – ${incOf(e.cat).label}${e.note ? ` (${e.note})` : ""}`, day, null, ...BOOK_COLS.map(() => null)]); return; }
          doc += 1;
          const col = catOf(e.cat).col;
          rows.push([doc, null, e.supplier || e.note || catOf(e.cat).label, day, num(e.amount), ...BOOK_COLS.map((c) => (c === "VAT" ? num(e.vat) : c === col ? num(exVat(e)) : null))]);
        });
        const last = rows.length;
        const ws = X.utils.aoa_to_sheet(rows);
        const tot = last + 2;
        const sumCell = (i) => fx(`SUM(${colName(i)}2:${colName(i)}${Math.max(2, last)})`, colTotal(rows, i));
        X.utils.sheet_add_aoa(ws, [[null, sumCell(1), "Total", null, sumCell(4), ...BOOK_COLS.map((c, i) => sumCell(5 + i))]], { origin: `A${tot}` });
        const ins = insOf(m);
        X.utils.sheet_add_aoa(ws, [["SALES", num(sumOf(ins, exVat)), "Takings without VAT"], ["VAT", num(sumOf(ins, (e) => e.vat || 0)), "VAT on takings"]], { origin: `A${tot + 2}` });
        ws["!cols"] = widths;
        ws["!freeze"] = { xSplit: 0, ySplit: 1 };
        X.utils.book_append_sheet(book, ws, sheetName(m));
      });

      // Summary – a row per month, like her Summary sheet
      const sum = [["VAT on sales", "Income", "", "Month", "Expenses", ...BOOK_COLS]];
      months.forEach((m) => {
        const outs = outsOf(m);
        const ins = insOf(m);
        sum.push([num(sumOf(ins, (e) => e.vat || 0)), num(sumOf(ins, (e) => e.amount)), null, MONTHS_LONG[monthStart(m).getMonth()], num(sumOf(outs, (e) => e.amount)), ...BOOK_COLS.map((c) => num(colSum(outs, c)))]);
      });
      const sws = X.utils.aoa_to_sheet(sum);
      const n = months.length + 1;
      const sCell = (i) => fx(`SUM(${colName(i)}2:${colName(i)}${n})`, colTotal(sum, i));
      X.utils.sheet_add_aoa(sws, [[sCell(0), sCell(1), null, "Year", sCell(4), ...BOOK_COLS.map((c, i) => sCell(5 + i))]], { origin: `A${n + 1}` });
      sws["!cols"] = [{ wch: 12 }, { wch: 12 }, { wch: 2 }, { wch: 11 }, { wch: 12 }, ...BOOK_COLS.map(() => ({ wch: 11 }))];
      X.utils.book_append_sheet(book, sws, "Summary");

      // The year in the words of her financial statements (all without VAT)
      const head = ["Line in the financial statements", ...months.map((m) => sheetName(m)), "Year"];
      const lineRow = (label, ids) => {
        const vals = months.map((m) => sumOf(outsOf(m).filter((e) => ids.includes(e.cat)), exVat));
        return [label, ...vals.map(num), num(vals.reduce((a, b) => a + b, 0))];
      };
      const revenue = months.map((m) => sumOf(insOf(m), exVat));
      const afs = [head, ["Revenue – sale of goods (takings without VAT)", ...revenue.map(num), num(revenue.reduce((a, b) => a + b, 0))], []];
      const groupTotals = [];
      const cols = head.length - 1;
      let profit = afs[1].slice(1).map((v) => v || 0);
      AFS_LINES.forEach(([group, lines]) => {
        afs.push([group.toUpperCase()]);
        const start = afs.length + 1;
        const rowsHere = lines.map(([label, ids]) => lineRow(label, ids));
        afs.push(...rowsHere);
        const end = afs.length;
        const totals = [...Array(cols)].map((_, i) => rowsHere.reduce((n, r) => n + (r[1 + i] || 0), 0));
        profit = profit.map((v, i) => v - totals[i]);
        afs.push([`Total ${group.toLowerCase()}`, ...totals.map((v, i) => fx(`SUM(${colName(1 + i)}${start}:${colName(1 + i)}${end})`, v))]);
        groupTotals.push(afs.length);
        afs.push([]);
      });
      afs.push(["PROFIT BEFORE DEPRECIATION AND TAX (rough)", ...profit.map((v, i) => fx(`${colName(1 + i)}2-${groupTotals.map((r) => `${colName(1 + i)}${r}`).join("-")}`, v))]);
      afs.push([]);
      afs.push(["NOT EXPENSES – for her balance sheet"]);
      AFS_OTHER.forEach(([label, ids]) => afs.push(lineRow(label, ids)));
      afs.push([]);
      afs.push(["Notes: amounts are without VAT. Kitchen ware is under Repairs and maintenance, and staff meals under Entertainment – move them if you book them elsewhere. Depreciation, stock at year end and accruals are left for the accountant."]);
      const aws = X.utils.aoa_to_sheet(afs);
      aws["!cols"] = [{ wch: 52 }, ...months.map(() => ({ wch: 11 })), { wch: 13 }];
      X.utils.book_append_sheet(book, aws, "For the financial statements");

      const name = `AFB ${MONTHS_LONG[fy.start.getMonth()]} ${fy.start.getFullYear()} – ${MONTHS_LONG[fy.end.getMonth()]} ${fy.end.getFullYear()} Working document – The Nose.xlsx`;
      X.writeFile(book, name, { compression: true });
    }

    function monthMoneyCard() {
      const mk = moneyMonth;
      const list = state.money.filter((e) => e.date.startsWith(mk)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
      const outs = list.filter((e) => e.kind === "out");
      const ins = list.filter((e) => e.kind === "in");
      const costs = outs.filter((e) => !NOT_COSTS.includes(e.cat));
      const spent = sumOf(outs, (e) => e.amount);
      const inEx = sumOf(ins, exVat);
      const costEx = sumOf(costs, exVat);
      const profit = Math.round((inEx - costEx) * 100) / 100;
      const byCat = CATEGORIES.map((c) => ({ c, sum: sumOf(outs.filter((e) => e.cat === c.id), (e) => e.amount) })).filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum);
      const top = Math.max(1, ...byCat.map((x) => x.sum));
      const days = [...new Set(list.map((e) => e.date))];
      const label = (e) => (e.kind === "in" ? incOf(e.cat) : catOf(e.cat));
      const csvHead = ["Date", "In or out", "Category", "Shop / supplier", "What", "Amount incl. VAT (R)", "VAT (R)", "Amount excl. VAT (R)", "Supplier VAT no.", "Receipt photo", "Staff", "Pay for month", "Added by"];
      const csvRow = (e) => [e.date, e.kind === "in" ? "In" : "Out", label(e).label, e.supplier, e.note, e.amount.toFixed(2), (e.vat || 0).toFixed(2), exVat(e).toFixed(2), e.vatNo, e.receipt ? "Yes" : "", e.staff, e.month ? monthLabel(e.month) : "", e.by];
      return h("div", { class: "card" },
        monthNav(mk, (m) => { moneyMonth = m; }, "money"),
        h("div", { class: "stats" },
          h("div", {}, h("strong", {}, rands(spent)), h("span", {}, "spent")),
          h("div", {}, h("strong", {}, rands(sumOf(ins, (e) => e.amount))), h("span", {}, "money in")),
          ins.length ? h("div", {}, h("strong", { class: profit < 0 ? "neg" : "" }, rands(profit)), h("span", {}, profit < 0 ? "loss (without VAT)" : "profit (without VAT)")) : null),
        !ins.length && outs.length ? h("p", { class: "small muted" }, "Add the money in to see the profit.") : null,
        byCat.length ? h("div", { class: "fair", style: "margin:18px 0" }, byCat.map(({ c, sum }) => h("div", { class: "fair__row" },
          h("span", { class: "fair__name" }, `${c.icon} ${c.label}`),
          h("span", { class: "small muted" }, rands(sum)),
          h("span", { class: "bar", "aria-hidden": "true" }, h("span", { style: `width:${(sum / top) * 100}%` }))))) : (list.length ? null : h("p", { class: "muted" }, "Nothing written down for this month yet.")),
        days.map((ds) => h("div", { class: "spend-day" },
          h("h3", {}, shortDate(ds)),
          list.filter((e) => e.date === ds).map((e) => h("div", { class: `spend${e.kind === "in" ? " spend--in" : ""}` },
            h("span", { class: "spend__icon", "aria-hidden": "true" }, label(e).icon),
            h("div", { class: "spend__what" },
              h("span", {}, e.supplier && e.note && e.note !== e.supplier ? `${e.supplier} – ${e.note}` : (e.supplier || e.note || label(e).label)),
              h("span", { class: "small muted" }, label(e).label, e.vat ? ` · VAT ${rands(e.vat)}` : "", e.by ? ` · ${e.by}` : "")),
            e.receipt ? h("button", { class: "btn btn--small btn--ghost btn--clip", type: "button", "aria-label": "See the receipt photo", onclick: () => showReceipt(e) }, "📎") : null,
            h("strong", {}, `${e.kind === "in" ? "+" : ""}${rands(e.amount)}`),
            h("button", { class: "x", type: "button", "aria-label": `Delete ${rands(e.amount)} ${e.note}`, onclick: () => {
              if (!confirm(`Delete ${rands(e.amount)} – ${e.supplier || e.note || label(e).label}?`)) return;
              state.money = state.money.filter((x) => x !== e);
              if (e.receipt) receiptStore.del(e.id).catch(() => {});
              save();
              note = "Deleted.";
              render();
            } }, "×"))))),
        h("div", { class: "row", style: "margin-top:18px" },
          h("button", { class: "btn", type: "button", "data-key": "money-book", onclick: async (ev) => {
            const b = ev.currentTarget;
            b.disabled = true;
            try { await accountantWorkbook(); } catch (err) { alert("Couldn't make the workbook – check the internet and try again."); }
            b.disabled = false;
          } }, "⬇ Workbook for the accountant"),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "money-csv", onclick: () => downloadCsv(`The Nose money list - ${monthLabel(mk)}.csv`, [
            csvHead,
            ...list.slice().reverse().map(csvRow),
            ["", "", "", "", "Spent", spent.toFixed(2), sumOf(outs, (e) => e.vat || 0).toFixed(2), sumOf(outs, exVat).toFixed(2)],
            ["", "", "", "", "Money in", sumOf(ins, (e) => e.amount).toFixed(2), sumOf(ins, (e) => e.vat || 0).toFixed(2), inEx.toFixed(2)],
          ]) }, "Full list"),
          h("button", { class: "btn btn--ghost", type: "button", "data-key": "money-month-csv", onclick: () => downloadCsv(`AFB ${monthLabel(mk)} - The Nose.csv`, bookSheet(mk)) }, "Just this month")),
        h("p", { class: "small muted", style: "margin-top:8px" }, "“Workbook for the accountant” is the whole tax year in AFB's own layout: a sheet per month with her columns, a Summary, and a sheet added up the way her financial statements are."));
    }

    // Where the money is going compared with normal, and what to look at
    function savingsCard(mk) {
      const thisMonth = mk === monthOf(new Date());
      const costIn = (m, cat) => sumOf(state.money.filter((e) => e.kind === "out" && e.cat === cat && e.date.startsWith(m)), (e) => e.amount);
      const tips = [];
      CATEGORIES.filter((c) => !TAX_CATS.includes(c.id) && !NOT_COSTS.includes(c.id) && c.id !== "wages").forEach((c) => {
        const now = costIn(mk, c.id);
        const before = [1, 2, 3].map((n) => costIn(addMonths(mk, -n), c.id)).filter((x) => x > 0);
        if (before.length < 2 || !now) return;
        const avg = before.reduce((a, b) => a + b, 0) / before.length;
        if (now > avg * 1.15 && now - avg > 300) tips.push(`${c.icon} ${c.label}: ${rands(now)}${thisMonth ? " so far" : ""} – ${rands(now - avg)} more than a normal month (${rands(avg)}). Worth a look.`);
      });
      const outs = state.money.filter((e) => e.kind === "out" && e.date.startsWith(mk) && !TAX_CATS.includes(e.cat) && !NOT_COSTS.includes(e.cat) && e.cat !== "wages");
      const sup = {};
      outs.forEach((e) => { if (e.supplier) sup[e.supplier] = (sup[e.supplier] || 0) + e.amount; });
      const topSup = Object.entries(sup).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const trips = outs.filter((e) => e.cat === "ingredients").length;
      if (trips >= 10) tips.push(`🛒 ${trips} separate ingredient buys this month. A weekly order (delivered) could save time, fuel and impulse buys.`);
      const small = outs.filter((e) => e.amount < 150);
      if (small.length >= 8) tips.push(`🪙 ${small.length} small buys under R150 add up to ${rands(sumOf(small, (e) => e.amount))}. Could some be bought in bulk instead?`);
      const noSlip = outs.filter((e) => (e.vat || 0) > 0 && !e.receipt).length;
      if (noSlip) tips.push(`🧾 ${plural(noSlip, "purchase")} with VAT ${noSlip === 1 ? "has" : "have"} no receipt photo. Without the slip you can't claim the VAT back.`);
      if (!tips.length && !topSup.length) return null;
      return h("div", { class: "card" },
        h("h2", {}, "✂️ Where can we save?"),
        tips.length ? h("ul", { class: "tips" }, tips.map((t) => h("li", {}, t))) : h("p", { class: "muted" }, "Nothing out of the ordinary this month. The more you add, the better the tips get."),
        topSup.length ? [h("p", { class: "label" }, `Biggest suppliers${thisMonth ? " so far" : ""}`),
          h("ul", { class: "history" }, topSup.map(([n, v]) => h("li", {}, h("span", {}, n), h("strong", { style: "margin-left:auto" }, rands(v)))))] : null);
    }

    // ---------- SARS: VAT, PAYE/UIF and income tax ----------
    function finYear(ye) {
      const now = new Date();
      const start = new Date(now.getMonth() + 1 > ye ? now.getFullYear() : now.getFullYear() - 1, ye, 1);
      const end = new Date(start.getFullYear() + 1, ye, 0);
      return { from: iso(start), to: iso(end), start, end };
    }
    // SARS deadlines between two dates (ISO)
    function sarsDeadlines(from, to) {
      const st = state.settings;
      const out = [];
      const add = (ds, what) => { if (ds >= from && ds <= to && !out.some((x) => x.ds === ds && x.what === what)) out.push({ ds, what }); };
      const monthEnd = (d) => iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      const prov1 = ((st.yearEnd + 5) % 12) + 1; // 6 months into the year
      for (let mk = addMonths(from.slice(0, 7), -3); mk <= to.slice(0, 7); mk = addMonths(mk, 1)) {
        const d = monthStart(mk);
        const m = d.getMonth() + 1;
        add(iso(new Date(d.getFullYear(), d.getMonth(), 7)), `EMP201 – PAYE, UIF & SDL for ${monthLabel(addMonths(mk, -1))}`);
        const p = vatPeriod(iso(d), st.vatCycle);
        add(p.due, `VAT201 – VAT for ${p.label}`);
        if (m === prov1) add(monthEnd(d), "IRP6 – 1st provisional tax payment");
        if (m === st.yearEnd) add(monthEnd(d), "IRP6 – 2nd provisional tax payment");
        if (m === 5) add(monthEnd(d), "EMP501 – staff tax certificates (Mar–Feb)");
        if (m === 5) add(monthEnd(d), "COIDA – Return of Earnings to the Compensation Fund (not SARS)");
        if (m === 10) add(monthEnd(d), "EMP501 – staff tax mid-year check");
      }
      return out.sort((a, b) => a.ds.localeCompare(b.ds));
    }
    function sarsView() {
      const st = state.settings;
      const out = [];
      const vatFor = (p) => {
        const inP = state.money.filter((e) => e.date >= p.from && e.date <= p.to);
        const output = sumOf(inP.filter((e) => e.kind === "in"), (e) => e.vat || 0);
        const input = sumOf(inP.filter((e) => e.kind === "out" && !NO_VAT.includes(e.cat)), (e) => e.vat || 0);
        return {
          output, input, due: Math.round((output - input) * 100) / 100,
          noSlip: inP.filter((e) => e.kind === "out" && (e.vat || 0) > 0 && !e.receipt).length,
          noVatNo: inP.filter((e) => e.kind === "out" && e.amount > 5000 && (e.vat || 0) > 0 && !e.vatNo).length,
          sales: inP.some((e) => e.kind === "in"),
        };
      };
      const cur = vatPeriod(today(), st.vatCycle);
      const prev = vatPeriod(iso(addDays(parseISO(cur.from), -1)), st.vatCycle);
      [[prev, false], [cur, true]].forEach(([p, now]) => {
        const v = vatFor(p);
        const paid = paidEntry("SARS VAT", p.end);
        out.push(h("div", { class: "card" },
          h("h2", {}, `🧾 VAT – ${p.label}${now ? " (so far)" : ""}`),
          h("div", { class: "slip" },
            h("div", {}, h("span", {}, "VAT on what you sold"), h("strong", {}, rands(v.output))),
            h("div", {}, h("span", {}, "VAT on what you bought (claim back)"), h("strong", {}, `– ${rands(v.input)}`)),
            h("div", { class: "slip__net" }, h("span", {}, v.due >= 0 ? "To pay SARS" : "SARS owes you"), h("strong", {}, rands(Math.abs(v.due))))),
          !v.sales ? h("p", { class: "small warn" }, "No money in added for these months yet, so this isn't the full picture.") : null,
          v.noSlip ? h("p", { class: "small warn" }, `${plural(v.noSlip, "purchase")} with VAT ${v.noSlip === 1 ? "has" : "have"} no receipt photo.`) : null,
          v.noVatNo ? h("p", { class: "small warn" }, `${plural(v.noVatNo, "purchase")} over R5 000 ${v.noVatNo === 1 ? "has" : "have"} no supplier VAT number – you need a full tax invoice for those.`) : null,
          h("p", { class: "small muted" }, `${now ? "Due" : "Was due"}: submit the VAT201 and pay on eFiling by ${longDate(p.due)}.`),
          !now && v.due > 0 ? h("div", { class: "row" }, paidButton({ name: "SARS VAT" }, p.end, { net: v.due, total: v.due }, paid)) : null));
      });

      // PAYE & UIF (from the Pay tab)
      const mk = monthOf(new Date());
      const pays = state.people.map((p) => payFor(p, mk));
      const payroll = Math.round(pays.reduce((n, x) => n + x.paye + x.uif + x.uifEmployer + (st.sdl ? x.total * PAYROLL.sdlRate : 0), 0) * 100) / 100;
      if (state.people.length) {
        out.push(h("div", { class: "card" },
          h("h2", {}, `🏛️ PAYE, UIF & SDL – ${monthLabel(mk)}`),
          h("p", {}, `About ${rands(payroll)} so far, from the hours worked. Paid with the EMP201 by the 7th of ${monthLabel(addMonths(mk, 1))}.`),
          h("a", { class: "btn btn--small btn--ghost", href: "roster.html" }, "See it on the Pay tab →")));
      }

      // Income tax
      const fy = finYear(st.yearEnd);
      const yr = state.money.filter((e) => e.date >= fy.from && e.date <= fy.to);
      const inc = sumOf(yr.filter((e) => e.kind === "in"), exVat);
      const cost = sumOf(yr.filter((e) => e.kind === "out" && !NOT_COSTS.includes(e.cat)), exVat);
      const profit = Math.round((inc - cost) * 100) / 100;
      // Count from the first thing written down this year, so a late start doesn't shrink the guess
      const firstDay = yr.reduce((m, e) => (e.date < m ? e.date : m), today());
      const daysGone = Math.max(28, Math.round((Date.now() - parseISO(firstDay)) / DAY) + 1);
      const yearDays = Math.round((fy.end - fy.start) / DAY) + 1;
      const projected = Math.round(profit / daysGone * yearDays);
      const tax = incomeTax(projected, st.bizType);
      const prov1 = iso(new Date(fy.start.getFullYear(), fy.start.getMonth() + 6, 0));
      const prov2 = fy.to;
      out.push(h("div", { class: "card" },
        h("h2", {}, `🏦 Income tax – year to ${longDate(fy.to)}`),
        inc ? [
          h("div", { class: "slip" },
            h("div", {}, h("span", {}, "Money in so far (without VAT)"), h("strong", {}, rands(inc))),
            h("div", {}, h("span", {}, "Costs so far (without VAT)"), h("strong", {}, `– ${rands(cost)}`)),
            h("div", { class: "slip__net" }, h("span", {}, profit < 0 ? "Loss so far" : "Profit so far"), h("strong", {}, rands(profit)))),
          h("p", {}, `At this rate the year's profit will be about ${rands(projected)}. Estimated tax on that: `, h("strong", {}, rands(tax)), ` (${({ sbc: "small business corporation rates", company: "company tax 27%", sole: "Eppie's personal tax rates" })[st.bizType]}).`),
          tax > 0 ? h("p", { class: "big" }, `Put aside about ${rands(Math.round(tax / 12))} a month`) : null,
          h("p", { class: "small muted" }, `Provisional tax payments (IRP6): half by ${longDate(prov1)}, the rest by ${longDate(prov2)}.`),
        ] : h("p", { class: "muted" }, "Add the money in (takings) to see the profit and the tax to put aside."),
        h("p", { class: "small muted" }, "Costs here are what's written down in Money. Your accountant also counts things like equipment wear and tear, so the real tax is usually a bit lower.")));

      // Dates
      const dates = sarsDeadlines(today(), iso(addDays(new Date(), 400))).slice(0, 5);
      out.push(S(h("div", { class: "card" },
        h("h2", {}, "📅 SARS dates coming up"),
        h("ul", { class: "history" }, dates.map((d) => {
          const has = state.todos.some((t) => !t.done && t.text === d.what);
          return h("li", {}, h("span", { class: "history__date" }, shortDate(d.ds)), h("span", {}, d.what),
            has ? h("span", { class: "small muted", style: "margin-left:auto" }, "on the list ✓")
              : h("button", { class: "btn btn--small btn--ghost", style: "margin-left:auto", type: "button", onclick: () => {
                state.todos.push(newTodo({ text: d.what, owner: "", due: iso(addDays(parseISO(d.ds), -3)) }));
                save();
                note = "Added to the shared to-do list ✓";
                render();
              } }, "＋ To-do"));
        })))));

      // Settings
      out.push(S(h("details", { class: "card" },
        h("summary", {}, "⚙ Tax settings (check with your accountant)"),
        h("label", { class: "label", for: "set-vat" }, "VAT period – it's on your SARS VAT letter"),
        h("select", { id: "set-vat", onchange: (e) => { st.vatCycle = e.target.value; save(); render(); } }, Object.entries(VAT_CYCLES).map(([k, v]) => h("option", { value: k, selected: st.vatCycle === k }, v))),
        h("label", { class: "label", for: "set-biz" }, "The business is a…"),
        h("select", { id: "set-biz", onchange: (e) => { st.bizType = e.target.value; save(); render(); } }, Object.entries(BIZ_TYPES).map(([k, v]) => h("option", { value: k, selected: st.bizType === k }, v))),
        h("label", { class: "label", for: "set-ye" }, "Financial year ends in"),
        h("select", { id: "set-ye", onchange: (e) => { st.yearEnd = Number(e.target.value); save(); render(); } }, MONTHS_LONG.map((m, i) => h("option", { value: String(i + 1), selected: st.yearEnd === i + 1 }, m))),
        h("label", { class: "label", for: "set-sdl" }, "Skills Development Levy (SDL)"),
        h("select", { id: "set-sdl", onchange: (e) => { st.sdl = e.target.value === "yes"; save(); render(); } },
          h("option", { value: "yes", selected: st.sdl }, "Yes – staff pay is over R500 000 a year (1%)"),
          h("option", { value: "no", selected: !st.sdl }, "No – staff pay is under R500 000 a year")),
        h("label", { class: "label", for: "set-coida" }, "COIDA rate (% of pay) – it's on your Compensation Fund assessment"),
        h("input", { id: "set-coida", type: "number", inputmode: "decimal", step: "0.01", min: "0", max: "10", value: String(st.coida),
          onchange: (e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0 && v <= 10) { st.coida = Math.round(v * 100) / 100; save(); render(); } } }))));
      out.push(S(h("p", { class: "small muted" }, "These are estimates to help you plan and put money aside – your accountant still does the real returns (VAT201, EMP201, IRP6, ITR14).")));
      return out;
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


    // ---------- Calendar: meetings, work events, holidays, SARS dates, leave ----------
    let calMonth = monthOf(new Date());
    let calDay = "";
    let evDraft = null; // the event being added or changed
    let evOpen = "";
    const evTodoText = {};
    const evTodoFor = {};
    const EVENT_PREP = {
      meeting: ["Send everyone the topics", "Bring the month's numbers"],
      work: ["Confirm numbers & menu", "Order extra stock", "Roster extra staff", "Pack equipment", "Send the invoice"],
      staff: ["Tell the staff group", "Prepare the paperwork"],
      supplier: ["Check the order", "Make space in the fridge", "Pay the invoice"],
      other: [],
    };
    const events = () => state.meetings.filter((m) => m.type === "event");
    const evWhen = (e) => `${DAYS_LONG[wdOf(parseISO(e.date))]} ${longDate(e.date)}${e.time ? `, ${e.time}${e.end ? `–${e.end}` : ""}` : ""}`;
    function eventText(e) {
      return [`📅 The Nose – ${e.title}`, evWhen(e), e.where ? `📍 ${e.where}` : "", e.who.length ? `👥 ${e.who.join(", ")}` : "", e.note].filter(Boolean).join("\n");
    }
    // Everything on the calendar between two dates
    function calendarItems(from, to) {
      const out = [];
      events().forEach((e) => { if (e.date >= from && e.date <= to) out.push({ ds: e.date, time: e.time, kind: "event", icon: EVENT_KINDS[e.kind][0], text: e.title, ev: e }); });
      state.meetings.filter((m) => m.type === "meeting" && m.date >= from && m.date <= to)
        .forEach((m) => out.push({ ds: m.date, kind: "held", icon: "📝", text: `Meeting notes${m.who.length ? ` (${m.who.join(", ")})` : ""}` }));
      const years = [...new Set([from.slice(0, 4), to.slice(0, 4)].map(Number))];
      const busy = Object.assign({}, ...years.map(busyDays));
      Object.entries(HOLIDAYS).forEach(([ds, name]) => { if (ds >= from && ds <= to) out.push({ ds, kind: "holiday", icon: "🇿🇦", text: `${name} – public holiday` }); });
      Object.entries(busy).forEach(([ds, name]) => { if (ds >= from && ds <= to && !HOLIDAYS[ds]) out.push({ ds, kind: "busy", icon: "🔥", text: `${name} – usually busy` }); });
      sarsDeadlines(from, to).forEach((d) => out.push({ ds: d.ds, kind: "sars", icon: "🏛️", text: d.what }));
      state.todos.filter((t) => !t.done && t.due && t.due >= from && t.due <= to && !t.event)
        .forEach((t) => out.push({ ds: t.due, kind: "todo", icon: "✅", text: `${t.text} (${t.owner || "shared"})` }));
      state.todos.filter((t) => !t.done && t.remind && t.remind.slice(0, 10) >= from && t.remind.slice(0, 10) <= to)
        .forEach((t) => out.push({ ds: t.remind.slice(0, 10), time: t.remind.slice(11), kind: "remind", icon: "🔔", text: `${t.remind.slice(11)} ${t.text} (${t.owner || "shared"})` }));
      state.people.forEach((p) => p.leave.forEach((l) => {
        if (l.to < from || l.from > to) return;
        out.push({ ds: l.from < from ? from : l.from, kind: "leave", icon: "🌴", text: `${p.name} – ${LEAVE_TYPES[l.type].toLowerCase()} until ${shortDate(l.to)}` });
      }));
      const order = { holiday: 0, busy: 1, leave: 2, event: 3, held: 4, remind: 5, sars: 6, todo: 7 };
      return out.sort((a, b) => a.ds.localeCompare(b.ds) || order[a.kind] - order[b.kind] || (a.time || "").localeCompare(b.time || ""));
    }

    function eventForm() {
      const d = evDraft;
      const saveIt = () => {
        const rec = cleanMeeting(Object.assign({}, d, { type: "event", by: d.by || me || "", at: d.at || Date.now() }));
        if (!rec) { note = "Give it a name and a date."; render(); return; }
        const i = state.meetings.findIndex((m) => m.id === rec.id);
        if (i >= 0) state.meetings[i] = rec; else state.meetings.push(rec);
        // To-dos for this event move with it if the date changes
        save();
        evDraft = null;
        calMonth = rec.date.slice(0, 7);
        calDay = rec.date;
        evOpen = rec.id;
        note = i >= 0 ? "Changed ✓" : "On the calendar ✓ Add to-dos for it below.";
        render();
      };
      return h("div", { class: "card card--note", id: "ev-form" },
        h("h2", {}, d.id ? "Change this" : "＋ Add to the calendar"),
        h("div", { class: "cats", role: "group", "aria-label": "What kind" }, Object.entries(EVENT_KINDS).map(([k, [icon, label]]) =>
          h("button", { type: "button", class: "cat", "data-key": `evk-${k}`, "aria-pressed": String(d.kind === k), onclick: () => { d.kind = k; if (k === "meeting" && !d.title) d.title = "Family meeting"; if (k === "staff") d.staff = true; render(); } }, `${icon} ${label}`))),
        h("label", { class: "label", for: "ev-title" }, "What is it?"),
        h("input", { id: "ev-title", type: "text", maxlength: "120", "data-key": "ev-title", placeholder: "e.g. Wedding at Babylonstoren – 80 pizzas", value: d.title, oninput: (e) => { d.title = e.target.value; } }),
        h("div", { class: "ev-grid" },
          h("div", {}, h("label", { class: "label", for: "ev-date" }, "Date"),
            h("input", { id: "ev-date", type: "date", "data-key": "ev-date", value: d.date, onchange: (e) => { d.date = e.target.value; } })),
          h("div", {}, h("label", { class: "label", for: "ev-time" }, "Starts (optional)"),
            h("input", { id: "ev-time", type: "time", "data-key": "ev-time", value: d.time, onchange: (e) => { d.time = e.target.value; } })),
          h("div", {}, h("label", { class: "label", for: "ev-end" }, "Ends (optional)"),
            h("input", { id: "ev-end", type: "time", "data-key": "ev-end", value: d.end, onchange: (e) => { d.end = e.target.value; } }))),
        h("label", { class: "label", for: "ev-where" }, "Where (optional)"),
        h("input", { id: "ev-where", type: "text", maxlength: "120", "data-key": "ev-where", placeholder: "e.g. At the shop", value: d.where, oninput: (e) => { d.where = e.target.value; } }),
        h("p", { class: "label" }, "Who's going? (optional)"),
        h("div", { class: "cats" }, family().map((n) => h("button", { type: "button", class: "cat", "aria-pressed": String(d.who.includes(n)), onclick: () => { d.who = d.who.includes(n) ? d.who.filter((x) => x !== n) : [...d.who, n]; render(); } }, n))),
        h("label", { class: "label", for: "ev-note" }, "Notes (optional)"),
        h("textarea", { id: "ev-note", rows: "2", maxlength: "1000", "data-key": "ev-note", "data-mic-box": "ev-note", value: d.note, oninput: (e) => { d.note = e.target.value; } }),
        h("label", { class: "check", style: "margin-top:10px" }, h("input", { type: "checkbox", checked: d.staff, onchange: (e) => { d.staff = e.target.checked; } }), " Staff need to know (goes in the staff message)"),
        h("div", { class: "row", style: "margin-top:12px" },
          h("button", { class: "btn", type: "button", "data-key": "ev-save", onclick: saveIt }, d.id ? "Save changes" : "＋ Add"),
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => { evDraft = null; render(); } }, "Cancel")));
    }

    function eventTodos(e) {
      const list = state.todos.filter((t) => t.event === e.id).sort(todoSort);
      const open = list.filter((t) => !t.done);
      const text = evTodoText[e.id] || "";
      const add = (x) => {
        const t = cleanText(x, 200);
        if (!t) return;
        // Due a day before (or on the day if it's today)
        const due = e.date > today() ? iso(addDays(parseISO(e.date), -1)) : e.date;
        state.todos.push(newTodo({ text: t, owner: evTodoFor[e.id] || "", due, event: e.id }));
        evTodoText[e.id] = "";
        save();
        note = `To-do added${evTodoFor[e.id] ? ` for ${evTodoFor[e.id]}` : " to the shared list"} ✓`;
        render();
      };
      const ideas = EVENT_PREP[e.kind].filter((x) => !list.some((t) => t.text === x));
      return h("div", { class: "ev-todos" },
        h("p", { class: "label" }, list.length ? `To-dos (${list.length - open.length} of ${list.length} done)` : "To-dos for this"),
        list.map((t) => todoRow(t, true)),
        ideas.length ? h("div", { class: "cats", style: "margin:8px 0" }, ideas.map((x) => h("button", { type: "button", class: "cat cat--small", onclick: () => add(x) }, `＋ ${x}`))) : null,
        h("div", { class: "row" },
          h("input", { type: "text", maxlength: "200", "aria-label": `New to-do for ${e.title}`, "data-key": `evt-${e.id}`, placeholder: "Another to-do…", value: text, oninput: (x) => { evTodoText[e.id] = x.target.value; }, onkeydown: (x) => { if (x.key === "Enter") add(evTodoText[e.id]); } }),
          h("select", { class: "select--small", "aria-label": "For", onchange: (x) => { evTodoFor[e.id] = x.target.value; } },
            h("option", { value: "" }, "Shared"), family().map((n) => h("option", { value: n, selected: evTodoFor[e.id] === n }, n))),
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => add(evTodoText[e.id]) }, "＋")));
    }

    function eventCard(e) {
      const open = evOpen === e.id;
      const todos = state.todos.filter((t) => t.event === e.id);
      const left = todos.filter((t) => !t.done).length;
      return h("div", { class: `ev ev--${e.kind}${open ? " is-open" : ""}` },
        h("button", { class: "ev__head", type: "button", "aria-expanded": String(open), "data-key": `ev-${e.id}`, onclick: () => { evOpen = open ? "" : e.id; render(); } },
          h("span", { class: "ev__time" }, e.time || "All day"),
          h("span", { class: "ev__main" },
            h("strong", {}, `${EVENT_KINDS[e.kind][0]} ${e.title}`),
            h("span", { class: "small muted" }, [e.where, e.who.join(", "), todos.length ? (left ? `${left} to-do${left === 1 ? "" : "s"} left` : "all to-dos done ✓") : ""].filter(Boolean).join(" · ")),
            e.staff ? h("span", { class: "tag" }, "staff know") : null)),
        open ? h("div", { class: "ev__body" },
          e.note ? h("p", { class: "pre" }, e.note) : null,
          eventTodos(e),
          h("div", { class: "row", style: "margin-top:12px" },
            e.kind === "meeting" && e.date <= today() && !meeting ? h("button", { class: "btn btn--small", type: "button", onclick: () => {
              meeting = { date: e.date, who: e.who.length ? e.who.slice() : (me ? [me] : []), notes: {}, keep: {}, extra: "", actions: [] };
              officeTab = "meet";
              lsSet("nose-office-tab", "meet");
              history.replaceState(null, "", "#meet");
              render();
              window.scrollTo(0, 0);
            } }, "▶ Start this meeting") : null,
            waButton(e.staff ? "📲 Tell the staff" : "📲 Share", eventText(e), { class: "btn btn--small btn--ghost" }),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => downloadIcs(eventsIcs([e]), `the-nose-${e.date}.ics`) }, "📅 Add to my phone"),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { evDraft = Object.assign({}, e, { who: e.who.slice() }); render(); window.scrollTo(0, 0); } }, "✏️ Change"),
            h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => {
              const openTodos = todos.filter((t) => !t.done);
              if (!confirm(`Delete "${e.title}"?${openTodos.length ? ` Its ${openTodos.length} open to-do${openTodos.length === 1 ? "" : "s"} go too.` : ""}`)) return;
              state.meetings = state.meetings.filter((x) => x !== e);
              state.todos = state.todos.filter((t) => !(t.event === e.id && !t.done));
              state.todos.forEach((t) => { if (t.event === e.id) t.event = ""; });
              save();
              note = "Deleted.";
              render();
            } }, "🗑 Delete"))) : null);
    }

    function dayItems(items) {
      return items.map((it) => (it.ev ? eventCard(it.ev)
        : h("div", { class: `ev ev--${it.kind}` }, h("div", { class: "ev__head ev__head--plain" }, h("span", { class: "ev__time" }, it.icon), h("span", { class: "ev__main" }, h("span", {}, it.text))))));
    }

    function calendarView() {
      const out = [];
      if (!me) out.push(S(whoCard()));
      if (evDraft) out.push(S(eventForm()));
      else out.push(S(h("div", { class: "row cal__addrow" },
        h("button", { class: "btn btn--big", type: "button", "data-key": "ev-new", onclick: () => {
          evDraft = { id: "", title: "", date: calDay && calDay >= today() ? calDay : today(), time: "", end: "", kind: "work", where: "", who: [], note: "", staff: false };
          render();
        } }, "＋ Add to the calendar"))));

      // The month
      const first = monthStart(calMonth);
      const days = monthDates(calMonth);
      const items = calendarItems(iso(first), iso(days[days.length - 1]));
      const byDay = {};
      items.forEach((it) => { (byDay[it.ds] = byDay[it.ds] || []).push(it); });
      const cells = [];
      for (let i = 0; i < wdOf(first); i++) cells.push(h("span", { class: "cal__cell cal__cell--empty", "aria-hidden": "true" }));
      days.forEach((d) => {
        const ds = iso(d);
        const list = byDay[ds] || [];
        const kinds = [...new Set(list.map((it) => it.kind))];
        cells.push(h("button", {
          type: "button", "data-key": `day-${ds}`,
          class: `cal__cell${ds === today() ? " is-today" : ""}${ds === calDay ? " is-picked" : ""}${ds < today() ? " is-past" : ""}${HOLIDAYS[ds] ? " is-holiday" : ""}`,
          "aria-pressed": String(ds === calDay),
          "aria-label": `${shortDate(ds)}${list.length ? `: ${list.map((it) => it.text).join(", ")}` : ""}`,
          onclick: () => { calDay = calDay === ds ? "" : ds; render(); },
        }, h("span", { class: "cal__num" }, String(d.getDate())), h("span", { class: "cal__dots" }, kinds.slice(0, 4).map((k) => h("span", { class: `dot dot--${k}` }))),
        list.length ? h("span", { class: "cal__labels", "aria-hidden": "true" },
          list.slice(0, 3).map((it) => h("span", { class: `cal__lab cal__lab--${it.kind}` }, it.ev ? `${it.ev.time ? `${it.ev.time} ` : ""}${it.ev.title}` : it.text)),
          list.length > 3 ? h("span", { class: "cal__more" }, `+${list.length - 3} more`) : null) : null));
      });
      out.push(h("div", { class: "card cal" },
        h("div", { class: "cal__top" },
          h("button", { class: "btn btn--small btn--ghost", type: "button", "aria-label": "Previous month", onclick: () => { calMonth = addMonths(calMonth, -1); calDay = ""; render(); } }, "‹"),
          h("h2", {}, monthLabel(calMonth)),
          h("button", { class: "btn btn--small btn--ghost", type: "button", "aria-label": "Next month", onclick: () => { calMonth = addMonths(calMonth, 1); calDay = ""; render(); } }, "›")),
        h("div", { class: "cal__grid" }, DAYS.map((n) => h("span", { class: "cal__dow", "aria-hidden": "true" }, n.slice(0, 2))), cells),
        h("p", { class: "cal__key small muted" },
          [["event", "ours"], ["holiday", "public holiday"], ["busy", "busy day"], ["sars", "SARS"], ["leave", "leave"], ["todo", "to-do due"], ["remind", "reminder"]].map(([k, l]) => h("span", {}, h("span", { class: `dot dot--${k}` }), ` ${l}`))),
        calMonth !== monthOf(new Date()) ? h("button", { class: "linkish small", type: "button", onclick: () => { calMonth = monthOf(new Date()); calDay = ""; render(); } }, "Back to this month") : null));

      // What's on: the picked day, or the rest of the month
      if (calDay) {
        const list = byDay[calDay] || [];
        out.push(S(h("div", { class: "card" },
          h("h2", {}, `${DAYS_LONG[wdOf(parseISO(calDay))]} ${longDate(calDay)}`),
          list.length ? dayItems(list) : h("p", { class: "muted" }, "Nothing on this day."),
          !evDraft && calDay >= today() ? h("button", { class: "btn btn--small btn--ghost", style: "margin-top:10px", type: "button", onclick: () => {
            evDraft = { id: "", title: "", date: calDay, time: "", end: "", kind: "work", where: "", who: [], note: "", staff: false };
            render();
            window.scrollTo(0, 0);
          } }, "＋ Add something on this day") : null)));
      } else {
        const from = calMonth === monthOf(new Date()) ? today() : iso(first);
        const dates = Object.keys(byDay).filter((ds) => ds >= from).sort();
        out.push(S(h("div", { class: "card" },
          h("h2", {}, calMonth === monthOf(new Date()) ? "Coming up this month" : `In ${MONTHS_LONG[first.getMonth()]}`),
          dates.length ? dates.map((ds) => h("div", { class: "cal__day" }, h("h3", {}, shortDate(ds)), dayItems(byDay[ds])))
            : h("p", { class: "muted" }, "Nothing on the calendar yet."))));
      }

      // For the staff: what's coming up, as one WhatsApp message
      const soon = calendarItems(today(), iso(addDays(new Date(), 21))).filter((it) => (it.ev && it.ev.staff) || it.kind === "holiday" || it.kind === "busy");
      out.push(S(h("div", { class: "card" },
        h("h2", {}, "📲 For the staff"),
        h("p", { class: "small muted" }, "Events marked “Staff need to know”, public holidays and busy days in the next 3 weeks, as one message for the staff WhatsApp group."),
        soon.length ? [
          h("ul", { class: "history" }, soon.map((it) => h("li", {}, h("span", { class: "history__date" }, shortDate(it.ds)), h("span", {}, it.ev ? `${it.ev.title}${it.ev.time ? ` (${it.ev.time})` : ""}` : it.text)))),
          waButton("📲 Send to the staff group", ["🍕 The Nose – coming up", "", ...soon.map((it) => `• ${shortDate(it.ds)}: ${it.ev ? `${it.ev.title}${it.ev.time ? `, ${it.ev.time}` : ""}${it.ev.where ? ` (${it.ev.where})` : ""}${it.ev.note ? `\n  ${it.ev.note.replace(/\n/g, "\n  ")}` : ""}` : it.text}`), "", "Please let us know if you can't make it."].join("\n"), { class: "btn btn--small" }),
        ] : h("p", { class: "muted" }, "Nothing for the staff in the next 3 weeks."),
        h("button", { class: "btn btn--small btn--ghost", style: "margin-top:10px", type: "button", onclick: () => {
          const ours = events().filter((e) => e.date >= today());
          if (!ours.length) { note = "Nothing coming up to add yet."; render(); return; }
          downloadIcs(eventsIcs(ours), "the-nose-calendar.ics");
        } }, "📅 Add all our events to my phone"))));
      if (!cloud) out.push(S(h("p", { class: "small muted" }, "Until family logins are switched on, the calendar is only on this phone.")));
      return out;
    }

    // ---------- The Office (money.html): to-dos, calendar, meetings, money, SARS ----------
    const OFFICE_TABS = [["todo", "✅ To-do"], ["cal", "📅 Calendar"], ["meet", "🗣 Meetings"], ["money", "💸 Money"], ["sars", "🏛️ SARS"]];
    let officeTab = OFFICE_TABS.some(([id]) => id === lsGet("nose-office-tab")) ? lsGet("nose-office-tab") : "todo";
    function pickOfficeTab() {
      const want = location.hash.slice(1);
      if (OFFICE_TABS.some(([id]) => id === want)) officeTab = want;
    }
    function renderMoneyPage() {
      paint(app, () => {
        const locked = gate();
        const parts = [
          h("h1", {}, "The Nose Office"),
          locked || [
            note ? h("div", { class: "toast", role: "status" }, note) : null,
            leftoversCard(),
            h("div", { class: "tabs tabs--office", role: "tablist", "aria-label": "Office sections" },
              OFFICE_TABS.map(([id, label]) => h("button", { type: "button", role: "tab", "data-key": `office-${id}`, "aria-selected": String(officeTab === id), onclick: () => {
                officeTab = id;
                lsSet("nose-office-tab", id);
                history.replaceState(null, "", `#${id}`);
                render();
              } }, label))),
            h("section", { role: "tabpanel" },
              split(officeTab === "todo" ? todoView()
                : officeTab === "meet" ? meetingsView()
                  : officeTab === "cal" ? calendarView()
                  : officeTab === "sars" ? sarsView()
                    : moneyView(true))),
            h("p", { class: "center", style: "margin-top:24px" }, h("a", { href: "roster.html", class: "btn btn--ghost" }, "Staff roster & pay →")),
          ],
          accountLine(),
          receiptViewer(),
        ];
        note = "";
        return parts;
      });
      if (spendDraft && officeTab === "money") { const d = app.querySelector("#draft"); if (d && !document.activeElement.closest("#draft")) d.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }

    function render() {
      if (document.body.dataset.view === "money") { renderMoneyPage(); return; }
      paint(app, () => {
        const locked = gate();
        const parts = [
          h("h1", {}, "Staff roster"),
          locked || [
            h("p", { class: "lead" }, cloud
              ? "Everyone sends their days, the month fills itself in fairly, and swaps get sorted on WhatsApp. Shared with the family."
              : "Everyone sends their days, the month fills itself in fairly, and swaps get sorted on WhatsApp. Saved on this device only."),
            note ? h("div", { class: "toast", role: "status" }, note) : null,
            leftoversCard(),
            incomingCard(),
            h("div", { class: "tabs", role: "tablist", "aria-label": "Roster sections" },
              [["roster", "Roster"], ["team", `Team (${state.people.length})`], ["hours", "Hours"], ["pay", "Pay"], ["money", "Money"]].map(([id, label]) =>
                h("button", { type: "button", role: "tab", "data-key": `tab-${id}`, "aria-selected": String(tab === id || (id === "roster" && tab === "shifts")), onclick: () => { profile = null; notesOpen = false; go(id); } }, label))),
            tab === "roster" ? h("p", { class: "center", style: "margin:-6px 0 14px" }, h("button", { class: "btn btn--ghost btn--small", type: "button", "data-key": "open-shifts", onclick: () => go("shifts") }, "⚙ Shift times")) : null,
            h("section", { role: "tabpanel" },
              tab === "roster" ? [rosterTab(), peakCard()]
                : tab === "team" ? (profile && person(profile) ? profileView(person(profile)) : notesOpen ? teamNotesView() : teamTab())
                  : tab === "hours" ? hoursTab()
                  : tab === "pay" ? payTab()
                    : tab === "money" ? [moneyView(false), h("p", { class: "center" }, h("a", { class: "btn btn--ghost", href: "money.html#sars" }, "VAT & tax, to-dos and meetings → The Office"))]
                      : shiftsTab()),
          ],
          accountLine(),
          receiptViewer(),
        ];
        note = "";
        return parts;
      });
    }

    window.addEventListener("hashchange", () => { incoming = readIncoming(); pickOfficeTab(); render(); window.scrollTo(0, 0); });
    // roster.html and money.html share the same records: pick up changes made in the other page
    window.addEventListener("storage", (e) => {
      if (e.key === CLOCK_KEY) { if (!cloud || cloudStatus === "ready") { syncLocalClock(); render(); } return; }
      if (cloud || e.key !== KEY || !e.newValue) return;
      try { const s2 = sanitize(JSON.parse(e.newValue)); if (s2) { state = s2; render(); } } catch (err) { /* ignore */ }
    });
    pickOfficeTab();
    if (cloud) startCloud();
    else { syncLocalClock(); render(); }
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
  // Calendar events (from the Office) as a calendar file, with a reminder
  function eventsIcs(list) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const esc = (t) => String(t || "").replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
    const ymd = (ds) => ds.replace(/-/g, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//The Nose Pizza//Office//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:The Nose"];
    list.forEach((e) => {
      lines.push("BEGIN:VEVENT", `UID:${e.id}@thenosepizza.co.za`, `DTSTAMP:${stamp}`);
      if (e.time) {
        const start = parseISO(e.date);
        const [sh, sm] = e.time.split(":").map(Number);
        let endMin = e.end ? Number(e.end.slice(0, 2)) * 60 + Number(e.end.slice(3)) : sh * 60 + sm + 60;
        if (endMin <= sh * 60 + sm) endMin += 24 * 60;
        const at = (mins) => { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, mins); return `${ymd(iso(d))}T${pad(d.getHours())}${pad(d.getMinutes())}00`; };
        lines.push(`DTSTART:${at(sh * 60 + sm)}`, `DTEND:${at(endMin)}`);
      } else {
        lines.push(`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(iso(addDays(parseISO(e.date), 1)))}`);
      }
      lines.push(`SUMMARY:${esc(`${e.icon || (EVENT_KINDS[e.kind] ? EVENT_KINDS[e.kind][0] : "📅")} ${e.title}`)}`);
      if (e.where) lines.push(`LOCATION:${esc(e.where)}`);
      if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, e.alarm ? `TRIGGER:${e.alarm}` : e.time ? "TRIGGER:-PT2H" : "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return `${lines.join("\r\n")}\r\n`;
  }
  function addToCalendar(name, entries, mk) {
    downloadIcs(shiftsIcs(name, entries), `the-nose-shifts-${mk}.ics`);
  }
  function downloadIcs(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    // iPhones open the file straight into Calendar; other phones download it, then tap to add
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const a = h("a", ios ? { href: url } : { href: url, download: filename });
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

  // ============================================================
  // Shop clock with a QR code (clock.html#qr on the shop iPad, clock.html#k=… on staff phones)
  //
  // The shop iPad is signed in with a family login. It shows a QR code that changes every
  // minute and writes the current code to Firebase. Staff scan it with their own phone's
  // camera, tap their name and type their PIN. Their phone signs in anonymously and adds the
  // clock-in; Firebase's rules accept it only with the iPad's current code and the right PIN,
  // and stamp it with the server's time. Staff phones can't read anything.
  // ============================================================
  const QR_EVERY = 60; // seconds between new codes
  const ME_KEY = "nose-clock-me";
  const DEV_KEY = "nose-clock-dev";
  const randomCode = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
  async function pinSha(name, pin) {
    const bytes = new TextEncoder().encode(`nose|${name.toLowerCase()}|${pin}`);
    const buf = window.crypto && crypto.subtle ? new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)) : sha256(bytes);
    return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  // ---------- Face ID / fingerprint: remember the PIN on a staff member's own phone ----------
  // A passkey on the phone unlocks the saved PIN. Where the phone supports the passkey "PRF" extension
  // (iOS 18+, recent Android/Chrome) the saved PIN is encrypted with a key only Face ID/fingerprint can
  // produce; elsewhere the passkey just guards it inside this page. The PIN stays the real key for Firebase.
  const BIO_KEY = "nose-clock-bio";
  const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64u = (s) => { let x = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (x.length % 4) x += "="; return Uint8Array.from(atob(x), (c) => c.charCodeAt(0)); };
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const bioSaved = (name) => { try { const b = JSON.parse(lsGet(BIO_KEY)); return b && sameName(b.name, name) ? b : null; } catch (e) { return null; } };
  async function bioAvailable() {
    try {
      return !!(window.isSecureContext && window.PublicKeyCredential && crypto.subtle
        && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
    } catch (e) { return false; }
  }
  const prfKey = (bytes) => crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  async function bioGet(credId, salt) {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: rand(32), allowCredentials: [{ type: "public-key", id: unb64u(credId) }], userVerification: "required", timeout: 60000,
      extensions: salt ? { prf: { eval: { first: unb64u(salt) } } } : undefined,
    } });
    const flags = new Uint8Array(a.response.authenticatorData)[32];
    if (!(flags & 4)) throw new Error("not-verified"); // Face ID / fingerprint / phone passcode wasn't used
    const r = a.getClientExtensionResults();
    return r && r.prf && r.prf.results ? r.prf.results.first : null;
  }
  // Saves the PIN (as its hash) behind a new passkey. Asks for Face ID once, sometimes twice.
  async function bioEnrol(name, hash) {
    const salt = rand(32);
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: "The Nose shop clock" },
      user: { id: rand(16), name, displayName: `${name} – The Nose clock` },
      challenge: rand(32),
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
      timeout: 60000,
      extensions: { prf: { eval: { first: salt } } },
    } });
    const credId = b64u(cred.rawId);
    const ext = cred.getClientExtensionResults() || {};
    let secret = ext.prf && ext.prf.results ? ext.prf.results.first : null;
    if (!secret && ext.prf && ext.prf.enabled) secret = await bioGet(credId, b64u(salt));
    if (secret) {
      const iv = rand(12);
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await prfKey(secret), new TextEncoder().encode(hash));
      lsSet(BIO_KEY, JSON.stringify({ name, credId, mode: "prf", salt: b64u(salt), iv: b64u(iv), ct: b64u(ct) }));
    } else {
      lsSet(BIO_KEY, JSON.stringify({ name, credId, mode: "uv", hash }));
    }
  }
  // Face ID / fingerprint → the saved PIN hash
  async function bioUnlock(b) {
    const secret = await bioGet(b.credId, b.mode === "prf" ? b.salt : null);
    if (b.mode !== "prf") return b.hash;
    if (!secret) throw new Error("no-prf");
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(b.iv) }, await prfKey(secret), unb64u(b.ct));
    return new TextDecoder().decode(pt);
  }

  // SHA-256 for pages opened without https (a phone testing against the Mac preview on the Wi-Fi)
  function sha256(msg) {
    const K = [];
    const H = [];
    const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
    for (let n = 2, c = 0; c < 64; n++) {
      if ([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43].some((q) => q < n && n % q === 0)) continue;
      if (c < 8) H.push(frac(Math.sqrt(n)));
      K.push(frac(Math.cbrt(n)));
      c++;
    }
    const len = msg.length;
    const total = Math.ceil((len + 9) / 64) * 64;
    const m = new Uint8Array(total);
    m.set(msg);
    m[len] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(total - 4, len * 8);
    const w = new Uint32Array(64);
    const rot = (x, r) => (x >>> r) | (x << (32 - r));
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, hh] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      [a, b, c, d, e, f, g, hh].forEach((x, i) => { H[i] = (H[i] + x) >>> 0; });
    }
    const out = new Uint8Array(32);
    H.forEach((x, i) => new DataView(out.buffer).setUint32(i * 4, x));
    return out;
  }
  // Turns clock-ins from staff phones ({ n, k: "in"|"out", t: ms }) into the roster's clock times ({ n, d, i, o })
  function punchesToClock(list) {
    const sa = (ms) => { const d = new Date(ms + 2 * 3600 * 1000); return { d: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16) }; }; // South Africa: UTC+2, no summer time
    const open = {};
    const out = [];
    (Array.isArray(list) ? list : []).filter((p) => p && typeof p.n === "string" && Number.isFinite(p.t) && (p.k === "in" || p.k === "out"))
      .sort((a, b) => a.t - b.t).forEach((p) => {
        const key = p.n.toLowerCase();
        const at = sa(p.t);
        if (p.k === "in") { const c = { n: p.n, d: at.d, i: at.hm, o: "", t: p.t }; out.push(c); open[key] = c; return; }
        const c = open[key];
        if (c && p.t - c.t < 16 * 3600 * 1000) { c.o = at.hm; delete open[key]; }
        // A clock-out with no clock-in is left out: the day shows as "didn't clock in" for the manager to check
      });
    return out.map(({ n, d, i, o }) => ({ n, d, i, o }));
  }
  // Who's in now, from the last 16 hours of clock-ins
  function whoIsIn(list) {
    const last = {};
    (list || []).filter((p) => Number.isFinite(p.t) && Date.now() - p.t < 16 * 3600 * 1000).sort((a, b) => a.t - b.t).forEach((p) => { last[p.n.toLowerCase()] = p; });
    return new Set(Object.entries(last).filter(([, p]) => p.k === "in").map(([k]) => k));
  }

  // ---------- The shop iPad ----------
  function shopQr(app) {
    const cloud = window.NoseCloud && window.NoseCloud.configured ? window.NoseCloud : null;
    let status = cloud ? "start" : "nocloud"; // start | loading | signedout | ready | error
    let names = [];
    let pins = new Set();
    let punches = [];
    let code = "";
    let prev = "";
    let codeAt = 0;
    let codeError = "";
    let message = "";
    let stop = null;
    let timer = null;
    let emailSent = "";

    async function newCode() {
      if (status !== "ready" || !names.length) return;
      const next = randomCode(16);
      try {
        await cloud.setShopCode(next, code || next, names.map((n) => n.toLowerCase()));
        prev = code;
        code = next;
        codeAt = Date.now();
        codeError = "";
      } catch (e) {
        codeError = e && e.code === "permission-denied" ? "This login can't run the shop clock. Sign in with a family account." : "No internet – staff can't clock in until the iPad is back online.";
      }
      render();
    }
    function begin() {
      status = "loading";
      render();
      cloud.start().then(() => {
        cloud.onUser((u) => {
          if (stop) { stop(); stop = null; }
          clearInterval(timer);
          if (!u) { status = "signedout"; render(); return; }
          status = "loading";
          render();
          const got = {};
          stop = cloud.watchShop((part, val) => {
            got[part] = true;
            if (part === "roster") names = val && Array.isArray(val.people) ? [...new Set(val.people.filter((p) => p && p.noClock !== true).map((p) => cleanName(p.name)).filter(Boolean))].sort((a, b) => a.localeCompare(b)) : [];
            if (part === "pins") pins = new Set(val);
            if (part === "punches") punches = val;
            if (got.roster && got.pins && got.punches && status !== "ready") {
              status = "ready";
              newCode();
              timer = setInterval(newCode, QR_EVERY * 1000);
            } else if (status === "ready") render();
          }, (e) => { status = "error"; message = e && e.code === "permission-denied" ? "This account isn't one of the family logins. Sign out and use the shop's Gmail." : "Couldn't connect. Check the Wi-Fi and try again."; render(); });
        });
      }).catch(() => { status = "error"; message = "Couldn't load the login. Check the Wi-Fi and try again."; render(); });
    }

    // Testing from the Mac preview: clock.html?lan=192.168.0.10:4321#qr makes the QR open the Mac's address on the Wi-Fi
    const lan = (new URLSearchParams(location.search).get("lan") || "").match(/^(\d{1,3}\.){3}\d{1,3}:\d{2,5}$/);
    function qrLink() {
      const inNow = whoIsIn(punches);
      const list = names.map((n) => [n, !pins.has(n.toLowerCase()) ? 0 : inNow.has(n.toLowerCase()) ? 2 : 1]);
      return `${lan ? `http://${lan[0]}/clock.html` : pageUrl("clock.html")}#k=${code}&s=${toB64(list)}`;
    }

    function loginCard() {
      const email = h("input", { type: "email", placeholder: "Email address", "aria-label": "Email address", autocomplete: "email", "data-key": "qr-email" });
      return h("div", { class: "card" },
        h("h2", {}, "Sign in the shop iPad"),
        h("p", { class: "muted" }, "Use the shop's Gmail (or any family login). The iPad stays signed in."),
        h("button", { class: "btn btn--big", type: "button", "data-key": "qr-google", onclick: () => cloud.signInGoogle().catch(() => { message = "Google sign-in didn't finish. Try again, or use the email link."; render(); }) }, "Sign in with Google"),
        h("form", { class: "row", style: "margin-top:14px", onsubmit: async (e) => {
          e.preventDefault();
          if (!email.value.includes("@")) return;
          try { await cloud.sendLink(email.value.trim()); emailSent = email.value.trim(); } catch (err) { message = "Couldn't send the email. Check the address."; }
          render();
        } }, email, h("button", { class: "btn btn--ghost", type: "submit" }, "Email me a link")),
        emailSent ? h("p", { class: "small" }, `Sent to ${emailSent}. Open the link on this iPad.`) : null);
    }

    function screen() {
      if (status === "nocloud") return [h("div", { class: "card" }, h("h2", {}, "The QR clock needs the family logins"), h("p", { class: "muted" }, "Fill in js/firebase-config.js first (see the README)."))];
      if (status === "start") {
        return [h("div", { class: "card card--center" },
          h("h1", {}, "Shop clock – QR screen"),
          h("p", { class: "muted" }, "Keep this on the shop iPad. Staff scan the code with their own phone camera to clock in and out."),
          h("button", { class: "btn btn--big", type: "button", "data-key": "qr-start", onclick: begin }, "Start the QR screen"))];
      }
      if (status === "loading") return [h("p", { class: "center muted" }, "Connecting…")];
      if (status === "signedout") return [loginCard()];
      if (status === "error") return [h("div", { class: "card" }, h("p", {}, message || "Something went wrong."), h("div", { class: "row" }, h("button", { class: "btn", type: "button", onclick: begin }, "Try again"), h("button", { class: "btn btn--ghost", type: "button", onclick: () => cloud.signOut() }, "Sign out")))];
      if (!names.length) return [h("div", { class: "card" }, h("p", {}, "There's nobody on the team yet. Add the staff on the roster first."))];
      const inNow = whoIsIn(punches);
      const fresh = code && Date.now() - codeAt < 4 * 60 * 1000;
      const qrBox = h("div", { class: "qr-big" }, fresh ? "Making the code…" : "Waiting for a code…");
      if (fresh) loadLib(QRGEN).then(() => qrBox.replaceChildren(qrSvg(qrLink(), "QR code to clock in or out"))).catch(() => { qrBox.textContent = "Couldn't load the QR maker – check the Wi-Fi."; });
      return [
        h("div", { class: "qr-screen" },
          h("div", { class: "qr-screen__code" },
            qrBox,
            h("div", { class: "qr-tick", "aria-hidden": "true" }, h("span", { style: `animation-duration:${QR_EVERY}s;animation-delay:-${Math.round((Date.now() - codeAt) / 1000)}s` })),
            codeError ? h("p", { class: "error", role: "alert" }, codeError) : h("p", { class: "small muted center" }, "The code changes every minute – a photo of it won't work.")),
          h("div", { class: "qr-screen__side" },
            h("div", { class: "clock-now" }, h("strong", { id: "clock-time" }, nowHM()), h("span", { id: "clock-date" }, longDate(today()))),
            h("h1", {}, "Scan to clock in or out"),
            h("ol", { class: "qr-steps" },
              h("li", {}, "Point your phone's camera here and tap the link"),
              h("li", {}, "Tap your name"),
              h("li", {}, "Type your PIN (the first time, choose one)")),
            h("h3", {}, inNow.size ? `In now (${inNow.size})` : "Nobody clocked in"),
            h("div", { class: "qr-in" }, names.filter((n) => inNow.has(n.toLowerCase())).map((n) => {
              const p = punches.filter((x) => sameName(x.n, n)).sort((a, b) => a.t - b.t).slice(-1)[0];
              const at = p ? punchesToClock([p])[0] : null;
              return h("span", {}, h("strong", {}, n), at ? ` since ${at.i}` : "");
            })))),
        h("p", { class: "center small muted" }, h("button", { class: "linkish", type: "button", "data-key": "qr-signout", onclick: () => { if (confirm("Sign the iPad out? Staff can't clock in until someone signs in again.")) cloud.signOut(); } }, "Sign out")),
      ];
    }

    function render() {
      paint(app, () => {
        const out = [message && status !== "error" ? h("div", { class: "toast", role: "status" }, message) : null, screen()];
        if (status !== "error") message = "";
        return out;
      });
    }
    setInterval(() => {
      const t = document.getElementById("clock-time");
      if (t) t.textContent = nowHM();
    }, 10000);
    const wake = () => { if (navigator.wakeLock && document.visibilityState === "visible") navigator.wakeLock.request("screen").catch(() => {}); };
    document.addEventListener("visibilitychange", () => { wake(); if (document.visibilityState === "visible" && status === "ready") newCode(); });
    wake();
    lsSet("nose-clock-mode", "qr");
    if (cloud) begin(); else render();
  }

  // ---------- A staff member's phone, after scanning the iPad ----------
  function staffClock(app) {
    const p = new URLSearchParams(location.hash.slice(1));
    const code = p.get("k") || "";
    let list = [];
    try { const s = fromB64(p.get("s")); if (Array.isArray(s)) list = s.filter((x) => Array.isArray(x) && cleanName(x[0])).map((x) => [cleanName(x[0]), Number(x[1]) || 0]); } catch (e) { list = []; }
    history.replaceState(null, "", location.pathname + location.search);
    const scannedAt = Date.now();
    const cloud = window.NoseCloud && window.NoseCloud.configured ? window.NoseCloud : null;
    let dev = lsGet(DEV_KEY);
    if (!dev) { dev = randomCode(12); lsSet(DEV_KEY, dev); }
    const known = list.find(([n]) => sameName(n, lsGet(ME_KEY) || ""));
    let screen = !code || !list.length ? { name: "bad" } : known ? { name: "pin", who: known[0], st: known[1] } : { name: "who" };
    let entry = "";
    let firstPin = "";
    let busy = false;
    let fails = 0;
    let pinJustSet = false;
    let lastHash = ""; // after a typed PIN works: offered to Face ID
    let canBio = false;
    bioAvailable().then((ok) => { canBio = ok; if (ok) render(); });

    const expired = () => Date.now() - scannedAt > 4.5 * 60 * 1000;
    const errText = (e) => (e && e.message === "timeout" ? "No connection. Join the restaurant Wi-Fi and scan the iPad again."
      : e && ["auth/operation-not-allowed", "auth/admin-restricted-operation"].includes(e.code) ? "The QR clock isn't switched on yet (Firebase → Authentication → Anonymous sign-in). Tell the manager."
        : e && e.code === "permission-denied" ? null
          : "Something went wrong. Scan the iPad again.");
    const withTimeout = (pr) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 20000))]);

    async function send(savedHash) {
      const who = screen.who;
      const isNew = screen.st === 0;
      const kind = screen.out ? "out" : "in";
      busy = true;
      render();
      try {
        if (!cloud) throw new Error("nocloud");
        if (expired()) { screen = { name: "fail", text: "That code has run out. Scan the iPad again." }; return; }
        const hash = savedHash || await pinSha(who, entry);
        await withTimeout(cloud.start({ persist: false }));
        await withTimeout(cloud.staffSignIn());
        if (isNew) {
          try { await withTimeout(cloud.setPin(who, hash, code)); } catch (e) {
            if (e && e.code === "permission-denied") {
              screen = { name: "fail", code: e.code, text: expired() ? "That code has run out. Scan the iPad again."
                : `Couldn't save a new PIN for ${who}. Either the shop clock's Firebase rules aren't published yet, or ${who} already has a PIN (the manager can reset it on the roster: Team → Shop clock → Reset PIN).` };
              return;
            }
            throw e;
          }
          screen.st = 1; // the PIN is saved now: a retry mustn't try to create it again
          pinJustSet = true;
        }
        try { await withTimeout(cloud.punch({ n: who, k: kind, c: code, p: hash, dev })); } catch (e) {
          if (pinJustSet && e && e.code === "permission-denied") {
            screen = { name: "fail", code: e.code, text: `Your PIN is saved, but the clock-in was refused. The shop clock's Firebase rules probably aren't published yet – tell the manager. Next time, type the PIN you just chose.` };
            return;
          }
          throw e;
        }
        lsSet(ME_KEY, who);
        lastHash = savedHash ? "" : hash;
        screen = { name: "done", who, out: kind === "out", at: nowHM() };
      } catch (e) {
        const t = errText(e);
        if (t) screen = { name: "fail", text: t, code: e && (e.code || e.message) };
        else if (expired()) screen = { name: "fail", text: "That code has run out. Scan the iPad again." };
        else if (savedHash) { localStorage.removeItem(BIO_KEY); screen.error = "Your saved PIN doesn't work any more (it may have been reset). Type your PIN."; }
        else { fails += 1; screen.error = fails < 2 ? "Wrong PIN – try again." : "Still not working. Check your PIN, or scan the iPad again – the code may be old."; }
      } finally {
        busy = false;
        entry = "";
        firstPin = "";
        render();
      }
    }

    function press(k) {
      if (screen.name !== "pin" || busy) return;
      if (k === "back") entry = entry.slice(0, -1);
      else if (entry.length < 4) entry += k;
      screen.error = "";
      if (entry.length === 4) {
        if (screen.st === 0 && !firstPin) { firstPin = entry; entry = ""; render(); return; }
        if (screen.st === 0 && firstPin !== entry) { firstPin = ""; entry = ""; screen.error = "Those didn't match. Choose your PIN again."; render(); return; }
        send();
        return;
      }
      render();
    }

    function body() {
      if (screen.name === "bad") return [h("div", { class: "card card--center" }, h("h1", {}, "Scan the shop iPad"), h("p", { class: "muted" }, "Point your phone's camera at the QR code on the iPad at the shop."))];
      if (screen.name === "fail") return [h("div", { class: "card card--center", role: "alert" }, h("p", { class: "clock-done__icon", "aria-hidden": "true" }, "😕"), h("h2", {}, "Not clocked"), h("p", {}, screen.text), h("p", { class: "small muted" }, "Point your camera at the iPad again to retry."), screen.code ? h("p", { class: "small muted" }, `(${screen.code})`) : null)];
      if (screen.name === "done") {
        return [h("div", { class: `card card--center clock-done${screen.out ? " is-out" : ""}`, role: "status" },
          h("p", { class: "clock-done__icon", "aria-hidden": "true" }, screen.out ? "👋" : "🍕"),
          h("h2", {}, screen.out ? `Bye ${screen.who}!` : `Hi ${screen.who}!`),
          h("p", { class: "big" }, screen.out ? `Clocked out at ${screen.at}` : `Clocked in at ${screen.at}`),
          h("p", { class: "muted" }, screen.out ? "Thanks for your hard work!" : "Have a great shift."),
          h("p", { class: "small muted" }, "Saved ✓ – you can close this page."),
          canBio && lastHash && !bioSaved(screen.who) ? h("div", { class: "bio-offer" },
            h("p", {}, "Skip the PIN next time?"),
            h("button", { class: "btn", type: "button", "data-key": "bio-enrol", onclick: async () => {
              try { await bioEnrol(screen.who, lastHash); lastHash = ""; screen.bioNote = "Done ✓ Next time, use Face ID or your fingerprint."; } catch (e) { screen.bioNote = "That didn't work – you can keep using your PIN."; }
              render();
            } }, "Use Face ID / fingerprint")) : null,
          screen.bioNote ? h("p", { class: "small", role: "status" }, screen.bioNote) : null)];
      }
      if (screen.name === "who") {
        return [h("h1", { class: "center" }, "Who are you?"),
          h("div", { class: "clock-names" }, list.map(([n, st]) => h("button", { type: "button", class: `clock-name${st === 2 ? " is-in" : ""}`, "data-key": `who-${n}`, onclick: () => { screen = { name: "pin", who: n, st, out: st === 2 }; entry = ""; firstPin = ""; render(); } },
            h("strong", {}, n), h("span", {}, st === 2 ? "Clock out" : "Clock in"))))];
      }
      // PIN
      const isNew = screen.st === 0;
      if (screen.out === undefined) screen.out = screen.st === 2;
      const title = isNew ? (firstPin ? "Type your new PIN again" : `Hi ${screen.who}! Choose a 4-digit PIN`) : canBio && bioSaved(screen.who) ? `Hi ${screen.who}!` : `Hi ${screen.who}, your PIN`;
      return [h("div", { class: "card card--center clock-pin" },
        h("h2", {}, title),
        busy ? h("p", { class: "muted" }, "Saving…") : h("p", { class: "muted" }, screen.out ? "You'll clock OUT. " : "You'll clock IN. ",
          h("button", { class: "linkish", type: "button", "data-key": "flip", onclick: () => { screen.out = !screen.out; render(); } }, screen.out ? "Clock in instead" : "Clock out instead")),
        isNew && !firstPin ? h("p", { class: "small muted" }, "Keep it secret – it's how we know it's really you.") : null,
        !isNew && canBio && bioSaved(screen.who) && !busy ? h("div", { class: "bio-use" },
          h("button", { class: "btn btn--big", type: "button", "data-key": "bio-use", onclick: async () => {
            try { const hash = await bioUnlock(bioSaved(screen.who)); send(hash); } catch (e) {
              screen.error = e && e.name === "NotAllowedError" ? "Face ID was cancelled – try again or type your PIN." : "Face ID didn't work this time – type your PIN.";
              render();
            }
          } }, "🙂 Use Face ID / fingerprint"),
          h("p", { class: "small muted" }, "or type your PIN:")) : null,
        h("div", { class: "pin-dots", "aria-live": "polite", "aria-label": `${entry.length} of 4 digits` }, [0, 1, 2, 3].map((i) => h("span", { class: i < entry.length ? "on" : "" }))),
        screen.error ? h("p", { class: "error", role: "alert" }, screen.error) : null,
        h("div", { class: "keypad" },
          ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => h("button", { type: "button", "data-key": `k${k}`, disabled: busy, onclick: () => press(k) }, k)),
          h("button", { type: "button", class: "keypad__cancel", "data-key": "kother", onclick: () => { screen = { name: "who" }; entry = ""; firstPin = ""; render(); } }, "Not me"),
          h("button", { type: "button", "data-key": "k0", disabled: busy, onclick: () => press("0") }, "0"),
          h("button", { type: "button", "data-key": "kback", "aria-label": "Delete", onclick: () => press("back") }, "⌫")),
        bioSaved(screen.who) ? h("p", { class: "small", style: "margin-top:12px" }, h("button", { class: "linkish", type: "button", "data-key": "bio-forget", onclick: () => {
          if (!confirm("Stop using Face ID / fingerprint for the clock on this phone?")) return;
          localStorage.removeItem(BIO_KEY);
          render();
        } }, "Stop using Face ID on this phone")) : null)];
    }

    function render() { paint(app, body); }
    document.addEventListener("keydown", (e) => {
      if (screen.name !== "pin") return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (e.key === "Backspace") { e.preventDefault(); press("back"); }
    });
    render();
  }

  // ---------- start ----------
  const app = document.getElementById("app");
  if (!app) return;
  const start = () => {
    if (document.body.dataset.page === "manager") manager(app);
    else if (document.body.dataset.page === "clock") {
      const hash = new URLSearchParams(location.hash.slice(1));
      if (hash.has("k")) staffClock(app); // a staff phone that scanned the iPad
      else if (hash.has("qr") || (lsGet("nose-clock-mode") === "qr" && !hash.has("setup") && !hash.has("old"))) shopQr(app); // the shop iPad
      else clockStation(app); // the counter phone (name + PIN, saved on that phone)
    }
    else staff(app);
  };
  const cantOpen = () => {
    app.replaceChildren(h("div", { class: "card card--center" },
      h("p", {}, "This link couldn't open on this phone. Update the phone (or its browser) and tap the link again – or ask for the PDF instead.")));
  };
  // A short (squeezed) link opened while the page is already open: unpack it before the page reads it
  window.addEventListener("hashchange", (e) => {
    if (!isPacked()) return;
    e.stopImmediatePropagation();
    unpackHash().then(() => window.dispatchEvent(new HashChangeEvent("hashchange")), cantOpen);
  });
  if (isPacked()) unpackHash().then(start, cantOpen);
  else start();
})();
