// The Nose Pizza – the shift lead's page (lead.html)
// Start of shift: the 5-minute huddle. End of shift: cash-up, mistakes and closing jobs,
// sent to the family as ONE WhatsApp message. Nothing is saved online: a half-filled
// report stays on this phone only until it's sent or cleared.
(function () {
  "use strict";
  const app = document.getElementById("app");
  if (!app) return;
  const KEY = "nose-lead-report";
  const NAME_KEY = "nose-lead-name";
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }, del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } } };

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === false || v == null) return;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    });
    kids.flat(Infinity).forEach((c) => { if (c != null && c !== false) el.append(c.nodeType ? c : String(c)); });
    return el;
  }

  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const today = () => { const d = new Date(); return `${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`; };
  const todayKey = () => new Date().toISOString().slice(0, 10);

  const HUDDLE = [
    ["Stations", "Say who is on which station tonight (the line-up is on the roster message)."],
    ["Clocked in?", "Check everyone has clocked in on the iPad."],
    ["Sold out or low", "Anything we can't make tonight, or must go easy on? Tell the front of house."],
    ["How busy", "How many pizzas we expect (Tue ~60, Wed ~75, Thu ~80, Fri ~245, Sat ~130) and when the rush comes."],
    ["Last shift", "One thing that went wrong last time, and how we do it better tonight."],
    ["Closing jobs", "Remind everyone of their shared closing job (on tonight's checklist)."],
  ];
  const MISTAKES = [
    ["order", "Order taken wrong"],
    ["toppings", "Wrong toppings"],
    ["burnt", "Burnt or undercooked"],
    ["dropped", "Dropped or broken"],
    ["late", "Too slow – went cold"],
    ["other", "Other"],
  ];
  const CLOSING = [
    "Every station clean (topping, cutting, ovens, front)",
    "Everything washed or put back for tomorrow is clean AND dry, and in its spot",
    "Shared jobs done: cannoli station, cannoli toppings airtight, trash, sweep, mop, surfaces (paper roll), spice shakers",
    "Pizza toppings: lid on or cling wrap, in the fridge",
    "Back-kitchen microwave wiped inside AND outside",
    "Cold room: floor swept and mopped, empty containers out and in the sink",
    "Oven tools clean and dry on the magnet holders, wood refilled",
    "Ricotta and tzatziki in the cold room",
    "Cash bag in the safe",
    "Lights off, doors locked, alarm on",
  ];

  const blank = () => ({ day: todayKey(), cash: "", float: "", tillCash: "", card: "", tillCard: "", pizzas: "", mistakes: {}, why: "", done: [], low: "", notes: "" });
  let r;
  try { r = Object.assign(blank(), JSON.parse(ls.get(KEY)) || {}); } catch (e) { r = blank(); }
  if (r.day !== todayKey()) r = blank(); // yesterday's half-filled report doesn't carry over
  let lead = ls.get(NAME_KEY) || "";
  let tab = new Date().getHours() < 18 ? "start" : "end";
  let huddleDone = [];
  let note = "";
  const keep = () => ls.set(KEY, JSON.stringify(r));

  const num = (v) => { const x = Number(String(v).replace(/[^\d.,-]/g, "").replace(",", ".")); return Number.isFinite(x) ? x : null; };
  const rands = (n) => `R${(Math.round(n * 100) / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const has = (v) => String(v).trim() !== "";

  function cashTaken() { const c = num(r.cash), f = num(r.float); return has(r.cash) && c != null ? c - (has(r.float) && f != null ? f : 0) : null; }
  const diff = (got, till) => (got == null || !has(till) || num(till) == null ? null : Math.round((got - num(till)) * 100) / 100);
  const diffText = (d) => (d == null ? "" : d === 0 ? "matches ✓" : d > 0 ? `${rands(d)} OVER` : `${rands(-d)} SHORT`);
  const mistakeCount = () => Object.values(r.mistakes).reduce((t, n) => t + n, 0);

  function message() {
    const out = [`🍕 End of shift – ${today()}`, `Shift lead: ${lead || "?"}`, ""];
    const taken = cashTaken();
    out.push("*💵 Cash-up*");
    if (taken != null) {
      out.push(`Cash taken: ${rands(taken)}${has(r.float) ? ` (counted ${rands(num(r.cash))}, float ${rands(num(r.float))} left)` : ""}`);
      if (diff(taken, r.tillCash) != null) out.push(`Till says ${rands(num(r.tillCash))}: ${diffText(diff(taken, r.tillCash))}`);
    } else out.push("Cash: not counted ⚠️");
    if (has(r.card) && num(r.card) != null) {
      out.push(`Card machine: ${rands(num(r.card))}`);
      if (diff(num(r.card), r.tillCard) != null) out.push(`Till says ${rands(num(r.tillCard))}: ${diffText(diff(num(r.card), r.tillCard))}`);
    } else out.push("Card machine total: missing ⚠️");
    if (has(r.pizzas)) out.push(`Pizzas tonight: ${r.pizzas}`);
    out.push("", `*❌ Mistakes: ${mistakeCount()}*`);
    MISTAKES.forEach(([k, l]) => { if (r.mistakes[k]) out.push(`${l}: ${r.mistakes[k]}`); });
    if (has(r.why)) out.push(`What happened: ${r.why.trim()}`);
    out.push("", "*🧹 Closing jobs*");
    const missed = CLOSING.filter((c) => !r.done.includes(c));
    out.push(missed.length ? missed.map((c) => `☐ NOT DONE: ${c}`).join("\n") : "All done ✓");
    if (has(r.low)) out.push("", `*📦 Running low:* ${r.low.trim()}`);
    if (has(r.notes)) out.push("", `*📝 Notes / broken:* ${r.notes.trim()}`);
    out.push("", "📸 Photo of the cash-up slip and card total coming next.");
    return out.join("\n");
  }

  const field = (label, key, extra) => h("div", { class: "field" },
    h("label", { class: "small", for: `f-${key}` }, label),
    h("input", Object.assign({ id: `f-${key}`, type: "text", inputmode: "decimal", value: r[key], oninput: (e) => { r[key] = e.target.value; keep(); paintSums(); } }, extra || {})));
  const sums = h("p", { class: "small", "aria-live": "polite" });
  function paintSums() {
    const taken = cashTaken();
    const bits = [];
    if (taken != null) bits.push(`Cash taken: ${rands(taken)}${diff(taken, r.tillCash) != null ? ` – ${diffText(diff(taken, r.tillCash))}` : ""}`);
    if (has(r.card) && num(r.card) != null && diff(num(r.card), r.tillCard) != null) bits.push(`Card: ${diffText(diff(num(r.card), r.tillCard))}`);
    sums.textContent = bits.join(" · ");
  }

  function startView() {
    return [
      h("div", { class: "card" },
        h("h2", {}, "📣 5-minute huddle"),
        h("p", { class: "muted" }, "Before the doors open, get everyone together. Tick as you go."),
        HUDDLE.map(([t, d], i) => h("label", { class: "check-row" },
          h("input", { type: "checkbox", checked: huddleDone.includes(i), onchange: (e) => { huddleDone = e.target.checked ? [...huddleDone, i] : huddleDone.filter((x) => x !== i); } }),
          h("span", {}, h("strong", {}, t), " – ", d)))),
      h("div", { class: "card" },
        h("h2", {}, "During the shift"),
        h("ul", {},
          h("li", {}, "Every remade or thrown-away pizza: tap ＋ under Mistakes on the End of shift tab straight away, so it isn't forgotten."),
          h("li", {}, "Write down anything that runs low."),
          h("li", {}, "Staff never call or message suppliers – it all goes to the family."))),
      h("p", { class: "center" }, h("button", { class: "btn btn--big", type: "button", onclick: () => { tab = "end"; render(); } }, "End of shift ›")),
    ];
  }

  function endView() {
    paintSums();
    return [
      h("div", { class: "card" },
        h("label", { class: "small", for: "f-lead" }, "Shift lead tonight"),
        h("input", { id: "f-lead", type: "text", autocomplete: "given-name", value: lead, placeholder: "Your name", oninput: (e) => { lead = e.target.value; ls.set(NAME_KEY, lead.trim()); } })),
      h("div", { class: "card" },
        h("h2", {}, "❌ Mistakes"),
        h("p", { class: "small muted" }, "Every pizza that was remade or thrown away. Tap ＋ when it happens. It's not about blame – it shows us what to train."),
        MISTAKES.map(([k, l]) => h("div", { class: "row lead-count" },
          h("span", {}, l),
          h("span", { class: "stepper" },
            h("button", { type: "button", "aria-label": `One less: ${l}`, onclick: () => { r.mistakes[k] = Math.max(0, (r.mistakes[k] || 0) - 1); keep(); render(); } }, "−"),
            h("span", {}, String(r.mistakes[k] || 0)),
            h("button", { type: "button", "aria-label": `One more: ${l}`, onclick: () => { r.mistakes[k] = (r.mistakes[k] || 0) + 1; keep(); render(); } }, "＋")))),
        h("label", { class: "small", for: "f-why" }, "What happened? (short)"),
        h("textarea", { id: "f-why", rows: "2", value: r.why, placeholder: "e.g. 2 margheritas burnt in the rush at 18:30", oninput: (e) => { r.why = e.target.value; keep(); } })),
      h("div", { class: "card" },
        h("h2", {}, "💵 Cash-up"),
        h("ol", { class: "small" },
          h("li", {}, "Count all the notes and coins in the till."),
          h("li", {}, "Take out the float (the change we start with) and leave it for tomorrow."),
          h("li", {}, "What's left is tonight's cash. Write it on the slip and put it in the cash bag."),
          h("li", {}, "Print the card machine's end-of-day total."),
          h("li", {}, "Check both against the till's report, then put the bag in the safe.")),
        field("Cash counted in the till (R)", "cash"),
        field("Float left for tomorrow (R)", "float"),
        field("Till report says cash (R)", "tillCash"),
        field("Card machine end-of-day total (R)", "card"),
        field("Till report says card (R)", "tillCard"),
        field("Pizzas made tonight (from the till, if it shows)", "pizzas", { inputmode: "numeric" }),
        sums),
      h("div", { class: "card" },
        h("h2", {}, "🧹 Closing jobs"),
        h("p", { class: "small muted" }, "Walk round and check before anyone leaves."),
        CLOSING.map((c) => h("label", { class: "check-row" },
          h("input", { type: "checkbox", checked: r.done.includes(c), onchange: (e) => { r.done = e.target.checked ? [...r.done, c] : r.done.filter((x) => x !== c); keep(); } }),
          h("span", {}, c)))),
      h("div", { class: "card" },
        h("label", { class: "small", for: "f-low" }, "📦 Running low (for the order)"),
        h("textarea", { id: "f-low", rows: "2", value: r.low, placeholder: "e.g. feta, pizza boxes, olive oil", oninput: (e) => { r.low = e.target.value; keep(); } }),
        h("label", { class: "small", for: "f-notes" }, "📝 Anything broken, or anything else?"),
        h("textarea", { id: "f-notes", rows: "2", value: r.notes, oninput: (e) => { r.notes = e.target.value; keep(); } })),
      h("div", { class: "card card--note" },
        h("p", {}, "Send it to the family group, then send the photo of the cash-up slip and card total."),
        h("div", { class: "row" },
          h("a", { class: "btn btn--big", href: "#", onclick: (e) => { e.preventDefault(); if (!lead.trim()) { note = "Type your name first."; render(); app.querySelector("#f-lead").focus(); return; } window.open(`https://wa.me/?text=${encodeURIComponent(message())}`, "_blank", "noopener"); } }, "📲 Send on WhatsApp"),
          h("button", { class: "btn btn--small btn--ghost", type: "button", onclick: () => { if (!confirm("Clear tonight's report?")) return; r = blank(); keep(); render(); } }, "Clear"))),
    ];
  }

  function render() {
    const focusId = document.activeElement && document.activeElement.id;
    app.replaceChildren(...[
      h("h1", {}, "Shift lead"),
      note ? h("div", { class: "toast", role: "status" }, note) : null,
      h("div", { class: "tabs", role: "tablist", "aria-label": "Start or end of shift" },
        [["start", "📣 Start of shift"], ["end", "🌙 End of shift"]].map(([id, l]) => h("button", { type: "button", role: "tab", "aria-selected": String(tab === id), onclick: () => { tab = id; note = ""; render(); } }, l))),
      ...(tab === "start" ? startView() : endView())].filter(Boolean));
    note = "";
    if (focusId) { const el = document.getElementById(focusId); if (el) el.focus(); }
  }
  render();
})();
