/* 성경 바로보기 — 화면과 상호작용
   데이터: js/data.js (build/build_data.py 로 생성) */
(function () {
  'use strict';

  var D = window.BIBLE_DATA;
  var BOOKS = D.books;
  var SECTIONS = D.sections;
  var SEC = {};
  SECTIONS.forEach(function (s) { SEC[s.key] = s; });
  var BYN = {};
  BOOKS.forEach(function (b) { BYN[b.n] = b; });

  var KEY = 'bible66.state.v1';
  var ST = { read: {}, memo: {}, note: {}, prefs: { theme: 'auto', fs: 'm' } };
  var UI = { q: '', test: 'all', map: 'world', zoom: { world: 1.5, canaan: 1 }, fit: false, tl: 'ot', chView: 'full' };

  var view = document.getElementById('view');
  var topbar = document.getElementById('topbar');
  var tabbar = document.getElementById('tabbar');
  var tbMain = document.getElementById('tbMain');
  var tbKicker = document.getElementById('tbKicker');
  var btnBack = document.getElementById('btnBack');
  var sheet = document.getElementById('sheet');
  var toastEl = document.getElementById('toast');
  var mapCache = {};
  var chapterCache = {};

  /* ---------------- storage ---------------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && typeof o === 'object') {
        ST.read = o.read || {};
        ST.memo = o.memo || {};
        ST.note = o.note || {};
        ST.prefs = Object.assign({ theme: 'auto', fs: 'm' }, o.prefs || {});
      }
    } catch (e) { /* 저장소를 못 쓰면 이번 실행 동안만 유지 */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) {}
  }
  function readCount() { return Object.keys(ST.read).filter(function (k) { return ST.read[k]; }).length; }
  function groupRead(s) {
    var n = 0;
    for (var i = s.first; i <= s.last; i++) if (ST.read[i]) n++;
    return n;
  }

  /* ---------------- utils ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) { return String(n).padStart(2, '0'); }
  function refOf(b, r) { return (b.ch === 1 && r.indexOf(':') === -1) ? '1:' + r : r; }
  function norm(s) { return String(s).toLowerCase().replace(/[\s·,.\-–—:()「」『』]/g, ''); }
  function hexA(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  var toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 1600);
  }

  /* ---------------- search index ---------------- */
  BOOKS.forEach(function (b) {
    var s = SEC[b.sec];
    b._hay = {
      '권 이름': [b.ko, b.en, b.abbr],
      '주제': b.themes,
      '인물': b.people.map(function (p) { return p.n; }),
      '상징': b.symbols,
      '한 줄': [b.line],
      '묶음': [s.name, s.short]
    };
    var all = [];
    Object.keys(b._hay).forEach(function (k) { all = all.concat(b._hay[k]); });
    b._all = norm(all.join(' '));
    b._fields = {};
    Object.keys(b._hay).forEach(function (k) { b._fields[k] = norm(b._hay[k].join(' ')); });
  });

  function matchOf(b, qn) {
    if (!qn) return null;
    if (b._all.indexOf(qn) === -1) return null;
    var keys = ['권 이름', '주제', '인물', '한 줄', '상징', '묶음'];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (b._fields[k].indexOf(qn) !== -1) {
        // 실제로 걸린 낱말을 보여 준다
        var arr = b._hay[k];
        for (var j = 0; j < arr.length; j++) {
          if (norm(arr[j]).indexOf(qn) !== -1) return k + ' · ' + arr[j];
        }
        return k;
      }
    }
    return null;
  }

  /* ---------------- shared pieces ---------------- */
  var ICON = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.4 4.4L19 7"/></svg>',
    chev: '<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    arrowR: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6.5l5.5 5.5L13 17.5"/></svg>',
    arrowL: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H6M11 6.5L5.5 12 11 17.5"/></svg>',
    arrowD: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v13M6.5 12.5L12 18l5.5-5.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
    cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true" stroke-width="1.6"><path d="M12 6.5C10.2 5.2 7.6 4.6 4.8 5v12.6c2.8-.4 5.4.2 7.2 1.5 1.8-1.3 4.4-1.9 7.2-1.5V5c-2.8-.4-5.4.2-7.2 1.5z"/><path d="M12 6.5V19"/></svg>'
  };

  function emblem(size) {
    return '<svg viewBox="0 0 120 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="width:' + size + 'px">' +
      '<path d="M60 22 C48 14 32 12 16 15 L16 66 C32 63 48 65 60 73 C72 65 88 63 104 66 L104 15 C88 12 72 14 60 22 Z" fill="none" stroke="var(--gold)" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M60 22 L60 73" stroke="var(--gold)" stroke-width="1.2"/>' +
      '<path d="M28 28 C38 26 48 28 54 32 M28 40 C38 38 48 40 54 44 M28 52 C38 50 48 52 54 56" stroke="var(--gold-2)" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
      '<path d="M66 32 C72 28 82 26 92 28 M66 44 C72 40 82 38 92 40 M66 56 C72 52 82 50 92 52" stroke="var(--gold-2)" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
      '<path d="M60 4 L60 16 M54 10 L66 10" stroke="var(--gold)" stroke-width="1.4" stroke-linecap="round"/>' +
      '</svg>';
  }

  function h2(t, sub) {
    return '<h2 class="h2">' + esc(t) + (sub ? '<span class="h2-sub">' + esc(sub) + '</span>' : '') + '</h2>';
  }

  /* ---------------- home ---------------- */
  function homeScreen() {
    var total = BOOKS.length, rd = readCount();
    var pct = Math.round(rd / total * 100);
    var next = BOOKS.filter(function (b) { return !ST.read[b.n]; })[0];
    var story = D.overview.story;
    var stat = '<div class="stats">' +
      '<div class="stat"><b>' + D.meta.books + '</b><span>권 · 구약 39 · 신약 27</span></div>' +
      '<div class="stat"><b>1,189</b><span>장 · 929 + 260</span></div>' +
      '<div class="stat"><b>약 1,600</b><span>년 · 기록된 역사</span></div>' +
      '</div>';

    var prog = '<div class="card progress">' +
      '<div class="prog-top"><b>통독 진행</b><em>' + rd + ' / ' + total + '권</em></div>' +
      '<div class="prog-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="prog-foot"><span>' + (rd === 0 ? '첫 권을 펼쳐 보세요' : rd === total ? '66권을 모두 읽었습니다' : pct + '% 읽었습니다') + '</span>' +
      (next
        ? '<a href="#/book/' + next.n + '">' + (rd === 0 ? '창세기부터' : '이어 읽기 · ' + esc(next.ko)) + ICON.arrowR + '</a>'
        : '<a href="#/book/1">처음부터 다시' + ICON.arrowR + '</a>') +
      '</div></div>';

    var steps = '';
    story.forEach(function (s, i) {
      steps += '<div class="step"><div class="num">' + (i + 1) + '</div><div>' +
        '<b>' + esc(s.t) + '</b><span class="ref">' + esc(s.ref) + '</span>' +
        '<p>' + esc(s.d) + '</p></div></div>';
      if (i < story.length - 1) steps += '<div class="arrow">' + ICON.arrowD + '</div>';
    });

    var cards = '';
    SECTIONS.forEach(function (s) {
      var gr = groupRead(s);
      cards += '<a class="gcard" href="#/group/' + s.key + '" style="--c:' + s.color + '">' +
        '<div class="gn"><b>' + s.bn + '</b>' + s.count + '권</div>' +
        '<h3>' + esc(s.name) + '</h3>' +
        '<div class="gr">' + esc(s.range.split(' · ')[0]) + ' · ' + s.chapters + '장</div>' +
        '<div class="gbar"><i style="width:' + (gr / s.count * 100) + '%"></i></div>' +
        '</a>';
    });

    var paras = D.overview.paragraphs.map(function (p) { return '<p class="body">' + esc(p) + '</p>'; }).join('');
    var howto = D.overview.howto.map(function (x, i) {
      return '<div><i>' + (i + 1) + '</i><span><b>' + esc(x.b) + '</b> — ' + esc(x.t) + '</span></div>';
    }).join('');
    var notes = D.overview.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');

    return '<section class="hero">' +
      '<div class="hero-emblem">' + emblem(82) + '</div>' +
      '<div class="kick">성경 66권 · 1,189장</div>' +
      '<h1>성경 바로보기</h1>' +
      '<p class="sub">한 장으로 읽는 성경 66권 길잡이</p>' +
      '<div class="rule"></div>' +
      '<p class="desc">구약 39권 · 신약 27권<br>권마다 한 장에 담은 배경 · 구조 · 주제 · 적용</p>' +
      '<div class="badges"><span>구약 39권</span><span>신약 27권</span><span>1,189장</span><span>66권 한 장씩</span></div>' +
      '</section>' +
      stat + prog +
      h2('하나님의 이야기, 네 단계') +
      '<p class="lead">' + esc(D.overview.lead) + '</p>' +
      '<div class="story">' + steps + '</div>' +
      h2('묶음으로 보기', '10묶음') +
      '<div class="ggrid">' + cards + '</div>' +
      h2('한 문장으로 보는 성경') +
      '<div class="card" style="padding:16px">' + paras + '</div>' +
      '<details class="acc"><summary>이 앱을 쓰는 방법' + ICON.arrowD + '</summary><div class="acc-body">' + howto + '</div></details>' +
      '<div class="notice"><b>읽기 전에 알아 두면 좋은 세 가지</b><ul>' + notes + '</ul></div>';
  }

  /* ---------------- toc ---------------- */
  function tocRow(b, m) {
    var on = !!ST.read[b.n];
    return '<a class="trow' + (on ? ' done' : '') + '" href="#/book/' + b.n + '" data-book="' + b.n + '">' +
      '<span class="cb-btn" role="checkbox" tabindex="0" aria-checked="' + on + '" aria-label="' + esc(b.ko) + ' 읽음 표시" data-check="' + b.n + '"><span class="cb' + (on ? ' on' : '') + '">' + ICON.check + '</span></span>' +
      '<span class="tn">' + num(b.n) + '</span>' +
      '<span class="tk"><b>' + esc(b.ko) + '</b><em>' + (m ? '<span class="match">' + esc(m) + '</span>' : esc(b.line)) + '</em></span>' +
      '<span class="tc">' + b.ch + '장</span>' + ICON.chev +
      '</a>';
  }

  function tocFilter() {
    var q = UI.q.trim(), qn = norm(q);
    var out = '', shown = 0;
    SECTIONS.forEach(function (s) {
      var rows = '';
      for (var i = s.first; i <= s.last; i++) {
        var b = BYN[i];
        if (UI.test === 'old' && b.n > 39) continue;
        if (UI.test === 'new' && b.n <= 39) continue;
        var m = matchOf(b, qn);
        if (qn && !m) continue;
        rows += tocRow(b, m);
        shown++;
      }
      if (!rows) return;
      out += '<div class="toc-group"><div class="toc-gh" style="--c:' + s.color + '"><i></i>' + esc(s.name) +
        '<span>' + groupRead(s) + '/' + s.count + '권</span></div><div class="toc-list">' + rows + '</div></div>';
    });
    if (!shown) {
      out = '<div class="empty"><b>찾는 권이 없습니다</b>' + (q ? '“' + esc(q) + '”에 맞는 권 이름·주제·인물·키워드가 없어요.' : '다른 묶음을 골라 보세요.') + '</div>';
    }
    return { html: out, shown: shown, qn: qn };
  }

  function tocMetaHTML(r) {
    return '<span>읽음 <b>' + readCount() + '</b> / 66권</span><span>' +
      (r.qn ? r.shown + '권 찾음' : '왼쪽 ○를 눌러 체크') + '</span>';
  }

  function updateToc() {
    var r = tocFilter();
    var body = document.getElementById('tocBody');
    var meta = document.getElementById('tocMeta');
    if (body) body.innerHTML = r.html;
    if (meta) meta.innerHTML = tocMetaHTML(r);
  }

  function tocScreen() {
    var r = tocFilter();
    return '<div class="tools">' +
      '<div class="search' + (UI.q ? ' has' : '') + '" id="searchWrap"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.4"/><path d="M16 16l4.2 4.2"/></svg>' +
      '<input id="q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="권 이름 · 주제 · 인물 · 키워드 검색" value="' + esc(UI.q) + '" aria-label="검색">' +
      '<button type="button" class="clear" id="qClear" aria-label="검색어 지우기">' + ICON.cross + '</button></div>' +
      '<div class="seg" id="segTest" role="group" aria-label="구약·신약 필터">' +
      '<button type="button" data-test="all" aria-pressed="' + (UI.test === 'all') + '">전체 66</button>' +
      '<button type="button" data-test="old" aria-pressed="' + (UI.test === 'old') + '">구약 39</button>' +
      '<button type="button" data-test="new" aria-pressed="' + (UI.test === 'new') + '">신약 27</button>' +
      '</div></div>' +
      '<div class="toc-meta" id="tocMeta">' + tocMetaHTML(r) + '</div>' +
      '<div id="tocBody">' + r.html + '</div>';
  }

  /* ---------------- timeline ---------------- */
  function timelineScreen() {
    var T = D.timeline[UI.tl];
    var seg = '<div class="seg mapswitch" id="segTl" role="group" aria-label="연표 선택">' +
      '<button type="button" data-tl="ot" aria-pressed="' + (UI.tl === 'ot') + '">구약 연표</button>' +
      '<button type="button" data-tl="nt" aria-pressed="' + (UI.tl === 'nt') + '">신약 연표</button></div>';

    var eras = T.eras.map(function (e) {
      return '<div class="era"><span class="dot" style="background:' + e.color + '"></span><div class="eb">' +
        '<div class="ed">' + esc(e.date) + '</div>' +
        '<div class="en2"><b>' + esc(e.name) + '</b><span class="scope">' + esc(e.scope) + '</span></div>' +
        '<p>' + esc(e.text) + '</p></div></div>';
    }).join('');

    var totalCh = T.strip.parts.reduce(function (a, p) { return a + p.flex; }, 0);
    var bar = T.strip.parts.map(function (p, i) {
      var w = p.flex / totalCh;
      var secIdx = (UI.tl === 'ot' ? 0 : 5) + i;
      var small = w < 0.115;
      return '<a href="#/group/' + SECTIONS[secIdx].key + '" style="flex:' + p.flex + ';background:' + p.color + '" class="' + (small ? 'sm' : '') + '" aria-label="' + esc(p.label) + '">' +
        '<b>' + esc(p.label) + '</b><span>' + esc(p.meta) + '</span></a>';
    }).join('');

    var figs = T.strip.figures.map(function (f, i) {
      return (i ? '<i>→</i>' : '') + '<span>' + esc(f) + '</span>';
    }).join('');

    var note = T.note ? '<div class="note"><b>' + esc(T.note.title) + '</b><p>' + esc(T.note.text) + '</p></div>' : '';
    var boxes = (T.boxes || []).map(function (b) {
      return '<div class="note"><b>' + esc(b.title) + '</b><p>' + esc(b.text) + '</p></div>';
    }).join('');

    return seg +
      '<p class="lead">' + esc(T.lead) + '</p>' +
      '<div class="eras">' + eras + '</div>' +
      '<div class="strip"><div class="strip-head">' + esc(T.strip.head) + '</div><div class="strip-bar">' + bar + '</div><div class="figs">' + figs + '</div></div>' +
      note + (boxes ? '<div class="duo">' + boxes + '</div>' : '');
  }

  /* ---------------- maps ---------------- */
  function mapScreen() {
    var M = D.maps[UI.map];
    var other = UI.map === 'world' ? D.maps.canaan : D.maps.world;
    var zoom = UI.zoom[UI.map];
    var pct = Math.round(zoom * 100);
    var toolbar = '<div class="map-toolbar">' +
      '<div class="zl"><button type="button" data-zoom="-1" aria-label="축소">' + ICON.minus + '</button>' +
      '<span class="pct" id="zoomPct">' + pct + '%</span>' +
      '<button type="button" data-zoom="1" aria-label="확대">' + ICON.plus + '</button></div>' +
      '<button type="button" class="fit' + (UI.fit ? ' on' : '') + '" id="btnFit">화면 맞춤</button></div>';

    var legends = UI.map === 'world'
      ? '<div class="map-legend"><span><i style="border-color:#A9553F"></i>아브라함의 길</span><span><i style="border-color:#3F6480"></i>출애굽의 길</span><span><i style="border-color:#53704A"></i>바울의 선교</span></div>'
      : '<div class="map-legend"><span><i style="border-color:#53704A"></i>' + esc(D.maps.canaan.line) + '</span></div>';

    var extra = '';
    if (UI.map === 'world') {
      extra = '<div class="jcards">' + M.journeys.map(function (j, i) {
        var color = ['#A9553F', '#3F6480', '#53704A'][i];
        return '<div class="jcard"><div class="jt" style="color:' + color + '">' + esc(j.t) + '<em>' + esc(j.d) + '</em></div>' +
          '<div class="jr">' + esc(j.route) + '</div><div class="jref">' + esc(j.ref) + '</div>' +
          '<p>' + esc(j.text) + '</p></div>';
      }).join('') + '</div>' +
        '<div class="note"><b>' + esc(M.note.title) + '</b><p>' + esc(M.note.text) + '</p></div>';
    } else {
      extra = '<div class="plist"><div class="ph">지명 메모</div><ul>' +
        M.places.map(function (p) { return '<li><b>' + esc(p.n) + '</b><span>' + esc(p.d) + '</span></li>'; }).join('') +
        '</ul></div><div class="note"><b>' + esc(M.note.title) + '</b><p>' + esc(M.note.text) + '</p></div>';
    }

    return '<div class="seg mapswitch" role="group" aria-label="지도 선택">' +
      '<button type="button" data-map="world" aria-pressed="' + (UI.map === 'world') + '">① 성경의 세계</button>' +
      '<button type="button" data-map="canaan" aria-pressed="' + (UI.map === 'canaan') + '">② 가나안 땅</button></div>' +
      '<p class="lead">' + esc(M.lead) + '</p>' +
      toolbar +
      '<div class="map-wrap"><div class="map-stage' + (UI.map === 'canaan' ? ' tall' : '') + '" id="mapStage" data-map="' + UI.map + '">' +
      '<div class="canvas" id="mapCanvas"><div style="padding:40px;text-align:center;color:#5C6B66;font-size:12px">지도를 불러오는 중…</div></div></div>' +
      '<div class="map-hint" id="mapHint"><span>두 번 눌러 확대 · 끌어서 이동</span></div></div>' +
      legends + extra +
      '<p class="map-note">' + esc(D.maps.disclaimer) + '</p>';
  }

  function loadMap() {
    var stage = document.getElementById('mapStage');
    if (!stage) return;
    var key = stage.getAttribute('data-map');
    var M = D.maps[key];
    var canvas = document.getElementById('mapCanvas');
    function paint(svg) {
      canvas.innerHTML = svg;
      fitMap();
      var hint = document.getElementById('mapHint');
      if (hint) setTimeout(function () { hint.style.opacity = '0'; hint.style.transition = 'opacity .5s'; }, 2600);
    }
    if (mapCache[key]) { paint(mapCache[key]); return; }
    fetch(M.file).then(function (r) { return r.text(); }).then(function (txt) {
      mapCache[key] = txt;
      if (document.getElementById('mapCanvas') === canvas) paint(txt);
    }).catch(function () {
      canvas.innerHTML = '<div style="padding:40px 20px;text-align:center;color:#4B5A55;font-size:12px">지도를 불러오지 못했습니다.<br>인터넷 연결을 확인한 뒤 다시 열어 주세요.</div>';
    });
  }

  function fitMap() {
    var stage = document.getElementById('mapStage');
    if (!stage) return;
    var M = D.maps[stage.getAttribute('data-map')];
    var svg = stage.querySelector('svg');
    if (!svg) return;
    var z = UI.zoom[UI.map];
    var base = stage.clientWidth;
    var w = base * z;
    if (UI.fit) {
      var fitW = Math.min(base, stage.clientHeight * (M.w / M.h));
      w = Math.min(w, fitW);
      if (z === 1) w = fitW;
    }
    svg.style.width = Math.round(w) + 'px';
    var pct = document.getElementById('zoomPct');
    if (pct) pct.textContent = Math.round(w / base * 100) + '%';
  }

  /* ---------------- group ---------------- */
  function groupScreen(key) {
    var s = SEC[key];
    if (!s) return null;
    var bs = BOOKS.filter(function (b) { return b.sec === key; });
    var pts = s.points.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');
    var list = bs.map(function (b) {
      return '<a class="glrow" href="#/book/' + b.n + '"><span class="n">' + num(b.n) + '</span>' +
        '<span class="k">' + esc(b.ko) + '<em>' + esc(b.line) + '</em></span>' +
        '<span class="c">' + (ST.read[b.n] ? '<i class="done-dot"></i>' : '') + b.ch + '장</span></a>';
    }).join('');
    var dots = '';
    for (var i = 1; i <= 10; i++) dots += '<i class="' + (i === +s.bn ? 'on' : '') + '"></i>';
    return '<section class="ghero" style="--c:' + s.color + '">' +
      '<div class="gnum">' + s.bn + '</div>' +
      '<div class="kick">묶음 ' + s.bn + ' · ' + esc(s.sub) + '</div>' +
      '<h1>' + esc(s.name) + '</h1>' +
      '<p class="glead">' + esc(s.lead) + '</p>' +
      '<div class="gmeta"><span>' + esc(s.range) + '</span><span>읽음 ' + groupRead(s) + ' / ' + s.count + '권</span></div>' +
      '</section>' +
      '<div class="gbody" style="--c:' + s.color + '">' +
      '<div class="gblock"><p>' + esc(s.intro) + '</p></div>' +
      '<div class="gblock"><h2>핵심 포인트</h2><ul class="gpoints">' + pts + '</ul></div>' +
      '<div class="gblock"><h2>중심 구절</h2><blockquote class="anchor" style="--c:' + s.color + '"><span>' + esc(s.anchor.ref) + '</span><p>' + esc(s.anchor.text) + '</p></blockquote></div>' +
      '<div class="gbooks"><div class="gh">이 묶음의 ' + bs.length + '권</div>' + list + '</div>' +
      '<div class="note"><b>이 묶음을 읽는 법</b><p>' + esc(s.tip) + '</p></div>' +
      '</div>' +
      '<div class="dots">' + dots + '<span style="margin-left:6px">묶음 ' + s.bn + ' / 10</span></div>';
  }

  /* ---------------- book ---------------- */
  function bookScreen(n) {
    var b = BYN[n];
    if (!b) return null;
    var s = SEC[b.sec];
    var c = s.color;
    var done = !!ST.read[n];

    var chips = '<div class="chips">' +
      '<span class="chip"><b style="color:' + c + '">' + b.ch + '</b>장</span>' +
      '<span class="chip">약어 <b style="color:' + c + '">' + esc(b.abbr) + '</b></span>' +
      '<a class="chip" href="#/group/' + s.key + '" style="color:' + c + '">' + esc(s.name) + '</a>' +
      '<button type="button" class="done-toggle' + (done ? ' on' : '') + '" data-check="' + n + '" aria-pressed="' + done + '">' +
      (done ? ICON.check : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5" stroke-dasharray="2.4 2.6"/></svg>') +
      (done ? '읽음' : '읽음 표시') + '</button>' +
      '</div>';

    var info = '<div class="info">' +
      '<div class="ib"><h3>저자</h3><p>' + esc(b.trad) + '<span>학계 견해 · ' + esc(b.acad) + '</span></p></div>' +
      '<div class="ib"><h3>기록 시기</h3><p>' + esc(b.date) + '</p></div>' +
      '<div class="ib"><h3>처음 읽은 사람들</h3><p>' + esc(b.readers) + '</p></div>' +
      '</div>';

    var segs = b.struct.map(function (g, i) {
      var w = (g.b - g.a + 1) / b.ch * 100;
      var lab = w >= 13 ? (g.a === g.b ? g.a : g.a + '–' + g.b) : '';
      var alpha = b.struct.length === 1 ? 0.9 : 0.42 + (i / Math.max(1, b.struct.length - 1)) * 0.5;
      return '<div style="flex:' + w + ';background:' + hexA(c, alpha.toFixed(2)) + '">' + lab + '</div>';
    }).join('');
    var legend = b.struct.map(function (g, i) {
      var alpha = b.struct.length === 1 ? 0.9 : 0.42 + (i / Math.max(1, b.struct.length - 1)) * 0.5;
      return '<li><i style="background:' + hexA(c, alpha.toFixed(2)) + '"></i><b>' + (g.a === g.b ? g.a : g.a + '–' + g.b) + '</b><span>' + esc(g.name) + '</span></li>';
    }).join('');

    var themes = b.themes.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    var people = b.people.map(function (p) { return '<li><b>' + esc(p.n) + '</b><span>' + esc(p.r) + '</span></li>'; }).join('');
    var syms = b.symbols.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');

    var keys = b.keys.map(function (k) {
      return '<li><b>' + esc(refOf(b, k.ref)) + '</b><span>' + esc(k.text) + '</span></li>';
    }).join('');

    var qs = b.q.map(function (q, i) {
      var val = (ST.memo[n] && ST.memo[n][i]) || '';
      return '<div class="qcard"><div class="qhead"><span class="qn">' + (i + 1) + '</span><p class="qtext">' + esc(q) + '</p></div>' +
        '<textarea class="memo" data-memo="' + n + '" data-qi="' + i + '" rows="2" placeholder="한 줄 메모">' + esc(val) + '</textarea>' +
        '<div class="memo-note"><span>묵상 메모 · 이 기기에 저장</span><span class="saved">저장됨</span></div></div>';
    }).join('');

    var noteVal = ST.note[n] || '';
    var pager = '<div class="pager">' +
      (n > 1
        ? '<a href="#/book/' + (n - 1) + '"><span>' + ICON.arrowL + '이전 권</span><b>' + esc(BYN[n - 1].ko) + '</b></a>'
        : '<a class="dis"><span>이전 권</span><b>없음</b></a>') +
      (n < 66
        ? '<a class="next" href="#/book/' + (n + 1) + '"><span>다음 권' + ICON.arrowR + '</span><b>' + esc(BYN[n + 1].ko) + '</b></a>'
        : '<a class="next dis"><span>다음 권</span><b>없음</b></a>') +
      '</div>';

    return '<div class="bhero">' +
      '<div class="bhead"><div class="bnum" style="--c:' + c + '">' + num(n) + '<small>/66</small></div>' +
      '<div class="bt"><div class="bcat">' + (n <= 39 ? '구약' : '신약') + ' · ' + esc(s.short) + '</div>' +
      '<h1>' + esc(b.ko) + '<em>' + esc(b.en) + '</em></h1>' +
      '<p class="line">' + esc(b.line) + '</p></div></div>' +
      chips +
      '</div>' +
      info +
      '<div class="sect" style="--c:' + c + '"><h2>역사적 배경</h2><p>' + esc(b.bg) + '</p></div>' +
      '<div class="sect" style="--c:' + c + '"><h2>핵심 요약</h2><p>' + esc(b.summary) + '</p></div>' +
      '<div class="sect struct" style="--c:' + c + '"><h2>구조 · 장 구분<span class="hint">전체 ' + b.ch + '장</span></h2>' +
      '<div class="struct-bar">' + segs + '</div><ul class="struct-legend">' + legend + '</ul></div>' +
      '<div class="sect chs' + (UI.chView === 'title' ? ' compact' : '') + '" id="chs" style="--c:' + c + '">' +
      '<h2>장별 내용 요약<span class="hint">총 ' + b.ch + '장</span></h2>' +
      '<div class="chs-tools">' +
      '<div class="seg seg-sm chseg" role="group" aria-label="장별 요약 보기">' +
      '<button type="button" data-chview="full" aria-pressed="' + (UI.chView !== 'title') + '">요약까지</button>' +
      '<button type="button" data-chview="title" aria-pressed="' + (UI.chView === 'title') + '">제목만</button>' +
      '</div></div>' + jumpHTML(b.ch) +
      '<ol class="chlist" id="chList"><li class="ch-skel">장별 요약을 불러오는 중…</li></ol></div>' +
      '<div class="sect" style="--c:' + c + '"><h2>주요 주제 · 인물 · 상징</h2><div class="tri">' +
      '<div class="tb"><h4>주요 주제</h4><ul class="tags">' + themes + '</ul></div>' +
      '<div class="tb"><h4>주요 인물</h4><ul class="people">' + people + '</ul></div>' +
      '<div class="tb"><h4>상징 · 키워드</h4><ul class="syms">' + syms + '</ul></div>' +
      '</div></div>' +
      '<div class="sect" style="--c:' + c + '"><h2>핵심 본문 3곳</h2><ul class="keys">' + keys + '</ul>' +
      '<div class="christ"><h3>' + ICON.book + '그리스도와의 연결</h3><p>' + esc(b.christ) + '</p></div></div>' +
      '<div class="qwrap"><h2 class="h2">오늘의 적용 질문<span class="h2-sub">3개</span></h2>' +
      '<p class="lead">답을 적으면 이 기기에 자동으로 저장됩니다.</p>' + qs +
      '<div class="qcard booknote"><div class="qhead"><span class="qn">✎</span><p class="qtext">이 권 전체 메모</p></div>' +
      '<textarea class="memo" data-note="' + n + '" rows="3" placeholder="이 권을 읽으며 남기고 싶은 생각">' + esc(noteVal) + '</textarea>' +
      '<div class="memo-note"><span>권별 메모 · 이 기기에 저장</span><span class="saved">저장됨</span></div></div>' +
      '</div>' +
      '<div class="donebar"><button type="button" class="btn ' + (done ? 'primary' : 'gold') + '" data-check="' + n + '" aria-pressed="' + done + '">' +
      ICON.check + (done ? '읽음 · 다시 누르면 해제' : '이 권 다 읽었어요') + '</button></div>' +
      pager;
  }

  /* ---------------- router ---------------- */
  var curHash = location.hash || '#/';
  var scrollMem = {};

  function parse(h) {
    var p = h.replace(/^#/, '');
    if (!p || p === '/') return { name: 'home' };
    var m;
    if (p === '/toc') return { name: 'toc' };
    if (p === '/timeline') return { name: 'timeline' };
    if (p === '/maps') return { name: 'maps' };
    if ((m = p.match(/^\/group\/(\w+)$/))) return { name: 'group', key: m[1] };
    if ((m = p.match(/^\/book\/(\d+)$/))) return { name: 'book', n: +m[1] };
    return { name: 'home' };
  }

  function render() {
    var r = parse(location.hash || '#/');
    var html = '', meta = { kicker: '', title: '', back: false, tab: 'home' };
    if (r.name === 'home') {
      html = homeScreen();
      meta = { kicker: '성경 66권 · 1,189장', title: '성경 바로보기', back: false, tab: 'home' };
    } else if (r.name === 'toc') {
      html = tocScreen();
      meta = { kicker: '66권 목차', title: '통독 체크표', back: false, tab: 'toc' };
    } else if (r.name === 'timeline') {
      html = timelineScreen();
      meta = { kicker: '연표', title: '이야기 흐름', back: false, tab: 'timeline' };
    } else if (r.name === 'maps') {
      html = mapScreen();
      meta = { kicker: '지도 2장', title: '성경 지도', back: false, tab: 'maps' };
    } else if (r.name === 'group') {
      html = groupScreen(r.key);
      if (html === null) { location.replace('#/toc'); return; }
      meta = { kicker: '묶음 ' + SEC[r.key].bn + ' / 10', title: SEC[r.key].name, back: true, tab: 'toc' };
    } else if (r.name === 'book') {
      html = bookScreen(r.n);
      if (html === null) { location.replace('#/toc'); return; }
      meta = { kicker: num(r.n) + ' / 66 · ' + (r.n <= 39 ? '구약' : '신약'), title: BYN[r.n].ko, back: true, tab: 'toc' };
    }

    view.innerHTML = html;
    view.classList.toggle('no-tabs', false);
    tbMain.textContent = meta.title;
    tbKicker.textContent = meta.kicker;
    btnBack.classList.toggle('show', meta.back);
    Array.prototype.forEach.call(tabbar.querySelectorAll('.tab'), function (a) {
      a.classList.toggle('on', a.getAttribute('data-tab') === meta.tab);
    });
    document.title = meta.title === '성경 바로보기' ? '성경 바로보기' : meta.title + ' · 성경 바로보기';
    if (r.name === 'maps') loadMap();
    if (r.name === 'book') mountChapters(r.n);
  }

  /* ---------------- chapter summaries ---------------- */
  function jumpHTML(ch) {
    if (ch < 12) return '';
    var steps = [5, 10, 15, 20, 25], step = 25;
    for (var i = 0; i < steps.length; i++) {
      if (Math.ceil(ch / steps[i]) <= 8) { step = steps[i]; break; }
    }
    var out = '';
    for (var a = 1; a <= ch; a += step) {
      var e = Math.min(ch, a + step - 1);
      out += '<button type="button" data-jump="' + a + '">' + (a === e ? a : a + '–' + e) + '</button>';
    }
    return '<div class="chjump" role="group" aria-label="장 구간 이동">' + out + '</div>';
  }

  function chListHTML(items) {
    return items.map(function (it) {
      return '<li class="chr" data-cs="' + it.c + '"><span class="cn">' + it.c + '</span>' +
        '<div class="ct"><b>' + esc(it.t) + '</b><p>' + esc(it.s) + '</p></div></li>';
    }).join('');
  }

  function mountChapters(n) {
    var box = document.getElementById('chs');
    var list = document.getElementById('chList');
    if (!box || !list) return;

    function paint(items) {
      if (document.getElementById('chList') !== list) return; // 다른 화면으로 이동함
      list.innerHTML = chListHTML(items);
    }

    if (chapterCache[n]) { paint(chapterCache[n]); return; }
    list.innerHTML = '<li class="ch-skel">장별 요약을 불러오는 중…</li>';
    fetch('data/chapters/' + num(n) + '.json').then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      chapterCache[n] = d.items;
      paint(d.items);
    }).catch(function () {
      if (document.getElementById('chList') !== list) return;
      list.innerHTML = '<li class="ch-skel err">장별 요약을 불러오지 못했습니다.<button type="button" class="ch-retry" data-chretry="' + n + '">다시 시도</button></li>';
    });
  }

  function jumpTo(ch) {
    var el = document.querySelector('.chlist [data-cs="' + ch + '"]');
    if (!el) return;
    var y = el.getBoundingClientRect().top + window.scrollY - 64;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }

  function go(hash) { location.hash = hash; }

  window.addEventListener('hashchange', function () {
    scrollMem[curHash] = window.scrollY;
    curHash = location.hash || '#/';
    render();
    var y = scrollMem[curHash] || 0;
    requestAnimationFrame(function () { window.scrollTo(0, y); });
  });

  function rerender() {
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  /* ---------------- interactions ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-check],[data-test],[data-tl],[data-map],[data-zoom],[data-fs],[data-theme-set],[data-sheet-close],[data-nav],[data-chview],[data-jump],[data-chretry]') : null;
    if (!t) return;

    if (t.hasAttribute('data-jump')) {
      e.preventDefault();
      jumpTo(t.getAttribute('data-jump'));
      var chips = t.parentNode.querySelectorAll('button');
      Array.prototype.forEach.call(chips, function (b) { b.classList.toggle('on', b === t); });
      return;
    }
    if (t.hasAttribute('data-chretry')) {
      e.preventDefault();
      mountChapters(+t.getAttribute('data-chretry'));
      return;
    }
    if (t.hasAttribute('data-chview')) {
      e.preventDefault();
      UI.chView = t.getAttribute('data-chview');
      var box = document.getElementById('chs');
      if (box) box.classList.toggle('compact', UI.chView === 'title');
      Array.prototype.forEach.call(document.querySelectorAll('#chs [data-chview]'), function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-chview') === UI.chView));
      });
      return;
    }

    if (t.hasAttribute('data-check')) {
      e.preventDefault();
      e.stopPropagation();
      var n = t.getAttribute('data-check');
      if (ST.read[n]) delete ST.read[n]; else ST.read[n] = true;
      save();
      var b = BYN[n];
      toast(ST.read[n] ? b.ko + ' 읽음' : b.ko + ' 읽음 해제');
      rerender();
      return;
    }
    if (t.hasAttribute('data-test')) {
      UI.test = t.getAttribute('data-test');
      Array.prototype.forEach.call(document.querySelectorAll('#segTest button'), function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-test') === UI.test);
      });
      updateToc();
      return;
    }
    if (t.hasAttribute('data-tl')) {
      UI.tl = t.getAttribute('data-tl');
      rerender();
      return;
    }
    if (t.hasAttribute('data-map')) {
      UI.map = t.getAttribute('data-map');
      UI.fit = false;
      rerender();
      return;
    }
    if (t.hasAttribute('data-zoom')) {
      var step = +t.getAttribute('data-zoom');
      var z = UI.zoom[UI.map];
      if (step > 0) z = Math.min(3.4, +(z + (z < 1.5 ? 0.6 : 0.8)).toFixed(2));
      else z = Math.max(1, +(z - (z <= 1.6 ? 0.6 : 0.8)).toFixed(2));
      UI.zoom[UI.map] = z;
      UI.fit = false;
      document.getElementById('btnFit').classList.remove('on');
      fitMap();
      return;
    }
    if (t.hasAttribute('data-fs')) {
      ST.prefs.fs = t.getAttribute('data-fs');
      applyPrefs(); save(); syncSheet();
      return;
    }
    if (t.hasAttribute('data-theme-set')) {
      ST.prefs.theme = t.getAttribute('data-theme-set');
      applyPrefs(); save(); syncSheet();
      return;
    }
    if (t.hasAttribute('data-sheet-close')) { closeSheet(); return; }
  });

  document.addEventListener('click', function (e) {
    var fit = e.target.closest && e.target.closest('#btnFit');
    if (fit) {
      UI.fit = !UI.fit;
      fit.classList.toggle('on', UI.fit);
      fitMap();
      return;
    }
    var clr = e.target.closest && e.target.closest('#qClear');
    if (clr) {
      UI.q = '';
      var inp = document.getElementById('q');
      inp.value = '';
      document.getElementById('searchWrap').classList.remove('has');
      updateToc();
      inp.focus();
      return;
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'q') {
      UI.q = e.target.value;
      document.getElementById('searchWrap').classList.toggle('has', !!UI.q);
      updateToc();
      return;
    }
    if (e.target.classList && e.target.classList.contains('memo')) {
      var el = e.target;
      var n = el.getAttribute('data-memo');
      var qi = el.getAttribute('data-qi');
      clearTimeout(el._t);
      el._t = setTimeout(function () {
        if (n) {
          var m = ST.memo[n] || (ST.memo[n] = {});
          if (el.value.trim()) m[qi] = el.value; else delete m[qi];
        } else {
          var bn = el.getAttribute('data-note');
          if (el.value.trim()) ST.note[bn] = el.value; else delete ST.note[bn];
        }
        save();
        var flag = el.parentNode.querySelector('.saved');
        if (flag) { flag.classList.add('on'); clearTimeout(flag._t); flag._t = setTimeout(function () { flag.classList.remove('on'); }, 1200); }
      }, 260);
    }
  });

  document.addEventListener('keydown', function (e) {
    var cb = e.target.closest && e.target.closest('[data-check]');
    if (cb && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      cb.click();
    }
    if (e.key === 'Escape' && !sheet.hidden) closeSheet();
  });

  window.addEventListener('scroll', function () {
    topbar.classList.toggle('scrolled', window.scrollY > 6);
  }, { passive: true });

  btnBack.addEventListener('click', function () {
    if (history.length > 1) history.back();
    else go('#/');
  });

  document.getElementById('btnFont').addEventListener('click', openSheet);
  document.getElementById('btnTheme').addEventListener('click', function () {
    var order = ['auto', 'light', 'dark'];
    var i = order.indexOf(ST.prefs.theme);
    ST.prefs.theme = order[(i + 1) % 3];
    applyPrefs(); save(); syncSheet();
    toast(ST.prefs.theme === 'auto' ? '기기 설정을 따릅니다' : ST.prefs.theme === 'light' ? '밝은 화면' : '어두운 화면');
  });
  document.getElementById('btnResetRead').addEventListener('click', function () {
    if (!readCount()) { toast('해제할 읽음 표시가 없습니다'); return; }
    if (!confirm('66권 읽음 표시를 모두 해제할까요?')) return;
    ST.read = {}; save(); syncSheet(); rerender(); toast('읽음 표시를 모두 해제했습니다');
  });

  /* map double tap */
  document.addEventListener('click', function (e) {
    var stage = e.target.closest && e.target.closest('#mapStage');
    if (!stage) return;
    var now = Date.now();
    if (stage._last && now - stage._last < 320) {
      var z = UI.zoom[UI.map] > 1.2 ? 1 : 2.4;
      UI.zoom[UI.map] = z;
      UI.fit = false;
      fitMap();
      var pct = document.getElementById('zoomPct');
      if (pct) pct.textContent = Math.round(z * 100) + '%';
      var rect = stage.getBoundingClientRect();
      var fx = (e.clientX - rect.left + stage.scrollLeft) / stage.scrollWidth;
      var fy = (e.clientY - rect.top + stage.scrollTop) / stage.scrollHeight;
      requestAnimationFrame(function () {
        stage.scrollLeft = fx * stage.scrollWidth - (e.clientX - rect.left);
        stage.scrollTop = fy * stage.scrollHeight - (e.clientY - rect.top);
      });
      stage._last = 0;
    } else {
      stage._last = now;
    }
  });

  window.addEventListener('resize', function () { if (document.getElementById('mapStage')) fitMap(); });

  /* sheet */
  function openSheet() { sheet.hidden = false; document.body.classList.add('lock'); syncSheet(); }
  function closeSheet() { sheet.hidden = true; document.body.classList.remove('lock'); }
  function syncSheet() {
    var f = ST.prefs.fs, th = ST.prefs.theme;
    Array.prototype.forEach.call(document.querySelectorAll('#segFont button'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-fs') === f);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#segTheme button'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-theme-set') === th);
    });
    var rs = document.getElementById('readSummary');
    if (rs) rs.textContent = readCount() + ' / 66권';
  }

  var THEME_METAS = document.querySelectorAll('meta[name="theme-color"]');
  function applyPrefs() {
    var t = ST.prefs.theme;
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.setAttribute('data-fs', ST.prefs.fs);
    var dark = t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var sb = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (sb) sb.setAttribute('content', dark ? 'black' : 'default');
    for (var i = 0; i < THEME_METAS.length; i++) {
      if (i > 0) { THEME_METAS[i].remove(); continue; }
      THEME_METAS[i].removeAttribute('media');
      THEME_METAS[i].setAttribute('content', dark ? '#15110D' : '#FAF5EB');
    }
  }

  /* ---------------- boot ---------------- */
  load();
  applyPrefs();
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', applyPrefs);
  }
  render();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
