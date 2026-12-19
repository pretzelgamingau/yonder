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
      }).then(function (u) { return { F: F, fs: fs, uid: u.uid, auth: auth }; });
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

  /* ---------- AI help, through Yonder's relay ----------
     The relay (relay/worker.js) holds the Claude key, checks this phone's sign-in and trip,
     and keeps a daily allowance. Same shape as claude.ai's sample(): sample(input, opts) gives
     {text, truncated, sources}; sample.json(input, opts) gives the parsed value. */
  var RELAY = 'https://yonder-ai.yonder-trips.workers.dev';
  if (local) { var rm = /[?&]relay=([^&#]+)/.exec(location.search); if (rm) RELAY = decodeURIComponent(rm[1]); }
  var FALLBACK = ['phone_used', 'all_used', 'no_credit', 'not_set_up'];

  function tripCode() {
    try { return (typeof H !== 'undefined' && typeof S !== 'undefined' && H.cur && S.on && S.code === H.cur) ? H.cur : ''; }
    catch (e) { return ''; }
  }
  function toMessages(input) {
    if (typeof input === 'string') return [{ role: 'user', content: input }];
    if (Array.isArray(input)) return input.map(function (m) { return { role: m && m.role === 'assistant' ? 'assistant' : 'user', content: String((m && m.content) || '') }; });
    return [{ role: 'user', content: String(input) }];
  }
  function blobB64(b) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { rej({ code: 'bad_image', message: 'That picture could not be read.' }); };
      r.readAsDataURL(b);
    });
  }
  function addSource(list, url, title) {
    if (typeof url === 'string' && /^https?:\/\//.test(url) && !list.some(function (s) { return s.url === url; })) list.push({ url: url, title: title || url });
  }

  function relayCall(input, opts, json, code) {
    opts = opts || {};
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 150000);
    if (opts.signal) { if (opts.signal.aborted) ctl.abort(); else opts.signal.addEventListener('abort', function () { ctl.abort(); }); }
    var tier = opts.modelTier || 'default';
    var body = {
      code: code, messages: toMessages(input), stream: true, webSearch: opts.webSearch === true,
      maxTokens: json ? 8192 : tier === 'quick' ? 2000 : 4096, effort: tier === 'complex' ? 'medium' : 'low'
    };
    if (json) body.system = 'Reply with only the JSON value that is asked for: no code fences, no words before or after it.';
    return start().then(function (c) {
      var img = opts.images && opts.images[0];
      return Promise.all([c.auth.currentUser.getIdToken(), img ? blobB64(img) : null]).then(function (r) {
        if (img) body.images = [{ mediaType: img.type, data: r[1] }];
        return fetch(RELAY + '/ai', {
          method: 'POST', signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r[0] },
          body: JSON.stringify(body)
        });
      });
    }).then(function (resp) {
      if (!resp.ok) return resp.json().catch(function () { return {}; }).then(function (e) {
        throw { code: e.error || 'relay_error', message: e.message || 'AI help could not answer. Try again.', status: resp.status };
      });
      return readStream(resp, opts);
    }).then(function (out) { clearTimeout(timer); return out; }, function (e) {
      clearTimeout(timer);
      if (ctl.signal.aborted || (e && e.name === 'AbortError')) throw { code: 'aborted', message: 'stopped' };
      if (e && e.code) throw e;
      throw { code: 'network', message: navigator.onLine ? 'AI help could not be reached. Try again.' : 'You are offline. AI help needs a connection.' };
    });
  }

  function readStream(resp, opts) {
    var reader = resp.body.getReader(), dec = new TextDecoder(), buf = '', text = '', stop = null, sources = [], failed = null;
    function handle(ev) {
      if (ev.type === 'content_block_start' && ev.content_block) {
        var b = ev.content_block;
        if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.forEach(function (s) { addSource(sources, s.url, s.title); });
        if (b.type === 'text' && text && !/\s$/.test(text)) text += ' ';
      } else if (ev.type === 'content_block_delta' && ev.delta) {
        if (ev.delta.type === 'text_delta') {
          text += ev.delta.text;
          if (opts.onText) { try { opts.onText({ text: text, delta: ev.delta.text }); } catch (e) {} }
        } else if (ev.delta.type === 'citations_delta' && ev.delta.citation) addSource(sources, ev.delta.citation.url, ev.delta.citation.title);
      } else if (ev.type === 'message_delta' && ev.delta && ev.delta.stop_reason) stop = ev.delta.stop_reason;
      else if (ev.type === 'error') failed = ev.error && /overloaded|rate/i.test(ev.error.type || '') ? { code: 'rate_limited', message: 'AI help is busy. Try again in a minute.' } : { code: 'upstream', message: 'AI help stopped partway. Try again.' };
    }
    function pump() {
      return reader.read().then(function (r) {
        if (!r.done) buf += dec.decode(r.value, { stream: true });
        var parts = buf.split('\n\n'); buf = r.done ? '' : parts.pop();
        parts.forEach(function (chunk) {
          var data = chunk.split('\n').filter(function (l) { return l.indexOf('data:') === 0; }).map(function (l) { return l.slice(5).trim(); }).join('');
          if (data) { try { handle(JSON.parse(data)); } catch (e) {} }
        });
        return r.done ? null : pump();
      });
    }
    return pump().then(function () {
      if (failed) throw Object.assign(failed, { text: text });
      if (stop === 'refusal') throw { code: 'refused', message: 'Claude could not help with that one. Try asking another way.', text: text };
      return { text: text, truncated: stop === 'max_tokens', sources: sources };
    });
  }

  function parseJson(t) {
    var s = String(t || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try { return JSON.parse(s); } catch (e) {}
    var a = s.search(/[\[{]/), z = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
    if (a >= 0 && z > a) { try { return JSON.parse(s.slice(a, z + 1)); } catch (e) {} }
    throw { code: 'bad_json', message: 'The answer could not be read. Try again.', text: t };
  }

  function ask(input, opts, json) {
    var code = tripCode();
    var go = function (c) { return relayCall(input, opts, json, c); };
    return go(code).catch(function (e) {
      if (e && e.code === 'no_trip' && code) return go('');
      throw e;
    }).then(function (r) {
      return json ? parseJson(r.text) : r;
    }, function (e) {
      /* Today's allowance used, or AI paused: let any AI assistant answer instead. */
      if (e && FALLBACK.indexOf(e.code) >= 0 && typeof ownSample === 'function') {
        try { if (typeof toast === 'function') toast(e.message); } catch (x) {}
        var own = ownSample();
        return json ? own.json(input, opts) : own(input, opts);
      }
      if (e && e.code === 'busy') e.code = 'rate_limited';
      throw e;
    });
  }
  var sample = function (input, opts) { return ask(input, opts, false); };
  sample.json = function (input, opts) { return ask(input, opts, true); };
  sample.limits = function () {
    return Promise.resolve({ webSearch: true, images: { maxCount: 1, maxInputBytes: 5e6, mediaTypes: ['image/jpeg', 'image/png', 'image/webp'] } });
  };

  /* ---------- invite-only ----------
     While Yonder is invite-only, a phone needs a guest code from the owner (made on inbox.html).
     The database rules and the AI relay refuse phones without one; this part only decides
     whether to show the welcome page. A phone that got in before remembers it, so the app opens
     straight away (and offline); it is checked again in the background. Family links stay open. */
  var GKEY = 'yonder.guest';
  function flag(on) {
    try { if (on === undefined) return localStorage.getItem(GKEY) === '1'; if (on) localStorage.setItem(GKEY, '1'); else localStorage.removeItem(GKEY); }
    catch (e) { return false; }
  }
  function famLink() { return /^#family-/.test(location.hash || ''); }
  var gate = { state: flag() ? 'in' : 'checking', offline: false, checked: false }, waiting = [];
  function gateSet(st) {
    gate.state = st;
    flag(st === 'in');
    if (st === 'in') waiting.splice(0).forEach(function (f) { f(); });
    try { window.dispatchEvent(new Event('yonder-gate')); } catch (e) {}
  }
  function admitted() {
    return gate.state === 'in' || famLink() ? Promise.resolve() : new Promise(function (res) { waiting.push(res); });
  }
  /* Reading a spot that only guests may read says whether this phone is in. */
  function probe() {
    return start().then(function (c) {
      return c.F.getDocFromServer(c.F.doc(c.fs, 'data/users/' + c.uid + '/gate')).then(function () { return 'in'; }, function (e) {
        if (e && e.code === 'permission-denied') return 'out';
        throw e;
      });
    });
  }
  function gateCheck() {
    if (gate.checked || famLink()) return;
    gate.checked = true;
    within(probe(), 15000).then(function (r) {
      if (!r) throw { code: 'timeout' };
      gate.offline = false;
      if (r !== gate.state) gateSet(r);
    }).catch(function () {
      gate.checked = false;
      if (gate.state === 'checking') { gate.offline = true; gateSet('out'); }
    });
  }
  function normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  window.YONDER_GATE = {
    ok: function () { return gate.state === 'in' || famLink(); },
    state: function () { return gate.state; },
    offline: function () { return gate.offline; },
    norm: normCode,
    redeem: function (code) {
      var c = normCode(code);
      if (!/^[A-HJKMNP-Z2-9]{8}$/.test(c)) return Promise.reject({ code: 'bad' });
      if (!navigator.onLine) return Promise.reject({ code: 'offline' });
      return within(start().then(function (x) {
        return x.F.setDoc(x.F.doc(x.fs, 'guests/' + x.uid), { code: c, at: x.F.serverTimestamp(), dev: device() }).then(function () { return true; });
      }), 15000).then(function (r) {
        if (!r) throw { code: 'timeout' };
        gate.offline = false;
        gateSet('in');
        return true;
      }, function (e) { throw { code: e && e.code === 'permission-denied' ? 'bad' : (e && e.code) || 'error' }; });
    }
  };
  gateCheck();
  window.addEventListener('hashchange', gateCheck);

  var cache = {};
  function use(name) {
    if (cache[name]) return cache[name];
    var p;
    if (name === 'db') p = admitted().then(function () { return within(start().then(dbApi), 15000); }).catch(function () { return null; });
    else if (name === 'user') p = admitted().then(function () { return within(start().then(userApi), 15000); }).catch(function () { return null; });
    else if (name === 'downloads') p = Promise.resolve(downloads);
    else if (name === 'sample') p = Promise.resolve(sample);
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
