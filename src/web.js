/* Yonder on the open web.
   The app reaches storage, sign-in and file saving through window.claude.use(name),
   which claude.ai provides. On this site there is no claude.ai, so this file supplies
   the same call with Firebase behind it:
     db        -> Cloud Firestore (same shape as claude.ai's db: collection/doc/get/set/delete/onSnapshot)
     user      -> Firebase anonymous sign-in (one private id per phone and browser)
     downloads -> the browser's own file download
     anything else (sample, assets) -> null, so the app uses its no-account routes.
   Inside claude.ai this file does nothing. */
(function () {
  if (window.claude && typeof window.claude.use === 'function') return;
  window.YONDER_WEB = true;

  var CFG = {
    apiKey: 'AIzaSyDz2phKdDVguB9glkJI20seNJCd6-hY2PA',
    authDomain: 'yonder-b82f5.firebaseapp.com',
    projectId: 'yonder-b82f5',
    storageBucket: 'yonder-b82f5.firebasestorage.app',
    messagingSenderId: '118070466844',
    appId: '1:118070466844:web:a79ea4d8ff2437692202d9'
  };
  var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

  /* Local testing only: ?emu=1 on localhost talks to the Firebase emulators. */
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var emu = local && /[?&]emu=1\b/.test(location.search);

  var boot = null;
  function start() {
    if (boot) return boot;
    boot = Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
      import(SDK + 'firebase-firestore.js')
    ]).then(function (m) {
      var A = m[0], Au = m[1], F = m[2];
      var app = A.initializeApp(CFG);
      var auth = Au.getAuth(app);
      var fs = F.getFirestore(app);
      if (emu) {
        Au.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
        F.connectFirestoreEmulator(fs, '127.0.0.1', 8080);
      }
      return auth.authStateReady().then(function () {
        return auth.currentUser ? auth.currentUser : Au.signInAnonymously(auth).then(function (r) { return r.user; });
      }).then(function (u) { return { F: F, fs: fs, uid: u.uid }; });
    });
    boot.catch(function () { boot = null; });
    return boot;
  }

  function within(p, ms) {
    return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(null); }, ms); })]);
  }

  /* ---------- database ---------- */
  function docSnap(s) { return { id: s.id, exists: s.exists(), data: function () { return s.data(); } }; }
  function colSnap(q) {
    var docs = q.docs.map(docSnap);
    return { docs: docs, size: docs.length, empty: !docs.length, forEach: function (f) { docs.forEach(f); } };
  }
  function errOut(cb) { return function (e) { if (cb) cb({ code: (e && e.code) || 'error', message: (e && e.message) || '' }); }; }

  function Col(c, path) { this.c = c; this.path = path; }
  Col.prototype.doc = function (id) { return new Doc(this.c, this.path + '/' + id); };
  Col.prototype.get = function () {
    var F = this.c.F; return F.getDocs(F.collection(this.c.fs, this.path)).then(colSnap);
  };
  Col.prototype.onSnapshot = function (next, err) {
    var F = this.c.F;
    return F.onSnapshot(F.collection(this.c.fs, this.path), function (q) { next(colSnap(q)); }, errOut(err));
  };

  function Doc(c, path) { this.c = c; this.path = path; this.id = path.split('/').pop(); }
  Doc.prototype.ref = function () { return this.c.F.doc(this.c.fs, this.path); };
  Doc.prototype.collection = function (name) { return new Col(this.c, this.path + '/' + name); };
  Doc.prototype.get = function () { return this.c.F.getDoc(this.ref()).then(docSnap); };
  Doc.prototype.set = function (data) { return this.c.F.setDoc(this.ref(), data).then(function () { return {}; }); };
  Doc.prototype.delete = function () { return this.c.F.deleteDoc(this.ref()).then(function () { return {}; }); };
  Doc.prototype.onSnapshot = function (next, err) {
    return this.c.F.onSnapshot(this.ref(), function (s) { next(docSnap(s)); }, errOut(err));
  };

  function dbApi(c) {
    return Object.freeze({
      collection: function (path) { return new Col(c, path); },
      doc: function (path) { return new Doc(c, path); }
    });
  }

  /* ---------- who is using this phone ---------- */
  function userApi(c) {
    return Object.freeze({
      id: function () { return Promise.resolve(c.uid); },
      me: function () { return Promise.resolve({ id: c.uid, name: '', isMe: true }); },
      isOwner: function () { return false; },
      canEdit: function () { return true; },
      can: function () { return Promise.resolve(true); },
      profiles: function (ids) {
        var out = {};
        (ids || []).forEach(function (id) { out[id] = { id: id, name: '', isMe: id === c.uid }; });
        return Promise.resolve(out);
      }
    });
  }

  /* ---------- saving files ---------- */
  var downloads = Object.freeze({
    save: function (r) {
      return new Promise(function (res, rej) {
        try {
          var blob = r.data instanceof Blob ? r.data : new Blob([r.data]);
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url; a.download = String(r.filename || 'yonder.txt').slice(0, 200);
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
          res({ saved: true, filename: a.download });
        } catch (e) { rej({ code: 'unavailable', message: String(e) }); }
      });
    }
  });

  var cache = {};
  function use(name) {
    if (cache[name]) return cache[name];
    var p;
    if (name === 'db') p = within(start().then(dbApi), 15000).catch(function () { return null; });
    else if (name === 'user') p = within(start().then(userApi), 15000).catch(function () { return null; });
    else if (name === 'downloads') p = Promise.resolve(downloads);
    else p = Promise.resolve(null);
    cache[name] = p;
    return p;
  }

  window.claude = Object.freeze({ use: use });

  /* Ideas & help: a message for the person who makes Yonder. It is written together with a
     "last sent" time for this phone, so the rules can ask for a short wait between messages.
     Only accounts listed in admins/ can read these (see firestore.rules and inbox.html). */
  function device() {
    var u = navigator.userAgent || '';
    var d = /iPad/.test(u) ? 'iPad' : /iPhone|iPod/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : 'Computer';
    var home = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    return d + (home ? ', home screen' : '');
  }
  window.YONDER_FB = {
    send: function (o) {
      if (!navigator.onLine) return Promise.reject({ code: 'offline' });
      return within(start().then(function (c) {
        var F = c.F, b = F.writeBatch(c.fs), now = F.serverTimestamp();
        b.set(F.doc(F.collection(c.fs, 'fb')), {
          kind: o.kind, msg: o.msg, contact: o.contact || '', at: now, uid: c.uid,
          dev: device(), ver: window.YONDER_VER || ''
        });
        b.set(F.doc(c.fs, 'fbu/' + c.uid), { at: now });
        return b.commit().then(function () { return true; });
      }), 15000).then(function (r) {
        if (!r) throw { code: 'timeout' };
        return r;
      }, function (e) { throw { code: (e && e.code) || 'error' }; });
    }
  };

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
