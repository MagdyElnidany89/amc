/* AMC revision app — static, hash-routed, localStorage-backed. */
(function () {
  'use strict';

  var D = window.AMC_DATA;
  var NS = 'amc.v1.';
  var RATES = [1, 1.25, 1.5, 1.57, 2];

  var app = document.getElementById('app');
  var barTitle = document.getElementById('barTitle');
  var barBack = document.getElementById('barBack');
  var barHome = document.getElementById('barHome');
  var dock = document.getElementById('dock');
  var dockOpen = document.getElementById('dockOpen');
  var dockToggle = document.getElementById('dockToggle');
  var dockTitle = dock.querySelector('.docktitle');
  var dockTime = dock.querySelector('.docktime');

  /* ---------------- storage ---------------- */
  function get(k, d) {
    try {
      var v = localStorage.getItem(NS + k);
      return v === null ? d : JSON.parse(v);
    } catch (e) { return d; }
  }
  function set(k, v) {
    try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {}
  }

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function bid(s) {
    s = String(s == null ? '' : s);
    var t = s.replace(/^\s+/, '');
    return (/[\u0600-\u06FF]/.test(s) && !/^[\u0600-\u06FF]/.test(t)) ? '\u200F' + s : s;
  }
  function escT(s) { return esc(bid(s)); }
  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtDur(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60), s = Math.round(t % 60);
    if (s === 60) { m += 1; s = 0; }
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }

  var ICONS = {
    doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
    cards: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="13" height="13" rx="2"/><path d="M8 4h9a2 2 0 0 1 2 2v9"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.4l2.4 2.4 4.6-5"/></svg>',
    audio: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13.5" width="4" height="6.5" rx="1.6"/><rect x="17" y="13.5" width="4" height="6.5" rx="1.6"/></svg>'
  };

  // Every ready chapter carries its own lessons, cards, exam and summary.
  function chData(id) {
    var d = D[id];
    if (!d || !d.lessons || !d.lessons.length) return null;
    if (!d.cards || !d.cards.length) return null;
    if (!d.exam || !d.exam.length) return null;
    if (!d.summary || !d.summary.pdf) return null;
    return d;
  }
  var ALL = [];
  D.chapters.forEach(function (c) { var d = chData(c.id); if (d) ALL.push(d); });

  /* ---------------- audio players (persist across routes) ---------------- */
  var rate = get('rate', 1);
  if (RATES.indexOf(rate) < 0) rate = 1;

  // Ethics keeps its old storage keys so the saved position is not lost.
  function audioKey(p) { return p.ch === 'ethics' ? 'audio.' + p.id : 'audio.' + p.ch + '.' + p.id; }
  function playersOf(chId) { return players.filter(function (p) { return p.ch === chId; }); }

  var mediaHost = document.getElementById('mediaHost');
  var players = [];
  ALL.forEach(function (ch) {
    ch.lessons.forEach(function (l) {
      var el = new Audio();
      el.preload = 'metadata';
      el.src = l.src;
      el.playbackRate = rate;
      el.setAttribute('playsinline', '');
      if (mediaHost) mediaHost.appendChild(el);   // stays in the document across routes
      players.push({ ch: ch.id, id: l.id, lesson: l, el: el, ui: null, resumeAt: null, lastSave: 0 });
    });
  });

  window.addEventListener('pagehide', function () {
    players.forEach(function (p) { p.lastSave = 0; savePos(p); });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) players.forEach(function (p) { p.lastSave = 0; savePos(p); });
  });

  function savePos(p) {
    var now = Date.now();
    if (now - p.lastSave < 3000) return;
    p.lastSave = now;
    set(audioKey(p), Math.floor(p.el.currentTime || 0));
  }

  players.forEach(function (p) {
    var el = p.el;

    el.addEventListener('loadedmetadata', function () {
      if (p.resumeAt === null) {
        var saved = get(audioKey(p), 0);
        if (saved > 5 && (!el.duration || saved < el.duration - 8)) {
          try { el.currentTime = saved; } catch (e) {}
          p.resumeAt = saved;
        }
      }
      paint(p);
    });

    el.addEventListener('timeupdate', function () { savePos(p); paint(p); paintDock(); msTick(p); });

    el.addEventListener('play', function () {
      players.forEach(function (o) { if (o !== p) o.el.pause(); });
      paint(p); paintDock();
      msBind(p);
    });

    el.addEventListener('pause', function () {
      p.lastSave = 0; savePos(p);
      paint(p); paintDock();
      msState(p); msPos(p);
    });

    el.addEventListener('ended', function () {
      set(audioKey(p), 0);
      p.resumeAt = null;
      paint(p); paintDock();
      msState(p); msPos(p);
    });

    el.addEventListener('error', function () { paint(p); });
  });

  function paint(p) {
    var ui = p.ui;
    if (!ui) return;
    var el = p.el;
    var dur = (isFinite(el.duration) && el.duration > 0) ? el.duration : 0;
    var t = el.currentTime || 0;
    var pct = dur ? clamp((t / dur) * 100, 0, 100) : 0;
    // The mp3 may not be in the repo yet: say so instead of offering a button that does nothing.
    var miss = !!el.error || el.networkState === 3;
    if (ui.root) ui.root.classList.toggle('missing', miss);
    if (ui.badge) ui.badge.hidden = !miss;
    if (ui.play) ui.play.disabled = miss;
    if (ui.seek) ui.seek.setAttribute('aria-disabled', miss ? 'true' : 'false');
    ui.fill.style.width = pct + '%';
    ui.knob.style.left = pct + '%';
    ui.cur.textContent = fmt(t);
    ui.dur.textContent = dur ? fmtDur(dur) : p.lesson.dur;
    if (dur && ui.durChip) ui.durChip.textContent = fmtDur(dur);
    ui.play.textContent = el.paused ? '▶' : '❚❚';
    ui.play.setAttribute('aria-label', el.paused ? 'تشغيل' : 'إيقاف مؤقت');
    ui.seek.setAttribute('aria-valuenow', String(Math.round(pct)));
    ui.seek.setAttribute('aria-valuetext', fmt(t) + ' من ' + (dur ? fmtDur(dur) : p.lesson.dur));
    ui.chips.forEach(function (c) {
      c.setAttribute('aria-pressed', parseFloat(c.getAttribute('data-rate')) === el.playbackRate ? 'true' : 'false');
    });
    if (p.resumeAt !== null && !el.paused) {
      ui.resume.hidden = true;
    } else if (p.resumeAt !== null) {
      ui.resume.hidden = false;
      ui.rtext.textContent = 'رجّعتك لـ ' + fmt(p.resumeAt);
    } else {
      ui.resume.hidden = true;
    }
  }

  function toggle(p) {
    if (p.el.paused) {
      var r = p.el.play();
      if (r && r.catch) r.catch(function () {});
    } else {
      p.el.pause();
    }
  }

  function seekBy(p, d) {
    var el = p.el;
    var dur = (isFinite(el.duration) && el.duration > 0) ? el.duration : 0;
    var t = (el.currentTime || 0) + d;
    if (t < 0) t = 0;
    if (dur && t > dur) t = dur;
    try { el.currentTime = t; } catch (e) {}
    set(audioKey(p), Math.floor(t));
    if (p.resumeAt !== null && t < p.resumeAt - 2) p.resumeAt = null;
    paint(p);
  }

  function setRatio(p, ratio) {
    var el = p.el;
    var dur = (isFinite(el.duration) && el.duration > 0) ? el.duration : 0;
    if (!dur) return;
    var t = clamp(ratio, 0, 1) * dur;
    try { el.currentTime = t; } catch (e) {}
    set(audioKey(p), Math.floor(t));
    paint(p);
  }

  function setRate(r) {
    rate = r;
    set('rate', r);
    players.forEach(function (p) {
      try { p.el.playbackRate = r; } catch (e) {}
      paint(p);
    });
  }

  /* ---------------- lock screen and media keys ---------------- */
  // Chrome/Android and iOS Safari both drive the lock screen through the Media
  // Session API; the audio elements above live in #mediaHost for the whole
  // session, so playback survives route changes and a locked screen.
  var MS = (typeof navigator !== 'undefined' && navigator.mediaSession) ? navigator.mediaSession : null;
  var ART = [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }
  ];

  function msChapter(p) { return byId(ALL, p.ch) || {}; }

  function msBind(p) {
    if (!MS) return;
    var ch = msChapter(p);
    var name = ch.ar || ch.en || p.ch;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        MS.metadata = new MediaMetadata({
          title: p.lesson.title || p.id,
          artist: name,
          album: 'AMC · ' + (ch.en || p.ch),
          artwork: ART
        });
      }
    } catch (e) {}
    MS.playbackState = p.el.paused ? 'paused' : 'playing';
    var on = {
      play: function () { if (p.el.paused) toggle(p); },
      pause: function () { if (!p.el.paused) p.el.pause(); },
      seekbackward: function (d) { seekBy(p, -(d && d.seekOffset ? d.seekOffset : 20)); },
      seekforward: function (d) { seekBy(p, (d && d.seekOffset ? d.seekOffset : 20)); },
      seekto: function (d) {
        if (!d) return;
        var el = p.el;
        var dur = (isFinite(el.duration) && el.duration > 0) ? el.duration : 0;
        var t = typeof d.seekTime === 'number' ? d.seekTime : 0;
        if (t < 0) t = 0;
        if (dur && t > dur) t = dur;
        try { el.currentTime = t; } catch (e) {}
        set(audioKey(p), Math.floor(t));
        paint(p); msPos(p);
      }
    };
    Object.keys(on).forEach(function (a) {
      try { MS.setActionHandler(a, on[a]); } catch (e) {}
    });
    msPos(p);
  }

  function msState(p) {
    if (!MS) return;
    MS.playbackState = (p && !p.el.paused) ? 'playing' : 'paused';
  }

  function msPos(p) {
    if (!MS || !MS.setPositionState) return;
    var el = p.el;
    var dur = (isFinite(el.duration) && el.duration > 0) ? el.duration : 0;
    if (!dur) return;
    try {
      MS.setPositionState({
        duration: dur,
        playbackRate: el.playbackRate || 1,
        position: clamp(el.currentTime || 0, 0, dur)
      });
    } catch (e) {}
  }

  // The lock-screen scrubber does not need an update on every tick.
  function msTick(p) {
    if (!MS) return;
    var now = Date.now();
    if (p._msAt && now - p._msAt < 4000) return;
    p._msAt = now;
    msPos(p);
  }

  if (MS && MS.setActionHandler) {
    // A stale handler from a previous lesson must not fire on the current one.
    try { MS.setActionHandler('stop', function () { var c = playing(); if (c) c.el.pause(); }); } catch (e) {}
  }

  /* ---------------- dock ---------------- */
  function playing() {
    for (var i = 0; i < players.length; i++) if (!players[i].el.paused) return players[i];
    return null;
  }

  function paintDock() {
    var cur = playing();
    var parts = route();
    var onLesson = !!cur && parts[0] === cur.ch && (parts.length === 1 || parts[1] === 'lesson');
    if (cur && !onLesson) {
      dock.hidden = false;
      document.body.classList.add('has-dock');
      dockTitle.textContent = cur.lesson.title;
      dockTime.textContent = fmt(cur.el.currentTime || 0);
      dockToggle.textContent = '❚❚';
      dockToggle.setAttribute('aria-label', 'إيقاف مؤقت');
    } else {
      dock.hidden = true;
      document.body.classList.remove('has-dock');
    }
  }

  dockToggle.addEventListener('click', function (e) {
    e.stopPropagation();
    var cur = playing();
    if (cur) { cur.el.pause(); }
    paintDock();
  });

  dockOpen.addEventListener('click', function () {
    var cur = playing();
    location.hash = '#/' + (cur ? cur.ch : 'ethics');
  });

  /* ---------------- router ---------------- */
  function route() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    var q = raw.split('?')[0];
    return q.split('/').filter(Boolean).map(function (s) {
      try { return decodeURIComponent(s); } catch (e) { return s; }
    });
  }

  function setBar(title, showBack) {
    barTitle.textContent = title;
    barBack.hidden = !showBack;
    barHome.hidden = !showBack;
  }

  function nav(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  var SECTIONS = ['lectures', 'amadex', 'recalls'];

  function parentHash() {
    var p = route();
    if (!p.length) return '#/';
    if (p.length > 1) return '#/' + p[0];
    if (SECTIONS.indexOf(p[0]) >= 0) return '#/';
    return '#/lectures';           // a chapter belongs to AMC LECTURES
  }

  // The in-app back does exactly what the phone's back gesture does.
  var navCount = 0;
  barBack.addEventListener('click', function () {
    if (navCount > 0) history.back();
    else nav(parentHash());
  });
  barHome.addEventListener('click', function () { nav('#/'); });

  window.addEventListener('hashchange', function () { navCount++; render(); });

  /* ---------------- shared fragments ---------------- */
  function chapterHead(ch) {
    return '<div class="chead"><h1>' + escT(ch.en) + '</h1>' +
      '<span class="ar">' + escT(ch.ar) + '</span>' +
      '<span class="pages">' + ch.pages + ' صفحة</span></div>';
  }

  function tabsHtml(ch, active) {
    var items = [
      ['lesson', 'الدرس', '#/' + ch.id],
      ['cards', 'الكروت', '#/' + ch.id + '/cards'],
      ['exam', 'الامتحان', '#/' + ch.id + '/exam'],
      ['summary', 'الملخص', '#/' + ch.id + '/summary']
    ];
    return '<nav class="tabs">' + items.map(function (it) {
      return '<a class="tab" href="' + it[2] + '"' + (it[0] === active ? ' aria-current="page"' : '') + '>' + it[1] + '</a>';
    }).join('') + '</nav>';
  }

  /* ---------------- home: the three sections ---------------- */
  function readyCount() {
    return D.chapters.filter(function (c) { return c.ready; }).length;
  }

  function sectionCard(s) {
    return '<li><a class="chap ' + (s.ready ? 'ready' : 'soon') + '" href="#/' + s.id + '">' +
      '<div class="body"><div class="nm">' + escT(s.en) + '</div>' +
      '<div class="ar">' + escT(s.ar) + '</div>' +
      (s.sub ? '<div class="sub">' + escT(s.sub) + '</div>' : '') +
      '</div>' +
      '<div class="meta"><span class="pages">' + escT(s.meta) + '</span>' +
      '<span class="badge">' + escT(s.badge) + '</span></div>' +
      '</a></li>';
  }


  function renderHome() {
    setBar('AMC', false);
    var ready = readyCount();
    var html = '<div class="hero"><h1>AMC</h1></div>' +
      '<ul class="chapters">' +
      sectionCard({
        id: 'lectures', en: 'AMC LECTURES', ar: 'المحاضرات', ready: true,
        sub: ready ? '' : 'الدروس الصوتية والكروت والامتحانات.',
        meta: D.chapters.length + ' شباتر', badge: 'جاهز'
      }) +
      sectionCard({
        id: 'amadex', en: 'Amadex', ar: 'بنك الأسئلة', ready: true,
        sub: '', meta: amadexBank().length + ' سؤال', badge: 'جاهز'
      }) +
      sectionCard({
        id: 'recalls', en: 'Recalls', ar: 'ملفات تانية', ready: false,
        sub: 'ملفات تضيفها إنت بعدين.', meta: '0 ملف', badge: 'فاضي'
      }) +
      '</ul>';
    app.innerHTML = html;
  }

  /* ---------------- AMC LECTURES: the chapter list ---------------- */
  function homeSub(ch) {
    if (!ch.ready) return '';
    var d = chData(ch.id);
    if (!d) return '';
    var ex = get('exam.' + ch.id, null);
    var pos = get('cards.' + ch.id + '.pos', 0);
    if (ex && ex.finished) return 'امتحانك: ' + scoreOf(d, ex) + ' من ' + d.exam.length;
    if (pos > 0) return 'واقف عند كارت ' + (pos + 1) + ' من ' + d.cards.length;
    return '';
  }

  function renderLectures() {
    setBar('AMC LECTURES', true);
    var ready = readyCount();
    var html = '<div class="chead"><h1>AMC LECTURES</h1><span class="ar">المحاضرات</span>' +
      '<span class="pages">' + D.chapters.length + ' شباتر</span></div>';

    if (!D.chapters.length) {
      html += '<div class="soon-box"><div class="big">0</div>' +
        '<div class="cap">شابتر لسه. أول ما ينزل شابتر هيظهر هنا.</div></div>';
      app.innerHTML = html;
      return;
    }

    html += '<ul class="chapters">';

    D.chapters.forEach(function (ch) {
      var sub = homeSub(ch);
      html += '<li><a class="chap ' + (ch.ready ? 'ready' : 'soon') + '" href="#/' + ch.id + '">' +
        '<div class="body"><div class="nm">' + escT(ch.en) + '</div>' +
        '<div class="ar">' + escT(ch.ar) + '</div>' +
        (sub ? '<div class="sub">' + escT(sub) + '</div>' : '') +
        '</div>' +
        '<div class="meta"><span class="pages">' + ch.pages + ' صفحة</span>' +
        '<span class="badge">' + (ch.ready ? 'جاهز' : 'قريبًا') + '</span></div>' +
        '</a></li>';
    });

    html += '</ul>';
    app.innerHTML = html;
  }

  /* ---------------- Amadex: the daily question set ---------------- */
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function nowDate() { return new Date(); }
  function dayKey(d) {
    var t = d || nowDate();
    return t.getFullYear() + '-' + two(t.getMonth() + 1) + '-' + two(t.getDate());
  }
  function isLightDay() { var w = nowDate().getDay(); return w === 3 || w === 4 || w === 5; }
  function isSaturday() { return nowDate().getDay() === 6; }
  function dailyTarget() { return isLightDay() ? 5 : 20; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // The bank is every question the app already has, chapter by chapter. When a
  // dedicated Amadex set arrives it goes in data.js as amadex.questions and wins.
  function amadexBank() {
    if (D.amadex && D.amadex.questions && D.amadex.questions.length) {
      return D.amadex.questions.map(function (q, i) {
        return {
          id: 'a:' + (q.id != null ? q.id : i), chapter: q.chapter || '',
          question: q.question, options: q.options, correct: q.correct, why: q.why
        };
      });
    }
    var out = [];
    ALL.forEach(function (ch) {
      ch.exam.forEach(function (q) {
        out.push({
          id: ch.id + ':' + q.id, chapter: ch.id,
          question: q.question, options: q.options, correct: q.correct, why: q.why
        });
      });
    });
    return out;
  }
  function bankQ(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  // Some question sets repeat the right answer as the whole explanation; drop it
  // there so the card does not say the same thing twice.
  function whyText(q) {
    var w = String(q.why == null ? '' : q.why).trim();
    var rest = w.replace(/^الإجابة الصح:\s*/, '').replace(/[.،]\s*$/, '').trim();
    var right = String(q.options[q.correct] == null ? '' : q.options[q.correct]).replace(/[.،]\s*$/, '').trim();
    if (rest && rest === right) return '';
    return w;
  }
  function shuffled(a) {
    var x = a.slice();
    for (var i = x.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = x[i]; x[i] = x[j]; x[j] = t;
    }
    return x;
  }

  function amadexState() {
    var s = get('amadex', null);
    if (!s || typeof s !== 'object') s = {};
    if (!s.answered || typeof s.answered !== 'object') s.answered = {};
    if (!s.sets || typeof s.sets !== 'object') s.sets = {};
    return s;
  }
  function saveAmadex(s) {
    var keys = Object.keys(s.sets).sort();
    while (keys.length > 30) { delete s.sets[keys.shift()]; }
    set('amadex', s);
  }

  function weekStart() {
    var t = nowDate();
    return new Date(t.getFullYear(), t.getMonth(), t.getDate() - 7).getTime();
  }
  function wrongThisWeek(s, list) {
    var from = weekStart();
    var out = [];
    list.forEach(function (q) {
      var a = s.answered[q.id];
      if (a && a.ok === false && (a.ts || 0) >= from) out.push({ q: q, a: a });
    });
    out.sort(function (x, y) { return (y.a.ts || 0) - (x.a.ts || 0); });
    return out;
  }

  function todaySet(s, list) {
    var key = dayKey();
    var st = s.sets[key];
    if (st && st.ids && st.ids.length) return st;
    var need = dailyTarget();
    var pool = list.filter(function (q) { return !s.answered[q.id]; });
    if (!pool.length) { s.answered = {}; pool = list.slice(); }
    var picked = shuffled(pool).slice(0, need);
    if (picked.length < need) {
      var extra = list.filter(function (q) { return picked.indexOf(q) < 0; });
      extra.sort(function (a, b) {
        return ((s.answered[a.id] || {}).ts || 0) - ((s.answered[b.id] || {}).ts || 0);
      });
      picked = picked.concat(extra.slice(0, need - picked.length));
    }
    st = { ids: picked.map(function (q) { return q.id; }), index: 0, answers: {} };
    s.sets[key] = st;
    saveAmadex(s);
    return st;
  }

  function setDone(st) {
    var n = 0;
    st.ids.forEach(function (id) { if (has(st.answers, id)) n++; });
    return n;
  }
  function setScore(st, list) {
    var c = 0;
    st.ids.forEach(function (id) {
      var q = bankQ(list, id);
      if (q && st.answers[id] === q.correct) c++;
    });
    return c;
  }

  function renderAmadex() {
    setBar('Amadex', true);
    var list = amadexBank();
    var s = amadexState();
    var html = '<div class="chead"><h1>Amadex</h1><span class="ar">بنك الأسئلة</span>' +
      '<span class="pages">' + list.length + ' سؤال</span></div>';

    if (isSaturday()) {
      var wrong = wrongThisWeek(s, list);
      html += '<div class="soon-box"><div class="big">' + wrong.length + '</div>' +
        '<div class="cap">' + (wrong.length ? 'سؤال غلطت فيهم الأسبوع ده.' : 'مفيش غلطات الأسبوع ده.') + '</div></div>' +
        '<a class="primary" href="#/amadex/review">افتح مراجعة السبت</a>';
      app.innerHTML = html;
      return;
    }

    var st = todaySet(s, list);
    var total = st.ids.length;
    var done = setDone(st);
    var left = total - done;
    var score = setScore(st, list);
    html += '<div class="soon-box"><div class="big">' + left + '</div>' +
      '<div class="cap">' + (left ? 'فاضل النهاردة ' + left + ' سؤال من ' + total + '.' : 'خلصت النهاردة: ' + score + ' من ' + total + '.') + '</div></div>' +
      '<a class="primary" href="#/amadex/today">' +
      (done === 0 ? 'ابدأ أسئلة النهاردة' : (left ? 'كمّل النهاردة' : 'شوف نتيجتك')) + '</a>';
    app.innerHTML = html;
  }

  function renderAmadexRun(kind) {
    var list = amadexBank();
    var s = amadexState();
    var st;
    if (kind === 'today') {
      st = todaySet(s, list);
    } else {
      if (!s.review || s.review.day !== dayKey()) {
        var ids = wrongThisWeek(s, list).map(function (w) { return w.q.id; });
        s.review = { day: dayKey(), ids: ids, index: 0, answers: {} };
        saveAmadex(s);
      }
      st = s.review;
    }
    var total = st.ids.length;
    if (!total) {
      setBar(kind === 'today' ? 'Amadex · النهاردة' : 'مراجعة السبت', true);
      app.innerHTML = '<div class="soon-box"><div class="cap">' +
        (kind === 'today' ? 'مفيش أسئلة في البنك لسه.' : 'مفيش أسئلة غلطت فيها الأسبوع ده.') +
        '</div></div>' + '<a class="primary" href="#/amadex">ارجع للـ Amadex</a>';
      return;
    }
    if (setDone(st) >= total) { renderAmadexDone(st, list, s, kind); return; }

    setBar(kind === 'today' ? 'Amadex · النهاردة' : 'Amadex · المراجعة', true);
    st.index = clamp(st.index || 0, 0, total - 1);
    while (st.index < total - 1 && has(st.answers, st.ids[st.index])) st.index++;

    app.innerHTML = '<div class="cbar"><span id="qpos"></span><b id="qscore"></b></div>' +
      '<div class="cprog"><i id="eprog"></i></div>' +
      '<div id="qbody"></div>' +
      '<div class="nav2"><button class="navbtn" id="prev" type="button">السابق</button>' +
      '<button class="navbtn gold" id="next" type="button">التالي</button></div>';

    var body = document.getElementById('qbody');
    var qpos = document.getElementById('qpos');
    var qscore = document.getElementById('qscore');
    var eprog = document.getElementById('eprog');
    var prev = document.getElementById('prev');
    var next = document.getElementById('next');

    function draw() {
      var q = bankQ(list, st.ids[st.index]);
      var answered = has(st.answers, q.id);
      var picked = answered ? st.answers[q.id] : -1;
      var opts = q.options.map(function (o, k) {
        var cls = 'opt', mark = '';
        if (answered) {
          if (k === q.correct) { cls += ' ok'; mark = ' ✓'; }
          else if (k === picked) { cls += ' bad'; mark = ' ✕'; }
        }
        return '<button class="' + cls + '" type="button" data-k="' + k + '"' +
          (answered ? ' disabled' : '') + '>' + escT(o) + '<span class="mk">' + mark + '</span></button>';
      }).join('');

      var why = '';
      if (answered) {
        var right = picked === q.correct;
        var w = whyText(q);
        why = '<div class="why ' + (right ? 'good' : 'bad') + '">' +
          '<span class="verdict">' + (right ? 'صح' : 'غلط — الصح: ' + escT(q.options[q.correct])) + '</span>' +
          (w ? escT(w) : '') + '</div>';
      }

      body.innerHTML = '<div class="qtext">' + escT(q.question) + '</div>' + opts + why;
      qpos.textContent = 'سؤال ' + (st.index + 1) + ' من ' + total;
      qscore.textContent = 'نتيجتك: ' + setScore(st, list);
      eprog.style.width = (((st.index + (answered ? 1 : 0)) / total) * 100) + '%';
      prev.disabled = st.index === 0;
      next.disabled = !answered;
      next.textContent = (st.index === total - 1) ? 'النتيجة' : 'التالي';

      Array.prototype.forEach.call(body.querySelectorAll('.opt'), function (b) {
        b.addEventListener('click', function () {
          var k = parseInt(b.getAttribute('data-k'), 10);
          if (has(st.answers, q.id)) return;
          st.answers[q.id] = k;
          s.answered[q.id] = { ok: k === q.correct, ts: Date.now(), day: dayKey(), pick: k };
          saveAmadex(s);
          draw();
        });
      });
    }

    prev.addEventListener('click', function () {
      if (st.index > 0) { st.index--; saveAmadex(s); draw(); }
    });
    next.addEventListener('click', function () {
      var q = bankQ(list, st.ids[st.index]);
      if (!has(st.answers, q.id)) return;
      if (st.index === total - 1) { saveAmadex(s); renderAmadexDone(st, list, s, kind); }
      else { st.index++; saveAmadex(s); draw(); }
    });

    draw();
  }

  function renderAmadexDone(st, list, s, kind) {
    setBar(kind === 'today' ? 'Amadex · النتيجة' : 'Amadex · نتيجة المراجعة', true);
    var total = st.ids.length;
    var correct = setScore(st, list);
    var pct = Math.round((correct / total) * 100);
    var missed = st.ids.filter(function (id) {
      var q = bankQ(list, id);
      return q && st.answers[id] !== q.correct;
    });
    var msg = pct === 100 ? 'كلهم صح.'
      : pct >= 85 ? 'ممتاز. راجع اللي فاتك بس.'
      : pct >= 60 ? 'كويس. اللي فاتك محتاج مراجعة سريعة.'
      : 'راجع اللي غلطت فيه، وبعدها أعد الأسئلة دي.';

    var html = '<div class="scorebig">' + correct + ' <span>من ' + total + '</span></div>' +
      '<div class="scoreline">' + pct + '% · ' + (total - missed.length) + ' صح، ' + missed.length + ' غلط</div>' +
      '<div class="verdictmsg">' + escT(msg) + '</div>';

    if (missed.length) {
      html += '<div class="missed"><h3>اللي فاتك</h3>' + missed.map(function (id) {
        var q = bankQ(list, id);
        var picked = st.answers[id];
        return '<div class="mcard">' +
          '<div class="mq">' + escT(q.question) + '</div>' +
          '<div class="ma you">إجابتك: ' + escT(q.options[picked] || '—') + '</div>' +
          '<div class="ma right">الصح: ' + escT(q.options[q.correct]) + '</div>' +
          (whyText(q) ? '<div class="mw">' + escT(whyText(q)) + '</div>' : '') +
          '</div>';
      }).join('') + '</div>';
    }

    html += '<a class="primary" href="#/amadex">ارجع للـ Amadex</a>';
    app.innerHTML = html;
  }

  function renderAmadexReview() {
    setBar('مراجعة السبت', true);
    var list = amadexBank();
    var s = amadexState();
    var wrong = wrongThisWeek(s, list);
    var html = '<div class="chead"><h1>مراجعة السبت</h1><span class="ar">اللي غلطت فيه</span>' +
      '<span class="pages">' + wrong.length + ' سؤال</span></div>';
    if (!wrong.length) {
      app.innerHTML = html + '<div class="soon-box"><div class="cap">مفيش أسئلة غلطت فيها الأسبوع ده.</div></div>' +
        '<a class="primary" href="#/amadex">ارجع للـ Amadex</a>';
      return;
    }
    html += '<a class="primary" href="#/amadex/review/run">أعد الأسئلة دي</a>' +
      '<div class="missed">' + wrong.map(function (w) {
        var q = w.q;
        return '<div class="mcard">' +
          '<div class="mq">' + escT(q.question) + '</div>' +
          '<div class="ma you">إجابتك: ' + escT(q.options[w.a.pick] || '—') + '</div>' +
          '<div class="ma right">الصح: ' + escT(q.options[q.correct]) + '</div>' +
          (whyText(q) ? '<div class="mw">' + escT(whyText(q)) + '</div>' : '') +
          '</div>';
      }).join('') + '</div>';
    app.innerHTML = html;
  }

  /* ---------------- Recalls: other files ---------------- */
  function renderRecalls() {
    setBar('Recalls', true);
    app.innerHTML = '<div class="chead"><h1>Recalls</h1><span class="ar">ملفات تانية</span></div>' +
      '<div class="soon-box">' +
      '<div class="big">0</div>' +
      '</div>';
  }

  /* ---------------- chapter: lesson ---------------- */
  function playerHtml(l) {
    var chips = RATES.map(function (r) {
      return '<button class="spd" type="button" data-rate="' + r + '" aria-pressed="' + (r === rate) + '">' + r + '×</button>';
    }).join('');
    return '<section class="player" data-pid="' + l.id + '">' +
      '<div class="phead"><div><div class="ptitle">' + escT(l.title) + '</div>' +
      '<div class="psub">' + escT(l.desc) + '</div></div>' +
      '<div class="pdur">' + escT(l.dur) + '</div></div>' +
      '<div class="pbadge" hidden>الصوت مش جاهز</div>' +
      '<div class="seek" role="slider" tabindex="0" aria-label="مقدّم التشغيل — ' + esc(l.title) + '" ' +
      'aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<div class="track"><div class="fill"></div><div class="knob"></div></div></div>' +
      '<div class="times"><span class="tcur">0:00</span><span class="tdur">' + escT(l.dur) + '</span></div>' +
      '<div class="controls">' +
      '<button class="cbtn" type="button" data-act="back" aria-label="ارجع 20 ثانية">−20</button>' +
      '<button class="cbtn play" type="button" data-act="toggle" aria-label="تشغيل">▶</button>' +
      '<button class="cbtn" type="button" data-act="fwd" aria-label="قدّم 20 ثانية">+20</button>' +
      '</div>' +
      '<div class="speeds"><span class="lbl">السرعة</span>' + chips + '</div>' +
      '<div class="resume" hidden><span class="rtext"></span>' +
      '<button class="rbtn" type="button" data-act="zero">من الأول</button></div>' +
      '</section>';
  }

  function sixList(d, lesson) {
    var qs = lesson ? lesson.six : d.six;
    var as = lesson ? lesson.sixa : null;
    return '<ol class="six">' + qs.map(function (q, i) {
      var ans = (as && as[i])
        ? '<details class="ans"><summary>الإجابة</summary><div class="atxt">' + escT(as[i]) + '</div></details>'
        : '';
      return '<li><span class="n">' + (i + 1) + '</span><span class="t">' + escT(q) + ans + '</span></li>';
    }).join('') + '</ol>';
  }

  function sixHtml(d) {
    return '<h2 class="sec">الأسئلة الستة اللي الدرس خلص بيها</h2>' +
      '<p class="hint">نفس الأسئلة اللي في آخر الصوت. جاوبهم قبل ما تسمع الجزء التاني.</p>' +
      sixList(d, null);
  }

  function partTextHtml(lesson) {
    if (!lesson.text) return '';
    return '<details class="ptext"><summary>نص الجزء</summary>' +
      '<div class="ptxt">' + escT(lesson.text) + '</div></details>';
  }

  function partSixHtml(lesson) {
    return '<h3 class="sec part">الأسئلة الستة اللي الجزء ده خلص بيها</h3>' +
      '<p class="hint">نفس الأسئلة اللي في آخر الجزء. جاوبهم قبل ما تسمع اللي بعده، وبعدين افتح الإجابة.</p>' +
      sixList(null, lesson);
  }

  function continueHtml(d, ch) {
    var ex = get('exam.' + ch.id, null);
    var nq = d.exam.length;
    var examSub = (ex && ex.finished) ? ('نتيجتك ' + scoreOf(d, ex) + ' من ' + nq) : (nq + ' سؤال، تصحيح فوري');
    var pos = get('cards.' + ch.id + '.pos', 0);
    var nc = d.cards.length;
    var cardsSub = pos > 0 ? ('واقف عند كارت ' + (pos + 1) + ' من ' + nc) : (nc + ' كارت');
    return '<h2 class="sec">كمّل الفصل</h2>' +
      '<div class="rows">' +
      '<a class="row" href="#/' + ch.id + '/summary"><span class="ic">' + ICONS.doc + '</span><span class="rt"><b>ملخص الفصل</b>' +
      '<span>' + d.summary.pages + ' صفحات PDF، عربي</span></span><span class="go">›</span></a>' +
      '<a class="row" href="#/' + ch.id + '/cards"><span class="ic">' + ICONS.cards + '</span><span class="rt"><b>الكروت</b>' +
      '<span>' + escT(cardsSub) + '</span></span><span class="go">›</span></a>' +
      '<a class="row" href="#/' + ch.id + '/exam"><span class="ic">' + ICONS.check + '</span><span class="rt"><b>الامتحان</b>' +
      '<span>' + escT(examSub) + '</span></span><span class="go">›</span></a>' +
      '</div>';
  }

  function renderLesson(ch) {
    var d = chData(ch.id);
    setBar('الدرس · ' + ch.en, true);
    var n = d.lessons.length;
    var count = n === 2 ? 'جزئين' : (n >= 11 ? n + ' جزء' : n + ' أجزاء');
    var hint = n === 2
      ? 'جزئين، بالمصري. أول ما تشغّل واحد، التاني بيقف لوحده.'
      : count + '، بالمصري. أول ما تشغّل جزء، الباقي بيقف لوحده.';
    var html = tabsHtml(ch, 'lesson') + chapterHead(ch) +
      '<h2 class="sec">الدرس الصوتي</h2>' +
      '<p class="hint">' + hint + '</p>' +
      d.lessons.map(function (l) {
        return playerHtml(l) + partTextHtml(l) + (l.six ? partSixHtml(l) : '');
      }).join('') +
      (d.six ? sixHtml(d) : '') + continueHtml(d, ch);
    app.innerHTML = html;
    mountPlayers(ch);
  }

  function mountPlayers(ch) {
    players.forEach(function (p) { p.ui = null; });
    var mine = playersOf(ch.id);
    var secs = app.querySelectorAll('.player');
    Array.prototype.forEach.call(secs, function (sec) {
      var p = byId(mine, sec.getAttribute('data-pid'));
      if (!p) return;
      var ui = {
        root: sec,
        fill: sec.querySelector('.fill'),
        knob: sec.querySelector('.knob'),
        cur: sec.querySelector('.tcur'),
        dur: sec.querySelector('.tdur'),
        durChip: sec.querySelector('.pdur'),
        play: sec.querySelector('[data-act="toggle"]'),
        badge: sec.querySelector('.pbadge'),
        seek: sec.querySelector('.seek'),
        chips: Array.prototype.slice.call(sec.querySelectorAll('.spd')),
        resume: sec.querySelector('.resume'),
        rtext: sec.querySelector('.rtext')
      };
      p.ui = ui;

      sec.addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('button') : null;
        if (!b) return;
        var act = b.getAttribute('data-act');
        var r = b.getAttribute('data-rate');
        if (r) { setRate(parseFloat(r)); return; }
        if (act === 'toggle') toggle(p);
        else if (act === 'back') seekBy(p, -20);
        else if (act === 'fwd') seekBy(p, 20);
        else if (act === 'zero') {
          try { p.el.currentTime = 0; } catch (e) {}
          p.resumeAt = null;
          set(audioKey(p), 0);
          paint(p);
        }
      });

      var dragging = false;
      function ratioAt(clientX) {
        var r = sec.querySelector('.track').getBoundingClientRect();
        if (!r.width) return 0;
        return (clientX - r.left) / r.width;
      }
      ui.seek.addEventListener('pointerdown', function (ev) {
        dragging = true;
        try { ui.seek.setPointerCapture(ev.pointerId); } catch (e) {}
        setRatio(p, ratioAt(ev.clientX));
      });
      ui.seek.addEventListener('pointermove', function (ev) {
        if (dragging) setRatio(p, ratioAt(ev.clientX));
      });
      ui.seek.addEventListener('pointerup', function (ev) {
        dragging = false;
        try { ui.seek.releasePointerCapture(ev.pointerId); } catch (e) {}
      });
      ui.seek.addEventListener('pointercancel', function () { dragging = false; });
      ui.seek.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
          ev.preventDefault();
          seekBy(p, ev.key === 'ArrowLeft' ? -5 : 5);
        }
      });

      paint(p);
    });
  }

  /* ---------------- cards ---------------- */
  function renderCards(ch) {
    var d = chData(ch.id);
    var CARDS = d.cards;
    setBar('الكروت · ' + ch.en, true);
    var n = CARDS.length;
    var i = clamp(get('cards.' + ch.id + '.pos', 0) | 0, 0, n - 1);
    var revealed = false;

    app.innerHTML = tabsHtml(ch, 'cards') +
      '<div class="cbar"><span id="pos"></span><b id="pct"></b></div>' +
      '<div class="cprog"><i id="cprogfill"></i></div>' +
      '<div class="flash" id="flash" role="button" tabindex="0" aria-live="polite"></div>' +
      '<p class="hint center" id="chint">دوس على الكارت تشوف الإجابة</p>' +
      '<div class="nav2"><button class="navbtn" id="prev" type="button">السابق</button>' +
      '<button class="navbtn gold" id="next" type="button">التالي</button></div>' +
      '<p class="hint center small" id="ctail">مكانك محفوظ: لو قفلت التطبيق وفتحته تاني هتكمل من نفس الكارت.</p>';

    var flash = document.getElementById('flash');
    var pos = document.getElementById('pos');
    var pct = document.getElementById('pct');
    var fill = document.getElementById('cprogfill');
    var prev = document.getElementById('prev');
    var next = document.getElementById('next');
    var chint = document.getElementById('chint');
    var ctail = document.getElementById('ctail');

    function draw() {
      var c = CARDS[i];
      flash.innerHTML = '<div class="fq">' + escT(c.front) + '</div>' +
        (revealed
          ? '<div class="fa">' + escT(c.back) + '</div>'
          : '<div class="tap">اضغط على الكارت للإجابة</div>');
      pos.textContent = 'كارت ' + (i + 1) + ' من ' + n;
      pct.textContent = Math.round(((i + 1) / n) * 100) + '%';
      fill.style.width = ((i + 1) / n * 100) + '%';
      prev.disabled = i === 0;
      next.disabled = i === n - 1;
      chint.textContent = revealed ? 'دوس تاني تقلب الكارت' : 'دوس على الكارت تشوف الإجابة';
      if (i === n - 1) {
        chint.innerHTML = 'دي آخر كارت. <a href="#/' + ch.id + '/exam">افتح الامتحان</a> واختبر نفسك.';
      }
      set('cards.' + ch.id + '.pos', i);
    }

    function flip() { revealed = !revealed; draw(); }

    flash.addEventListener('click', flip);
    flash.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); flip(); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); step(1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); step(-1); }
    });
    function step(d) {
      var nx = clamp(i + d, 0, n - 1);
      if (nx !== i) { i = nx; revealed = false; draw(); }
    }
    prev.addEventListener('click', function () { step(-1); });
    next.addEventListener('click', function () { step(1); });

    draw();
    ctail.hidden = false;
  }

  /* ---------------- exam ---------------- */
  function loadExam(ch) {
    var s = get('exam.' + ch.id, null);
    if (!s || typeof s !== 'object') s = {};
    if (!s.answers || typeof s.answers !== 'object') s.answers = {};
    if (typeof s.index !== 'number') s.index = 0;
    s.finished = !!s.finished;
    return s;
  }
  function saveExam(ch, s) { set('exam.' + ch.id, s); }
  function scoreOf(d, s) {
    var c = 0;
    d.exam.forEach(function (q) { if (s.answers[q.id] === q.correct) c++; });
    return c;
  }

  function renderExam(ch) {
    var d = chData(ch.id);
    var QS = d.exam;
    setBar('الامتحان · ' + ch.en, true);
    var s = loadExam(ch);
    if (s.finished) return renderResults(ch, s);

    var n = QS.length;
    s.index = clamp(s.index, 0, n - 1);
    app.innerHTML = tabsHtml(ch, 'exam') +
      '<div class="cbar"><span id="qpos"></span><b id="qscore"></b></div>' +
      '<div class="cprog"><i id="eprog"></i></div>' +
      '<div id="qbody"></div>' +
      '<div class="nav2"><button class="navbtn" id="prev" type="button">السابق</button>' +
      '<button class="navbtn gold" id="next" type="button">التالي</button></div>';

    var body = document.getElementById('qbody');
    var qpos = document.getElementById('qpos');
    var qscore = document.getElementById('qscore');
    var eprog = document.getElementById('eprog');
    var prev = document.getElementById('prev');
    var next = document.getElementById('next');

    function draw() {
      var q = QS[s.index];
      var answered = Object.prototype.hasOwnProperty.call(s.answers, String(q.id));
      var picked = answered ? s.answers[q.id] : -1;
      var opts = q.options.map(function (o, k) {
        var cls = 'opt', mark = '';
        if (answered) {
          if (k === q.correct) { cls += ' ok'; mark = ' ✓'; }
          else if (k === picked) { cls += ' bad'; mark = ' ✕'; }
        }
        return '<button class="' + cls + '" type="button" data-k="' + k + '"' +
          (answered ? ' disabled' : '') + '>' + escT(o) + '<span class="mk">' + mark + '</span></button>';
      }).join('');

      var why = '';
      if (answered) {
        var right = picked === q.correct;
        why = '<div class="why ' + (right ? 'good' : 'bad') + '">' +
          '<span class="verdict">' + (right ? 'صح' : 'غلط — الصح: ' + escT(q.options[q.correct])) + '</span>' +
          escT(q.why) + '</div>';
      }

      body.innerHTML = '<div class="qtext">' + escT(q.question) + '</div>' + opts + why;
      qpos.textContent = 'سؤال ' + (s.index + 1) + ' من ' + n;
      qscore.textContent = 'نتيجتك: ' + scoreOf(d, s);
      eprog.style.width = (((s.index + (answered ? 1 : 0)) / n) * 100) + '%';
      prev.disabled = s.index === 0;
      next.disabled = !answered;
      next.textContent = (s.index === n - 1) ? 'النتيجة' : 'التالي';

      Array.prototype.forEach.call(body.querySelectorAll('.opt'), function (b) {
        b.addEventListener('click', function () {
          var k = parseInt(b.getAttribute('data-k'), 10);
          if (Object.prototype.hasOwnProperty.call(s.answers, String(q.id))) return;
          s.answers[q.id] = k;
          saveExam(ch, s);
          draw();
        });
      });
    }

    prev.addEventListener('click', function () {
      if (s.index > 0) { s.index--; saveExam(ch, s); draw(); }
    });
    next.addEventListener('click', function () {
      var q = QS[s.index];
      if (!Object.prototype.hasOwnProperty.call(s.answers, String(q.id))) return;
      if (s.index === n - 1) { s.finished = true; saveExam(ch, s); renderResults(ch, s); }
      else { s.index++; saveExam(ch, s); draw(); }
    });

    draw();
  }

  function renderResults(ch, s) {
    var d = chData(ch.id);
    var QS = d.exam;
    setBar('النتيجة · ' + ch.en, true);
    var n = QS.length;
    var correct = scoreOf(d, s);
    var pct = Math.round((correct / n) * 100);
    var missed = QS.filter(function (q) { return s.answers[q.id] !== q.correct; });

    var msg = pct === 100 ? 'كلهم صح. الشابتر ده تمام.'
      : pct >= 85 ? 'ممتاز. راجع اللي فاتك بس.'
      : pct >= 60 ? 'كويس. اللي فاتك محتاج مراجعة سريعة.'
      : 'راجع الكروت تاني، وبعدها أعيد الامتحان.';

    var html = tabsHtml(ch, 'exam') +
      '<div class="scorebig">' + correct + ' <span>من ' + n + '</span></div>' +
      '<div class="scoreline">' + pct + '% · ' + (n - missed.length) + ' صح، ' + missed.length + ' غلط</div>' +
      '<div class="verdictmsg">' + escT(msg) + '</div>';

    if (missed.length) {
      html += '<div class="missed"><h3>اللي فاتك</h3>';
      missed.forEach(function (q) {
        var picked = s.answers[q.id];
        html += '<div class="mcard">' +
          '<div class="mq">' + escT(q.question) + '</div>' +
          '<div class="ma you">إجابتك: ' + escT(q.options[picked] || '—') + '</div>' +
          '<div class="ma right">الصح: ' + escT(q.options[q.correct]) + '</div>' +
          '<div class="mw">' + escT(q.why) + '</div>' +
          '</div>';
      });
      html += '</div>';
    }

    html += '<button class="primary" id="restart" type="button">أعد الامتحان</button>' +
      '<a class="ghost" href="#/' + ch.id + '/cards">ارجع للكروت</a>' +
      '<p class="hint center small">نتيجتك وإجاباتك محفوظة. لو قفلت التطبيق وفتحته هتلاقيها زي ما هي.</p>';

    app.innerHTML = html;
    document.getElementById('restart').addEventListener('click', function () {
      saveExam(ch, { answers: {}, index: 0, finished: false });
      renderExam(ch);
    });
  }

  /* ---------------- summary ---------------- */
  function renderSummary(ch) {
    setBar('الملخص · ' + ch.en, true);
    var s = chData(ch.id).summary;
    var grid = s.images.map(function (src, i) {
      return '<a class="ptile" href="' + esc(s.pdf) + '#page=' + (i + 1) + '" target="_blank" rel="noopener">' +
        '<img src="' + esc(src) + '" alt="صفحة ' + (i + 1) + '" loading="lazy" width="760" height="1075">' +
        '<span class="pnum">' + (i + 1) + '</span></a>';
    }).join('');

    app.innerHTML = tabsHtml(ch, 'summary') +
      '<h2 class="sec">ملخص الفصل</h2>' +
      '<p class="hint">' + s.pages + ' صفحات، عربي من اليمين للشمال. دوس على أي صفحة تفتحها بحجمها الكامل، وتعمل زوم بإيدك.</p>' +
      '<a class="primary" href="' + esc(s.pdf) + '" target="_blank" rel="noopener">افتح الملخص كامل (PDF)</a>' +
      '<div class="pages-grid">' + grid + '</div>';
  }

  /* ---------------- coming soon chapter ---------------- */
  function renderSoon(ch) {
    setBar(ch.en, true);
    app.innerHTML = chapterHead(ch) +
      '<div class="soon-box">' +
      '<div class="big">' + ch.pages + '</div>' +
      '<div class="cap">صفحة في الشابتر ده.</div>' +
      '<div style="margin-top:14px">' +
      '<div class="soon-row"><span class="ic">' + ICONS.audio + '</span><span>الدروس الصوتية</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.doc + '</span><span>ملخص الفصل</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.cards + '</span><span>الكروت</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.check + '</span><span>الامتحان</span><span class="tag">قريبًا</span></div>' +
      '</div></div>' +
      '<a class="primary" href="#/lectures">المحاضرات</a>';
  }

  function renderNotFound() {
    setBar('مش موجود', true);
    app.innerHTML = '<div class="soon-box"><div class="cap">الصفحة دي مش موجودة.</div></div>' +
      '<a class="primary" href="#/">الرئيسية</a>';
  }


  /* ---------------- boot ---------------- */
  function render() {
    players.forEach(function (p) { p.ui = null; });
    window.scrollTo(0, 0);
    var p = route();
    if (p.length === 0) { renderHome(); paintDock(); return; }
    if (p[0] === 'lectures') { renderLectures(); paintDock(); return; }
    if (p[0] === 'amadex') {
      if (p[1] === 'today') { renderAmadexRun('today'); paintDock(); return; }
      if (p[1] === 'review') {
        if (p[2] === 'run') renderAmadexRun('review');
        else renderAmadexReview();
        paintDock(); return;
      }
      renderAmadex(); paintDock(); return;
    }
    if (p[0] === 'recalls') { renderRecalls(); paintDock(); return; }
    var ch = D.chapters.filter(function (c) { return c.id === p[0]; })[0];
    if (!ch) { renderNotFound(); paintDock(); return; }
    if (ch.ready && chData(ch.id)) {
      var tab = p[1] || 'lesson';
      if (tab === 'lesson') renderLesson(ch);
      else if (tab === 'cards') renderCards(ch);
      else if (tab === 'exam') renderExam(ch);
      else if (tab === 'summary') renderSummary(ch);
      else renderNotFound();
    } else {
      renderSoon(ch);
    }
    paintDock();
  }

  if (!location.hash) location.replace(location.pathname + location.search + '#/');

  (function seedHistory() {
    var p = route();
    if (!p.length) return;
    var parent = parentHash();
    if (!parent || parent === location.hash) return;
    try {
      history.replaceState(null, '', parent);
      history.pushState(null, '', '#/' + p.join('/'));
    } catch (e) {}
  })();

  render();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
