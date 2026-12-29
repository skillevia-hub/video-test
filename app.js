/* Video test page: plays two videos (A then B, or B then A) for ~2 minutes each and measures how the playback went.
   No login, no cookies, no personal data: only the city / network / device the tester picks, and technical measurements. */
(function () {
  'use strict';
  var C = window.VT_CONFIG;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var SECONDS = Math.max(10, Math.min(Number(params.get('seconds')) || C.testSeconds || 120, 300)); // ?seconds= is only for developers

  // ------------------------------------------------------------------ texts
  var T = {
    fr: {
      title: 'Test de lecture vidéo', intro: 'Merci de nous aider ! Vous allez regarder deux courtes vidéos (environ 2 minutes chacune). Nous mesurons seulement si la lecture est fluide sur votre connexion.',
      city: 'Votre ville', network: 'Votre réseau', device: 'Votre appareil', choose: 'Choisir…', adsl: 'Algérie Télécom (ADSL)', fibre: 'Fibre optique', other: 'Autre', phone: 'Téléphone', pc: 'Ordinateur',
      privacy: 'Aucune donnée personnelle n’est collectée : ni nom, ni e-mail, ni adresse IP enregistrée. Seulement votre choix ci-dessus et des mesures techniques de lecture.',
      start: 'Commencer le test', needAll: 'Merci d’indiquer votre ville et votre réseau.', step: function (i) { return 'Vidéo ' + i + ' sur 2'; },
      loading: 'Chargement…', playing: function (s) { return 'Lecture en cours… encore ' + s + ' s'; }, keep: 'Gardez cet écran ouvert et ne changez pas d’application. Le son est coupé, c’est normal.',
      thanks: 'Merci beaucoup !', sending: 'Envoi du résultat…', sent: 'Résultat envoyé. Vous pouvez fermer cette page.', notSent: 'Le résultat n’a pas pu être envoyé (connexion). Gardez cette page ouverte et rechargez-la plus tard : il sera renvoyé.', close: 'Vous pouvez partager ce lien avec d’autres personnes.',
      ended: 'Ce test est terminé. Merci !', unsupported: 'Ce navigateur ne peut pas lire la vidéo.'
    },
    ar: {
      title: 'اختبار تشغيل الفيديو', intro: 'شكراً لمساعدتنا! ستشاهد فيديوهين قصيرين (حوالي دقيقتين لكل واحد). نقيس فقط ما إذا كان التشغيل سلساً على اتصالك.',
      city: 'مدينتك', network: 'شبكتك', device: 'جهازك', choose: 'اختر…', adsl: 'اتصالات الجزائر (ADSL)', fibre: 'الألياف البصرية', other: 'أخرى', phone: 'هاتف', pc: 'حاسوب',
      privacy: 'لا نجمع أي بيانات شخصية: لا اسم ولا بريد إلكتروني ولا عنوان IP محفوظ. فقط اختياراتك أعلاه وقياسات تقنية للتشغيل.',
      start: 'ابدأ الاختبار', needAll: 'يرجى تحديد مدينتك وشبكتك.', step: function (i) { return 'الفيديو ' + i + ' من 2'; },
      loading: 'جارٍ التحميل…', playing: function (s) { return 'جارٍ التشغيل… متبقي ' + s + ' ثانية'; }, keep: 'أبقِ هذه الشاشة مفتوحة ولا تغيّر التطبيق. الصوت مكتوم وهذا طبيعي.',
      thanks: 'شكراً جزيلاً!', sending: 'جارٍ إرسال النتيجة…', sent: 'تم إرسال النتيجة. يمكنك إغلاق هذه الصفحة.', notSent: 'تعذّر إرسال النتيجة (الاتصال). أبقِ الصفحة مفتوحة وأعد تحميلها لاحقاً وسيُعاد الإرسال.', close: 'يمكنك مشاركة هذا الرابط مع آخرين.',
      ended: 'انتهى هذا الاختبار. شكراً!', unsupported: 'هذا المتصفح لا يستطيع تشغيل الفيديو.'
    }
  };
  var lang = localStorage.getItem('vt_lang') || (/^ar/i.test(navigator.language || '') ? 'ar' : 'fr');
  function applyLang(l) {
    lang = l; localStorage.setItem('vt_lang', l);
    var t = T[l]; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    var set = function (id, v) { $(id).textContent = v; };
    set('t-title', t.title); set('t-intro', t.intro); set('t-city', t.city); set('t-network', t.network); set('t-device', t.device); set('o-choose', t.choose);
    set('o-adsl', t.adsl); set('o-fibre', t.fibre); set('o-other', t.other); set('o-phone', t.phone); set('o-pc', t.pc); set('t-privacy', t.privacy); set('start', t.start);
    set('t-keep', t.keep); set('t-thanks', t.thanks); set('t-close', t.close); set('t-ended', t.ended);
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === l)); });
  }
  document.querySelectorAll('[data-lang]').forEach(function (b) { b.addEventListener('click', function () { applyLang(b.getAttribute('data-lang')); }); });
  applyLang(lang);
  $('device').value = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'pc';

  var show = function (id) { ['s-form', 's-test', 's-done', 's-ended'].forEach(function (s) { $(s).hidden = s !== id; }); };
  if (Date.now() / 1000 > C.expires) { show('s-ended'); return; }

  // ------------------------------------------------------------------ one run of one provider
  var clamp = function (n, max) { return Math.max(0, Math.min(Math.round(n), max)); };

  function runOne(provider, url, onTick) {
    return new Promise(function (resolve) {
      var v = $('v');
      var m = { startMs: null, freezes: 0, freezeMs: 0, quality: {}, bytes: 0, errors: 0, codes: {}, playedMs: 0, top: 0, brSum: 0 };
      var t0 = performance.now(), last = t0, stallAt = null, fatalCount = 0, done = false, hls = null, native = false;
      function finish() {
        if (done) return; done = true; clearInterval(timer);
        var now = performance.now();
        if (stallAt !== null) { var d = now - stallAt; if (d >= 250) { m.freezes++; m.freezeMs += d; } }
        try { if (hls) hls.destroy(); } catch (e) {}
        v.removeAttribute('src'); v.load();
        if (native && v.videoHeight) m.top = v.videoHeight;
        resolve({
          provider: provider, start_ms: m.startMs === null ? null : clamp(m.startMs, 600000), freeze_count: clamp(m.freezes, 10000), freeze_ms: clamp(m.freezeMs, 7200000),
          quality_ms: Object.keys(m.quality).reduce(function (o, k) { o[k] = clamp(m.quality[k], 7200000); return o; }, {}), top_height: m.top ? clamp(m.top, 4320) : null,
          avg_bitrate_kbps: m.playedMs && m.brSum ? clamp(m.brSum / m.playedMs, 100000) : null, bytes_used: clamp(m.bytes, 4000000000), played_ms: clamp(m.playedMs, 7200000),
          errors: clamp(m.errors, 10000), error_note: (Object.keys(m.codes).join(',') + (native ? ' native' : '')).slice(0, 200) || null
        });
      }
      v.addEventListener('playing', function () {
        var now = performance.now();
        if (m.startMs === null) m.startMs = now - t0;
        if (stallAt !== null) { var d = now - stallAt; if (d >= 250) { m.freezes++; m.freezeMs += d; } stallAt = null; }
      });
      v.addEventListener('waiting', function () { if (m.startMs !== null && !v.seeking && stallAt === null) stallAt = performance.now(); });
      var timer = setInterval(function () {
        var now = performance.now(), dt = now - last; last = now;
        if (m.startMs !== null && stallAt === null && !v.paused && !v.ended) {
          m.playedMs += dt;
          var lv = hls && hls.levels && hls.levels[hls.currentLevel];
          if (lv) { var h = String(lv.height || 0); m.quality[h] = (m.quality[h] || 0) + dt; m.brSum += (lv.bitrate / 1000) * dt; if (lv.height > m.top) m.top = lv.height; }
        }
        onTick(Math.max(0, Math.ceil(SECONDS - m.playedMs / 1000)), Math.min(1, m.playedMs / (SECONDS * 1000)), m.startMs !== null);
        if (m.playedMs >= SECONDS * 1000 || now - t0 > (SECONDS + 75) * 1000 || (m.startMs === null && now - t0 > 30000)) finish();
      }, 250);
      v.muted = true;
      if (window.Hls && Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, maxBufferLength: 30 });
        hls.on(Hls.Events.FRAG_LOADED, function (e, d) { m.bytes += (d.stats && d.stats.total) || (d.frag && d.frag.stats && d.frag.stats.total) || 0; });
        hls.on(Hls.Events.MANIFEST_LOADED, function (e, d) { m.bytes += (d.stats && d.stats.total) || 0; });
        hls.on(Hls.Events.LEVEL_LOADED, function (e, d) { m.bytes += (d.stats && d.stats.total) || 0; });
        hls.on(Hls.Events.ERROR, function (e, d) {
          m.errors++; m.codes[String(d.details || d.type || 'error').slice(0, 40)] = 1; // short player codes only, never a URL
          if (d.fatal) {
            fatalCount++;
            if (fatalCount > 2) return finish();
            if (d.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError(); else if (d.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad(); else finish();
          }
        });
        hls.loadSource(url); hls.attachMedia(v);
        hls.on(Hls.Events.MANIFEST_PARSED, function () { v.play().catch(function () {}); });
      } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
        native = true; v.src = url; v.play().catch(function () {});
      } else { m.errors++; m.codes.unsupported = 1; finish(); }
    });
  }

  // ------------------------------------------------------------------ sending
  function send(row) {
    var body = JSON.stringify(row);
    var go = function () {
      return fetch(C.supabaseUrl + '/rest/v1/video_test_result', { method: 'POST', headers: { apikey: C.anonKey, Authorization: 'Bearer ' + C.anonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: body })
        .then(function (r) { return r.ok; }).catch(function () { return false; });
    };
    return go().then(function (ok) { return ok ? true : new Promise(function (r) { setTimeout(r, 2500); }).then(go); });
  }
  function flushPending() {
    var p = []; try { p = JSON.parse(localStorage.getItem('vt_pending') || '[]'); } catch (e) {}
    if (!p.length) return;
    localStorage.removeItem('vt_pending');
    p.forEach(function (row) { send(row).then(function (ok) { if (!ok) { var q = JSON.parse(localStorage.getItem('vt_pending') || '[]'); q.push(row); localStorage.setItem('vt_pending', JSON.stringify(q)); } }); });
  }
  flushPending();

  // ------------------------------------------------------------------ the test
  var running = false;
  $('start').addEventListener('click', function () {
    var city = $('city').value.trim().slice(0, 80), network = $('network').value, device = $('device').value;
    if (!city || !network) { $('form-error').textContent = T[lang].needAll; return; }
    $('form-error').textContent = ''; if (running) return; running = true;
    var order = Math.random() < 0.5 ? ['bunny', 'cloudflare'] : ['cloudflare', 'bunny'];
    var sid = (crypto.randomUUID && crypto.randomUUID()) || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
    var lock = null; try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {}); } catch (e) {}
    show('s-test');
    var results = [];
    order.reduce(function (p, provider, i) {
      return p.then(function () {
        $('t-step').textContent = T[lang].step(i + 1); $('t-status').textContent = T[lang].loading; $('bar').style.width = '0%';
        return runOne(provider, C.links[provider], function (left, frac, started) { $('t-status').textContent = started ? T[lang].playing(left) : T[lang].loading; $('bar').style.width = Math.round(frac * 100) + '%'; })
          .then(function (res) { res.session_id = sid; res.run_order = i + 1; res.city = city; res.network = network; res.device = device; results.push(res); return send(res).then(function (ok) { res._sent = ok; if (!ok) { var q = JSON.parse(localStorage.getItem('vt_pending') || '[]'); delete res._sent; q.push(res); localStorage.setItem('vt_pending', JSON.stringify(q)); } }); });
      });
    }, Promise.resolve()).then(function () {
      if (lock) try { lock.release(); } catch (e) {}
      show('s-done'); var allSent = results.every(function (r) { return r._sent !== false; });
      $('t-sent').textContent = allSent ? T[lang].sent : T[lang].notSent;
      window.__vtResults = results; running = false;
    });
  });
})();
