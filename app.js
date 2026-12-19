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

  var E = D.ethics;
  var CARDS = E.cards;
  var QS = E.exam;

  /* ---------------- audio players (persist across routes) ---------------- */
  var rate = get('rate', 1);
  if (RATES.indexOf(rate) < 0) rate = 1;

  var mediaHost = document.getElementById('mediaHost');
  var players = E.lessons.map(function (l) {
    var el = new Audio();
    el.preload = 'metadata';
    el.src = l.src;
    el.playbackRate = rate;
    el.setAttribute('playsinline', '');
    if (mediaHost) mediaHost.appendChild(el);   // stays in the document across routes
    return { id: l.id, lesson: l, el: el, ui: null, resumeAt: null, lastSave: 0 };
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
    set('audio.' + p.id, Math.floor(p.el.currentTime || 0));
  }

  players.forEach(function (p) {
    var el = p.el;

    el.addEventListener('loadedmetadata', function () {
      if (p.resumeAt === null) {
        var saved = get('audio.' + p.id, 0);
        if (saved > 5 && (!el.duration || saved < el.duration - 8)) {
          try { el.currentTime = saved; } catch (e) {}
          p.resumeAt = saved;
        }
      }
      paint(p);
    });

    el.addEventListener('timeupdate', function () { savePos(p); paint(p); paintDock(); });

    el.addEventListener('play', function () {
      players.forEach(function (o) { if (o !== p) o.el.pause(); });
      paint(p); paintDock();
    });

    el.addEventListener('pause', function () {
      p.lastSave = 0; savePos(p);
      paint(p); paintDock();
    });

    el.addEventListener('ended', function () {
      set('audio.' + p.id, 0);
      p.resumeAt = null;
      paint(p); paintDock();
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
    set('audio.' + p.id, Math.floor(t));
    if (p.resumeAt !== null && t < p.resumeAt - 2) p.resumeAt = null;
    paint(p);
  }

  function setRatio(p, ratio) {
    var el = p.el;
    var dur = (isFinite(el.duration) && el.duration > 0) ? el.duration : 0;
    if (!dur) return;
    var t = clamp(ratio, 0, 1) * dur;
    try { el.currentTime = t; } catch (e) {}
    set('audio.' + p.id, Math.floor(t));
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

  /* ---------------- dock ---------------- */
  function playing() {
    for (var i = 0; i < players.length; i++) if (!players[i].el.paused) return players[i];
    return null;
  }

  function paintDock() {
    var cur = playing();
    var parts = route();
    var onLesson = parts[0] === 'ethics' && (parts.length === 1 || parts[1] === 'lesson');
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
    if (route()[0] === 'ethics') location.hash = '#/ethics';
    else location.hash = '#/ethics';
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
    return '<div class="chead"><h1>' + esc(ch.en) + '</h1>' +
      '<span class="ar">' + esc(ch.ar) + '</span>' +
      '<span class="pages">' + ch.pages + ' صفحة</span></div>';
  }

  function tabsHtml(active) {
    var items = [
      ['lesson', 'الدرس', '#/ethics'],
      ['cards', 'الكروت', '#/ethics/cards'],
      ['exam', 'الامتحان', '#/ethics/exam'],
      ['summary', 'الملخص', '#/ethics/summary']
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
      '<div class="body"><div class="nm">' + esc(s.en) + '</div>' +
      '<div class="ar">' + esc(s.ar) + '</div>' +
      (s.sub ? '<div class="sub">' + esc(s.sub) + '</div>' : '') +
      '</div>' +
      '<div class="meta"><span class="pages">' + esc(s.meta) + '</span>' +
      '<span class="badge">' + esc(s.badge) + '</span></div>' +
      '</a></li>';
  }

  function installHtml() {
    return '<h2 class="sec">ثبّت التطبيق</h2>' +
      '<p class="hint">الأندرويد: من قايمة كروم اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».<br>' +
      'الآيفون: من سفاري، زرار المشاركة ← «إضافة إلى الشاشة الرئيسية».</p>' +
      '<button class="ghost" id="installBtn" type="button" hidden>ثبّت التطبيق</button>' +
      '<p class="hint small">التطبيق بيحفظ مكانك في الكروت وإجابات الامتحان على الجهاز ده، وبيشتغل من غير نت بعد أول فتحة.</p>';
  }

  function renderHome() {
    setBar('AMC', false);
    var ready = readyCount();
    var html = '<div class="hero"><h1>AMC</h1><p>المعلم الخصوصي · مراجعة الشباتر</p></div>' +
      '<p class="lead">ابدأ من هنا.</p>' +
      '<ul class="chapters">' +
      sectionCard({
        id: 'lectures', en: 'AMC LECTURES', ar: 'المحاضرات', ready: true,
        sub: ready ? 'شابتر جاهز من ' + D.chapters.length + '. الباقي بيتجهز واحد ورا التاني.'
                   : 'الدروس الصوتية والكروت والامتحانات.',
        meta: D.chapters.length + ' شباتر', badge: 'جاهز'
      }) +
      sectionCard({
        id: 'amadex', en: 'Amadex', ar: 'بنك الأسئلة', ready: false,
        sub: '20 سؤال في اليوم، ومراجعة السبت.', meta: '0 سؤال', badge: 'قريبًا'
      }) +
      sectionCard({
        id: 'recalls', en: 'Recalls', ar: 'ملفات تانية', ready: false,
        sub: 'ملفات تضيفها إنت بعدين.', meta: '0 ملف', badge: 'فاضي'
      }) +
      '</ul>' + installHtml();
    app.innerHTML = html;
    wireInstall();
  }

  /* ---------------- AMC LECTURES: the chapter list ---------------- */
  function homeSub(ch) {
    if (!ch.ready) return '';
    var ex = get('exam.ethics', null);
    var pos = get('cards.ethics.pos', 0);
    if (ex && ex.finished) return 'امتحانك: ' + scoreOf(ex) + ' من ' + QS.length;
    if (pos > 0) return 'واقف عند كارت ' + (pos + 1) + ' من ' + CARDS.length;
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

    html += '<p class="lead">' + (ready === D.chapters.length
      ? 'كل الشباتر جاهزة.'
      : (ready ? 'شابتر جاهز من ' + D.chapters.length + '. الباقي بيتجهز واحد ورا التاني.'
               : 'الشباتر لسه بتتجهز. أول ما ينزل شابتر هيظهر هنا.')) + '</p>' +
      '<ul class="chapters">';

    D.chapters.forEach(function (ch) {
      var sub = homeSub(ch);
      html += '<li><a class="chap ' + (ch.ready ? 'ready' : 'soon') + '" href="#/' + ch.id + '">' +
        '<div class="body"><div class="nm">' + esc(ch.en) + '</div>' +
        '<div class="ar">' + esc(ch.ar) + '</div>' +
        (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') +
        '</div>' +
        '<div class="meta"><span class="pages">' + ch.pages + ' صفحة</span>' +
        '<span class="badge">' + (ch.ready ? 'جاهز' : 'قريبًا') + '</span></div>' +
        '</a></li>';
    });

    html += '</ul>';
    app.innerHTML = html;
  }

  /* ---------------- Amadex: question bank ---------------- */
  function renderAmadex() {
    setBar('Amadex', true);
    app.innerHTML = '<div class="chead"><h1>Amadex</h1><span class="ar">بنك الأسئلة</span></div>' +
      '<div class="soon-box">' +
      '<div class="big">0</div>' +
      '<div class="cap">سؤال لسه. بنك الأسئلة بيتجهز.</div>' +
      '<div style="margin-top:14px">' +
      '<div class="soon-row"><span class="ic">' + ICONS.check + '</span><span>20 سؤال في اليوم</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.check + '</span><span>5 أسئلة أيام الأربع والخميس والجمعة</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.cards + '</span><span>متابعة الصح والغلط</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.doc + '</span><span>مراجعة السبت للي غلطت فيه</span><span class="tag">قريبًا</span></div>' +
      '</div></div>' +
      '<p class="hint">أول ما بنك الأسئلة ينزل، هتلاقيه هنا: تحل الست بتاعت اليوم، وتعرف صح ولا غلط على طول، والسبت بتراجع اللي غلطت فيه.</p>';
  }

  /* ---------------- Recalls: other files ---------------- */
  function renderRecalls() {
    setBar('Recalls', true);
    app.innerHTML = '<div class="chead"><h1>Recalls</h1><span class="ar">ملفات تانية</span></div>' +
      '<div class="soon-box">' +
      '<div class="big">0</div>' +
      '<div class="cap">ملف لسه. أي ملف تضيفه هيظهر هنا.</div>' +
      '</div>' +
      '<p class="hint">مكان لأي ملفات تانية غير الشباتر. لسه فاضي، وأول ما تضيف ملف هتلاقيه هنا.</p>';
  }

  /* ---------------- chapter: lesson ---------------- */
  function playerHtml(l) {
    var chips = RATES.map(function (r) {
      return '<button class="spd" type="button" data-rate="' + r + '" aria-pressed="' + (r === rate) + '">' + r + '×</button>';
    }).join('');
    return '<section class="player" data-pid="' + l.id + '">' +
      '<div class="phead"><div><div class="ptitle">' + esc(l.title) + '</div>' +
      '<div class="psub">' + esc(l.desc) + '</div></div>' +
      '<div class="pdur">' + esc(l.dur) + '</div></div>' +
      '<div class="seek" role="slider" tabindex="0" aria-label="مقدّم التشغيل — ' + esc(l.title) + '" ' +
      'aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<div class="track"><div class="fill"></div><div class="knob"></div></div></div>' +
      '<div class="times"><span class="tcur">0:00</span><span class="tdur">' + esc(l.dur) + '</span></div>' +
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

  function sixHtml() {
    return '<h2 class="sec">الأسئلة الستة اللي الدرس خلص بيها</h2>' +
      '<p class="hint">نفس الأسئلة اللي في آخر الصوت. جاوبهم قبل ما تسمع الجزء التاني.</p>' +
      '<ol class="six">' + E.six.map(function (q, i) {
        return '<li><span class="n">' + (i + 1) + '</span><span class="t">' + esc(q) + '</span></li>';
      }).join('') + '</ol>';
  }

  function continueHtml() {
    var ex = get('exam.ethics', null);
    var examSub = (ex && ex.finished) ? ('نتيجتك ' + scoreOf(ex) + ' من ' + QS.length) : (QS.length + ' سؤال، تصحيح فوري');
    var pos = get('cards.ethics.pos', 0);
    var cardsSub = pos > 0 ? ('واقف عند كارت ' + (pos + 1) + ' من ' + CARDS.length) : (CARDS.length + ' كارت');
    return '<h2 class="sec">كمّل الفصل</h2>' +
      '<div class="rows">' +
      '<a class="row" href="#/ethics/summary"><span class="ic">' + ICONS.doc + '</span><span class="rt"><b>ملخص الفصل</b>' +
      '<span>9 صفحات PDF، عربي</span></span><span class="go">›</span></a>' +
      '<a class="row" href="#/ethics/cards"><span class="ic">' + ICONS.cards + '</span><span class="rt"><b>الكروت</b>' +
      '<span>' + esc(cardsSub) + '</span></span><span class="go">›</span></a>' +
      '<a class="row" href="#/ethics/exam"><span class="ic">' + ICONS.check + '</span><span class="rt"><b>الامتحان</b>' +
      '<span>' + esc(examSub) + '</span></span><span class="go">›</span></a>' +
      '</div>';
  }

  function renderLesson(ch) {
    setBar('الدرس · ' + ch.en, true);
    var html = tabsHtml('lesson') + chapterHead(ch) +
      '<h2 class="sec">الدرس الصوتي</h2>' +
      '<p class="hint">جزئين، بالمصري. أول ما تشغّل واحد، التاني بيقف لوحده.</p>' +
      E.lessons.map(playerHtml).join('') +
      sixHtml() + continueHtml();
    app.innerHTML = html;
    mountPlayers();
  }

  function mountPlayers() {
    players.forEach(function (p) { p.ui = null; });
    var secs = app.querySelectorAll('.player');
    Array.prototype.forEach.call(secs, function (sec) {
      var p = byId(players, sec.getAttribute('data-pid'));
      if (!p) return;
      var ui = {
        root: sec,
        fill: sec.querySelector('.fill'),
        knob: sec.querySelector('.knob'),
        cur: sec.querySelector('.tcur'),
        dur: sec.querySelector('.tdur'),
        durChip: sec.querySelector('.pdur'),
        play: sec.querySelector('[data-act="toggle"]'),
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
          set('audio.' + p.id, 0);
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
    setBar('الكروت · ' + ch.en, true);
    var n = CARDS.length;
    var i = clamp(get('cards.ethics.pos', 0) | 0, 0, n - 1);
    var revealed = false;

    app.innerHTML = tabsHtml('cards') +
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
      flash.innerHTML = '<div class="fq">' + esc(c.front) + '</div>' +
        (revealed
          ? '<div class="fa">' + esc(c.back) + '</div>'
          : '<div class="tap">اضغط على الكارت للإجابة</div>');
      pos.textContent = 'كارت ' + (i + 1) + ' من ' + n;
      pct.textContent = Math.round(((i + 1) / n) * 100) + '%';
      fill.style.width = ((i + 1) / n * 100) + '%';
      prev.disabled = i === 0;
      next.disabled = i === n - 1;
      chint.textContent = revealed ? 'دوس تاني تقلب الكارت' : 'دوس على الكارت تشوف الإجابة';
      if (i === n - 1) {
        chint.innerHTML = 'دي آخر كارت. <a href="#/ethics/exam">افتح الامتحان</a> واختبر نفسك.';
      }
      set('cards.ethics.pos', i);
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
  function loadExam() {
    var s = get('exam.ethics', null);
    if (!s || typeof s !== 'object') s = {};
    if (!s.answers || typeof s.answers !== 'object') s.answers = {};
    if (typeof s.index !== 'number') s.index = 0;
    s.finished = !!s.finished;
    return s;
  }
  function saveExam(s) { set('exam.ethics', s); }
  function scoreOf(s) {
    var c = 0;
    QS.forEach(function (q) { if (s.answers[q.id] === q.correct) c++; });
    return c;
  }

  function renderExam(ch) {
    setBar('الامتحان · ' + ch.en, true);
    var s = loadExam();
    if (s.finished) return renderResults(ch, s);

    var n = QS.length;
    s.index = clamp(s.index, 0, n - 1);
    app.innerHTML = tabsHtml('exam') +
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
          (answered ? ' disabled' : '') + '>' + esc(o) + '<span class="mk">' + mark + '</span></button>';
      }).join('');

      var why = '';
      if (answered) {
        var right = picked === q.correct;
        why = '<div class="why ' + (right ? 'good' : 'bad') + '">' +
          '<span class="verdict">' + (right ? 'صح' : 'غلط — الصح: ' + esc(q.options[q.correct])) + '</span>' +
          esc(q.why) + '</div>';
      }

      body.innerHTML = '<div class="qtext">' + esc(q.question) + '</div>' + opts + why;
      qpos.textContent = 'سؤال ' + (s.index + 1) + ' من ' + n;
      qscore.textContent = 'نتيجتك: ' + scoreOf(s);
      eprog.style.width = (((s.index + (answered ? 1 : 0)) / n) * 100) + '%';
      prev.disabled = s.index === 0;
      next.disabled = !answered;
      next.textContent = (s.index === n - 1) ? 'النتيجة' : 'التالي';

      Array.prototype.forEach.call(body.querySelectorAll('.opt'), function (b) {
        b.addEventListener('click', function () {
          var k = parseInt(b.getAttribute('data-k'), 10);
          if (Object.prototype.hasOwnProperty.call(s.answers, String(q.id))) return;
          s.answers[q.id] = k;
          saveExam(s);
          draw();
        });
      });
    }

    prev.addEventListener('click', function () {
      if (s.index > 0) { s.index--; saveExam(s); draw(); }
    });
    next.addEventListener('click', function () {
      var q = QS[s.index];
      if (!Object.prototype.hasOwnProperty.call(s.answers, String(q.id))) return;
      if (s.index === n - 1) { s.finished = true; saveExam(s); renderResults(ch, s); }
      else { s.index++; saveExam(s); draw(); }
    });

    draw();
  }

  function renderResults(ch, s) {
    setBar('النتيجة · ' + ch.en, true);
    var n = QS.length;
    var correct = scoreOf(s);
    var pct = Math.round((correct / n) * 100);
    var missed = QS.filter(function (q) { return s.answers[q.id] !== q.correct; });

    var msg = pct === 100 ? 'كلهم صح. الشابتر ده تمام.'
      : pct >= 85 ? 'ممتاز. راجع اللي فاتك بس.'
      : pct >= 60 ? 'كويس. اللي فاتك محتاج مراجعة سريعة.'
      : 'راجع الكروت تاني، وبعدها أعيد الامتحان.';

    var html = tabsHtml('exam') +
      '<div class="scorebig">' + correct + ' <span>من ' + n + '</span></div>' +
      '<div class="scoreline">' + pct + '% · ' + (n - missed.length) + ' صح، ' + missed.length + ' غلط</div>' +
      '<div class="verdictmsg">' + esc(msg) + '</div>';

    if (missed.length) {
      html += '<div class="missed"><h3>اللي فاتك</h3>';
      missed.forEach(function (q) {
        var picked = s.answers[q.id];
        html += '<div class="mcard">' +
          '<div class="mq">' + esc(q.question) + '</div>' +
          '<div class="ma you">إجابتك: ' + esc(q.options[picked] || '—') + '</div>' +
          '<div class="ma right">الصح: ' + esc(q.options[q.correct]) + '</div>' +
          '<div class="mw">' + esc(q.why) + '</div>' +
          '</div>';
      });
      html += '</div>';
    }

    html += '<button class="primary" id="restart" type="button">أعد الامتحان</button>' +
      '<a class="ghost" href="#/ethics/cards">ارجع للكروت</a>' +
      '<p class="hint center small">نتيجتك وإجاباتك محفوظة. لو قفلت التطبيق وفتحته هتلاقيها زي ما هي.</p>';

    app.innerHTML = html;
    document.getElementById('restart').addEventListener('click', function () {
      saveExam({ answers: {}, index: 0, finished: false });
      renderExam(ch);
    });
  }

  /* ---------------- summary ---------------- */
  function renderSummary(ch) {
    setBar('الملخص · ' + ch.en, true);
    var s = E.summary;
    var grid = s.images.map(function (src, i) {
      return '<a class="ptile" href="' + esc(s.pdf) + '#page=' + (i + 1) + '" target="_blank" rel="noopener">' +
        '<img src="' + esc(src) + '" alt="صفحة ' + (i + 1) + '" loading="lazy" width="760" height="1075">' +
        '<span class="pnum">' + (i + 1) + '</span></a>';
    }).join('');

    app.innerHTML = tabsHtml('summary') +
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
      '<div class="cap">صفحة في الشابتر ده، ولسه بيتجهز.</div>' +
      '<div style="margin-top:14px">' +
      '<div class="soon-row"><span class="ic">' + ICONS.audio + '</span><span>الدروس الصوتية</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.doc + '</span><span>ملخص الفصل</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.cards + '</span><span>الكروت</span><span class="tag">قريبًا</span></div>' +
      '<div class="soon-row"><span class="ic">' + ICONS.check + '</span><span>الامتحان</span><span class="tag">قريبًا</span></div>' +
      '</div></div>' +
      '<p class="hint">الشابتر الجاهز دلوقتي هو <b>Ethics</b>. ابدأ بيه، والباقي هيظهر هنا أول ما يخلص.</p>' +
      '<a class="primary" href="#/ethics">افتح Ethics</a>';
  }

  function renderNotFound() {
    setBar('مش موجود', true);
    app.innerHTML = '<div class="soon-box"><div class="cap">الصفحة دي مش موجودة.</div></div>' +
      '<a class="primary" href="#/">الرئيسية</a>';
  }

  /* ---------------- install ---------------- */
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    var b = document.getElementById('installBtn');
    if (b) b.hidden = false;
  });
  window.addEventListener('appinstalled', function () {
    var b = document.getElementById('installBtn');
    if (b) b.hidden = true;
  });
  function wireInstall() {
    var b = document.getElementById('installBtn');
    if (!b) return;
    if (deferredPrompt) b.hidden = false;
    b.addEventListener('click', function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt = null;
      b.hidden = true;
    });
  }

  /* ---------------- boot ---------------- */
  function render() {
    players.forEach(function (p) { p.ui = null; });
    window.scrollTo(0, 0);
    var p = route();
    if (p.length === 0) { renderHome(); paintDock(); return; }
    if (p[0] === 'lectures') { renderLectures(); paintDock(); return; }
    if (p[0] === 'amadex') { renderAmadex(); paintDock(); return; }
    if (p[0] === 'recalls') { renderRecalls(); paintDock(); return; }
    var ch = D.chapters.filter(function (c) { return c.id === p[0]; })[0];
    if (!ch) { renderNotFound(); paintDock(); return; }
    if (ch.id === 'ethics') {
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
