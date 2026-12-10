// ------------------------------------------------------------
// The Nose Pizza – family logins + shared records (Firebase)
//
// Off until js/firebase-config.js is filled in. Then roster.html and
// money.html need a login, and everything lives in one Firestore database
// that only the family's email addresses can open (see the security rules in
// .claude/firebase/firestore.rules).
//
//   app/roster        the team, shifts, rosters, clock times, settings
//   money/{id}        every bit of money in and out
//   todos/{id}        to-do items (personal and shared)
//   meetings/{id}     things to talk about + meeting notes
//   receipts/{id}     receipt photos (same id as the money entry)
//   users/{uid}       who's who: { name, email }
// ------------------------------------------------------------
window.NoseCloud = (() => {
  "use strict";
  const cfg = window.NOSE_FIREBASE;
  const configured = !!(cfg && cfg.apiKey && cfg.projectId && cfg.appId);
  const V = "12.6.0";
  const LIBS = ["app", "auth", "firestore"].map((n) => `https://www.gstatic.com/firebasejs/${V}/firebase-${n}-compat.js`);
  const EMAIL_KEY = "nose-login-email";
  let auth = null;
  let db = null;
  let started = null;

  const load = (src) => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("offline"));
    document.head.append(s);
  });

  function start() {
    if (!configured) return Promise.reject(new Error("not-configured"));
    if (!started) {
      started = (async () => {
        for (const src of LIBS) await load(src); // in order: app first
        const fb = window.firebase;
        fb.initializeApp(cfg);
        auth = fb.auth();
        db = fb.firestore();
        db.settings({ ignoreUndefinedProperties: true, merge: true });
        // Keep a copy on the phone so it opens (and saves) without signal
        try { await db.enablePersistence({ synchronizeTabs: true }); } catch (e) { /* another tab has it, or private mode */ }
        // Coming back from an emailed sign-in link
        if (auth.isSignInWithEmailLink(location.href)) {
          let email = localStorage.getItem(EMAIL_KEY);
          if (!email) email = window.prompt("Which email address did you use?");
          if (email) {
            try { await auth.signInWithEmailLink(email.trim(), location.href); } catch (e) { /* old link – the login screen shows again */ }
          }
          history.replaceState(null, "", location.pathname + location.hash);
        }
      })();
      started.catch(() => { started = null; }); // let "Try again" retry
    }
    return started;
  }

  const onUser = (cb) => auth.onAuthStateChanged(cb);
  const signInGoogle = () => auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider());
  async function sendLink(email) {
    await auth.sendSignInLinkToEmail(email, { url: location.href.split("#")[0], handleCodeInApp: true });
    localStorage.setItem(EMAIL_KEY, email);
  }
  const signOut = () => auth.signOut();

  // Calls back with (part, value) for "roster", "money", "todos", "meetings", "users".
  // Returns a function that stops listening.
  function watch(onPart, onError) {
    const stops = [db.doc("app/roster").onSnapshot((s) => onPart("roster", s.exists ? s.data() : null), onError)];
    ["money", "todos", "meetings", "users"].forEach((col) => {
      stops.push(db.collection(col).onSnapshot((q) => onPart(col, q.docs.map((d) => Object.assign({}, d.data(), { id: d.id }))), onError));
    });
    return () => stops.forEach((s) => s());
  }

  const setRoster = (obj) => db.doc("app/roster").set(obj);

  // Writes changed items and deletes removed ones, 400 at a time
  async function apply(col, puts, dels) {
    const ops = [...puts.map((x) => ["put", x]), ...dels.map((id) => ["del", id])];
    for (let i = 0; i < ops.length; i += 400) {
      const batch = db.batch();
      ops.slice(i, i + 400).forEach(([kind, x]) => {
        if (kind === "put") batch.set(db.collection(col).doc(x.id), x);
        else batch.delete(db.collection(col).doc(x));
      });
      await batch.commit();
    }
  }

  const putReceipt = (id, data) => db.collection("receipts").doc(id).set(data);
  const getReceipt = (id) => db.collection("receipts").doc(id).get().then((s) => (s.exists ? s.data() : null));
  const delReceipt = (id) => db.collection("receipts").doc(id).delete();
  const setMe = (uid, data) => db.collection("users").doc(uid).set(data, { merge: true });

  return { configured, start, onUser, signInGoogle, sendLink, signOut, watch, setRoster, apply, putReceipt, getReceipt, delReceipt, setMe };
})();
