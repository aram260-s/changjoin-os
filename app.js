/* 창조인 업무 OS — MY 창조인(KPI 도달률) · 메일 자동배분·넘겨주기 판 (2026-12-22)
   첫 화면: 오늘 챙길 일의 '숫자 하나'와 가장 급한 1~2건. 나머지는 탭·링크로.
   탭 3개(오늘·메일·MY 창조인) · 범위(회사 전체=임원 접근코드 · 우리 팀 · 내 일)
   메일 역할 탭(전체·팀별·개인별·회신 불필요) · MY 창조인(개인 KPI 3축 · 도달률 %) */
(function () {
  "use strict";

  var APP_VER = "v2027.27";   /* 보드·문서·화면 버전 표기를 한 곳에서 맞춘다 */
  var D = window.initialData || {};
  if (!D.org) D.org = { depts: [], people: [] };
  var TODAY = D.today || "2026-12-22";
  var WEEK = D.week || { label: "", start: "2026-12-21", end: "2026-12-24", fetched_at: "" };
  var WEEK_END = (WEEK.end && WEEK.end >= TODAY) ? WEEK.end : isoAdd(TODAY, 6);

  // 임원 잠금: 접근코드 해시는 서버 데이터 폴더에만 있다(소스·공개 저장소엔 없음). 페이지는 서버가 준 서명 토큰을 이 세션(sessionStorage)에만 들고 쓴다.
  var S = { tok: "", exec: false };
  var WHO = { owner: false, ready: false };

  var SCOPED = {};   // scopeKey -> {tasks, archive}
  var MAILC = {};    // scopeKey -> /api/mail
  var MAILERR = {};  // scopeKey -> 1 (메일 요청 실패 · 메인 "연결 안 됨")
  var KPIC = {};     // scopeKey -> /api/kpi
  var COACHC = {};   // scopeKey -> /api/coach (KPI 보완 추천 · 하달 · 긴급 상태 띠)
  var EXECC = {};    // scopeKey -> /api/exec (임원 페이지)
  var ANNUALC = {};  // scopeKey -> /api/annual (2027 KPI · KPI 역산 추천)
  var MYHRC = {};    // scopeKey -> /api/myhr (내 정보 — KPI 달성률 · 인사평가 · 잔여 연차 · 근태)
  var ALERT = { seenMail: {}, seenAppr: {}, known: false, key: "", counts: {}, items: {}, busy: false, timer: null };

  var ui = {
    tab: "today",
    execCat: "approvals",   // approvals | progress | assignees | annual
    annualEdit: null,
    annualErr: "",
    liveAlert: null,        // 새 메일·새 결재 배너
    alertOpen: false,
    scope: "all",
    me: null,          // null = 미선택, "" = 임원(회사 전체), 이름
    team: "",
    view: null,        // null | {k:"list"} | {k:"archive"}
    list: { q: "", f: "all", d: "", who: "", limit: 40 },
    mailRole: "all",   // all | team | person | noneed
    mailF: "reply",    // reply | done | all
    mailQ: "",         // 메일 검색어
    mailHanded: false, // 내가 넘긴 메일 보기
    mailDept: "",
    mailOwner: "",
    mailLimit: 20,
    noiseLimit: 20,
    open: {},
    sheet: null,
    ownerPick: false,  // false | "change" | "handover"
    codeErr: "",
    drawer: false,
    toast: null
  };

  /* ── 작은 도구 ─────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // 공용 저장(모두가 같은 값을 보고 바꾼다): 완료·확인·회신 불필요·담당 변경
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lss(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsd(k) { try { localStorage.removeItem(k); return true; } catch (e) { return false; } }
  function jsget(k, fb) { var v = ls(k); if (v === null) return fb; try { return JSON.parse(v); } catch (e) { return fb; } }
  function jsset(k, o) { return lss(k, JSON.stringify(o)); }
  // 기기·세션에만 남는 값(보는 사람·팀·임원 토큰): 다른 사람에게 새지 않게 sessionStorage
  function ss(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sss(k, v) { try { sessionStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function ssd(k) { try { sessionStorage.removeItem(k); return true; } catch (e) { return false; } }

  function icon(name, cls) {
    return '<svg class="gi' + (cls ? " " + cls : "") + '" aria-hidden="true"><use href="#' + name + '"></use></svg>';
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function isoAdd(iso, n) {
    var t = Date.parse(iso + "T00:00:00Z");
    var d = new Date(t + n * 86400000);
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }
  function dday(iso) {
    if (!iso) return null;
    var a = Date.parse(TODAY + "T00:00:00Z"), b = Date.parse(String(iso).slice(0, 10) + "T00:00:00Z");
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((b - a) / 86400000);
  }
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  function wdOf(iso) { var t = Date.parse(iso + "T00:00:00Z"); return WD[new Date(t).getUTCDay()]; }
  function fmtDate(iso) {
    if (!iso) return "";
    var p = String(iso).slice(0, 10).split("-");
    var y = +p[0], m = +p[1], d = +p[2];
    var cur = TODAY.slice(0, 4);
    return (String(y) === cur ? "" : y + "년 ") + m + "월 " + d + "일";
  }
  function fmtShortDate(iso) {
    if (!iso) return "";
    var p = String(iso).slice(0, 10).split("-");
    return (+p[1]) + "/" + (+p[2]);
  }
  function fmtDateWD(iso) { return fmtDate(iso) + " " + wdOf(iso) + "요일"; }
  function fmtWeekday(iso) { return fmtDate(iso) + " " + wdOf(iso) + "요일"; }
  function fmtDateTime(iso) {
    if (!iso) return "";
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    return m ? (+m[2]) + "월 " + (+m[3]) + "일 " + m[4] + ":" + m[5] : String(iso);
  }

  /* ── 조직·사람 ─────────────────────────────────────────────── */
  function person(name) {
    for (var i = 0; i < D.org.people.length; i++) if (D.org.people[i].n === name) return D.org.people[i];
    return null;
  }
  function teamPeople(dept) { return D.org.people.filter(function (p) { return p.d === dept; }); }
  function deptTone(d) { var i = D.org.depts.indexOf(d); return i >= 0 ? " tone-" + (i % 5) : ""; }
  function personOfKey(key) {
    var p = person(key); if (p) return p;
    for (var i = 0; i < D.org.people.length; i++) { var q = D.org.people[i]; if (q.l === key || key.indexOf(q.n) === 0) return q; }
    return null;
  }
  function ownerLabel(t) {
    if (!t.ow || !t.ow.length) return "담당 미정";
    var lbl = t.ow.map(function (n) { var p = person(n); return p ? p.l : n; }).join(" · ");
    if (t.ow.length === 1 && isDeptName(t.ow[0])) lbl += " (팀 담당)";
    return lbl;
  }
  function whoParts() {
    if (ui.me === null) return { n: "누구신가요?", s: "" };
    if (ui.me === "") return { n: "임원", s: "회사 전체" };
    var p = person(ui.me);
    return { n: p ? p.l : ui.me, s: scopeLabel() };
  }
  function whoLabel() {
    if (ui.me === null) return "누구신가요?";
    if (ui.me === "") return "임원 · 회사 전체";
    var p = person(ui.me);
    return (p ? p.l : ui.me) + " · " + scopeLabel();
  }
  function scopeLabel() {
    if (ui.scope === "team") return ui.team || "우리 팀";
    if (ui.scope === "mine") return "내 업무";
    return "회사 전체";
  }
  function scopeKey() {
    if (ui.scope === "all") return "all";
    if (ui.scope === "team") return "team:" + (ui.team || "");
    return "mine:" + (ui.me || "");
  }
  function scopeQS() {
    return "scope=" + encodeURIComponent(ui.scope) + "&team=" + encodeURIComponent(ui.team || "") + "&me=" + encodeURIComponent(ui.me || "");
  }
  // 사람이 바뀌면 viewer 기준 데이터를 다시 받는다(팀 범위 캐시는 같은 scopeKey라도 보는 사람이 다르다).
  function clearDataCaches() { SCOPED = {}; MAILC = {}; MAILERR = {}; KPIC = {}; COACHC = {}; EXECC = {}; ANNUALC = {}; MYHRC = {}; resetAlertKnown(); }
  function curData() { return SCOPED[scopeKey()] || null; }
  function curTasks() { var d = curData(); return (d && d.tasks) || []; }
  function curArchive() { var d = curData(); return (d && d.archive) || { items: [], count: 0, closed: 0, carried: 0 }; }
  function curMail() { return MAILC[scopeKey()] || null; }
  function curKpi() { return KPIC[scopeKey()] || null; }
  function curCoach() { return COACHC[scopeKey()] || null; }
  function curExec() { return EXECC[scopeKey()] || null; }
  function curAnnual() { return ANNUALC[scopeKey()] || null; }
  function curMyhr() { return MYHRC[scopeKey()] || null; }
  function annualView() {
    if (ui.scope === "all") {
      var e = curExec();
      if (!e) return curAnnual();
      return { ok: true, role: "exec", plan: e.plan, items: e.recs || [], coverage: e.coverage || null };
    }
    return curAnnual();
  }
  function alertKey() { return scopeKey() + "|" + (ui.me || ""); }
  function resetAlertKnown() {
    ALERT.seenMail = {}; ALERT.seenAppr = {}; ALERT.known = false; ALERT.key = "";
    ALERT.counts = {}; ALERT.items = {}; ui.liveAlert = null;
  }
  /* ── 후속 승격 17건 실무 처리 — 검토일 확정(rd)·검토 상태(cs)·메모(nt). 앱(미니앱 저장값)에 저장돼 같은 미니앱을 쓰는 사람이 같은 값을 봐요 ── */
  var CARRY_ST = { todo: "검토 전", doing: "진행 중", hold: "보류", done: "완료" };
  function nowISO() {
    var d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function whoShort() { return (ui.me && person(ui.me)) ? person(ui.me).n : (S.exec ? "임원" : (ui.me || "")); }
  function viewerCanTeam() {
    if (S.exec && ui.me === "") return true;
    if (ui.me && ui.me !== "") { var p = person(ui.me); return !!(p && p.lead); }
    return false;
  }
  function nextMon(iso) { var d = new Date(Date.parse(iso + "T00:00:00Z")).getUTCDay(); var add = (8 - d) % 7; if (add === 0) add = 7; return isoAdd(iso, add); }
  /* v2027.20 (5회전 P1 ③): 주말·공휴일은 영업일이 아니다 (coach.py KR_HOLIDAYS와 같은 목록). */
  var KR_HOL = { "2026-12-25": 1, "2027-01-01": 1, "2027-02-06": 1, "2027-02-07": 1, "2027-02-08": 1, "2027-02-09": 1, "2027-03-01": 1, "2027-05-01": 1, "2027-05-03": 1, "2027-05-05": 1, "2027-05-13": 1, "2027-06-06": 1, "2027-07-17": 1, "2027-07-19": 1, "2027-08-15": 1, "2027-08-16": 1, "2027-09-14": 1, "2027-09-15": 1, "2027-09-16": 1, "2027-10-03": 1, "2027-10-04": 1, "2027-10-09": 1, "2027-10-11": 1, "2027-12-25": 1, "2027-12-27": 1 };
  function isBizDay(iso) { if (!iso) return false; var w = new Date(Date.parse(iso + "T00:00:00Z")).getUTCDay(); return w > 0 && w < 6 && !KR_HOL[iso]; }
  function nextBizDay(iso) { var d = iso; for (var i = 0; i < 15; i++) { if (isBizDay(d)) return d; d = isoAdd(d, 1); } return d; }
  /* v2027.20 (5회전 P1 ②): 이월 정리 — 다음 주로 넘김(carr) / 그 짝으로 이번 주로 당김(pull) */
  function carryRec(id) { return jsget("carr:" + id, null); }
  function pullRec(id) { return jsget("pull:" + id, null); }
  function carryNextDay() { return nextBizDay(nextMon(TODAY)); }
  function carryCapacity() {
    var n = 0;
    curTasks().forEach(function (t) { var sd = sortDate(t); if (!isDone(t) && !t.pay && !carryRec(t.id) && sd && sd > TODAY && sd <= WEEK_END) n += 1; });
    return n;
  }
  function carryUsed() { var n = 0; curTasks().forEach(function (t) { var c = carryRec(t.id); if (c && c.s === "next") n += 1; }); return n; }
  function carryRd(id) { var v = ls("rd:" + id); return /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : null; }
  function carryRdBy(id) { return jsget("rdby:" + id, null); }
  function carryCs(id) { var o = jsget("cs:" + id, null); return (o && CARRY_ST[o.s]) ? o : null; }
  function carrySt(id) { var o = carryCs(id); return o ? o.s : "todo"; }
  function carryNotes(id) { var a = jsget("nt:" + id, []); return Array.isArray(a) ? a : []; }
  function carryMeta(t) {
    var out = [];
    if (!t || t.src !== "old") return out;
    var cs = carryCs(t.id);
    if (cs && (cs.s === "doing" || cs.s === "hold")) out.push(CARRY_ST[cs.s]);
    var nn = carryNotes(t.id).length;
    if (nn) out.push("메모 " + nn);
    return out;
  }
  function syncShort(lbl) {
    var m = String(lbl || "").match(/^(\d{1,2})월\s*(\d{1,2})일\s*(\d{1,2}:\d{2})$/);
    return m ? (+m[1]) + "/" + (+m[2]) + " " + m[3] : String(lbl || "");
  }
  function sortDate(t) {
    var cr = carryRec(t.id); if (cr && cr.s === "next" && cr.to) return cr.to;   /* v2027.20: 다음 주로 넘긴 일 */
    var pr = pullRec(t.id); if (pr && pr.to) return pr.to;                        /* v2027.20: 이번 주로 당긴 일 */
    if (t.src === "old") { var rd = carryRd(t.id); if (rd) return rd; }
    return t.due || t.plan || "";
  }
  function isDone(l) { return l.st === "done" || ls("td:" + l.id) === "1" || (l.src === "old" && carrySt(l.id) === "done"); }
  /* v2027.16: '지남·오늘'은 엑셀에 날짜가 적힌 일만 센다(마감 due → 예정 plan).
     날짜 칸이 빈 일은 금요 마감을 넣어 지남으로 세지 않고 '기한 없음/날짜 확인'으로 따로 둔다. */
  function bucket(t) {
    if (isDone(t)) return "done";
    /* v2027.18: 결제 대기(세금계산서 발행·대금청구 완료 → 입금 대기)는 날짜가 아니라 '결제 대기'로 묶는다. */
    if (t.pay) return "pay";
    var d = sortDate(t);
    if (!d) return t.old ? "olddue" : "nodue";
    var dd = dday(d);
    if (dd < 0) return "over";
    if (dd === 0) return "today";
    if (d <= WEEK_END) return "week";
    return "later";
  }
  var B_ORDER = { over: 0, today: 1, week: 2, later: 3, pay: 4, olddue: 5, nodue: 6, done: 7 };
  function groupsOf(tasks) {
    var g = { over: [], today: [], week: [], later: [], pay: [], olddue: [], nodue: [], done: [] };
    tasks.forEach(function (t) { g[bucket(t)].push(t); });
    ["over", "today", "week", "later", "pay", "olddue", "nodue", "done"].forEach(function (k) {
      g[k].sort(function (a, b) {
        if (k === "over") return (sortDate(a) < sortDate(b) ? -1 : sortDate(a) > sortDate(b) ? 1 : 0);
        if (k === "today" || k === "done" || k === "olddue") return 0;
        var da = sortDate(a) || "9999", db = sortDate(b) || "9999";
        return da < db ? -1 : da > db ? 1 : 0;
      });
    });
    return g;
  }
  function nextDue(tasks) {
    var ds = tasks.filter(function (t) { return !isDone(t) && sortDate(t) && dday(sortDate(t)) >= 0; })
      .map(function (t) { return sortDate(t); }).sort();
    return ds[0] || "";
  }
  // 우측 상태 배지 — 작은 동그라미 + 짧은 말(1일 지연 · 오늘 마감 · D-2)
  function duePill(t) {
    if (isDone(t)) return { s: "완료", c: "done" };
    var _cr = carryRec(t.id); if (_cr && _cr.s === "next") return { s: "다음 주로 넘김", c: "muted" };
    if (pullRec(t.id)) return { s: "이번 주로 당김", c: "today" };
    if (t.pay) return { s: "결제 대기" + (t.pay_days != null ? " " + t.pay_days + "일째" : ""), c: "muted" };
    if (t.src === "old") {
      var rd0 = carryRd(t.id);
      if (rd0) {
        var dr = dday(rd0);
        if (dr < 0) return { s: "검토 " + (-dr) + "일 지남", c: "over" };
        if (dr === 0) return { s: "오늘 검토", c: "today" };
        return { s: "검토일 " + fmtShortDate(rd0), c: "muted" };
      }
    }
    var d = sortDate(t) ? dday(sortDate(t)) : null;
    if (d === null) return t.old ? { s: "날짜 확인", c: "muted" } : null;
    if (t.due) {
      if (d < 0) return { s: (-d) + "일 지남", c: "over" };
      if (d === 0) return { s: "오늘 마감", c: "today" };
      return { s: fmtShortDate(t.due), c: "muted" };
    }
    if (d < 0) return (t.src === "old" ? { s: "검토 " + (-d) + "일 지남", c: "over" } : { s: (-d) + "일 지남", c: "over" });
    if (d === 0) return (t.src === "old" ? { s: "오늘 검토 제안", c: "today" } : { s: "오늘 예정", c: "today" });
    return { s: (t.src === "old" ? "검토 제안 " : "예정 ") + fmtShortDate(t.plan), c: "muted" };
  }
  function pillHTML(p) {
    if (!p || !p.s) return "";
    return '<span class="pill p-' + p.c + '"><i class="pill-dot"></i>' + esc(p.s) + '</span>';
  }

  /* ── 메일 ──────────────────────────────────────────────────── */
  function mailAll() { var m = curMail(); return (m && m.items) || []; }
  function mailNoise() { var m = curMail(); return (m && m.noise_items) || []; }
  function effOwner(m) {
    var o = ls("mo:" + m.id);
    if (o !== null && o !== "") return o === "__none" ? "" : o;
    return m.owner || "";
  }
  function effDept(m) {
    var o = ls("mo:" + m.id);
    if (o && o !== "__none") { var p = person(o); if (p) return p.d; }
    return m.dept || "";
  }
  function mailLocalOverride(m) { var o = ls("mo:" + m.id); return (o !== null && o !== ""); }
  function mailDismissed(m) { return ls("rf:" + m.id) === "1"; }
  function dismissedIds() {
    var ids = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("rf:") === 0 && localStorage.getItem(k) === "1") ids.push(k.slice(3));
      }
    } catch (e) { /* 무시 */ }
    return ids;
  }
  function mailLive() { return mailAll().filter(function (m) { return !mailDismissed(m); }); }
  function mailDis() { return mailAll().filter(mailDismissed); }
  function mailIsNone(m) { var o = effOwner(m); return !o || o === "미지정"; }
  function mailEffState(m) {
    if (mailDismissed(m)) return "dismissed";
    if (ls("mh:" + m.id) === "1") return "handled";
    return m.state;
  }
  function handledIds() {
    var ids = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("mh:") === 0 && localStorage.getItem(k) === "1") ids.push(k.slice(3));
      }
    } catch (e) { /* 무시 */ }
    return ids;
  }
  function localOverrides() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("mo:") === 0) out[k.slice(3)] = localStorage.getItem(k);
      }
    } catch (e) { /* 무시 */ }
    return out;
  }
  function moParam() {
    var mo = localOverrides(), parts = [];
    Object.keys(mo).forEach(function (id) { if (mo[id]) parts.push(id + ":" + mo[id]); });
    return parts.length ? "&mo=" + encodeURIComponent(parts.join(",")) : "";
  }
  function mailCounts(items) {
    var c = { unread: 0, awaiting: 0, handled: 0, attention: 0, total: 0 };
    (items || []).forEach(function (m) {
      var st = mailEffState(m);
      if (st === "unread") c.unread++;
      else if (st === "awaiting") c.awaiting++;
      else if (st === "handled") c.handled++;
    });
    c.total = c.unread + c.awaiting + c.handled;
    c.attention = c.unread + c.awaiting;
    return c;
  }
  // 이 화면의 범위에 맞는 메일. '넘겨주기'로 이 기기에서 담당을 바꾼 메일은 바뀐 담당의 범위에만 남긴다.
  function mailScopeLive() {
    var live = mailLive();
    if (ui.scope === "mine") {
      live = live.filter(function (m) {
        if (m.handed_from) return false;          // 서버가 '내가 넘긴 메일'로 표시한 건 내 목록에서 뺀다
        if (!mailLocalOverride(m)) return true;   // 서버가 이미 내 담당만 내려 줌
        var o = effOwner(m);
        return !!(ui.me && o && o.indexOf(ui.me) >= 0);
      });
    } else if (ui.scope === "team") {
      live = live.filter(function (m) {
        if (mailIsNone(m)) return false;          // 미지정은 '팀 배정 대기'로 따로
        if (!mailLocalOverride(m) && !m.handed_from) return true;
        var o = effOwner(m), p = person(o);
        if (p) return p.d === ui.team;
        return o === ui.team || D.org.depts.indexOf(o) < 0;
      });
    }
    return live;
  }
  function mailHeadItems() { return mailScopeLive(); }
  function mailHeadCounts() { return mailCounts(mailHeadItems()); }
  function mailWait(m) {
    if (!m.received_at) return "";
    var d = dday(String(m.received_at).slice(0, 10));
    if (d === null) return m.time_label || "";
    var wait = -d;
    if (wait <= 0) return "오늘";
    if (wait === 1) return "어제";
    return wait + "일째";
  }
  // 개인별 묶음: 사람은 사람 이름으로, 팀 명의('관리팀' 같은) 담당은 그 팀 이름으로 묶는다.
  function isDeptName(s) { return D.org.depts.indexOf(s) >= 0; }
  function ownerKey(m) {
    var o = effOwner(m);
    if (!o || o === "미지정") return "__none";
    if (person(o)) return o;
    if (isDeptName(o)) return o;
    var parts = o.split("·").map(function (x) { return x.trim(); });
    for (var i = 0; i < parts.length; i++) if (person(parts[i])) return parts[i];
    for (var j = 0; j < parts.length; j++) if (isDeptName(parts[j])) return parts[j];
    return o;
  }
  function ownerKeyLabel(k) {
    if (k === "__none") return "미지정";
    if (k === "__team") return "팀 담당";
    return k;
  }
  function mailOwnerMatch(m, key) {
    if (key === "__none") return mailIsNone(m);
    return ownerKey(m) === key;
  }
  function matchMailQ(m, q) {
    if (!q) return true;
    return [m.subject, m.sender, m.client, effOwner(m), m.folder, m.match_tag || ""].join(" ").toLowerCase().indexOf(q) >= 0;
  }
  // 내가 '넘겨주기'로 다른 사람에게 보낸 메일(이 화면 범위에서 빠진 것)
  function handedMails() {
    return mailAll().filter(function (m) {
      if (!mailLocalOverride(m) && !m.handed_from) return false;
      var o = effOwner(m);
      if (ui.scope === "mine") {
        if (m.handed_from) return m.handed_from === ui.me;
        return !(ui.me && o.indexOf(ui.me) >= 0);
      }
      if (ui.scope === "team") {
        if (m.handed_from) { var ph = person(m.handed_from); return !!(ph && ph.d === ui.team && effDept(m) !== ui.team); }
        var p = person(o);
        if (p) return p.d !== ui.team;
        return o !== ui.team;
      }
      return false;
    });
  }

  /* ── 정리한 옛 프로젝트(아카이브) ─────────────────────────────── */
  function archiveScoped() { return curArchive().items || []; }
  function archiveItem(id) {
    var out = null;
    archiveScoped().forEach(function (x) { if (x.id === id) out = x; });
    return out;
  }

  /* ── 범위·세션 ─────────────────────────────────────────────── */
  function applyDefaultScope() {
    if (ui.me === "") { ui.scope = S.exec ? "all" : "mine"; return; }
    if (ui.me === null) { ui.scope = S.exec ? "all" : "mine"; return; }
    var p = person(ui.me);
    if (p && p.lead && p.d && teamPeople(p.d).length > 1) { ui.scope = "team"; ui.team = p.d; return; }
    if (p && p.d && !ui.team) ui.team = p.d;
    ui.scope = "mine";
  }
  function pickPerson(name) {
    if (name === "") {
      if (!S.exec) { openSheet({ k: "code", next: "pick-exec" }); return; }
      ui.me = "";
      sss("os_me", "__exec");
      applyDefaultScope();
      ui.tab = "today"; ui.execCat = "approvals";
      ui.view = null; ui.mailDept = ""; ui.mailOwner = ""; ui.mailRole = "all"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false; ui.mailLimit = 20;
      clearDataCaches();
      closeSheet(); renderAll(); ensureScope(); window.scrollTo(0, 0);
      return;
    }
    // 2026-12-23 대표 지시: 개인 잠금 없음 — 이름을 고르면 바로 본인 화면으로 들어간다.
    doPick(name);
  }
  function doPick(name) {
    ui.me = name;
    sss("os_me", name);
    applyDefaultScope();
    if (ui.scope === "team") sss("os_team", ui.team);
    ui.view = null; ui.mailDept = ""; ui.mailOwner = ""; ui.mailRole = "all"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false; ui.mailLimit = 20;
    clearDataCaches();
    closeSheet(); renderAll(); ensureScope(); window.scrollTo(0, 0);
  }
  function setScope(scope) {
    ui.drawer = false; if ($("drawer")) renderDrawer();   /* v2027.24: 서랍에서 고르는 시트(팀·사람·코드)를 열 때 서랍을 닫는다 */
    if (scope === "all" && !S.exec) { openSheet({ k: "code", next: "scope" }); return; }
    if (scope === "all" && S.exec && ui.me !== "") { ui.me = ""; sss("os_me", "__exec"); applyDefaultScope(); }
    if (scope === "team" && !viewerCanTeam()) { showToast("팀 전체는 팀장·임원만 볼 수 있어요"); return; }
    if (scope === "team") {
      if (!ui.team) {
        var p = ui.me ? person(ui.me) : null;
        if (p && p.d) ui.team = p.d;
        if (!ui.team) { openSheet({ k: "team" }); return; }
        sss("os_team", ui.team);
      }
    }
    if (scope === "mine" && !ui.me) { openSheet({ k: "pick", mode: "switch" }); return; }
    ui.scope = scope; ui.view = null;
    if (ui.tab === "exec" && !(scope === "all" && S.exec)) ui.tab = "today";
    ui.mailDept = ""; ui.mailOwner = ""; ui.mailRole = "all"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false; ui.mailLimit = 20; ui.noiseLimit = 20;
    ui.list = { q: "", f: "all", d: "", who: "", limit: 40 };
    renderAll(); ensureScope(); window.scrollTo(0, 0);
  }
  function setTab(tab) {
    ui.drawer = false; if ($("drawer")) renderDrawer();
    if (tab === "exec") {
      if (!S.exec) return;
      if (ui.scope !== "all") { setScope("all"); return; }
      ui.tab = "exec"; ui.view = null; renderAll(); window.scrollTo(0, 0); return;
    }
    if (tab === "my" && ui.scope === "mine" && !ui.me) { openSheet({ k: "pick", mode: "switch" }); return; }
    ui.tab = tab; ui.view = null; ui.mailDept = ""; ui.mailOwner = ""; ui.mailRole = "all"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false;
    renderAll(); window.scrollTo(0, 0);
  }
  function execLock() {
    ui.drawer = false; if ($("drawer")) renderDrawer();
    S.tok = ""; S.exec = false; ssd("os_exec_tok"); clearDataCaches();
    if (ui.me === "") { ui.me = null; ssd("os_me"); }
    applyDefaultScope();
    ui.view = null; ui.mailDept = ""; ui.mailOwner = ""; ui.mailRole = "all"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false;
    renderAll(); ensureScope(); window.scrollTo(0, 0);
    showToast("임원 잠금을 잠갔어요");
  }
  function onExecLost() {
    if (S.exec) { S.tok = ""; S.exec = false; ssd("os_exec_tok"); showToast("임원 잠금이 풀렸어요. 접근코드를 다시 넣어 주세요"); }
    if (ui.me === "") { ui.me = null; ssd("os_me"); }
    if (ui.scope === "all") { applyDefaultScope(); if (ui.scope === "all") ui.scope = "mine"; }
    ui.view = null;
    renderAll();
    if (ui.scope === "mine" && !ui.me) { openSheet({ k: "pick", mode: "first" }); return; }
    ensureScope();
    openSheet({ k: "code", next: "scope" });
  }

  /* ── 상단·범위·탭바·레일 ───────────────────────────────────── */
  /* v2027.25 (r1 Claude P0-1): 주간 목록이 지난주 것인지 — WEEK.start가 이번 주 월요일보다 앞서면 「새 주간 목록 대기」 */
  function listIsStale() { var wm = weekMeta(); return !!(WEEK.start && WEEK.start < wm.mon); }
  /* v2027.25 (r1 P1): ☰ 점·서랍 '알림' 숫자 = 승인·확인 대기(알림의 결재 몫) */
  function homePayN() { try { return weeklyPaceStats(weeklySets()).payN; } catch (e) { return 0; } }
  function alertApprovals() {
    if (ALERT.counts && ALERT.counts.approvals != null) return ALERT.counts.approvals;
    var e = curExec(); return (e && e.summary && e.summary.approvals) || 0;
  }
  function alertBellCount() {
    if (ALERT.counts && (ALERT.counts.mail != null || ALERT.counts.approvals != null)) {
      return (ALERT.counts.mail || 0) + (ALERT.counts.approvals || 0);
    }
    var e = curExec();
    return e ? (e.summary.alerts || 0) : 0;
  }
  function topTabName(t) {
    if (t === "today") return "업무 OS";
    if (t === "mail") return "메일";
    if (t === "my") return "내 정보";
    if (t === "kpi") return "성과";
    if (t === "exec") return "회사 현황";
    return "업무 OS";
  }
  function mdTxt(d) { d = d || TODAY; return Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) + " (" + wdOf(d) + ")"; }
  /* v2027.24 (0차 검수 P0-4): 승인·확인 대기(알림의 결재 몫)가 있을 때만 ☰ 에 점 하나 — 숫자·문구 없음 */
  function menuDotOn() { return alertApprovals() > 0 || homePayN() > 0; }
  /* v2027.24: 헤더는 ☰ · 화면 이름 · 날짜만 (메일 알약·종·사람 아이콘은 ☰ 서랍/레일로) */
  function topHTML() {
    var nm = (ui.tab === "today" && !ui.view) ? "업무 OS" : topTabName(ui.tab);
    var dot = menuDotOn();
    return '<button class="hamb' + (dot ? " has-dot" : "") + '" type="button" data-act="drawer-open" aria-haspopup="dialog" aria-label="메뉴 열기' + (dot ? ' — 승인·확인 대기 있음' : '') + '">' + icon("i-menu") + (dot ? '<i class="hamb-dot" aria-hidden="true"></i>' : '') + '</button>' +
      '<span class="top-name">' + esc(nm) + '</span>' +
      '<span class="top-date">' + esc(mdTxt()) + ' · ' + esc(weekMeta().dday.replace("마감 D-", "마감 D-")) + '</span>';
  }

  /* ── 왼쪽 위 ☰ 서랍 (모바일) — 보는 범위 · 팀 · 잠금 · 화면 ── */
  function dico(id) { return '<span class="di" aria-hidden="true">' + icon(id) + '</span>'; }
  function dviewRow(v, label, ic, on) {
    return '<button class="drow' + (on ? " on" : "") + '" type="button" data-act="open-view" data-v="' + v + '"' + (on ? ' aria-current="page"' : '') + '>' + dico(ic) + '<span>' + label + '</span></button>';
  }
  /* v2027.24 서랍: 보는 범위 + 대분류 4개(① 이번 주 ② 회사·성과 ③ 나의 것 ④ 설정·정보) */
  function drawerInnerHTML() {
    var h = '<div class="drawer-head"><h2 id="drawerTitle">메뉴</h2><button class="dclose" type="button" data-act="drawer-close" aria-label="메뉴 닫기">' + icon("i-x") + '</button></div>';
    h += '<p class="dsec">보는 범위</p><div class="dscope" role="group" aria-label="보는 범위">';
    h += '<button class="drow' + (ui.scope === "all" ? " on" : "") + '" type="button" data-act="scope-set" data-v="all"' + (ui.scope === "all" ? ' aria-current="true"' : '') + '>' + dico("i-exec") + '<span>회사 전체</span>' + (!S.exec ? icon("i-lock", "dlock") : '') + '</button>';
    if (viewerCanTeam()) h += '<button class="drow' + (ui.scope === "team" ? " on" : "") + '" type="button" data-act="scope-set" data-v="team">' + dico("i-team") + '<span>우리 팀</span>' + (ui.team ? '<span class="dn">' + esc(ui.team) + '</span>' : '') + '</button>';
    if (ui.scope === "team" && ui.me === "") h += '<button class="drow" type="button" data-act="pick-team">' + dico("i-team") + '<span>팀 고르기</span><span class="dn">' + esc(ui.team || "") + '</span></button>';
    h += '<button class="drow' + (ui.scope === "mine" ? " on" : "") + '" type="button" data-act="scope-set" data-v="mine">' + dico("i-me") + '<span>내 업무</span>' + (ui.me ? '<span class="dn">' + esc(person(ui.me) ? person(ui.me).l : ui.me) + '</span>' : '') + '</button>';
    h += '</div>';
    h += '<button class="drow dwho" type="button" data-act="pick-open">' + dico("i-me") + '<span>사람 바꾸기</span><span class="dn">' + esc(whoLabel()) + '</span></button>';

    var mm = homeMailStats();
    var mn = MAILERR[scopeKey()] ? "" : (mm.attention > 0 ? "확인할 " + mm.attention + "통" : "");
    var an = alertApprovals();
    var onW = (ui.view && ui.view.k === "week"), onP = (ui.view && ui.view.k === "people"), onC = (ui.view && ui.view.k === "carry");
    var onL = (ui.view && ui.view.k === "list");

    h += '<p class="dsec">이번 주</p><nav class="dnav" aria-label="이번 주">';
    h += '<button class="drow' + (ui.tab === "today" && !ui.view ? " on" : "") + '" type="button" data-act="tab" data-v="today"' + (ui.tab === "today" && !ui.view ? ' aria-current="page"' : '') + '>' + dico("i-week") + '<span>이번 주 할 일</span></button>';
    h += dviewRow("week", "이번 주 전체", "i-layers", !!onW);
    h += dviewRow("people", "사람별", "i-team", !!onP);
    h += dviewRow("carry", "이월 정리", "i-cal", !!onC);
    h += '<button class="drow' + (onL && ui.list.f === "all" ? " on" : "") + '" type="button" data-act="open-list" data-f="all">' + dico("i-doc") + '<span>전체 업무</span></button>';
    var pn = homePayN();
    h += '<button class="drow' + (onL && ui.list.f === "pay" ? " on" : "") + '" type="button" data-act="open-list" data-f="pay">' + dico("i-bank") + '<span>결제 대기</span>' + (pn > 0 ? '<span class="dn">' + pn + '건</span>' : '') + '</button>';
    h += '</nav>';

    h += '<p class="dsec">회사</p><nav class="dnav" aria-label="회사">';
    h += '<button class="drow' + (ui.tab === "kpi" && !ui.view ? " on" : "") + '" type="button" data-act="tab" data-v="kpi">' + dico("i-kpi") + '<span>성과</span></button>';
    if (S.exec) h += '<button class="drow' + (ui.tab === "exec" && !ui.view ? " on" : "") + '" type="button" data-act="tab" data-v="exec">' + dico("i-case") + '<span>회사 현황</span></button>';
    h += '<button class="drow' + (ui.tab === "mail" && !ui.view ? " on" : "") + '" type="button" data-act="tab" data-v="mail">' + dico("i-mail") + '<span>메일</span>' + (mn ? '<span class="dn">' + esc(mn) + '</span>' : '') + '</button>';
    h += '<button class="drow" type="button" data-act="open-alerts">' + dico("i-bell") + '<span>알림·승인</span>' + (an > 0 ? '<span class="dn hot">' + an + '</span>' : '') + '</button>';
    h += '</nav>';

    h += '<p class="dsec">나의 것</p><nav class="dnav" aria-label="나의 것">';
    h += '<button class="drow' + (ui.tab === "my" && !ui.view ? " on" : "") + '" type="button" data-act="tab" data-v="my">' + dico("i-me") + '<span>내 정보</span></button>';
    h += '<button class="drow" type="button" data-act="sites-open" aria-haspopup="dialog">' + dico("i-grid") + '<span>나의 사이트</span></button>';
    h += '</nav>';

    h += '<p class="dsec">설정·정보</p><nav class="dnav" aria-label="설정·정보">';
    if (S.exec) h += '<button class="drow" type="button" data-act="exec-lock">' + dico("i-lock") + '<span>임원 잠금 닫기</span></button>';
    h += '<button class="drow" type="button" data-act="open-info">' + dico("i-shield") + '<span>정보 · ' + esc(APP_VER) + '</span></button>';
    h += '</nav>';
    return h;
  }

  function renderDrawer() {
    var el = $("drawer");
    if (!el) return;
    if (!ui.drawer) { el.innerHTML = ""; el.className = "drawer-root"; return; }
    el.className = "drawer-root open";
    el.innerHTML = '<div class="drawer-scrim" data-act="drawer-close"></div><aside class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="drawerTitle">' + drawerInnerHTML() + '</aside>';
  }
  function liveHTML() {
    var parts = [];
    if (window.__STATIC_DEPLOY__) {
      parts.push('<p class="live-static">미리보기 스냅샷 · ' + (typeof TODAY === "string" ? (Number(TODAY.slice(5, 7)) + "월 " + Number(TODAY.slice(8, 10)) + "일") : "") + ' 기준 · 보기 전용(이 브라우저에만 보임 · 회사 데이터에 반영 안 됨)</p>');
    }
    if (ui.liveAlert) {
      parts.push('<button class="livebar" type="button" data-act="live-go"><span class="live-dot"></span><span class="live-t">' + esc(ui.liveAlert.text) + '</span><span class="live-go">바로 보기</span>' + icon("i-chev", "chev") + '</button>');
    }
    return parts.join("");
  }
  function renderLive() {
    var el = $("live");
    if (el) el.innerHTML = liveHTML();
  }
  function viewHeading() {
    var k = ui.view ? ui.view.k : "";
    if (k === "archive") return ["정리한 옛 프로젝트", archiveScoped().length + "건"];
    if (k === "week") { var s = weeklySets(); return ["이번 주 전체", (s.fixed.length + s.buffer.length) + "건"]; }
    if (k === "people") { var w = weeklySets(); return ["사람별", weekOwnerKeys(w.fixed.concat(w.buffer)).keys.length + "명"]; }
    if (k === "carry") return ["자세한 숫자 · 이월 정리", ""];
    return [listTitle(), listFiltered().length + "건"];
  }
  function subbarHTML() {
    var vh = viewHeading();
    return '<div class="subbar"><button class="back" type="button" data-act="back" aria-label="뒤로">' + icon("i-back") + '</button>' +
      '<h1 class="sub-title">' + esc(vh[0]) + '</h1><span class="sub-n" id="subN">' + vh[1] + '</span></div>';
  }

  function scopeHTML() {
    if (ui.view) return subbarHTML();
    return "";
  }
  function coachBadgeCount() {
    var c = curCoach();
    if (!c) return 0;
    if (c.me && c.me.recs) return c.me.recs.filter(function (r) { return !r.dispatched && !isFixed(r.id); }).length;
    var n = 0;
    (c.teams || []).forEach(function (t) { (t.members || []).forEach(function (m) { if (!m.hidden) n += (m.recs || []).filter(function (r) { return !r.dispatched; }).length; }); });
    return n;
  }
  function execPendingCounts() {
    var e = curExec(), out = { approvals: 0, recs: 0, mail: 0, planDraft: false };
    if (e && e.summary) { out.approvals = e.summary.approvals || 0; out.mail = e.summary.mail_unread || 0; out.planDraft = e.plan && e.plan.status !== 'confirmed'; }
    out.recs = e ? (e.recs || []).length : 0;
    return out;
  }
  function execCatsHTML() {
    /* v2027.7: 숫자·승인 배지는 상단 핵심 요약과 1층 카드로 옮겼다 — 같은 수를 두 번 적지 않는다 */
    var cats = [["approvals", "할 일"], ["progress", "진행률"], ["assignees", "사람별"], ["recs", "추천한 일"], ["annual", "연간 목표"]];
    return '<div class="exec-cats" role="tablist" aria-label="임원 페이지 카테고리">' + cats.map(function (x) {
      return '<button type="button" role="tab" aria-selected="' + (ui.execCat === x[0]) + '" data-act="exec-cat" data-v="' + x[0] + '">' + x[1] + '</button>';
    }).join("") + '</div>';
  }
  /* 화면 목록 — 금주업무(홈) · 메일 · 내 정보 · KPI · 경영(임원) */
  function navTabs() {
    var t = [["today", "이번 주 할 일", "i-week"], ["my", "내 정보", "i-me"], ["kpi", "성과", "i-kpi"]];
    if (S.exec) t.push(["exec", "회사 현황", "i-case"]);
    return t;
  }
  function tabbarHTML() {
    var n = mailHeadCounts().attention;
    var tabs = navTabs();
    var row = tabs.map(function (t) {
      var badge = 0;
      if (t[0] === "mail") badge = n;
      return '<button class="tab" type="button" aria-current="' + (ui.tab === t[0] && !ui.view ? "page" : "false") + '" data-act="tab" data-v="' + t[0] + '">' +
        icon(t[2]) + '<span>' + t[1] + '</span>' + (badge > 0 ? '<span class="badge-n">' + badge + '</span>' : '') + '</button>';
    }).join("");
    return '<div class="tabrow">' + row + '</div>';
  }
  function railBtn(act, v, on, ic, label, extra, attr) {
    return '<button type="button"' + (on ? ' aria-current="page"' : '') + ' data-act="' + act + '"' + (v ? ' data-v="' + v + '"' : '') + (attr || '') + '>' + icon(ic) + label + (extra || '') + '</button>';
  }
  /* v2027.24 레일: 서랍과 같은 4 대분류 */
  function railHTML() {
    var p = (ui.me && ui.me !== "") ? person(ui.me) : null;
    var mc = mailHeadCounts();
    var h = '<span class="logo" role="img" aria-label="CHANGJOIN"></span>';
    var whoTxt = ui.me === "" ? "임원" : (p ? p.l : (ui.me === null ? "누구신가요?" : ui.me));
    h += '<div class="rail-who"><button type="button" data-act="pick-open" aria-label="사람 바꾸기 — ' + esc(whoLabel()) + '">' + esc(whoTxt) + icon("i-down", "chev") + '</button></div>';
    h += '<div class="rail-scope" role="group" aria-label="보는 범위">';
    h += '<button type="button" aria-current="' + (ui.scope === "all") + '" data-act="scope-set" data-v="all">' + dico("i-exec") + '회사 전체' + (!S.exec ? icon("i-lock", "lock") : '') + '</button>';
    if (viewerCanTeam()) h += '<button type="button" aria-current="' + (ui.scope === "team") + '" data-act="scope-set" data-v="team">' + dico("i-team") + '우리 팀<small>' + esc(ui.scope === "team" ? (ui.team || "") : "") + '</small></button>';
    if (ui.scope === "team" && ui.me === "") h += '<button type="button" class="rail-team" data-act="pick-team">' + dico("i-team") + esc(ui.team || "팀 고르기") + icon("i-down", "chev") + '</button>';
    h += '<button type="button" aria-current="' + (ui.scope === "mine") + '" data-act="scope-set" data-v="mine">' + dico("i-me") + '내 업무' + (ui.scope === "mine" && ui.me ? '<small>' + esc(person(ui.me) ? person(ui.me).l : ui.me) + '</small>' : '') + '</button>';
    h += '</div>';
    var onW = (ui.view && ui.view.k === "week"), onP = (ui.view && ui.view.k === "people"), onC = (ui.view && ui.view.k === "carry");
    var onL = (ui.view && ui.view.k === "list");
    h += '<div class="rail-nav">';
    h += '<p class="rail-sec">이번 주</p>';
    h += railBtn("tab", "today", ui.tab === "today" && !ui.view, "i-week", "이번 주 할 일");
    h += railBtn("open-view", "week", !!onW, "i-layers", "이번 주 전체");
    h += railBtn("open-view", "people", !!onP, "i-team", "사람별");
    h += railBtn("open-view", "carry", !!onC, "i-cal", "이월 정리");
    h += railBtn("open-list", "", !!(onL && ui.list.f === "all"), "i-doc", "전체 업무", "", ' data-f="all"');
    var pnr = homePayN();
    h += railBtn("open-list", "", !!(onL && ui.list.f === "pay"), "i-bank", "결제 대기", (pnr > 0 ? '<span class="rn-badge num">' + pnr + '</span>' : ''), ' data-f="pay"');
    h += '<p class="rail-sec">회사</p>';
    h += railBtn("tab", "kpi", ui.tab === "kpi" && !ui.view, "i-kpi", "성과", "");
    if (S.exec) h += railBtn("tab", "exec", ui.tab === "exec" && !ui.view, "i-case", "회사 현황", "");
    var mmr = homeMailStats();
    h += railBtn("tab", "mail", ui.tab === "mail" && !ui.view, "i-mail", "메일", (mmr.attention > 0 ? '<span class="rn-badge num">' + mmr.attention + '</span>' : ''));
    h += railBtn("open-alerts", "", false, "i-bell", "알림·승인", (alertApprovals() > 0 ? '<span class="rn-badge num">' + alertApprovals() + '</span>' : ''));
    h += '<p class="rail-sec">나의 것</p>';
    h += railBtn("tab", "my", ui.tab === "my" && !ui.view, "i-me", "내 정보");
    h += '<button type="button" class="rail-sites" data-act="sites-open" aria-haspopup="dialog" aria-label="나의 사이트·관리자 모음 열기">' + icon("i-grid") + '나의 사이트</button>';
    h += '<p class="rail-sec">설정·정보</p>';
    if (S.exec) h += '<button type="button" class="rail-lock" data-act="exec-lock">임원 잠금 닫기</button>';
    h += railBtn("open-info", "", false, "i-shield", "정보");
    h += '</div>';
    return h;
  }

  function renderAll() {
    try { ui.upd = updDots(); } catch (e) { ui.upd = {}; }
    $("top").innerHTML = topHTML();
    $("rail").innerHTML = railHTML();
    renderLive();
    var sw = $("scope");
    sw.innerHTML = scopeHTML();
    sw.classList.toggle("sub", !!ui.view);
    $("tabbar").innerHTML = tabbarHTML();
    $("tabbar").hidden = !!ui.view;
    $("tabbar").classList.toggle("exec-mode", !!(ui.tab === "exec" && ui.scope === "all" && !ui.view));
    if ($("app")) $("app").classList.toggle("exec-cats-on", !!(ui.tab === "exec" && ui.scope === "all" && !ui.view));
    renderDrawer();
    renderView();
    if (!renderAll._updT && !window.__STATIC_DEPLOY__) { renderAll._updT = setTimeout(function () { updSave(); }, 2500); }
  }
  function renderChrome() {
    $("top").innerHTML = topHTML();
    $("rail").innerHTML = railHTML();
    renderLive();
    var sw = $("scope");
    sw.innerHTML = scopeHTML();
    sw.classList.toggle("sub", !!ui.view);
    $("tabbar").innerHTML = tabbarHTML();
    $("tabbar").hidden = !!ui.view;
    $("tabbar").classList.toggle("exec-mode", !!(ui.tab === "exec" && ui.scope === "all" && !ui.view));
    if ($("app")) $("app").classList.toggle("exec-cats-on", !!(ui.tab === "exec" && ui.scope === "all" && !ui.view));
    renderDrawer();
  }
  function loadingHTML() {
    return '<section class="page-head"><p class="t2">불러오는 중</p><p class="loading d" aria-hidden="true">···</p></section>';
  }

  /* ── 오늘 화면 ─────────────────────────────────────────────── */
  function pickHTML(t) {
    var pill = duePill(t);
    var done = isDone(t);
    var meta = [];
    if (ui.scope !== "mine") meta.push(ownerLabel(t));
    if (t.c) meta.push(t.c);
    var amb = !done && t.st !== "done" && /완료/.test(t.t) && pill && pill.c !== "over" && pill.c !== "today";
    return '<div class="pickrow b-' + bucket(t) + (done ? ' done' : '') + '">' +
      '<button class="tcheck" type="button" data-act="task-toggle" data-id="' + esc(t.id) + '" aria-pressed="' + done + '" aria-label="' + esc(t.t.slice(0, 24)) + (done ? ' 완료 해제' : ' 완료 표시') + '">' + icon(done ? "i-check" : "i-circle") + '</button>' +
      '<button class="pick" type="button" data-act="open-task" data-id="' + esc(t.id) + '">' +
        '<span class="pick-main"><span class="b1 pick-t">' + esc(t.t) + (amb ? ' <span class="tag">완료 확인</span>' : '') + '</span>' +
        (meta.length ? '<span class="m pick-m">' + meta.map(esc).join(' · ') + '</span>' : '') + '</span>' +
        (pill ? pillHTML(pill) : '') +
      '</button></div>';
  }
  // 홈의 급한 2건 = '오늘 챙길 일' 목록 맨 위 2건과 같은 순서(버킷 → 날짜).
  function heroCmp(a, b) {
    var ba = B_ORDER[bucket(a)], bb = B_ORDER[bucket(b)];
    if (ba !== bb) return ba - bb;
    var da = sortDate(a) || "9999", db = sortDate(b) || "9999";
    return da < db ? -1 : da > db ? 1 : 0;
  }
  function eyebrowParts() {
    var parts = [];
    if (S.exec && ui.me) parts.push("임원 보기");
    parts.push(fmtWeekday(TODAY));
    return parts;
  }
  function mailUnassignedAttention() {
    return mailLive().filter(function (m) { return mailIsNone(m) && (m.state === "unread" || m.state === "awaiting"); }).length;
  }
  /* ── 금주 약속 — 월요 확정 → 금요 마감 페이스 보드 (2026-12-24 대표 지시) ──
     · 월요 회의에서 확정한 주간 리스트 업무 = 이번 주 할 일(기본 금요 마감)
     · 주중에 들어온 업무(옛 프로젝트 후속 등) = 주중 유입(버퍼) — 이번 주 할 일과 섞지 않는다
     · 지남·이월은 그대로 드러내어 금요 마감 회의에서 짚는다(임의 연기 금지 · 1:1 맞교환 + 임원 승인). */
  function weekMonday() {
    var s = WEEK.start || TODAY;
    /* 이번 주 목록이 지난 주 것이면(주말 등) 오늘이 속한 주의 월요일로 */
    if (wdOf(s) === "월" && TODAY >= s && TODAY <= isoAdd(s, 6)) return s;
    var map = { "일": 6, "월": 0, "화": 1, "수": 2, "목": 3, "금": 4, "토": 5 };
    return isoAdd(TODAY, -(map[wdOf(TODAY)] || 0));
  }
  function weekMeta() {
    var mon = weekMonday(), fri = isoAdd(mon, 4);
    while (fri > mon && !isBizDay(fri)) fri = isoAdd(fri, -1);   /* v2027.20: 금요일이 공휴일이면 그 주 마지막 영업일 */
    /* v2027.24 (0차 검수 P0-1): 주 5일 고정 대신 실제 영업일 수로 센다 — 1/1(금) 신정이면 이번 주 마감은 12/31(목) D-3 */
    var total = 0, elapsed = 0, left = 0, d = mon;
    for (var i = 0; i < 14; i++) {
      if (isBizDay(d)) { total += 1; if (d <= TODAY) elapsed += 1; else left += 1; }
      if (d >= fri) break;
      d = isoAdd(d, 1);
    }
    var dday = TODAY > fri ? "주간 마감 지남" : (left === 0 ? "오늘이 마감일" : "마감 D-" + left);
    return { mon: mon, fri: fri, total: total, elapsed: elapsed, left: left, dday: dday };
  }
  function weekTarget(t) {
    var cr = carryRec(t.id); if (cr && cr.s === "next" && cr.to) return { d: cr.to, kind: "moved" };
    var pr = pullRec(t.id); if (pr) return { d: pr.to || TODAY, kind: "pulled" };
    if (t.due) return { d: String(t.due).slice(0, 10), kind: "due" };
    if (t.plan) return { d: String(t.plan).slice(0, 10), kind: "plan" };
    return { d: weekMeta().fri, kind: "default" };   /* 날짜 미정 → 금요 마감 기본(가정) */
  }
  function weekTargetHTML(t, done) {
    var tg = weekTarget(t), wd = wdOf(tg.d), dd = dday(tg.d);
    if (tg.kind === "moved") return { text: "다음 주로 넘김", cls: "", d: tg.d, dd: null };   /* v2027.20: 이월 */
    if (tg.kind === "pulled") return { text: "이번 주로 당김", cls: " today", d: tg.d, dd: dd };   /* v2027.20: 1:1 맞교환으로 당김 */
    if (t.pay && !done) return { text: "결제 대기", cls: "", d: tg.d, dd: null };   /* v2027.18: 날짜 대신 결제 대기 */
    /* v2027.18: 날짜 칸이 빈 일(금요 마감 기본)은 그 주 금요일이 지나면 '지남'으로 세지 않는다 —
       홈 칩의 '지남'은 엑셀에 날짜가 적힌 일만 세는 것과 같은 기준(행의 '1일 지남'과 칩 16이 어긋나지 않게). */
    if (tg.kind === "default" && !done && dd !== null && dd < 0) return { text: "날짜 없음", cls: "", d: tg.d, dd: null };
    var txt = wd + (tg.kind === "plan" ? " 예정" : " 마감");
    var cls = "";
    if (!done && dd !== null) {
      if (dd < 0) { cls = " over"; txt = wd + " 마감 · " + (-dd) + "일 지남"; }
      else if (dd === 0) { cls = " today"; txt = "오늘 마감"; }
    } else if (done) cls = " done";
    return { text: txt, cls: cls, d: tg.d, dd: dd };
  }
  function weekCarry(t, done) {
    var n = parseInt(ls("wo:" + t.id) || "0", 10) || 0;   /* 임원 승인으로 이월된 횟수(기록) */
    var sd = sortDate(t), wm = weekMeta();
    if (!done && sd && sd < wm.mon) {
      var days = Math.round((Date.parse(TODAY + "T00:00:00Z") - Date.parse(sd + "T00:00:00Z")) / 86400000);
      n = Math.max(n, Math.max(1, Math.floor(days / 7) + 1));
    }
    return n;
  }
  function weeklySets() {
    var wm = weekMeta(), fixed = [], buffer = [], nodate = [];
    curTasks().forEach(function (t) {
      if (t.pay) return;   /* v2027.19: 결제 대기(입금 대기)는 이번 주 할 일(완료율 분모)에서 뺀다 */
      var sd = sortDate(t);
      var dn = (t.st === "done");
      if (t.src === "old") { if (!sd || sd <= wm.fri) buffer.push(t); }
      else if (!sd) fixed.push(t);   /* v2027.27 (r3 Claude P0-1): 주간 목록의 날짜 없는 일은 완료·미완료 모두 모집단에 넣는다 — 완료 8건의 원래 기한이 없어 한쪽만 빼면 비율이 부풀려진다 */
      else if (dn) { if (sd <= wm.fri) fixed.push(t); }
      else if ((sd >= wm.mon && sd <= wm.fri) || pullRec(t.id)) fixed.push(t);
      else if (sd < wm.mon && !(carryRec(t.id) && carryRec(t.id).s === "next")) fixed.push(t);  /* v2027.24: 지난주에서 넘어온 미완료(밀린 일)도 이번 주 할 일 모집단에 넣는다 */
    });
    return { fixed: fixed, buffer: buffer, nodate: nodate, wm: wm };
  }
  /* 새 업데이트 동그라미 — 지난 방문 때와 달라진 업무·승인에만 ● (단일 포인트 민트). 정적 배포본은 저장하지 않는다 */
  var UPD_KEY = "os_upd_seen_v1";
  function updSignature() {
    var sig = {};
    curTasks().forEach(function (t) { sig["t:" + t.id] = [t.st || "", t.sl || "", t.due || "", t.plan || "", (t.ow || []).join(",")].join("|"); });
    var e = curExec();
    if (e) (e.approvals || []).forEach(function (a) { sig["a:" + a.id] = [a.kind || "", a.due || "", a.meta || ""].join("|"); });
    return sig;
  }
  function updDots() {
    var prev = jsget(UPD_KEY, null), cur = updSignature(), out = {};
    if (prev && typeof prev === "object") {
      Object.keys(cur).forEach(function (k) { if (prev[k] !== undefined && prev[k] !== cur[k]) out[k.slice(2)] = 1; });
    }
    return out;
  }
  function updSave() {
    if (window.__STATIC_DEPLOY__) return;
    try { jsset(UPD_KEY, updSignature()); } catch (e) { /* 무시 */ }
  }
  function updDotHTML(on) { return on ? '<i class="upd-dot" aria-label="새 업데이트" title="새 업데이트"></i>' : ''; }
  /* v2027.14 글 다이어트: 기한 문구를 짧게 — '월 마감 · 4일 지남' → '4일 지남' */
  function wkDueText(tg, done) {
    if (done) return "완료";
    if (tg.cls.indexOf("over") >= 0) { var m = /(\d+)일 지남/.exec(tg.text); if (m) return m[1] + "일 지남"; }
    return tg.text;
  }
  /* 1차 교차검증(P0) 반영: '기한 지남'을 앞에 둔다는 말이 아니라, 위급한 순(지남 → 오늘 → 임박 → 예정)으로 정렬한다. 완료는 뒤로 */
  function weekSorted(list) {
    return list.slice().sort(function (a, b) {
      var da = isDone(a) ? 1 : 0, db = isDone(b) ? 1 : 0;
      if (da !== db) return da - db;
      var xa = weekTarget(a).d, xb = weekTarget(b).d;
      return xa < xb ? -1 : xa > xb ? 1 : 0;
    });
  }
  function wkRowHTML(t, isBuf, wm, noOwner) {
    var done = isDone(t), tg = weekTargetHTML(t, done), carry = weekCarry(t, done);
    var ol = (!noOwner && ui.scope !== "mine") ? ownerLabel(t) : "";
    var meta = [];
    if (ol) meta.push(ol);
    if (!noOwner && t.d && ol.indexOf(t.d) < 0) meta.push(t.d);
    if (isBuf) meta.push("주중 유입");
    var h = '<button class="wkrow' + (tg.cls === " over" ? " od" : "") + (done ? " done" : "") + '" type="button" data-act="open-task" data-id="' + esc(t.id) + '">';
    h += '<span class="wk-t">' + esc(t.t) + updDotHTML(!!ui.upd && ui.upd["t:" + t.id]) + '</span>';
    h += '<span class="wk-m2">';
    if (carry > 0) h += '<span class="wk-badge b-carry">이월 ' + carry + '회</span>';
    var _crn = carryRec(t.id); if (_crn && _crn.s === "next") h += '<span class="wk-badge b-carry">다음 주로 넘김</span>';
    if (pullRec(t.id)) h += '<span class="wk-badge b-carry">이번 주로 당김</span>';
    if (meta.length) h += '<span class="wk-meta">' + meta.map(esc).join(" · ") + '</span>';
    h += '<span class="wk-due' + tg.cls + '">' + esc(wkDueText(tg, done)) + '</span></span>';
    h += '</button>';
    return h;
  }
  /* 첫 화면 '먼저 챙길 일' 행 — 한 번에 완료 체크 + 누르면 상세 */
  function wkPickHTML(t, isBuf) {
    var done = isDone(t), tg = weekTargetHTML(t, done);
    var pcls = done ? "done" : (tg.cls.indexOf("over") >= 0 ? "over" : (tg.cls.indexOf("today") >= 0 ? "today" : "muted"));
    var pill = { s: wkDueText(tg, done), c: pcls };
    var ol = ui.scope !== "mine" ? ownerLabel(t) : "";
    var meta = [];
    if (ol) meta.push(ol);
    if (t.d && ol.indexOf(t.d) < 0) meta.push(t.d);
    if (isBuf) meta.push("주중 유입");
    return '<div class="pickrow wk-pick b-' + bucket(t) + (done ? ' done' : '') + '">' +
      (window.__STATIC_DEPLOY__ ? '<span class="tcheck ro" aria-hidden="true">' + icon(done ? "i-check" : "i-circle") + ' (보기 전용)'.slice(0,0) + '</span>' :
      '<button class="tcheck" type="button" data-act="task-toggle" data-id="' + esc(t.id) + '" aria-pressed="' + done + '" aria-label="' + esc(t.t.slice(0, 24)) + (done ? ' 완료 해제' : ' 완료 표시') + '">' + icon(done ? "i-check" : "i-circle") + '</button>') + '</button>' +
      '<button class="pick" type="button" data-act="open-task" data-id="' + esc(t.id) + '">' +
        '<span class="pick-main"><span class="b1 pick-t">' + esc(t.t) + updDotHTML(!!ui.upd && ui.upd["t:" + t.id]) + '</span>' +
        (meta.length ? '<span class="m pick-m">' + meta.map(esc).join(' · ') + '</span>' : '') + '</span>' +
        (pill ? pillHTML(pill) : '') +
      '</button></div>';
  }
  function weeklyPaceStats(sets) {
    var wm = sets.wm, all = sets.fixed.concat(sets.buffer);
    var wsum = 0, fixedDone = 0, odN = 0, todayN = 0, prevN = 0, nodateN = 0, nodueN = 0, oldN = 0, asN = 0, carryN = 0, remainN = 0, payN = 0;
    all.forEach(function (t) {
      var d = (t.st === "done");   /* v2027.26: 회사 진척률은 주간 목록의 진행상태 기준 — 이 기기의 ○ 체크(로컬)는 안 센다 */
      wsum += d ? 100 : (t.st === "check" ? 80 : (t.st === "doing" ? 55 : 0));
      if (!d) remainN += 1;
      if (!d && weekCarry(t, d) > 0) carryN += 1;
    });
    /* v2027.16: 지남·오늘은 엑셀에 적힌 날짜만(전체 75건 기준). 날짜가 빈 일은 '날짜 없음'으로 따로 센다. */
    curTasks().forEach(function (t) {
      if (isDone(t)) return;
      if (t.pay) { payN += 1; return; }   /* v2027.18: 결제 대기 — 날짜 칩이 아니라 '결제 대기' 칩으로 센다 */
      var sd = sortDate(t);
      if (!sd) { nodateN += 1; if (t.old) oldN += 1; else nodueN += 1; return; }
      var dd = dday(sd);
      if (dd < 0) { if (sd < wm.mon) prevN += 1; odN += 1; if (t.k === "A/S") asN += 1; }   /* v2027.24: 지난주에서 넘어온 일도 기한 지남에 포함 */
      else if (dd === 0) { todayN += 1; if (t.k === "A/S") asN += 1; }
    });
    sets.fixed.forEach(function (t) { if (t.st === "done") fixedDone += 1; });
    var pct = all.length ? Math.round(wsum / all.length) : 0;
    var expect = Math.round(wm.elapsed / wm.total * 100);
    var donePct = all.length ? Math.round(100 * fixedDone / all.length) : 0;
    return { pct: pct, expect: expect, fixedDone: fixedDone, donePct: donePct, odN: odN, todayN: todayN, prevN: prevN, nodateN: nodateN, nodueN: nodueN, oldN: oldN, asN: asN, carryN: carryN, remainN: remainN, allN: all.length, payN: payN };
  }
  function weeklyTop(all, n) {
    var rankOf = function (t) {
      if (isDone(t)) return 9;
      var tg = weekTargetHTML(t, false);
      if (tg.dd !== null && tg.dd < 0) return 0;
      if (tg.dd === 0) return 1;
      if (tg.dd === 1) return 2;
      return 5;
    };
    return all.slice().sort(function (a, b) {
      var ra = rankOf(a), rb = rankOf(b); if (ra !== rb) return ra - rb;
      var da = weekTarget(a).d, db = weekTarget(b).d; return da < db ? -1 : da > db ? 1 : 0;
    }).slice(0, n);
  }
  /* 첫 화면(경영)용 금주 약속 요약 구획 — 페이스 + 상위 3건 (제목 + 담당/D-day 1줄) */
  function weeklyCompactHTML(limit) {
    var sets = weeklySets(), all = sets.fixed.concat(sets.buffer);
    if (!all.length) return "";
    var wm = sets.wm, top = weeklyTop(all, limit || 3);
    var bufSet = {}; sets.buffer.forEach(function (t) { bufSet[t.id] = 1; });
    /* v2027.14: 진행률·완료 수는 위 요약 카드에 있으니 여기서는 제목 + 상위 3건 + 전체 링크만 */
    var h = '<section class="blk week-blk" aria-labelledby="weekTitleC">';
    h += '<div class="blk-h"><h2 class="blk-t" id="weekTitleC">이번 주 할 일</h2></div>';
    h += '<div class="week-list week-top">';
    top.forEach(function (t) { h += wkRowHTML(t, !!bufSet[t.id], wm); });
    h += '</div>';
    h += '<button class="wc-more" type="button" data-act="tab" data-v="today">전체 ' + all.length + '건' + icon("i-chev") + '</button>';
    h += '</section>';
    return h;
  }
  /* v2027.20 — 홈은 3단 위계로만 보여 준다.
     1단(지금 바로 할 일): 급한 일 3건 + 완료 버튼 + 한 줄 안내
     2단(이번 주 현황): 숫자 타일 4개 + '이번 주 할 일 전체' · '사람별로 보기'(접힘)
     3단(자세한 숫자·이월 정리): 산식과 보조 숫자, 이월 정리 버튼 (접힘) */
  function statTileHTML(k, v, act, f, hot) {
    var inner = '<span class="stat-k">' + esc(k) + '</span><b class="stat-v num">' + v + '</b>';
    if (act) return '<button class="stat' + (hot ? ' hot' : '') + '" type="button" data-act="' + act + '"' + (f ? ' data-f="' + esc(f) + '"' : '') + '>' + inner + '</button>';
    return '<div class="stat' + (hot ? ' hot' : '') + '">' + inner + '</div>';
  }
  function weekOverSplit(wm) {
    var due = 0, plan = 0;
    curTasks().forEach(function (t) {
      if (isDone(t) || t.pay) return;
      var sd = sortDate(t);
      if (!sd || dday(sd) === null || dday(sd) >= 0) return;
      if (t.due) due += 1; else plan += 1;
    });
    return { due: due, plan: plan };
  }
  /* ── v2027.24 메인(v3.1): 2블록 — ① 이번 주 할 일(진척률·급한 3건·전체) ② 메일 확인 ── */
  function homeWeekTop(sets) {
    var all = sets.fixed.concat(sets.buffer);
    if (!all.length) return [];
    /* v2027.24: 3행은 반드시 이번 주 할 일(진척률 모집단) 안에서 뽑는다 — 완료 체크가 진척률에 바로 반영된다.
       순서: 오늘 마감 1자리(있으면) → 기한 지남(오래된 순) → 나머지 마감 임박순. */
    var open = all.filter(function (t) { return !isDone(t); });
    var wm = sets.wm;
    function wd(t) { var tg = weekTarget(t); return tg.d; }
    var todayT = open.filter(function (t) { return bucket(t) === "today"; }).sort(function (a, b) { return wd(a) < wd(b) ? -1 : wd(a) > wd(b) ? 1 : 0; });
    var overT = open.filter(function (t) { return bucket(t) === "over"; }).sort(function (a, b) { return wd(a) < wd(b) ? -1 : wd(a) > wd(b) ? 1 : 0; });
    var rest = open.filter(function (t) { return bucket(t) !== "today" && bucket(t) !== "over"; }).sort(function (a, b) { var xa = wd(a), xb = wd(b); return xa < xb ? -1 : xa > xb ? 1 : 0; });
    var out = todayT.slice(0, 1).concat(overT, todayT.slice(1), rest);
    return out.slice(0, 3);
  }
  /* v2027.24 (0차 검수 P1): '미열람'만 세면 읽고 처리 안 한 메일이 빠진다 → 상태가 미열람 또는 회신 대기인 고유 메일 = 미처리 */
  function homeMailStats() {
    var seen = {}, unread = 0, awaiting = 0;
    mailScopeLive().forEach(function (x) {
      var id = String(x.id || ""); if (seen[id]) return; seen[id] = 1;
      var st = mailEffState(x);
      if (st === "unread") unread += 1;
      else if (st === "awaiting") awaiting += 1;
    });
    return { unread: unread, awaiting: awaiting, attention: unread + awaiting };
  }
  function homeMailBlockHTML() {
    var k = scopeKey(), m = curMail();
    var right, cls = "";
    if (MAILERR[k]) { right = "연결 안 됨"; cls = " off"; }
    else if (!m) right = "확인 중";
    else {
      var n = homeMailStats().attention;
      right = n > 0 ? "확인할 메일 " + n + "통" : "확인할 메일 없음";
    }
    return '<section class="blk mail-home" aria-label="메일 확인">' +
      '<button class="mh-row' + cls + '" type="button" data-act="tab" data-v="mail">' +
      '<span class="mh-l">메일 확인</span><span class="mh-r">' + esc(right) + icon("i-chev", "chev") + '</span></button></section>';
  }
  function weekDetailBodyHTML(sets) {
    var wm = sets.wm, st = weeklyPaceStats(sets), os = weekOverSplit(wm), cap = carryCapacity();
    var h = '';
    h += '<div class="hl-chips">' +
      '<span class="hl-chip' + (st.odN ? " hot" : "") + '">기한 지남 <b class="num">' + st.odN + '</b></span>' +
      '<span class="hl-chip">오늘 마감 <b class="num">' + st.todayN + '</b></span>' +
      (st.prevN && st.prevN < st.odN ? '<span class="hl-chip hot">지난주에서 넘어온 일 <b class="num">' + st.prevN + '</b></span>' : '') +
      (st.payN ? '<span class="hl-chip">결제 대기 <b class="num">' + st.payN + '</b></span>' : '') +
      (st.nodueN ? '<span class="hl-chip">날짜 없음 <b class="num">' + st.nodueN + '</b></span>' : '') +
      (st.oldN ? '<span class="hl-chip">날짜 확인 <b class="num">' + st.oldN + '</b></span>' : '') +
      (st.asN ? '<span class="hl-chip hot">A/S 기한 지남 <b class="num">' + st.asN + '</b></span>' : '') + '</div>';
    h += '<p class="wk-dtl-line">기한 지남 ' + st.odN + '건 = 마감일 지남 ' + os.due + ' · 예정일 지남 ' + os.plan + (st.prevN ? ' (지난주에서 넘어온 일 ' + st.prevN + '건 포함)' : '') + '</p>';
    if (listIsStale()) h += '<p class="wk-dtl-line">지금 주간 목록은 지난주 것(' + esc(WEEK.label || WEEK.start || '') + ')이라 메인은 <b>새 주간 목록 대기</b>로 표시돼요. 새 목록이 올라오면 메인 ‘금주 진척률’ = 완료 ' + st.fixedDone + ' ÷ ' + st.allN + '건 = ' + st.donePct + '%로 표시돼요.</p>';
    else h += '<p class="wk-dtl-line">메인 ‘금주 진척률’ = 완료 ' + st.fixedDone + ' ÷ 이번 주 할 일 ' + st.allN + '건 = ' + st.donePct + '%</p>';
    h += '<p class="wk-dtl-line">참고 가중 진행률 ' + st.pct + '% = 완료 100 · 확인 80 · 진행 55 · 할 일 0의 평균 (이번 주 할 일 ' + st.allN + '건)</p>';
    h += '<p class="wk-dtl-line">결제 대기 ' + st.payN + '건은 입금을 기다리는 일이라 진척률 계산에서 빼요. 날짜 없는 일 ' + st.nodateN + '건은 주간 목록에 기한 칸이 비어 있어 그대로 모집단에 넣어요(완료 8건도 날짜 칸이 비어 있음 — 한쪽만 빼면 비율이 부풀려져서).</p>';
    h += '<p class="wk-dtl-line">완료(○) 체크는 이 기기에만 저장돼요 — ‘회사 금주 진척률’과 ‘남은 건수’는 주간 목록의 진행상태(완료)만 셉니다.</p>';
    h += '<div class="carry-box">';
    h += '<p class="wk-dtl-line"><b>이월 정리</b> — 남은 ' + st.remainN + '건 중 다음 주로 넘길 수 있는 건 최대 <b class="num">' + cap + '</b>건이에요. 다음 주 예정 ' + cap + '건과 1:1로 맞바꿔야 해요.</p>';
    h += '<button class="btn full" type="button" data-act="open-carry">이월 정리하기 · 남은 ' + st.remainN + '건</button>';
    h += '</div>';
    if (TODAY > wm.fri) {
      var _dn = {}, _dk = [];
      sets.fixed.forEach(function (t) {
        if (!isDone(t)) return;
        var _k = (t.ow && t.ow[0]) || "__none";
        if (!_dn[_k]) { _dn[_k] = 0; _dk.push(_k); }
        _dn[_k] += 1;
      });
      _dk.sort(function (a, b) { return (_dn[b] - _dn[a]) || (orgRank(a) - orgRank(b)); });
      var _dtop = _dk.map(function (k) { return esc(k === "__none" ? "팀·미정" : k) + ' ' + _dn[k]; }).join(' · ');
      h += '<p class="hl-sub hl-settle">이번 주 마무리 · 끝낸 일 <b class="num">' + st.fixedDone + '</b>건' + (_dk.length ? ' (' + _dtop + ')' : '') + ' · 남은 <b class="num">' + st.remainN + '</b>건</p>';
    }
    return h;
  }
  function weekAllHTML() {
    var sets = weeklySets(), wm = sets.wm, all = sets.fixed.concat(sets.buffer);
    var h = [];
    var asg = assignedActiveMine();
    if (asg.length) {
      h.push('<section class="blk asg-zone" aria-label="내게 맡긴 일"><div class="blk-h"><h2 class="blk-t">내게 맡긴 일</h2><span class="blk-n">' + asg.length + '건</span></div>');
      asg.forEach(function (a) { h.push(assignCardHTML(a, true)); });
      h.push('</section>');
    }
    if (ui.scope === "team") {
      var _kq = curKpi();
      var _un = (_kq && _kq.qkpi && _kq.qkpi.unassigned) || [];
      if (_un.length) {
        var _unT = _un.filter(function (x) { return (x.due || x.plan || "") === TODAY; }).length;
        var _unL = '담당자 미지정' + (_unT ? ' · 오늘 ' + _unT : '');
        h.push('<div class="links"><button class="linkrow" type="button" data-act="open-team-page" data-d="' + esc(ui.team) + '" aria-label="' + esc(_unL) + ' ' + _un.length + '건 — 팀 페이지에서 지정"><span class="link-l">' + esc(_unL) + '</span><span class="link-n num">' + _un.length + '</span>' + icon("i-chev", "chev") + '</button></div>');
      }
    }
    var _fx = sets.fixed, _open = _fx.filter(function (t) { return !isDone(t); }), _done = _fx.filter(function (t) { return isDone(t); });
    h.push('<section class="blk" aria-label="이번 주 할 일 남은 것"><div class="blk-h"><h2 class="blk-t">이번 주 할 일 남은 것</h2><span class="blk-n">' + _open.length + '건</span></div><div class="week-list">');
    if (_open.length) weekSorted(_open).forEach(function (t) { h.push(wkRowHTML(t, false, wm)); });
    else h.push('<p class="wh-empty">남은 일이 없어요</p>');
    h.push('</div></section>');
    if (_done.length) {
      h.push('<details class="blk wk-done-fold"><summary class="blk-h"><span class="blk-t">완료</span><span class="blk-n">' + _done.length + '건</span></summary><div class="week-list">');
      weekSorted(_done).forEach(function (t) { h.push(wkRowHTML(t, false, wm)); });
      h.push('</div></details>');
    }
    if (sets.buffer.length) {
      h.push('<section class="blk" aria-label="새로 들어온 일"><div class="blk-h"><h2 class="blk-t">새로 들어온 일</h2><span class="blk-n">' + sets.buffer.length + '건</span></div><div class="week-list">');
      weekSorted(sets.buffer).forEach(function (t) { h.push(wkRowHTML(t, true, wm)); });
      h.push('</div></section>');
    }
    if (sets.nodate && sets.nodate.length) {
      h.push('<details class="blk wk-nodate-fold"><summary class="blk-h"><span class="blk-t">날짜 없음</span><span class="blk-n">' + sets.nodate.length + '건</span></summary><div class="week-list">');
      sets.nodate.slice().sort(function (a, b) { return orgRank((a.ow || [])[0] || "__none") - orgRank((b.ow || [])[0] || "__none"); }).forEach(function (t) { h.push(wkRowHTML(t, false, wm)); });
      h.push('</div></details>');
    }
    h.push('<nav class="links" aria-label="더 보기">');
    h.push('<button class="linkrow" type="button" data-act="open-view" data-v="people"><span class="link-l">사람별로 보기</span><span class="link-n num">' + weekOwnerKeys(all).keys.length + '명</span>' + icon("i-chev", "chev") + '</button>');
    h.push('<button class="linkrow" type="button" data-act="open-view" data-v="carry"><span class="link-l">자세한 숫자 · 이월 정리</span>' + icon("i-chev", "chev") + '</button>');
    h.push('<button class="linkrow" type="button" data-act="open-list" data-f="all"><span class="link-l">전체 업무</span><span class="link-n num">' + curTasks().length + '</span>' + icon("i-chev", "chev") + '</button>');
    h.push('</nav>');
    return h.join("");
  }
  function carryHTML() {
    var sets = weeklySets();
    if (!sets.fixed.length && !sets.buffer.length) return '<section class="blk"><p class="wh-empty">집계 대상 없음</p></section>';
    return '<section class="blk" aria-label="자세한 숫자 · 이월 정리"><div class="wk-detail-body">' + weekDetailBodyHTML(sets) + '</div></section>';
  }

  /* 조직도 순서(임원 → 팀원 → 팀 이름 → 미정) — 이번 주 마무리·담당자 묶음의 동률 정렬에 쓴다 */
  function orgOrder() {
    var order = [];
    ((D.org && D.org.exec) || []).forEach(function (e) { order.push(e.n); });
    ((D.org && D.org.people) || []).forEach(function (p) { if (!p.x && order.indexOf(p.n) < 0) order.push(p.n); });
    ((D.org && D.org.depts) || []).forEach(function (d) { if (order.indexOf(d) < 0) order.push(d); });
    return order;
  }
  function orgRank(n) {
    if (n === "__none") return 999;
    var i = orgOrder().indexOf(n);
    return i < 0 ? 900 : i;
  }
  function weekOwnerKeys(all) {
    var order = orgOrder();
    var groups = {}, keys = [];
    all.forEach(function (t) {
      var ow = (t.ow && t.ow.length) ? t.ow : ["__none"];
      ow.forEach(function (n) {
        if (!groups[n]) { groups[n] = []; keys.push(n); }
        groups[n].push(t);
      });
    });
    keys.sort(function (a, b) {
      var ia = order.indexOf(a), ib = order.indexOf(b);
      if (ia < 0) ia = (a === "__none") ? 999 : 900;
      if (ib < 0) ib = (b === "__none") ? 999 : 900;
      return ia - ib;
    });
    return { groups: groups, keys: keys };
  }
  function weekOwnerHTML(sets, all, bufSet, standalone) {
    if (!all.length) return "";
    var wm = sets.wm, od = weekOwnerKeys(all);
    if (!standalone && od.keys.length <= 1) return "";   /* 한 사람뿐이면 굳이 나누지 않는다 */
    var h = standalone ? '<div class="wko-list">' : '<details class="week-more wk-owner"><summary><span class="wm-t">사람별로 보기 · <b class="num">' + od.keys.length + '</b>명</span><span class="wm-chev" aria-hidden="true">' + icon("i-down", "chev") + '</span></summary><div class="wko-list">';
    od.keys.forEach(function (n) {
      var ts = od.groups[n], doneN = 0, overN = 0;
      ts.forEach(function (t) {
        if (isDone(t)) { doneN += 1; return; }
        var tg = weekTargetHTML(t, false);
        if (tg.dd !== null && tg.dd < 0) overN += 1;
      });
      var p = person(n);
      var lbl = (n === "__none") ? "담당 미정" : (p ? p.l : (isDeptName(n) ? n + " · 팀 담당" : n));
      h += '<details class="wko"' + (standalone ? ' open' : '') + '><summary class="wko-sum"><span class="wko-n">' + esc(lbl) + '</span>' +
        '<span class="wko-c">완료 <b class="num">' + doneN + '</b>/' + ts.length + (overN ? ' · <span class="wko-od">지남 ' + overN + '</span>' : '') + '</span>' +
        '<span class="wm-chev" aria-hidden="true">' + icon("i-down", "chev") + '</span></summary><div class="week-list">';
      weekSorted(ts).forEach(function (t) { h += wkRowHTML(t, !!bufSet[t.id], wm, true); });
      h += '</div></details>';
    });
    h += standalone ? '</div>' : '</div></details>';
    return h;
  }
  function todayHTML() {
    var d = curData();
    if (!d) return loadingHTML();
    var sets = weeklySets();
    var all = sets.fixed.concat(sets.buffer);
    var st = weeklyPaceStats(sets);
    var _h1 = ui.scope === "mine" ? "내 이번 주 할 일" : (ui.scope === "team" ? "우리 팀 이번 주 할 일" : "이번 주 할 일");
    var scLbl = ui.scope === "mine" ? "내" : (ui.scope === "team" ? "팀" : "회사");
    var h = [];
    /* 블록 1 — 이번 주 할 일: 제목 + 회사 금주 진척률(1개) + 진행바 + 급한 3건 + 전체 › */
    h.push('<section class="blk week-home" aria-labelledby="todayH1">');
    var stale0 = listIsStale();
    h.push('<div class="wh-head"><h1 class="h1" id="todayH1">' + _h1 + '</h1>' + (stale0 ? '<span class="wh-tag" id="weekStaleTag">지난주 목록 기준</span>' : ''));
    /* v2027.24 (0차 검수 P0-3): 메인 대표 숫자는 완료 기준 — 완료 건 ÷ 이번 주 할 일 모집단. 가중 진행률은 '이월 정리' 서브화면으로. */
    var stale = listIsStale();
    if (all.length) {
      if (stale) h.push('<p class="wh-pct wh-wait" id="weekWait" aria-label="' + scLbl + ' 금주 진척률 — 새 주간 목록 대기"><span class="wh-pct-l">' + scLbl + ' 금주 진척률</span><b class="wh-wait-v">새 주간 목록 대기</b></p>');
      else h.push('<p class="wh-pct" aria-label="' + scLbl + ' 금주 진척률 ' + st.donePct + '% · 완료 ' + st.fixedDone + '/' + st.allN + '"><span class="wh-pct-l">' + scLbl + ' 금주 진척률</span><b class="num">' + st.donePct + '</b><small>%</small></p>');
    }
    h.push('</div>');
    if (all.length) {
      if (!stale) h.push('<div class="kbar wh-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + st.donePct + '" aria-label="' + scLbl + ' 금주 진척률 ' + st.donePct + '% · 완료 ' + st.fixedDone + '/' + st.allN + '"><i style="width:' + st.donePct + '%"></i></div>');
      var bufSet = {}; sets.buffer.forEach(function (t) { bufSet[t.id] = 1; });
      h.push('<div class="wh-list">');
      homeWeekTop(sets).forEach(function (t) { h.push(wkPickHTML(t, !!bufSet[t.id])); });
      h.push('</div>');
    } else {
      h.push('<p class="wh-empty">집계 대상 없음</p>');
    }
    h.push('<button class="wh-all" type="button" data-act="open-view" data-v="week">' + (all.length ? '남은 ' + st.remainN + '건 전부' : '전체') + icon("i-chev") + '</button>');
    h.push('</section>');
    /* 블록 2 — 메일 확인 */
    h.push(homeMailBlockHTML());
    return h.join("");
  }
  function peopleHTML() {
    var sets = weeklySets(), all = sets.fixed.concat(sets.buffer);
    if (!all.length) return '<section class="blk"><p class="wh-empty">집계 대상 없음</p></section>';
    var bufSet = {}; sets.buffer.forEach(function (t) { bufSet[t.id] = 1; });
    return '<section class="blk" aria-label="사람별">' + weekOwnerHTML(sets, all, bufSet, true) + '</section>';
  }

  /* ── KPI 보완 추천 · 하달 · 긴급 상태 띠 (2026-12-23) ───────────── */
  function delayReport(id) { var o = jsget("dl:" + id, null); return (o && o.at) ? o : null; }
  function isFixed(id) { return ls("fix:" + id) === "1"; }
  function todayRecs(mrecs) {
    var out = [], seen = {};
    (mrecs || []).forEach(function (r) { if (isFixed(r.id) && !seen[r.id]) { seen[r.id] = 1; out.push(r); } });
    (mrecs || []).forEach(function (r) { if (!seen[r.id] && out.length < 3) { seen[r.id] = 1; out.push(r); } });
    return out.slice(0, 3);
  }
  function delayNeedList() {
    var out = [];
    curTasks().forEach(function (t) {
      if (t.src === "old" || isDone(t)) return;
      var d = sortDate(t);
      if (d && d < TODAY && !delayReport(t.id)) out.push(t);
    });
    out.sort(function (a, b) { return sortDate(a) < sortDate(b) ? -1 : sortDate(a) > sortDate(b) ? 1 : 0; });
    return out;
  }
  function assignedActiveMine() {
    var c = curCoach();
    if (!c || !c.assigned) return [];
    return c.assigned.filter(function (a) { return a.status === "sent" || a.status === "adjust"; });
  }
  // 내게 맡긴 일이 가리키는 업무 id — 목록에서만 숨기고 숫자는 그대로 센다(같은 일이 두 줄로 보이지 않게).
  function assignedHiddenIds() {
    var hide = {};
    assignedActiveMine().forEach(function (a) {
      var m = /:(wk_[0-9a-f]+|OC-\d+)$/.exec(a.rec_id || "");
      if (m) hide[m[1]] = 1;
    });
    return hide;
  }
  function todayPickTasks() {
    var hide = assignedHiddenIds();
    return curTasks().filter(function (t) { return !hide[t.id]; });
  }
  function pulseStripHTML() {
    var c = curCoach();
    if (!c || !c.pulse) return "";
    var as = c.pulse.as;
    var dl = delayNeedList();
    var tm = c.pulse.tm;
    var asOver = as ? (as.over_count || 0) : 0;
    if (!asOver && !dl.length && !tm) return "";
    var cols = (as ? 1 : 0) + 1 + (tm ? 1 : 0);
    var h = '<div class="pulse" role="group" aria-label="긴급 상태" style="grid-template-columns:repeat(' + cols + ',minmax(0,1fr))">';
    if (as) h += '<button class="pz' + (asOver ? ' alert' : '') + '" type="button" data-act="open-pulse" data-v="as"><span class="pz-l">A/S 기한 초과</span><span class="pz-n num">' + asOver + '<small>건</small></span></button>';
    h += '<button class="pz' + (dl.length ? ' alert' : '') + '" type="button" data-act="open-pulse" data-v="delay"><span class="pz-l">지연 미보고</span><span class="pz-n num">' + dl.length + '<small>건</small></span></button>';
    if (tm) h += '<button class="pz tm" type="button" data-act="open-pulse" data-v="tm"><span class="pz-l">TM 주간</span><span class="pz-n num">' + tm.week_done + '<small>/' + tm.week_goal + '</small></span></button>';
    h += '</div>';
    return h;
  }
  function recCardHTML(r, opts) {
    opts = opts || {};
    var reported = r.src && r.src.k === "task" && delayReport(r.src.id);
    var selfAdd = !!opts.selfAdd;
    var fixed = selfAdd && isFixed(r.id);
    var h = '<article class="rec' + (r.kind === "p0" ? " p0" : "") + (r.dispatched ? " sent" : "") + '">';
    h += '<div class="rec-top"><span class="rec-axis a-' + esc(r.axis || "") + '">' + esc(r.axis_label || "") + '</span>' +
      (r.kind === "p0" ? '<span class="rec-p0">긴급</span>' : '') +
      (fixed ? '<span class="rec-fix">고정</span>' : '') +
      '<span class="rec-due' + (r.due === TODAY ? ' today' : '') + '">' + esc(r.due_label ? r.due_label + ' 마감' : fmtShortDate(r.due)) + '</span></div>';
    h += '<p class="rec-title">' + esc(r.title) + '</p>';
    if (r.why) h += '<p class="rec-why">' + esc(r.why) + '</p>';
    if (opts.full && r.action) h += '<p class="rec-act">' + esc(r.action) + '</p>';
    h += '<div class="rec-foot">';
    if (r.src) h += '<button class="btn mini" type="button" data-act="rec-open" data-k="' + esc(r.src.k) + '" data-id="' + esc(r.src.id) + '">원본 보기</button>';
    if (selfAdd) {
      if (r.dispatched) h += '<span class="rec-sent">맡김</span>';
      else if (r.axis === "ontime" && /지남/.test(r.title) && r.src && r.src.k === "task") h += '<button class="btn mini primary" type="button" data-act="rec-open" data-k="task" data-id="' + esc(r.src.id) + '">지연 보고</button>';
      else h += '<button class="btn mini' + (fixed ? '' : ' primary') + '" type="button" data-act="rec-fix" data-rid="' + esc(r.id) + '" aria-pressed="' + fixed + '">' + (fixed ? '고정 해제' : '내 업무에 담기') + '</button>';
    }
    if (reported) h += '<span class="rec-sent">보고됨</span>';
    if (opts.canDispatch) {
      if (r.dispatched) h += '<span class="rec-sent">맡김</span>';
      else if (opts.blocked) h += '<span class="rec-blocked">' + esc(opts.blocked === "wip_full" ? "진행 " + opts.wip + "/" + opts.wipCap + " 가득" : "오늘 " + opts.daily + "/" + opts.dailyCap + "건 맡김") + '</span>';
      else h += '<button class="btn mini primary" type="button" data-act="rec-dispatch" data-to="' + esc(opts.to) + '" data-rid="' + esc(r.id) + '">승인하고 맡기기</button>';
    }
    h += '</div></article>';
    return h;
  }
  function assignCardHTML(a, onToday) {
    var st = a.status;
    var active = st === "sent" || st === "adjust";
    var late = active && a.due && a.due < TODAY;
    var h = '<article class="asg' + (st === "done" ? " done" : "") + (late ? " late" : "") + '">';
    h += '<div class="asg-top"><span class="asg-from">' + esc(a.from_label || a.from || "임원") + ' 맡김</span><span class="asg-due' + (late ? " over" : a.due === TODAY ? " today" : "") + '">' + esc(a.due === TODAY ? (/지남/.test(a.why || "") ? "오늘 조치 기한" : "오늘 마감") : late ? (-dday(a.due)) + "일 지남" : fmtShortDate(a.due) + " 마감") + '</span></div>';
    h += '<p class="asg-title">' + esc(a.title) + '</p>';
    if (onToday && a.action) h += '<p class="asg-act">' + esc(a.action) + '</p>';
    h += '<div class="asg-foot">';
    var sm = /^(as|ontime|delay|progress|mail):(.+)$/.exec(a.rec_id || "");
    if (sm) h += '<button class="btn mini primary" type="button" data-act="rec-open" data-k="' + (sm[1] === "mail" ? "mail" : "task") + '" data-id="' + esc(sm[2]) + '">' + (sm[1] === "mail" ? "메일 보기" : "원본에서 조치") + '</button>';
    if (st === "sent") {
      h += '<button class="btn mini' + (sm ? "" : " primary") + '" type="button" data-act="assign-done" data-id="' + esc(a.id) + '">맡긴 일 확인</button>';
      if (ui.me && ui.me === a.to) h += '<button class="btn mini" type="button" data-act="assign-adjust" data-id="' + esc(a.id) + '">조정 요청</button>';
    } else if (st === "adjust") {
      h += '<span class="asg-state adjust">조정 요청함</span>';
      h += '<button class="btn mini" type="button" data-act="assign-done" data-id="' + esc(a.id) + '">맡긴 일 확인</button>';
    } else if (st === "done") h += '<span class="asg-state done">맡긴 일 확인</span>';
    h += '</div></article>';
    return h;
  }
  function coachAxisChips(axes, markLowest) {
    var arr = (axes || []).slice();
    var lowIdx = -1, lowVal = 999;
    if (markLowest !== false) arr.forEach(function (a, i) { if (!a.na && a.pct != null && a.pct < 80 && a.pct < lowVal) { lowVal = a.pct; lowIdx = i; } });
    var h = '<div class="caxes">';
    arr.forEach(function (a, i) {
      var pct = a.pct;
      var cls = a.na ? " na" : (pct >= 80 ? " ok" : (i === lowIdx ? " low" : " mid"));
      h += '<span class="cax ' + cls + '"><span class="cax-l">' + esc(a.label || a.key) + (a.weight != null ? ' ×' + a.weight + '%' : '') + '</span><b class="num">' + (a.na ? "—" : pct + "%") + '</b></span>';
    });
    h += '</div>';
    return h;
  }
  function coachFootHTML() {
    return '<div class="links">' +
      '<button class="linkrow" type="button" data-act="open-rules"><span class="link-l">추천·맡김 기준</span>' + icon("i-chev", "chev") + '</button>' +
      '<button class="linkrow" type="button" data-act="open-org"><span class="link-l">공식 조직도</span>' + icon("i-chev", "chev") + '</button></div>';
  }
  function findRecFor(to, rid) {
    var c = curCoach();
    if (!c) return null;
    var found = null;
    (c.teams || []).forEach(function (t) { (t.members || []).forEach(function (m) { if (m.n === to) (m.recs || []).forEach(function (r) { if (r.id === rid) found = r; }); }); });
    if (!found && c.me && c.me.n === to) (c.me.recs || []).forEach(function (r) { if (r.id === rid) found = r; });
    return found;
  }
  function qkpiItemHTML(it) {
    var st = it.state === "ok" ? "ok" : it.state === "low" ? "low" : it.state === "mid" ? "mid" : "none";
    var h = '<article class="qk ' + st + '">';
    h += '<div class="qk-top"><span class="qk-k">' + esc(it.k) + '</span><span class="qk-now num">' + esc(it.now) + '</span></div>';
    h += '<p class="qk-target">목표 ' + esc(it.target) + (st === "ok" ? " · 충족" : st === "low" ? " · 조치 필요" : st === "mid" ? " · 진행 중" : "") + '</p>';
    if (it.pct != null && it.pct > 0 && it.pct < 100) h += kpiBar(it.pct, 100);
    if (it.todos && it.todos.length) {
      h += '<ul class="qk-todos">' + it.todos.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul>';
    }
    h += '</article>';
    return h;
  }
  function teamMembersHTML(t, v) {
    var isLeader = !!(v.leader || S.exec);
    var h = '';
    (t.members || []).forEach(function (m) {
      if (m.hidden) return;
      var cap = m.cap || { wip_active: 0, wip_cap: 3, daily_today: 0, daily_cap: 2, blocked: "" };
      var can = isLeader && (v.is_exec || (v.can_teams || []).indexOf(m.d) >= 0) && v.name !== m.n;
      var openRecs = (m.recs || []).filter(function (r) { return !r.dispatched; });
      var showRecs = (m.recs || []).slice(0, 2);
      if (!showRecs.length && !(m.assigned || []).length) return;
      var st = m.stats || {};
      h += '<article class="cmm">';
      h += '<div class="cmm-head"><span class="cmm-name">' + esc(m.l || m.n) + '</span>' +
        (m.reach == null ? '<span class="cmm-score none">—</span>' : '<span class="cmm-score num">' + m.reach + '<small>%</small></span>') + '</div>';
      h += '<p class="cmm-sub">' + esc(m.reach == null ? "자료 부족" : m.status) + ' · 업무 ' + (st.total || 0) + ' · 지연 ' + (st.over || 0) + ' · 미회신 ' + Math.max(0, (st.mail || 0) - (st.handled || 0)) + ' · 맡김 ' + cap.wip_active + '/' + cap.wip_cap + '</p>';
      if (m.axes && m.axes.length) h += coachAxisChips(m.axes);
      showRecs.forEach(function (r) {
        var b = (cap.blocked === "daily_cap" && r.kind === "p0") ? "" : cap.blocked;
        h += recCardHTML(r, { to: m.n, canDispatch: can, blocked: b, wip: cap.wip_active, wipCap: cap.wip_cap, daily: cap.daily_today, dailyCap: cap.daily_cap });
      });
      if (openRecs.length > showRecs.length) h += '<p class="m note">외 ' + (openRecs.length - showRecs.length) + '건</p>';
      if (can && cap.blocked === "wip_full") h += '<p class="m note c-blocked">진행 ' + cap.wip_cap + '건 가득 — 내가 맡긴 일에서 하나를 취소하면 다시 맡기기</p>';
      else if (can && cap.blocked === "daily_cap") h += '<p class="m note c-blocked">오늘 ' + cap.daily_cap + '건 맡김 — 내일 다시 (P0 A/S 예외)</p>';
      (m.assigned || []).forEach(function (a) {
        h += '<div class="mini-asg"><span class="ma-t">' + esc(a.title) + '</span><span class="ma-s">' + esc(a.due_label) + ' · ' + (a.status === "adjust" ? "조정 요청" : "진행") + '</span>' + (isLeader ? '<button class="btn mini" type="button" data-act="assign-cancel" data-id="' + esc(a.id) + '">취소</button>' : '') + '</div>';
      });
      h += '</article>';
    });
    return h;
  }
  function sentListHTML(sent) {
    if (!sent || !sent.length) return "";
    var h = '<section class="sent-zone"><div class="sec-h"><h2 class="t1">내가 맡긴 일</h2><span class="sh-n">' + sent.length + '건</span></div>';
    sent.slice(0, 8).forEach(function (a) {
      var stL = a.status === "done" ? "완료" : a.status === "cancelled" ? "취소" : a.status === "adjust" ? "조정 요청" : "진행 중";
      h += '<div class="sent-row' + (a.status === "done" ? " done" : "") + '"><span class="sr-main"><span class="sr-t">' + esc(a.title) + '</span><span class="sr-m">' + esc(a.to_label || a.to) + ' · ' + esc(a.due_label) + '</span></span>' +
        '<span class="sr-st ' + a.status + '">' + stL + '</span>' +
        (a.status === "sent" || a.status === "adjust" ? '<button class="btn mini" type="button" data-act="assign-cancel" data-id="' + esc(a.id) + '">취소</button>' : (a.status === "done" ? '' : '<button class="btn mini" type="button" data-act="assign-reopen" data-id="' + esc(a.id) + '">되돌리기</button>')) + '</div>';
    });
    h += '</section>';
    return h;
  }
  // 팀 페이지(우리 팀 · KPI 탭) — 팀별 분기 KPI + KPI 안의 추천 항목 + 담당자 미지정 + 팀원 추천·하달
  function teamPageHTML() {
    var L = curKpi();
    var C = curCoach();
    if (!L) return loadingHTML();
    var q = L.qkpi || { items: [], unassigned: [] };
    var dept = ui.team || "";
    var v = (C && C.viewer) || {};
    var isLeader = !!(v.leader || S.exec);
    var h = [];
    h.push('<section class="page-head"><p class="t2">우리 팀 · ' + esc(q.quarter || "") + ' KPI</p>');
    h.push('<div class="head-row"><h1 class="h1">' + esc(dept || "우리 팀") + '</h1></div>');
    h.push('<p class="t2 head-sub">잠정 목표 · ' + esc((WEEK.title || "12월 4주 주간업무").replace(" 리스트", "")) + ' 기준</p>');
    h.push('</section>');
    h.push('<section class="qkpi-sec"><div class="sec-h"><h2 class="t1">분기 KPI</h2><span class="sh-n">' + (q.items || []).length + '개</span></div>');
    (q.items || []).forEach(function (it) { h.push(qkpiItemHTML(it)); });
    h.push('</section>');
    h.push(annualTeamHTML());
    var un = q.unassigned || [];
    h.push('<section class="unass-sec"><div class="sec-h"><h2 class="t1">담당자 미지정</h2><span class="sh-n">' + un.length + '건</span></div>');
    if (!un.length) h.push('<p class="unass-none">미지정 0건</p>');
    un.slice(0, 8).forEach(function (u) {
      var meta = [u.k, u.due ? fmtShortDate(u.due) + " 마감" : (u.plan ? fmtShortDate(u.plan) + " 예정" : "")].filter(Boolean).join(" · ");
      h.push('<div class="unass-row"><button class="unass-main" type="button" data-act="open-task" data-id="' + esc(u.id) + '"><span class="unass-t">' + esc(u.t) + '</span><span class="unass-m">' + esc(meta) + '</span></button>' +
        (isLeader ? '<button class="btn mini primary" type="button" data-act="task-owner-open" data-id="' + esc(u.id) + '">담당 지정</button>' : '') + '</div>');
    });
    if (un.length > 8) h.push('<button class="more" type="button" data-act="open-list" data-f="unassigned">' + (un.length - 8) + '건 더 보기' + icon("i-chev") + '</button>');
    if (!isLeader && un.length) h.push('<p class="unass-none">담당 지정은 팀장·임원이 해요.</p>');
    h.push('</section>');
    var t = (C && C.teams && C.teams[0]) || null;
    var nRec = 0;
    if (t) (t.members || []).forEach(function (m) { nRec += (m.recs || []).filter(function (r) { return !r.dispatched; }).length; });
    h.push('<section class="team-recs-sec"><div class="sec-h"><h2 class="t1">팀원에게 맡길 일 추천</h2><span class="sh-n">' + nRec + '건</span></div>');
    if (t && isLeader) h.push(teamMembersHTML(t, v));
    else h.push('<p class="unass-none">팀원별 도달률·추천은 팀장·임원만 볼 수 있어요.</p>');
    h.push('</section>');
    if (C && isLeader) h.push(sentListHTML(C.sent || []));
    h.push(kpiFoot());
    return h.join("");
  }
  function myCoachHTML(c) {
    var me = c.me || {};
    var recs = (me.recs || []).filter(function (r) { return !r.dispatched; });
    var h = [];
    h.push('<section class="page-head"><p class="t2">내 KPI</p>');
    h.push('<div class="head-row"><h1 class="h1">내 도달률</h1>' +
      (me.reach == null ? '<p class="d-wrap" aria-label="자료 부족"><span class="d num">—</span></p>'
        : '<p class="d-wrap" aria-label="도달률 ' + me.reach + '%"><span class="d num">' + me.reach + '</span><span class="d-unit">%</span></p>') + '</div>');
    h.push('<p class="t2 head-sub">' + esc(me.l || me.n || "") + ' · 목표 ' + (me.goal || 80) + '%' + (me.status ? ' · ' + esc(me.status) : '') + '</p>');
    h.push('</section>');
    if (me.reach != null) h.push(kpiBar(me.reach, me.goal || 80));
    /* v2027.19 (4회전 P1): 도달률 산식(축별 점수 × 가중치)을 회원 화면에도 적는다 */
    if (me.reach != null && me.axes && me.axes.length) {
      var _fp = me.axes.filter(function (a) { return !a.na && a.weight != null; }).map(function (a) { return esc(a.label) + ' ' + (a.pct || 0) + '%×' + a.weight + '%'; });
      if (_fp.length) h.push('<p class="t2 head-sub kpi-formula">도달률 ' + me.reach + '% = ' + _fp.join(' + ') + ' — 가중 평균(해당 없음 축은 빼고 나머지로 환산)</p>');
    }
    if (me.axes && me.axes.length) h.push('<div class="czone">' + coachAxisChips(me.axes) + '</div>');
    var avc = curAnnual();
    var annMine = ((avc && avc.items) || []).filter(function (r) { return r.owner === ui.me && r.status !== "dismissed"; });
    if (annMine.length) {
      h.push('<section class="ann-sec ann-mine-zone"><div class="sec-h"><h2 class="t1">2027 KPI 기여 · 주간 추천</h2><span class="sh-n">' + annMine.length + '건</span></div>');
      h.push('<p class="ann-note">이 일들이 내 분기 KPI에 얼마나 기여하는지 적혀 있어요. 팀장이 승인하면 이번 주 할 일이 되고, 일정이 맞지 않으면 조정을 요청하세요.</p>');
      annMine.forEach(function (r) { h.push(annualTaskCardHTML(r, {})); });
      h.push('</section>');
    }
    if (recs.length) {
      var recInner = '<div class="sec-h"><h2 class="t1">맞춤 업무 추천</h2><span class="sh-n">' + recs.length + '건</span></div>' +
        recs.map(function (r) { return recCardHTML(r, { to: me.n, full: true, selfAdd: true }); }).join("");
      if (annMine.length) h.push('<details class="ann-detail"><summary>KPI 3축 보완 추천 ' + recs.length + '건 더 보기</summary>' + recInner + '</details>');
      else h.push('<section class="rec-zone">' + recInner + '</section>');
    } else if (!annMine.length) {
      h.push('<div class="empty"><p class="b2">' + (me.reach != null ? '지금 채울 축이 없어요.' : (me.axes && me.axes.length ? '표본이 작아 추천이 없어요.' : '이번 주 KPI 기록이 없어요.')) + '</p></div>');
    }
    var asg = (c.assigned || []).filter(function (a) { return a.status === "sent" || a.status === "adjust"; });
    if (asg.length) {
      h.push('<section class="asg-zone"><div class="sec-h"><h2 class="t1">내게 맡긴 일</h2><span class="sh-n">' + asg.length + '건</span></div>');
      asg.forEach(function (a) { h.push(assignCardHTML(a, true)); });
      h.push('</section>');
    }
    h.push(coachFootHTML());
    return h.join("");
  }
  function teamsCoachHTML(c) {
    var v = c.viewer || {};
    var teams = c.teams || [];
    var totalRecs = 0;
    teams.forEach(function (t) { (t.members || []).forEach(function (m) { totalRecs += (m.recs || []).filter(function (r) { return !r.dispatched; }).length; }); });
    var h = [];
    h.push('<section class="page-head"><p class="t2">회사 전체 · 추천한 일</p>');
    h.push('<div class="head-row"><h1 class="h1">팀별 추천한 일</h1><p class="d-wrap" aria-label="맡길 일 ' + totalRecs + '건"><span class="d num">' + totalRecs + '</span><span class="d-unit">건</span></p></div>');
    h.push('<p class="t2 head-sub">승인하면 받는 사람의 ‘내 업무’로 들어가요</p></section>');
    if (!teams.length) h.push('<div class="empty"><p class="b2">이번 주 KPI 기록이 없어요.</p></div>');
    teams.forEach(function (t) {
      h.push('<section class="cteam">');
      h.push('<div class="ct-head"><h2 class="ct-name">' + esc(t.d) + '</h2>' + (t.avg == null ? '<span class="ct-avg none">—</span>' : '<span class="ct-avg num">' + t.avg + '<small>%</small></span>') + '</div>');
      if (t.axes) h.push(coachAxisChips([{ label: "진척", pct: t.axes.progress, na: t.axes.progress == null }, { label: "마감", pct: t.axes.ontime, na: t.axes.ontime == null }, { label: "메일", pct: t.axes.mail, na: t.axes.mail == null }]));
      h.push(teamMembersHTML(t, v));
      if ((t.recs || []).length) {
        h.push('<h3 class="ct-recs-h">팀 보완 과제</h3><div class="ct-recs">');
        t.recs.forEach(function (r) { h.push('<p class="ct-rec"><b>' + esc(r.title) + '</b><span>' + esc(r.why) + '</span></p>'); });
        h.push('</div>');
      }
      h.push('</section>');
    });
    h.push(sentListHTML(c.sent || []));
    h.push(coachFootHTML());
    return h.join("");
  }

  function coachHTML() {
    var c = curCoach();
    if (!c) return loadingHTML();
    if (c.me) return myCoachHTML(c);   // MY 창조인 — 내 KPI 점수 + 맞춤 업무 추천
    return teamsCoachHTML(c);          // 임원(회사 전체) — 팀별 추천한 일
  }
  function pulseSheetHTML() {
    var c = curCoach();
    if (!c || !c.pulse) return "";
    var p = c.pulse;
    var as = p.as;
    var h = sheetHead("긴급 상태", as ? "A/S · 지연 보고 · TM" : "지연 보고 · TM");
    h += '<div class="sh-body">';
    if (as) {
      h += '<h3 class="cpanel-h">A/S 기한 초과</h3>';
      h += '<p class="b2">A/S ' + as.open + '건 중 기한 지남 <b class="num c-over">' + as.over_count + '</b>건</p>';
      if ((as.over || []).length) {
        h += '<div class="plist">';
        as.over.forEach(function (r) { h += '<button class="prow" type="button" data-act="open-task" data-id="' + esc(r.id) + '"><span class="pr-main"><span class="pr-t">' + esc(r.t) + '</span><span class="pr-m">' + esc(r.owner) + (r.c ? ' · ' + esc(r.c) : '') + ' · 예정 ' + esc(fmtShortDate(r.due)) + ' (' + r.days + '일 지남)</span></span><span class="pill p-over"><i class="pill-dot"></i>' + r.days + '일 지남</span></button>'; });
        h += '</div>';
      }
      if (as.ledger) h += '<p class="note">A/S 관리대장 미종결 ' + as.ledger.open + '건(' + esc(as.ledger.p1) + ') · ' + esc(as.ledger.as_of) + ' 기준</p>';
    }
    var dl = delayNeedList();
    h += '<h3 class="cpanel-h">지연 당일 보고</h3>';
    h += '<p class="b2">오늘 안에 새 마감일·사유를 남겨야 하는 일 <b class="num c-over">' + dl.length + '</b>건</p>';
    if (dl.length) {
      h += '<div class="plist">';
      dl.forEach(function (t) { h += '<button class="prow" type="button" data-act="open-task" data-id="' + esc(t.id) + '"><span class="pr-main"><span class="pr-t">' + esc(t.t) + '</span><span class="pr-m">' + esc(ownerLabel(t)) + ' · ' + (t.due ? '마감 ' : '예정 ') + esc(fmtShortDate(sortDate(t))) + ' (' + (-dday(sortDate(t))) + '일 지남)</span></span><span class="pill p-over"><i class="pill-dot"></i>보고 필요</span></button>'; });
      h += '</div>';
    }
    var tm = p.tm;
    if (tm) {
      h += '<h3 class="cpanel-h">TM 파이프라인</h3>';
      h += '<p class="b2">주간 접촉 <b class="num">' + tm.week_done + '</b>/' + tm.week_goal + '개소 · <b class="num">' + tm.week_pct + '%</b> · ' + esc(tm.as_of) + ' 기준</p>';
      h += kpiBar(tm.week_pct, 80);
      h += '<dl class="kvs">';
      h += '<div class="kv"><dt>기관</dt><dd><b class="num">' + tm.total + '</b>개소 · ' + tm.mix.map(function (m) { return esc(m[0]) + ' ' + m[1]; }).join(' · ') + '</dd></div>';
      h += '<div class="kv"><dt>콜백</dt><dd>' + esc(tm.callbacks_date) + ' · ' + tm.today_callbacks.length + '곳 — ' + esc(tm.today_callbacks.join(" · ")) + '</dd></div>';
      h += '<div class="kv"><dt>다음</dt><dd>' + tm.next.map(function (n) { return esc(n[0]) + ' ' + esc(n[1]); }).join(' · ') + '</dd></div>';
      h += '<div class="kv"><dt>리듬</dt><dd>' + esc(tm.daily_goal) + ' · 담당 ' + esc(tm.owners.join(" · ")) + '</dd></div>';
      h += '</dl>';
    }
    h += '</div>';
    return h;
  }
  function assignSheetHTML(id) {
    var c = curCoach();
    if (!c) return "";
    var a = null;
    (c.assigned || []).concat(c.sent || []).forEach(function (x) { if (x.id === id) a = x; });
    if (!a) (c.teams || []).forEach(function (t) { (t.members || []).forEach(function (m) { (m.assigned || []).forEach(function (x) { if (x.id === id) a = x; }); }); });
    if (!a) return sheetHead("맡긴 일", "찾을 수 없어요");
    var h = sheetHead("맡긴 일 · " + (a.status === "done" ? "완료" : a.status === "cancelled" ? "취소" : "진행 중"), esc(a.title));
    h += '<div class="sh-body"><dl class="kvs">';
    h += '<div class="kv"><dt>보낸 사람</dt><dd class="strong">' + esc(a.from_label || a.from) + '</dd></div>';
    h += '<div class="kv"><dt>받는 사람</dt><dd class="strong">' + esc(a.to_label || a.to) + '</dd></div>';
    h += '<div class="kv"><dt>마감</dt><dd class="strong">' + esc(fmtDateWD(a.due)) + ' · ' + esc(a.due_label) + '</dd></div>';
    if (a.axis_label) h += '<div class="kv"><dt>추천 근거</dt><dd>' + esc(a.axis_label) + ' · ' + esc(a.why) + '</dd></div>';
    if (a.action) h += '<div class="kv"><dt>할 일</dt><dd>' + esc(a.action) + '</dd></div>';
    if (a.ref) h += '<div class="kv"><dt>원칙</dt><dd>' + esc(a.ref) + '</dd></div>';
    h += '</dl>';
    if (a.status === "sent" || a.status === "adjust") {
      h += '<div class="sheet-actions"><button class="btn primary full" type="button" data-act="assign-done" data-id="' + esc(a.id) + '">맡긴 일 확인 (업무 완료는 원본에서)</button>';
      if (a.status === "sent" && ui.me && ui.me === a.to) h += '<button class="btn full" type="button" data-act="assign-adjust" data-id="' + esc(a.id) + '">조정 요청 (기한·담당·부하)</button>';
      if (ui.me && ui.me === a.from) h += '<button class="btn full" type="button" data-act="assign-cancel" data-id="' + esc(a.id) + '">취소</button>';
      h += '<button class="btn full" type="button" data-act="assign-close">닫기</button></div>' + trackMsg();
    } else {
      h += '<div class="sheet-actions"><button class="btn full" type="button" data-act="assign-close">닫기</button></div>';
    }
    h += '</div>';
    return h;
  }
  function adjustSheetHTML(id) {
    var c = curCoach();
    var a = null;
    if (c) (c.assigned || []).forEach(function (x) { if (x.id === id) a = x; });
    if (!a) return sheetHead("맡긴 일", "찾을 수 없어요");
    var h = sheetHead("맡긴 일 · 조정 요청", esc(a.title));
    h += '<div class="sh-body"><p class="b2">이유를 고르면 보낸 팀장에게 바로 전달돼요. 24시간 안에 팀장이 확인해 조정하거나 취소해요.</p>';
    ["기한 변경", "담당 아님", "오늘 일이 많음"].forEach(function (r) {
      h += '<button class="btn full adj-opt" type="button" data-act="assign-adjust-send" data-id="' + esc(a.id) + '" data-v="' + esc(r) + '">' + esc(r) + '</button>';
    });
    h += '<textarea class="cnote-in" id="adjMemo" rows="2" placeholder="메모 (선택) · 예: 내일 오전 방문이면 확정 가능" aria-label="조정 요청 메모"></textarea>';
    h += '<div class="sheet-actions"><button class="btn full" type="button" data-act="assign-close">닫기</button></div></div>';
    return h;
  }
  function trackMsg() {
    return '<p class="note">‘맡긴 일 확인’은 확인 표시 · 업무 완료는 원본에서</p>';
  }
  function orgSheetHTML() {
    var h = sheetHead("조직도", "공식 조직도");
    h += '<div class="sh-body">';
    h += '<div class="org-exec">';
    (D.org.exec || []).forEach(function (e) { h += '<div class="org-exec-p"><b>' + esc(e.l) + '</b><span>' + esc(e.t) + '</span></div>'; });
    h += '</div>';
    (D.org.chart || []).forEach(function (node) {
      h += '<div class="org-node"><h3 class="org-d">' + esc(node.d) + '</h3>';
      if (node.lead) h += '<p class="org-lead">' + esc(node.lead) + '</p>';
      (node.people || []).forEach(function (p) { h += '<p class="org-p">' + esc(p.l) + '</p>'; });
      if (node.ext && node.ext.length) h += '<p class="org-ext">외주 · ' + esc(node.ext.join(" · ")) + '</p>';
      (node.teams || []).forEach(function (t) {
        h += '<div class="org-team"><h4 class="org-td">' + esc(t.d) + '</h4>';
        (t.people || []).forEach(function (p) { h += '<p class="org-p">' + esc(p.l) + '</p>'; });
        if (t.note) h += '<p class="org-ext">' + esc(t.note) + '</p>';
        h += '</div>';
      });
      h += '</div>';
    });
    h += '<p class="note">임원–본부/실장–팀장 구조 · 주간업무에 기록된 현직자 기준</p></div>';
    return h;
  }
  function delayPanelHTML(t) {
    if (t.src === "old" || t.st === "done" || ls("td:" + t.id) === "1") return "";
    var base = sortDate(t);
    if (!(base && base < TODAY)) return "";
    var dl = delayReport(t.id);
    var h = '<div class="cpanel dpanel"><h3 class="cpanel-h">지연 보고</h3>';
    if (dl) {
      h += '<p class="c-done">보고됨 <b>' + esc(dl.nd ? fmtDateWD(dl.nd) : "") + '</b> <span class="muted">· ' + esc((dl.n || "") + " " + fmtDateTime(dl.at)) + '</span></p>';
      h += '<p class="b2">사유: ' + esc(dl.r || "") + '</p>';
      h += '<button class="clink" type="button" data-act="delay-edit" data-id="' + esc(t.id) + '">지연 보고 고치기</button>';
    } else {
      h += '<p class="m c-hint">' + (t.due ? '마감 ' : '예정 ') + esc(fmtShortDate(base)) + '일이 지났어요. 사유와 새 날짜를 남겨 주세요.</p>';
      h += '<textarea class="cnote-in" id="dlr" rows="2" placeholder="사유 한 줄 (예: 자재 입고가 하루 늦어졌어요)" aria-label="지연 사유"></textarea>';
      h += '<div class="crow"><input class="cdate" id="dld" type="date" value="' + esc(isoAdd(TODAY, 2)) + '" aria-label="새 마감일"><button class="btn primary" type="button" data-act="delay-save" data-id="' + esc(t.id) + '">지연 보고 저장</button></div>';
    }
    h += '</div>';
    return h;
  }

  /* ── 메일 화면 ─────────────────────────────────────────────── */
  function mailRowHTML(m) {
    var o = effOwner(m);
    var stt = mailEffState(m);
    var st = stt === "unread" ? ["미열람", "unread"] : stt === "awaiting" ? ["미회신", "await"] : stt === "handled" ? ["처리됨", "done"] : ["회신 불필요", "dismiss"];
    var wait = (stt === "unread" || stt === "awaiting") ? mailWait(m) : (m.time_label || "");
    var wn = parseInt(wait, 10);
    var hot = (stt === "unread" || stt === "awaiting") && /일째/.test(wait) && wn >= 7;
    var meta = [];
    if (m.client) meta.push(esc(m.client));
    meta.push(o ? esc(o) : "미지정");
    if (m.att) meta.push("첨부");
    return '<button class="mailrow ms-' + stt + '" type="button" data-act="open-mail" data-id="' + esc(m.id) + '">' +
      '<span class="mr-main">' +
      '<span class="mr-top"><span class="mr-sender">' + esc(m.sender || "(보낸 사람 없음)") + '</span>' +
      (st[0] ? '<span class="mr-state ' + st[1] + '">' + st[0] + '</span>' : '') +
      (wait ? '<span class="mr-wait' + (hot ? ' hot' : '') + '">' + esc(wait) + '</span>' : '') + '</span>' +
      '<span class="mr-subj">' + esc(m.subject || "(제목 없음)") + '</span>' +
      '<span class="mr-meta">' + meta.join(' · ') + '</span>' +
      '</span></button>';
  }
  function noiseRowHTML(n) {
    return '<button class="mailrow" type="button" data-act="open-noise" data-id="' + esc(n.id) + '">' +
      '<span class="mr-main"><span class="mr-top"><span class="mr-sender">' + esc(n.sender || "(보낸 사람 없음)") + '</span>' +
      '<span class="mr-state dismiss">' + esc(n.reason || "회신 불필요") + '</span>' +
      '<span class="mr-wait">' + esc(n.time_label || "") + '</span></span>' +
      '<span class="mr-subj">' + esc(n.subject || "(제목 없음)") + '</span>' +
      '<span class="mr-meta">' + esc(n.source_label || "") + '</span></span></button>';
  }

  function mailDrillLive(base) {
    var list = base.slice();
    if (ui.mailDept === "__none") list = list.filter(mailIsNone);
    else if (ui.mailDept) list = list.filter(function (m) { return effDept(m) === ui.mailDept; });
    if (ui.mailOwner) list = list.filter(function (m) { return mailOwnerMatch(m, ui.mailOwner); });
    return list;
  }
  function mailDrillLabel() {
    if (ui.mailOwner === "__none" || ui.mailDept === "__none") return ui.scope === "all" ? "담당 미지정" : "팀 배정 대기";
    if (ui.mailOwner) return ownerKeyLabel(ui.mailOwner) + " 담당";
    if (ui.mailDept) return ui.mailDept;
    return "";
  }
  function qFilter(list, q) { if (!q) return list; return list.filter(function (m) { return matchMailQ(m, q); }); }
  function mailEmptySearch(q) {
    return '<div class="empty"><p class="b2">‘' + esc(q) + '’ 검색 결과가 없어요.</p><button class="btn" type="button" data-act="mail-search-clear">검색 지우기</button></div>';
  }
  function deptGroupsHTML(items) {
    var map = {}, order = [];
    items.forEach(function (m) {
      var d = effDept(m) || "";
      if (!map[d]) { map[d] = []; order.push(d); }
      map[d].push(m);
    });
    order.sort(function (a, b) { return (a === "" ? 1 : 0) - (b === "" ? 1 : 0) || a.localeCompare(b, "ko"); });
    var h = '';
    order.forEach(function (d) {
      var arr = map[d], c = mailCounts(arr);
      var label = d || "미지정";
      h += '<button class="grouprow' + deptTone(d) + '" type="button" data-act="mail-dept-open" data-v="' + esc(d || "__none") + '">' +
        '<span class="gr-main"><span class="gr-name">' + esc(label) + '</span>' +
        '<span class="gr-meta">확인할 ' + c.attention + ' · 처리됨 ' + c.handled + ' · 전체 ' + c.total + '</span></span>' +
        '<span class="gr-n num">' + c.attention + '</span>' + icon("i-chev", "chev") + '</button>';
    });
    return h;
  }
  function ownerGroupsHTML(items) {
    var map = {}, order = [];
    items.forEach(function (m) {
      var key = ownerKey(m);
      if (!map[key]) { map[key] = []; order.push(key); }
      map[key].push(m);
    });
    order.sort(function (a, b) {
      var an = (a === "__none") ? 1 : 0, bn = (b === "__none") ? 1 : 0;
      if (an !== bn) return an - bn;
      if (map[b].length !== map[a].length) return map[b].length - map[a].length;
      return ownerKeyLabel(a).localeCompare(ownerKeyLabel(b), "ko");
    });
    var h = '', hasTeam = false;
    order.forEach(function (key) {
      var arr = map[key], c = mailCounts(arr);
      var p = person(key);
      if (!p && isDeptName(key)) hasTeam = true;
      var sub = (p ? p.d + ' · ' : (isDeptName(key) ? '팀 담당 · ' : '')) + '확인할 ' + c.attention + ' · 전체 ' + c.total;
      h += '<button class="grouprow' + (isDeptName(key) ? deptTone(key) : '') + '" type="button" data-act="mail-owner-open" data-v="' + esc(key) + '">' +
        '<span class="gr-main"><span class="gr-name">' + esc(ownerKeyLabel(key)) + '</span><span class="gr-meta">' + esc(sub) + '</span></span>' +
        '<span class="gr-n num">' + c.attention + '</span>' + icon("i-chev", "chev") + '</button>';
    });
    if (hasTeam) h += '<p class="note">‘팀 담당’은 아직 한 사람이 정해지지 않은 메일이에요 · 메일을 열어 ‘이 메일 내가 맡기’를 누르면 내 담당으로 가져와요.</p>';
    return h;
  }
  function mailNoneedHTML(q) {
    var dis = mailDis().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var noise = ui.scope === "all" ? mailNoise() : [];
    if (q) {
      dis = dis.filter(function (m) { return matchMailQ(m, q); });
      noise = noise.filter(function (n) { return [n.subject, n.sender, n.reason, n.source_label].join(" ").toLowerCase().indexOf(q) >= 0; });
    }
    var h = [];
    if (dis.length) {
      h.push('<section class="sec-h"><h2 class="t1">표시한 메일</h2><span class="sh-n">' + dis.length + '통</span></section>');
      dis.forEach(function (m) { h.push(mailRowHTML(m)); });
    }
    if (ui.scope === "all") {
      h.push('<section class="sec-h"><h2 class="t1">광고 · 알림 · 자동안내</h2><span class="sh-n">' + noise.length + '통</span></section>');
      if (!noise.length) h.push('<p class="note">' + (q ? '검색과 맞는 메일이 없어요.' : '분류된 메일이 없어요.') + '</p>');
      else {
        noise.slice(0, ui.noiseLimit).forEach(function (n) { h.push(noiseRowHTML(n)); });
        if (noise.length > ui.noiseLimit) h.push('<button class="more" type="button" data-act="noise-more">' + (noise.length - ui.noiseLimit) + '통 더 보기' + icon("i-chev") + '</button>');
      }
    } else {
      h.push('<p class="note">광고·알림 분류는 임원 화면에서 볼 수 있어요.</p>');
    }
    if (!dis.length && !q) h.push('<p class="note">메일 상세의 ‘회신 불필요’로 표시한 메일이 여기 모여요.</p>');
    return h.join("");
  }
  // 오늘 먼저 회신할 메일 순서: 미열람 → 제목에 요청·문의·기한 → 오래 기다린 순
  function mailUrgentSignal(m) { return /요청|문의|재요청|기한|마감|회신|제출|변경|일정|견적|계약|발주|확인서/.test(m.subject || ""); }
  function mailPrioritySort(list) {
    return list.slice().sort(function (a, b) {
      var ua = mailEffState(a) === "unread" ? 0 : 1, ub = mailEffState(b) === "unread" ? 0 : 1;
      if (ua !== ub) return ua - ub;
      var sa = mailUrgentSignal(a) ? 0 : 1, sb = mailUrgentSignal(b) ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return (a.ts || 0) - (b.ts || 0);
    });
  }
  function mailListHTML(q) {
    var handedMode = !!ui.mailHanded;
    var base = handedMode ? qFilter(handedMails(), q) : qFilter(mailDrillLive(mailScopeLive()), q);
    var h = [];
    if (handedMode) {
      h.push('<button class="drill-chip" type="button" data-act="mail-handed-toggle"><span>내가 넘긴 메일</span><small>✕ 전체 보기</small></button>');

      if (!base.length) { h.push('<div class="empty"><p class="b2">넘긴 메일이 없어요.</p></div>'); return h.join(""); }
      base.slice().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }).forEach(function (m) { h.push(mailRowHTML(m)); });
      return h.join("");
    }
    var dl = mailDrillLabel();
    if (dl) {
      h.push('<button class="drill-chip" type="button" data-act="mail-drill-clear"><span>' + esc(dl) + '</span><small>✕ 전체 보기</small></button>');
    }
    var c = mailCounts(base);
    var items, cap, todayFirst = false;
    if (q) {
      // 검색 중에는 확인할·처리됨을 가리지 않고 찾는다(확인할 먼저, 오래 기다린 순).
      items = base.slice().sort(function (a, b) {
        var sa = mailEffState(a) === "handled" ? 1 : 0, sb = mailEffState(b) === "handled" ? 1 : 0;
        if (sa !== sb) return sa - sb;
        return (a.ts || 0) - (b.ts || 0);
      });
      cap = "검색 결과 " + items.length + "통";
    } else {
      h.push('<div class="filters">' +
        '<button class="fchip" type="button" aria-pressed="' + (ui.mailF === "reply") + '" data-act="mail-filter" data-v="reply">확인할</button>' +
        '<button class="fchip" type="button" aria-pressed="' + (ui.mailF === "done") + '" data-act="mail-filter" data-v="done">처리됨<span class="fc-n">' + c.handled + '</span></button>' +
        '</div>');
      items = base.slice();
      if (ui.mailF === "done") items = items.filter(function (m) { return mailEffState(m) === "handled"; }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      else {
        items = mailPrioritySort(items.filter(function (m) { return mailEffState(m) === "unread" || mailEffState(m) === "awaiting"; }));
        todayFirst = !dl;
      }
      cap = ui.mailF === "done" ? "최근 처리 순" : "오래 기다린 순";
    }

    if (!items.length) {
      if (q) h.push(mailEmptySearch(q));
      else h.push('<div class="empty"><p class="b2">' + (ui.mailF === "done" ? "처리된 메일이 없어요." : "확인할 메일이 없어요.") + '</p></div>');
    } else if (todayFirst) {
      var top = items.slice(0, 3), rest = items.slice(3);
      h.push('<section class="mail-first"><div class="sec-h"><h2 class="t1">먼저 회신할 메일</h2><span class="sh-n">' + top.length + '통</span></div>');
      top.forEach(function (m) { h.push(mailRowHTML(m)); });
      h.push('</section>');
      if (rest.length) {
        h.push('<p class="m list-cap list-cap-gap">그 밖에 ' + rest.length + '통</p>');
        rest.slice(0, ui.mailLimit).forEach(function (m) { h.push(mailRowHTML(m)); });
        if (rest.length > ui.mailLimit) h.push('<button class="more" type="button" data-act="mail-more">' + (rest.length - ui.mailLimit) + '통 더 보기' + icon("i-chev") + '</button>');
      }
    } else {
      h.push('<p class="m list-cap">' + cap + '</p>');
      items.slice(0, ui.mailLimit).forEach(function (m) { h.push(mailRowHTML(m)); });
      if (items.length > ui.mailLimit) h.push('<button class="more" type="button" data-act="mail-more">' + (items.length - ui.mailLimit) + '통 더 보기' + icon("i-chev") + '</button>');
    }
    return h.join("");
  }
  function mailSearchHTML() {
    return '<div class="search">' + icon("i-search") +
      '<input id="mq" type="search" inputmode="search" autocomplete="off" placeholder="제목·발신자·거래처·담당 검색" value="' + esc(ui.mailQ) + '" aria-label="메일 검색">' +
      '<button class="clr" id="mqclr" type="button" data-act="mail-search-clear"' + (ui.mailQ ? '' : ' hidden') + '>지우기</button></div>';
  }
  function mailBodyHTML() {
    var q = (ui.mailQ || "").trim().toLowerCase();
    var live = mailLive();
    if (ui.mailRole === "noneed") return mailNoneedHTML(q);
    if (ui.mailRole === "team") {
      var L1 = qFilter(live, q);
      return L1.length ? deptGroupsHTML(L1) : mailEmptySearch(q);
    }
    if (ui.mailRole === "person" && ui.scope !== "mine") {
      var L2 = qFilter(live, q);
      return L2.length ? ownerGroupsHTML(L2) : mailEmptySearch(q);
    }
    return mailListHTML(q);
  }
  function mailHTML() {
    var M = curMail();
    if (!M) return loadingHTML();
    var c = mailHeadCounts();
    var noise = ui.scope === "all" ? mailNoise() : [];
    var dis = mailDis();
    var noneN = mailUnassignedAttention();

    var roles = [["all", "전체"]];
    if (ui.scope !== "mine") roles.push(["team", "팀별"]);
    if (ui.scope !== "mine") roles.push(["person", "개인별"]);
    roles.push(["noneed", "회신 불필요"]);
    if (!roles.some(function (r) { return r[0] === ui.mailRole; })) ui.mailRole = "all";

    var h = [];
    var isNoNeed = ui.mailRole === "noneed";
    var headN = isNoNeed ? (dis.length + noise.length) : c.attention;
    var headT = isNoNeed ? "회신 불필요" : "확인할 메일";
    h.push('<section class="page-head">');
    h.push('<p class="t2 hl-date">' + esc((S.exec && ui.me ? "임원 보기 · " : "") + "대표메일") + '</p>');
    h.push('<div class="hl-top"><div class="hl-t"><h1 class="h1">' + headT + '</h1>');
    var subParts = isNoNeed
      ? '광고·알림 <b class="num">' + noise.length + '</b><span class="dot">·</span>직접 표시 <b class="num">' + dis.length + '</b>'
      : '미열람 <b class="num">' + c.unread + '</b><span class="dot">·</span>미회신 <b class="num">' + c.awaiting + '</b>';
    h.push('<p class="hl-sub">' + subParts + '</p></div>' +
      '<p class="hl-lead" aria-label="' + headT + ' ' + headN + '통"><span class="hl-num"><span class="num">' + headN + '</span><small>통</small></span></p></div>');
    h.push('</section>');

    h.push('<div class="role-tabs" role="tablist" aria-label="역할별 메일">');
    roles.forEach(function (r) {
      var n = "";
      if (r[0] === "noneed") n = dis.length + noise.length;
      h.push('<button class="role-tab" role="tab" type="button" aria-selected="' + (ui.mailRole === r[0]) + '" data-act="mail-role" data-v="' + r[0] + '">' + r[1] +
        (n !== "" ? '<span class="fc-n">' + n + '</span>' : '') + '</button>');
    });
    h.push('</div>');

    h.push(mailSearchHTML());

    if (ui.mailRole === "all" && ui.scope !== "mine" && ui.mailOwner !== "__none" && noneN && !(ui.mailQ || "").trim()) {
      h.push('<button class="unassigned-strip" type="button" data-act="mail-owner-open" data-v="__none">' +
        '<span class="us-l">' + (ui.scope === "all" ? "담당 미지정" : "팀 배정 대기") + '</span><span class="us-n num">' + noneN + '</span><span class="us-unit">통</span>' + icon("i-chev", "chev") + '</button>');
    }

    h.push('<div id="mailBody">' + mailBodyHTML() + '</div>');
    var hm = ui.scope === "all" ? [] : handedMails();
    if (hm.length && !ui.mailHanded) {
      h.push('<div class="links"><button class="linkrow" type="button" data-act="mail-handed-toggle"><span class="link-l">내가 넘긴 메일</span><span class="link-n num">' + hm.length + '</span>' + icon("i-chev", "chev") + '</button></div>');
    }

    var pendSrc = (M.sources || []).filter(function (x) { return x.connected === false; }).length;
    if (pendSrc) h.push('<p class="note">미연결 메일함 ' + pendSrc + '개</p>');
    return h.join("");
  }

  /* ── MY 창조인 (개인 KPI · 도달률) ─────────────────────────── */
  function kpiFind(name) {
    var L = curKpi();
    if (!L) return null;
    for (var i = 0; i < L.people.length; i++) if (L.people[i].n === name) return L.people[i];
    return null;
  }
  function kpiAvg(list) {
    var vs = (list || []).filter(function (p) { return p && p.reach != null; }).map(function (p) { return p.reach; });
    if (!vs.length) return null;
    return Math.round(vs.reduce(function (a, b) { return a + b; }, 0) / vs.length);
  }
  function kpiFoot() {
    return '<div class="links"><button class="linkrow" type="button" data-act="open-rules"><span class="link-l">KPI 기준</span>' + icon("i-chev", "chev") + '</button></div>';
  }
  function kpiTeamRowHTML(t) {
    var sub = (t.valid_n == null ? 0 : t.valid_n) + '/' + t.n + '명 산정' + (t.goal_n != null ? ' · 달성 ' + t.goal_n + '명' : '');
    return '<button class="teamrow' + deptTone(t.d) + '" type="button" data-act="kpi-team" data-d="' + esc(t.d) + '">' +
      '<span class="tr-main"><span class="tr-name">' + esc(t.d) + '</span>' +
      '<span class="tr-sub">' + sub + '</span></span>' +
      (t.avg == null ? '<span class="tr-score none" aria-label="평균 없음">—</span>' : '<span class="tr-score num">' + t.avg + '<small>%</small></span>') + icon("i-chev", "chev") + '</button>';
  }
  function kpiAxisRowsHTML(p) {
    var h = '';
    (p.axes ? ["progress", "ontime", "mail"] : []).forEach(function (key) {
      var a = p.axes[key];
      if (!a) return;
      h += '<button class="partrow' + (a.na ? ' na' : '') + '" type="button" data-act="kpi-axis" data-n="' + esc(p.n) + '" data-k="' + key + '">' +
        '<span class="part-l">' + esc(a.label) + (a.weight != null ? ' <small class="part-w">가중치 ' + a.weight + '%</small>' : '') + '</span>' +
        '<span class="part-p">' + (a.na ? '해당 없음' : a.pct + '<small>%</small>') + '</span>' + icon("i-chev", "chev") + '</button>';
    });
    return h;
  }
  /* v2027.19 (4회전 P1): 도달률이 어떻게 나왔는지 — 축별 점수 × 가중치를 화면에 적는다 */
  function kpiFormulaHTML(p) {
    var axes = (p && p.axes) || {}, parts = [];
    ["progress", "ontime", "mail"].forEach(function (k) {
      var a = axes[k];
      if (!a || a.na) return;
      parts.push(esc(a.label) + ' ' + (a.pct || 0) + '%×' + a.weight + '%');
    });
    if (!parts.length || p.reach == null) return '';
    return '<p class="t2 head-sub kpi-formula">도달률 ' + p.reach + '% = ' + parts.join(' + ') + ' — 가중 평균(해당 없음 축은 빼고 나머지로 환산)</p>';
  }
  function kpiBar(pct, goal) {
    var w = Math.max(0, Math.min(100, pct || 0));
    return '<div class="kbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + w + '" aria-label="목표 ' + goal + '%까지">' +
      '<i style="width:' + w + '%"></i>' + (goal ? '<b style="left:' + goal + '%" aria-hidden="true"></b>' : '') + '</div>';
  }
  function kpiHTML() {
    var L = curKpi();
    if (!L) return loadingHTML();
    if (ui.scope === "mine" && ui.me) {
      var cK = curCoach();
      if (cK && cK.me) return myCoachHTML(cK);
    }
    if (ui.scope === "team") return teamPageHTML();
    var h = [];
    if (ui.scope === "all") {
      var cActx = kpiAvg(L.people);
      h.push('<section class="page-head hl-head"><p class="t2 hl-date">' + (S.exec && ui.me ? "임원 보기 · " : "") + '회사 전체 KPI</p>');
      var vN = L.people.filter(function (x) { return x.reach != null; }).length;
      h.push('<div class="hl-top"><div class="hl-t"><h1 class="h1">평균 도달률</h1>' +
        '<p class="hl-sub">목표 <b class="num">' + L.goal + '%</b> · 산정 ' + vN + '/' + L.people.length + '명</p></div>' +
        '<p class="hl-lead" aria-label="평균 도달률 ' + (cActx == null ? "없음" : cActx + "%") + '"><small class="hl-lead-l">평균</small><span class="hl-num"><span class="num">' + (cActx == null ? "—" : cActx) + '</span><small>%</small></span></p></div></section>');
      h.push('<div class="focus">');
      L.teams.forEach(function (t) { h.push(kpiTeamRowHTML(t)); });
      h.push('</div>');
      h.push(kpiFoot());
      return h.join("");
    }
    var p = kpiFind(ui.me);
    h.push('<section class="page-head hl-head"><p class="t2 hl-date">내 지표 · 목표 ' + L.goal + '%</p>');
    if (!p) {
      h.push('<div class="hl-top"><div class="hl-t"><h1 class="h1">기록 없음</h1><p class="hl-sub">이번 주 업무·메일 기록이 없어요</p></div></div></section>');
      h.push(kpiFoot());
      return h.join("");
    }
    var isExecView = S.exec && ui.me;
    h.push('<div class="hl-top"><div class="hl-t"><h1 class="h1">' + (isExecView ? esc(p.n) + ' 도달률' : '내 도달률') + '</h1>' +
      '<p class="hl-sub">' + esc(p.role.label) + ' · ' + esc(p.status) + '</p>' + (p.reach == null && p.why_none ? '<p class="hl-sub kpi-why">' + esc(p.why_none) + '</p>' : '') + '</div>' +
      (p.reach == null ? '<p class="hl-lead" aria-label="자료 부족"><span class="hl-num"><span class="num">—</span></span></p>'
        : '<p class="hl-lead"><span class="hl-num"><span class="num">' + p.reach + '</span><small>%</small></span></p>') + '</div>');
    if (p.reach != null) h.push(kpiBar(p.reach, p.goal));
    if (p.reach != null) h.push(kpiFormulaHTML(p));
    h.push('</section>');
    h.push('<div class="focus">' + kpiAxisRowsHTML(p) + '</div>');
    h.push(kpiFoot());
    return h.join("");
  }

  /* ── 내 정보 — 개인 KPI 달성률 · 인사평가 · 잔여 연차 · 근태 (2026-12-24 대표 지시) ── */
  function myhrFindRow(M, name) {
    if (!M) return null;
    if (M.me_row && M.me_row.n === name) return M.me_row;
    var ps = M.people || [];
    for (var i = 0; i < ps.length; i++) if (ps[i].n === name) return ps[i];
    return null;
  }
  function myhrRemain(lv) {
    if (!lv || lv.total == null) return null;
    var used = (lv.used == null) ? 0 : Number(lv.used);
    var r = Number(lv.total) - used;
    return Math.round(r * 10) / 10;
  }
  function myhrValText(v) { return (v == null || v === "") ? "" : String(v); }
  function myhrAxisHTML(p) {
    if (!p) return "";
    var h = '<div class="my-axes">';
    ["progress", "ontime", "mail"].forEach(function (key) {
      var a = (p.axes || {})[key];
      if (!a) return;
      h += '<div class="my-ax' + (a.na ? " na" : "") + '">' +
        '<div class="my-ax-top"><span class="my-ax-l">' + esc(a.label) + (a.weight != null ? ' <small class="part-w">×' + a.weight + '%</small>' : '') + '</span><span class="my-ax-v num">' + (a.na ? "해당 없음" : (a.pct || 0) + "%") + '</span></div>' +
        '<div class="my-ax-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (a.na ? 0 : (a.pct || 0)) + '" aria-label="' + esc(a.label) + '"><i style="width:' + (a.na ? 0 : (a.pct || 0)) + '%"></i></div>' +
        (a.basis ? '<p class="my-ax-b">' + esc(a.basis) + '</p>' : '') + (a.note ? '<p class="my-ax-b kpi-note">' + esc(a.note) + '</p>' : '') + '</div>';
    });
    return h + '</div>';
  }
  function myKpiBlockHTML(row) {
    var p = row.kpi, goal = (p && p.goal) || 80;
    var h = '<section class="blk my-blk" aria-labelledby="myKpiT"><div class="blk-h"><h2 class="blk-t" id="myKpiT"><span class="bt-ic" aria-hidden="true">' + icon("i-kpi") + '</span>KPI 달성률</h2><span class="blk-n">이번 주 · 목표 ' + goal + '%</span></div>';
    if (!p) {
      h += '<div class="my-big-row"><b class="my-big my-na" aria-label="KPI 산정 대상 아님">—</b></div><p class="my-hint">주간업무가 없는 임원은 산정하지 않아요.</p></section>';
      return h;
    }
    h += '<div class="my-big-row"><b class="my-big num">' + (p.reach == null ? "—" : p.reach) + '</b>' + (p.reach == null ? '' : '<small>%</small>') +
      '<span class="my-status' + (p.reach == null ? ' na' : (p.reach >= goal ? ' ok' : '')) + '">' + esc(p.status) + '</span></div>';
    if (p.reach != null) h += kpiBar(p.reach, goal);
    if (p.reach != null) h += kpiFormulaHTML(p);
    if (p.role) h += '<p class="my-sub">' + esc(p.role) + ' · 이번 주 업무·메일 기준</p>';
    h += myhrAxisHTML(p);
    h += '<p class="my-meta">참고 지표 · 급여·인사평가 미반영</p></section>';
    return h;
  }
  function myEvalBlockHTML(row) {
    var ev = row.hr.eval, f = row.filled;
    var h = '<section class="blk my-card" aria-labelledby="myEvT"><div class="blk-h"><h2 class="blk-t" id="myEvT"><span class="bt-ic" aria-hidden="true">' + icon("i-spark") + '</span>개인 인사평가</h2><span class="blk-n">' + (ev.period ? esc(ev.period) : "최근 평가") + '</span></div>';
    if (!f.eval) {
      h += '<p class="my-empty-big">미등록</p><p class="my-hint">임원이 등록하면 여기에 보여요.</p>';
    } else {
      h += '<div class="my-big-row">' + (ev.grade ? '<b class="my-big my-grade">' + esc(ev.grade) + '</b>' : '') +
        (ev.score != null ? '<span class="my-score num">' + ev.score + '<small>점</small></span>' : '') + '</div>';
      if (ev.comment) h += '<p class="my-note">' + esc(ev.comment) + '</p>';
      h += '<p class="my-meta">' + (row.hr.updated_by ? esc(row.hr.updated_by) + ' 등록 · ' : '') + (row.hr.updated_at ? esc(fmtDateTime(row.hr.updated_at)) : '') + '</p>';
    }
    h += '</section>';
    return h;
  }
  function myLeaveBlockHTML(row) {
    var lv = row.hr.leave, f = row.filled, remain = myhrRemain(lv);
    var h = '<section class="blk my-card" aria-labelledby="myLvT"><div class="blk-h"><h2 class="blk-t" id="myLvT"><span class="bt-ic" aria-hidden="true">' + icon("i-cal") + '</span>잔여 연차</h2><span class="blk-n">' + lv.year + '년</span></div>';
    if (!f.leave) {
      h += '<p class="my-empty-big">미등록</p><p class="my-hint">임원이 등록하면 여기에 보여요.</p>';
    } else {
      h += '<div class="my-big-row"><b class="my-big num">' + (remain == null ? "—" : remain) + '</b><small>일 남음</small></div>';
      h += '<p class="my-sub">총 ' + (lv.total == null ? '—' : lv.total) + '일 · 사용 ' + (lv.used == null ? '—' : lv.used) + '일</p>';
      if (lv.total != null && lv.total > 0 && lv.used != null) h += '<div class="my-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + lv.total + '" aria-valuenow="' + lv.used + '" aria-label="연차 사용"><i style="width:' + Math.max(0, Math.min(100, Math.round(lv.used / lv.total * 100))) + '%"></i></div>';
      if (lv.note) h += '<p class="my-note">' + esc(lv.note) + '</p>';
    }
    h += '</section>';
    return h;
  }
  function myAttBlockHTML(row) {
    var at = row.hr.attendance, f = row.filled;
    var h = '<section class="blk my-card" aria-labelledby="myAtT"><div class="blk-h"><h2 class="blk-t" id="myAtT"><span class="bt-ic" aria-hidden="true">' + icon("i-check") + '</span>근태 현황</h2><span class="blk-n">' + esc(at.month) + '</span></div>';
    if (!f.attendance) {
      h += '<p class="my-empty-big">미등록</p><p class="my-hint">임원이 등록하면 여기에 보여요.</p>';
    } else {
      h += '<div class="my-stats">' + [["출근", at.present, "일"], ["지각", at.late, "회"], ["결근", at.absent, "일"], ["휴가", at.leave, "일"]].map(function (x) {
        return '<div class="my-stat"><span>' + x[0] + '</span><b class="num">' + (x[1] == null ? '—' : x[1]) + '</b>' + (x[1] == null ? '' : '<small>' + x[2] + '</small>') + '</div>';
      }).join('') + '</div>';
      if (at.note) h += '<p class="my-note">' + esc(at.note) + '</p>';
    }
    h += '</section>';
    return h;
  }
  function myPersonalHTML(row, M) {
    var p = row.kpi, goal = (p && p.goal) || 80;
    var h = [];
    h.push('<section class="page-head"><p class="t2">내 정보 · ' + esc(fmtWeekday(TODAY)) + '</p>');
    h.push('<div class="head-row"><h1 class="h1" id="myH1">' + esc(row.l) + '</h1>' +
      ((M && M.can_edit) ? '<button class="btn mini" type="button" data-act="myhr-open" data-v="' + esc(row.n) + '">' + ((row.filled.leave || row.filled.attendance || row.filled.eval) ? '수정' : '등록') + '</button>' : '') + '</div>');
    h.push('<p class="t2 head-sub">' + esc(row.d) + (row.t ? ' · ' + esc(row.t) : '') + ' · KPI 목표 ' + goal + '%</p></section>');
    h.push(myKpiBlockHTML(row));
    h.push('<div class="my-grid">' + myEvalBlockHTML(row) + myLeaveBlockHTML(row) + myAttBlockHTML(row) + '</div>');
    h.push('<p class="note">' + esc((M && M.note) || '') + '</p>');
    return h.join("");
  }
  /* 1차 교차검증 반영: 등록자가 0명인 열(인사평가·연차·근태)은 표에서 접는다. 5열 전체는 데이터가 쌓이면 자동으로 다시 보인다 */
  function myCols(M) {
    var f = (M && M.filled) || {};
    var cols = ["kpi"];
    if (f.eval > 0) cols.push("eval");
    if (f.leave > 0) cols.push("leave");
    if (f.attendance > 0) cols.push("att");
    return cols;
  }
  var MY_COL_LABEL = { kpi: "KPI", eval: "인사평가", leave: "연차", att: "근태" };
  function myRowHTML(r, cols) {
    var k = r.kpi, hr = r.hr;
    cols = cols || ["kpi", "eval", "leave", "att"];
    var hasK = !!(k && k.reach != null);
    var h = '<button class="myrow" type="button" data-act="myhr-open" data-v="' + esc(r.n) + '">' +
      '<span class="myr-name">' + esc(r.n) + (r.t ? ' <small>' + esc(r.t) + '</small>' : '') + '</span>';
    cols.forEach(function (c) {
      if (c === "kpi") h += '<span class="myr-v c-kpi' + (hasK ? '' : ' na') + '">' + (hasK ? '<span class="num">' + k.reach + '</span><small>%</small>' : '—') + '</span>';
      else if (c === "eval") h += '<span class="myr-v c-eval' + (r.filled.eval ? '' : ' na') + '">' + esc(hr.eval.grade ? hr.eval.grade : (hr.eval.score != null ? hr.eval.score + '점' : '—')) + '</span>';
      else if (c === "leave") { var rm = myhrRemain(hr.leave); h += '<span class="myr-v c-leave num' + (rm == null ? ' na' : '') + '">' + (rm == null ? '—' : rm + '일') + '</span>'; }
      else if (c === "att") h += '<span class="myr-v c-att' + (r.filled.attendance ? '' : ' na') + '">' + (r.filled.attendance ? ((hr.attendance.present == null ? '—' : hr.attendance.present) + '일') : '—') + '</span>';
    });
    h += '<span class="myr-go" aria-hidden="true">' + icon("i-chev", "chev") + '</span></button>';
    return h;
  }
  function myListHTML(M, opts) {
    opts = opts || {};
    var h = [], groups = [], gmap = {};
    (M.people || []).forEach(function (r) {
      if (opts.exclude && r.n === opts.exclude) return;
      var key = r.d || "기타";
      if (!gmap[key]) { gmap[key] = { d: key, rows: [] }; groups.push(gmap[key]); }
      gmap[key].rows.push(r);
    });
    var cols = myCols(M);
    groups.forEach(function (g) {
      h.push('<section class="exec-sec my-sec"><div class="sec-h"><h2 class="t1">' + esc(g.d) + '</h2><span class="sh-n">' + g.rows.length + '명</span></div>');
      h.push('<div class="myt-head" aria-hidden="true"><span>이름</span>' + cols.map(function (c) { return '<span class="c-' + c + '">' + MY_COL_LABEL[c] + '</span>'; }).join('') + '<span class="myr-go"></span></div>');
      g.rows.forEach(function (r) { h.push(myRowHTML(r, cols)); });
      h.push('</section>');
    });
    return h.join("");
  }
  function myExecHTML(M) {
    var h = [];
    var kpiCnt = (M.people || []).filter(function (r) { return r.kpi && r.kpi.reach != null; }).length;
    var cols = myCols(M);
    var hidden = ["eval", "leave", "att"].filter(function (c) { return cols.indexOf(c) < 0; }).map(function (c) { return MY_COL_LABEL[c]; });
    h.push('<section class="page-head hl-head">');
    h.push('<p class="t2 hl-date">내 정보 · ' + esc(fmtWeekday(TODAY)) + '</p>');
    h.push('<div class="hl-top"><div class="hl-t"><h1 class="h1" id="myH1">직원별 현황</h1>');
    h.push('<p class="hl-sub">' + M.roster_n + '명 · KPI 실시간 · 미등록은 —</p></div></div>');
    h.push('<div class="my-cover" role="group" aria-label="등록 현황">' + [["KPI", kpiCnt], ["인사평가", M.filled.eval], ["연차", M.filled.leave], ["근태", M.filled.attendance]].map(function (x) {
      return '<span class="my-cover-i"><i>' + x[0] + '</i><b class="num">' + x[1] + '<small>/' + M.roster_n + '</small></b></span>';
    }).join('') + '</div>');
    h.push('</section>');
    h.push(myListHTML(M, {}));
    h.push('<p class="note">' + esc(M.note || '') + '</p>');
    return h.join("");
  }
  function myHTML() {
    var M = curMyhr();
    if (!M) return loadingHTML();
    if (ui.scope === "all") return myExecHTML(M);
    var row = M.me_row;
    if (!row) {
      return '<section class="page-head"><p class="t2">내 정보</p><h1 class="h1">누구의 화면을 볼까요?</h1><p class="t2 head-sub">상단 이름을 눌러 본인을 고르면 내 KPI·인사평가·연차·근태가 보여요.</p></section>';
    }
    var out = [myPersonalHTML(row, M)];
    if (ui.scope === "team" && (M.people || []).length > 1) {
      out.push('<p class="my-sep-t">우리 팀 현황</p>');
      out.push(myListHTML(M, { exclude: row.n }));
    }
    return out.join("");
  }
  /* 내 정보 상세 시트 — 조회(전원) / 편집·저장(임원 토큰) */
  function myhrReadOnlyHTML(row) {
    var hr = row.hr, ev = hr.eval, lv = hr.leave, at = hr.attendance, remain = myhrRemain(lv);
    var h = '<dl class="kvs">';
    h += '<div class="kv"><dt>인사평가</dt><dd>' + (row.filled.eval ? ' <span class="strong">' + esc((ev.grade || '') + (ev.score != null ? ' · ' + ev.score + '점' : '')) + '</span>' + (ev.period ? ' · ' + esc(ev.period) : '') : '미등록') + '</dd></div>';
    if (row.filled.eval && ev.comment) h += '<div class="kv"><dt>평가 코멘트</dt><dd>' + esc(ev.comment) + '</dd></div>';
    h += '<div class="kv"><dt>잔여 연차</dt><dd>' + (row.filled.leave ? '<span class="strong">' + (remain == null ? '—' : remain) + '일</span> · 총 ' + (lv.total == null ? '—' : lv.total) + '일 · 사용 ' + (lv.used == null ? '—' : lv.used) + '일' : '미등록') + '</dd></div>';
    h += '<div class="kv"><dt>근태</dt><dd>' + (row.filled.attendance ? esc(at.month) + ' · 출근 ' + (at.present == null ? '—' : at.present) + '일 · 지각 ' + (at.late == null ? '—' : at.late) + ' · 결근 ' + (at.absent == null ? '—' : at.absent) + ' · 휴가 ' + (at.leave == null ? '—' : at.leave) + '일' : '미등록') + '</dd></div>';
    h += '</dl>';
    return h;
  }
  function myhrSheetHTML(name) {
    var M = curMyhr();
    var r = myhrFindRow(M, name);
    if (!r) return sheetHead("내 정보", esc(name)) + '<div class="sh-body"><p class="b2">불러오는 중이에요.</p></div>';
    var hr = r.hr, canEdit = !!(M && M.can_edit);
    var h = sheetHead("내 정보" + (canEdit ? " · 임원 편집" : ""), esc(r.l) + ' <small class="my-sh-sub">' + esc(r.d) + (r.t ? ' · ' + esc(r.t) : '') + '</small>');
    h += '<div class="sh-body">';
    var k = r.kpi;
    h += '<div class="my-sh-kpi"><span class="my-sh-k">KPI 달성률</span>' +
      ((k && k.reach != null) ? '<b class="num">' + k.reach + '%</b><span class="m">' + esc(k.status) + ' · 목표 ' + k.goal + '%</span>' : '<b class="num">—</b><span class="m">산정 대상 아님</span>') + '</div>';
    if (k) h += myhrAxisHTML(k);
    h += '<p class="note">KPI 달성률은 이번 주 업무·메일에서 실시간으로 계산되는 참고 지표예요.</p>';
    if (!canEdit) {
      h += myhrReadOnlyHTML(r);
      h += '<p class="note">인사평가·연차·근태는 임원이 등록·수정해요.</p>';
      h += '<div class="sheet-actions"><button class="btn full" type="button" data-act="sheet-close">닫기</button></div></div>';
      return h;
    }
    var _v = function (v) { return v == null ? '' : String(v); };
    var ev = hr.eval, lv = hr.leave, at = hr.attendance, remain = myhrRemain(lv);
    h += '<div class="mh-form" id="myhrForm">';
    h += '<h3 class="cpanel-h">개인 인사평가</h3><div class="aform-grid">' +
      '<label class="afield"><span>평가 기간</span><input id="mhEvPeriod" type="text" maxlength="40" placeholder="예: 2026 하반기" value="' + esc(_v(ev.period)) + '"></label>' +
      '<label class="afield"><span>등급</span><input id="mhEvGrade" type="text" maxlength="8" placeholder="예: A" value="' + esc(_v(ev.grade)) + '"></label>' +
      '<label class="afield"><span>점수 (0~100)</span><input id="mhEvScore" type="number" inputmode="decimal" min="0" max="100" step="0.5" value="' + esc(_v(ev.score)) + '"></label>' +
      '</div>' +
      '<label class="afield mh-full"><span>코멘트</span><textarea id="mhEvComment" rows="3" maxlength="600" placeholder="장점·보완점을 한두 줄로">' + esc(_v(ev.comment)) + '</textarea></label>';
    h += '<h3 class="cpanel-h">잔여 연차</h3><div class="aform-grid">' +
      '<label class="afield"><span>기준 연도</span><input id="mhLvYear" type="number" inputmode="numeric" min="2000" max="2100" value="' + esc(_v(lv.year != null ? lv.year : (M && M.year))) + '"></label>' +
      '<label class="afield"><span>총 연차 (일)</span><input id="mhLvTotal" type="number" inputmode="decimal" min="0" max="366" step="0.5" value="' + esc(_v(lv.total)) + '"></label>' +
      '<label class="afield"><span>사용 (일)</span><input id="mhLvUsed" type="number" inputmode="decimal" min="0" max="366" step="0.5" value="' + esc(_v(lv.used)) + '"></label>' +
      '<div class="afield mh-calc"><span>잔여 (자동)</span><b id="mhLvRemain" class="num">' + (remain == null ? '—' : remain + '일') + '</b></div>' +
      '</div>' +
      '<label class="afield mh-full"><span>메모</span><input id="mhLvNote" type="text" maxlength="120" placeholder="예: 연차 사용 계획" value="' + esc(_v(lv.note)) + '"></label>';
    h += '<h3 class="cpanel-h">근태 현황</h3><div class="aform-grid">' +
      '<label class="afield"><span>기준 월 (YYYY-MM)</span><input id="mhAtMonth" type="text" inputmode="numeric" maxlength="7" placeholder="2026-12" value="' + esc(_v(at.month)) + '"></label>' +
      '<label class="afield"><span>출근 (일)</span><input id="mhAtPresent" type="number" inputmode="numeric" min="0" max="31" value="' + esc(_v(at.present)) + '"></label>' +
      '<label class="afield"><span>지각 (회)</span><input id="mhAtLate" type="number" inputmode="numeric" min="0" max="31" value="' + esc(_v(at.late)) + '"></label>' +
      '<label class="afield"><span>결근 (일)</span><input id="mhAtAbsent" type="number" inputmode="numeric" min="0" max="31" value="' + esc(_v(at.absent)) + '"></label>' +
      '<label class="afield"><span>휴가 (일)</span><input id="mhAtLeave" type="number" inputmode="decimal" min="0" max="31" step="0.5" value="' + esc(_v(at.leave)) + '"></label>' +
      '</div>' +
      '<label class="afield mh-full"><span>메모</span><input id="mhAtNote" type="text" maxlength="120" placeholder="예: 연차 1일 포함" value="' + esc(_v(at.note)) + '"></label>';
    h += '<p class="code-err" id="myhrErr" role="alert"></p>';
    h += '<p class="my-meta">빈 칸은 ‘미등록’으로 저장돼요. 등록자·시각은 기록에 남아요.</p>';
    h += '<div class="sheet-actions"><button class="btn primary full" type="button" data-act="myhr-save" data-v="' + esc(r.n) + '">저장</button>' +
      '<button class="btn full" type="button" data-act="sheet-close">취소</button></div>';
    h += '</div></div>';
    return h;
  }

  /* ── 임원 페이지 · 2027 KPI 역산 · 실시간 알림 (2026-12-23) ───── */
  function fmtEok(v) {
    var n = Number(v || 0);
    if (Math.abs(n) >= 100000000) return (n / 100000000).toFixed(2).replace(/\.?0+$/, "") + "억";
    if (Math.abs(n) >= 10000) return Math.round(n / 10000).toLocaleString("ko-KR") + "만원";
    return Math.round(n).toLocaleString("ko-KR") + "원";
  }
  function eokInput(v) { return (Number(v || 0) / 100000000).toFixed(4).replace(/\.?0+$/, ""); }
  function fmtKpiValue(id, v) {
    if (id === "rev" || id === "op") return fmtEok(v);
    if (id === "recurring" || id === "mail" || id === "ontime") return v + "%";
    if (id === "tm") return Number(v).toLocaleString("ko-KR") + "개소";
    if (id === "as_zero") return v + "건";
    return String(v);
  }
  function recStatusLabel(r) {
    if (r.status === "done") return "완료";
    if (r.status === "approved") return (r.owner === ui.me || ui.scope === "mine") ? "이번 주 할 일" : "승인됨";
    if (r.status === "accepted") return "수락함 · 승인 대기";
    if (r.status === "adjust_requested") return "조정 요청";
    if (r.status === "dismissed") return "보류";
    return "팀장 승인 대기";
  }
  function recShortContribution(r) {
    var c = r.contrib || {};
    if (r.kpi_id === "rev" && c.unit === "견적") return r.quarter + " 신규 매출 필요액의 " + (c.share_qneed_pct == null ? "—" : c.share_qneed_pct + "%") + " · 견적 " + (c.count || 0) + "건/주";
    if (r.kpi_id === "rev") return r.quarter + " 전환율 실측 1주";
    if (r.kpi_id === "tm") return r.quarter + " TM 목표의 " + (c.share_qtarget_pct == null ? "—" : c.share_qtarget_pct + "%") + " · " + (c.count || 0) + "개소/주";
    if (r.kpi_id === "op") return r.quarter + " 영업이익 목표 방어 · 고마진 검토";
    if (r.kpi_id === "as_zero") return "A/S 기한 초과 0건 · " + (c.count || 1) + "건 해소";
    if (r.kpi_id === "recurring") return "반복매출 20% 후보 · " + (c.count || 1) + "건";
    if (r.kpi_id === "mail") return "메일 처리율 80% · " + (c.count || 0) + "통 회신";
    if (r.kpi_id === "ontime") return "지연 당일 보고 100% · 위험 " + (c.count || 1) + "건";
    return c.formula || "";
  }
  function recCanManage() {
    if (ui.scope === "all") return false; // 임원 메인에서는 팀원 추천을 대신 승인하지 않고 팀장 결재로 둔다
    if (ui.scope === "team") { var c = curCoach(); return !!(c && c.viewer && c.viewer.leader); }
    return false;
  }
  function recActionButtonsHTML(r, opts) {
    opts = opts || {};
    var h = '';
    var mine = ui.me && r.owner === ui.me;
    var isDone = r.status === "done", isDismissed = r.status === "dismissed";
    if (opts.canManage && !isDone && !isDismissed && (r.status === "recommended" || r.status === "accepted" || r.status === "adjust_requested")) {
      h += '<button class="btn mini primary" type="button" data-act="rec-approve" data-id="' + esc(r.id) + '">승인하고 맡기기</button>';
      h += '<button class="btn mini" type="button" data-act="rec-dismiss" data-id="' + esc(r.id) + '">보류</button>';
    }
    if (mine && r.status === "recommended") h += '<button class="btn mini primary" type="button" data-act="rec-accept" data-id="' + esc(r.id) + '">수락</button>';
    if (mine && (r.status === "approved" || r.status === "accepted")) h += '<button class="btn mini primary" type="button" data-act="rec-done" data-id="' + esc(r.id) + '">완료</button>';
    if (mine && !isDone) h += '<button class="btn mini" type="button" data-act="rec-adjust" data-id="' + esc(r.id) + '">조정 요청</button>';
    if (isDone && (mine || opts.canManage)) h += '<button class="btn mini" type="button" data-act="rec-reopen" data-id="' + esc(r.id) + '">되돌리기</button>';
    return h;
  }
  function annualTaskCardHTML(r, opts) {
    opts = opts || {};
    var c = r.contrib || {};
    var h = '<article class="ak-card st-' + esc(r.status || "recommended") + '">';
    h += '<div class="ak-top"><span class="ak-kpi">' + esc(r.kpi_label || r.kpi_id) + '</span><span class="ak-due">' + esc(fmtShortDate(r.due) + ' 마감') + '</span></div>';
    h += '<p class="ak-title">' + esc(r.title || "") + '</p>';
    h += '<p class="ak-owner">' + esc(r.owner || "") + ' · ' + esc(r.dept || "") + ' · <b>' + esc(recStatusLabel(r)) + '</b></p>';
    if (!opts.tight) {
      if (r.why) h += '<p class="ak-why">' + esc(r.why) + '</p>';
      h += '<p class="ak-contrib"><b>' + esc(recShortContribution(r)) + '</b></p>';
      if (c.formula) h += '<p class="ak-formula">' + esc(c.formula) + '</p>';
    } else h += '<p class="ak-contrib"><b>' + esc(recShortContribution(r)) + '</b></p>';
    h += '<div class="ak-foot"><button class="btn mini" type="button" data-act="open-rec" data-id="' + esc(r.id) + '">근거·계산 보기</button>';
    if (!opts.noActions) h += recActionButtonsHTML(r, opts);
    h += '</div></article>';
    return h;
  }
  function recRowHTML(r) {
    return '<button class="ak-row st-' + esc(r.status || "recommended") + '" type="button" data-act="open-rec" data-id="' + esc(r.id) + '">' +
      '<span class="ak-row-top"><span>' + esc(r.owner || "") + ' · ' + esc(r.dept || "") + '</span><span class="ak-st">' + esc(recStatusLabel(r)) + '</span></span>' +
      '<span class="ak-row-t">' + esc(r.title || "") + '</span>' +
      '<span class="ak-row-c">' + esc(recShortContribution(r)) + '</span></button>';
  }
  function coverageLabel(k) {
    return { rev: "매출", op: "영업이익", recurring: "반복매출", as_zero: "A/S", tm: "TM 접촉", mail: "메일", ontime: "지연 보고" }[k] || k;
  }
  function coverageHTML(cov) {
    if (!cov || !cov.rows) return "";
    var rows = cov.rows, keys = ["rev", "op", "recurring", "as_zero", "tm", "mail", "ontime"];
    var h = '<section class="ann-sec cov-sec"><div class="sec-h"><h2 class="t1">추천대로 하면 KPI가 닿는가</h2><span class="sh-n">' + esc(cov.quarter || "") + (cov.preview ? ' 승인 후 예상' : ' 검증') + '</span></div>';
    if (cov.preview) h += '<p class="ann-note">아직 승인 전이라 저장된 업무는 없어요. 승인하면 아래 계산대로 이번 주 추천 업무가 자동 생성됩니다.</p>';
    keys.forEach(function (k) {
      var x = rows[k]; if (!x) return;
      var pct = x.coverage_pct;
      var cls = (pct != null && pct >= 100) ? "ok" : (pct != null && pct > 0 ? "warn" : "info");
      var badge;
      if (k === "op" && x.required_cm_pct != null) { badge = "필요 " + x.required_cm_pct + "% · 실측 전"; cls = "info"; }
      else badge = pct == null ? (k === "recurring" ? "기준선 확정 후" : (x.weekly_count ? "과제 " + x.weekly_count + "건" : "과제 없음")) : (x.assumption_based ? "가정 " + pct + "%" : (pct >= 100 ? "충족 " + pct + "%" : "부족 " + pct + "%"));
      if (x.assumption_based && k !== "op") cls = "info";
      h += '<div class="cov-row"><div class="cov-h"><span class="cov-k">' + esc(coverageLabel(k)) + '</span><span class="cov-b ' + cls + '">' + esc(badge) + '</span></div>' +
        '<p class="cov-f">' + esc(x.formula || "") + '</p></div>';
    });
    h += '<p class="ann-note">전환율·평균 견적·고정비는 승인 전 가정입니다. 임원이 ‘수정 후 컨펌’에서 바꾸면 계산이 자동으로 다시 맞춰집니다.</p></section>';
    return h;
  }
  function annualHTML(av, opts) {
    opts = opts || {};
    if (!av || !av.plan) return loadingHTML();
    var P = av.plan, q = av.quarter || (av.coverage && av.coverage.quarter) || "Q1";
    var items = av.items || av.recs || [];
    var canEdit = !!(S.exec && ui.scope === "all");
    var confirmed = P.status === "confirmed";
    var h = [];
    h.push('<section class="ann-status ' + (confirmed ? 'ok' : 'draft') + '">');
    h.push('<p class="ann-st-t">' + (confirmed ? '임원 컨펌 완료' : '초안 추천 · 임원 승인 전') + '</p>');
    h.push('<p class="ann-st-s">' + esc(P.title || "2027 KPI") + (confirmed ? ' · ' + esc(String(P.confirmed_at || "").slice(0, 10)) + ' ' + esc(P.confirmed_by || "") : ' · ‘승인’을 누르면 KPI 역산 주간 업무가 자동 생성돼요') + '</p>');
    if (canEdit) {
      h.push('<div class="ann-acts">');
      if (!confirmed) h.push('<button class="btn primary" type="button" data-act="annual-review">승인</button>');
      h.push('<button class="btn' + (confirmed ? '' : '') + '" type="button" data-act="annual-edit">' + (confirmed ? '목표 수정' : '수정 후 컨펌') + '</button>');
      h.push('</div>');
    }
    h.push('</section>');
    // 연간 목표 4개
    h.push('<section class="ann-sec"><div class="sec-h"><h2 class="t1">2027 연간 목표</h2><span class="sh-n">4개</span></div>');
    (P.annual || []).forEach(function (x) {
      h.push('<div class="ann-goal"><div class="ag-top"><span class="ag-l">' + esc(x.label) + '</span><b class="ag-v num">' + esc(x.display || fmtKpiValue(x.id, x.target)) + '</b></div>' +
        '<p class="ag-b">' + (x.baseline_label ? '기준 ' + esc(x.baseline_label) + ' · ' : '') + esc(x.why || "") + '</p>' +
        (x.formula ? '<p class="ag-f">' + esc(x.formula) + '</p>' : '') + '</div>');
    });
    h.push('</section>');
    // 분기표
    var qs = P.quarters || {};
    h.push('<section class="ann-sec"><div class="sec-h"><h2 class="t1">분기별 KPI</h2><span class="sh-n">Q1~Q4</span></div>');
    h.push('<div class="qtable-wrap"><table class="qtable"><thead><tr><th>KPI</th><th>Q1</th><th>Q2</th><th>Q3</th><th>Q4</th></tr></thead><tbody>');
    ["rev", "op", "recurring", "as_zero"].forEach(function (k) {
      var label = (P.annual || []).filter(function (x) { return x.id === k; })[0];
      h.push('<tr><th>' + esc(label ? label.label : coverageLabel(k)) + '</th>');
      ["Q1", "Q2", "Q3", "Q4"].forEach(function (qq) {
        var v = (qs[qq] || {})[k];
        h.push('<td class="num">' + (v == null ? '—' : esc(fmtKpiValue(k, v))) + '</td>');
      });
      h.push('</tr>');
    });
    h.push('</tbody></table></div>');
    if ((P.leading || []).length) {
      h.push('<div class="ann-lead">' + (P.leading || []).map(function (x) { return '<span class="al-chip">' + esc(x.label) + ' <b>' + esc(x.display || fmtKpiValue(x.id, x.target)) + '</b></span>'; }).join("") + '</div>');
    }
    h.push('</section>');
    // 역산 검증
    h.push(coverageHTML(av.coverage));
    // 주간 추천 업무
    var doneN = items.filter(function (r) { return r.status === "done"; }).length;
    h.push('<section class="ann-sec ann-recs"><div class="sec-h"><h2 class="t1">이번 주 KPI 추천 업무</h2><span class="sh-n">' + items.length + '건' + (doneN ? ' · 완료 ' + doneN : '') + '</span></div>');
    if (!confirmed) h.push('<p class="ann-note">컨펌 전 초안입니다. 승인하면 모든 임원·팀장·팀원에게 이번 주 추천 업무가 자동 생성돼요.</p>');
    else if (!items.length) h.push('<p class="ann-note">이번 주 추천 업무가 없어요.</p>');
    else {
      items.slice(0, opts.limit || 6).forEach(function (r) { h.push(recRowHTML(r)); });
      if (items.length > (opts.limit || 6)) h.push('<button class="more" type="button" data-act="open-rec-list">' + (items.length - (opts.limit || 6)) + '건 더 보기' + icon("i-chev") + '</button>');
    }
    h.push('</section>');
    // 가정·근거(접힘) — 화면은 극한 요약, 근거는 요청 시 펼침
    var asm = P.assumptions || {};
    h.push('<details class="ann-detail"><summary>계산 가정 · 공식 근거 보기</summary><dl class="kvs">');
    h.push('<div class="kv"><dt>평균 견적</dt><dd>' + esc(fmtEok(asm.avg_deal || 0)) + ' <span class="muted">주간업무 금액 ' + esc(asm.avg_deal_n || 0) + '건 평균</span></dd></div>');
    h.push('<div class="kv"><dt>전환 가정</dt><dd>접촉→미팅 ' + esc(asm.meeting_rate || 0) + '% · 미팅→견적 ' + esc(asm.quote_rate || 0) + '% · 견적→수주 ' + esc(asm.win_rate || 0) + '%</dd></div>');
    h.push('<div class="kv"><dt>고정비 가정</dt><dd>' + esc(fmtEok(asm.fixed_cost || 0)) + ' <span class="muted">임원 승인 전 예시</span></dd></div>');
    h.push('<div class="kv"><dt>분기 배분</dt><dd>' + esc((P.basis || {}).note || "") + '</dd></div>');
    (P.sources || []).forEach(function (s) { h.push('<div class="kv"><dt>' + esc(s.label) + '</dt><dd>' + esc(s.text) + '</dd></div>'); });
    h.push('</dl></details>');
    return h.join("");
  }
  function annualTeamHTML() {
    var av = curAnnual();
    if (!av || !av.plan || !av.plan.annual) return "";
    var items = av.items || [];
    var pending = items.filter(function (r) { return r.status === "recommended" || r.status === "accepted" || r.status === "adjust_requested"; });
    var approvedN = items.filter(function (r) { return r.status === "approved" || r.status === "done"; }).length;
    var h = '<section class="ann-sec team-ann"><div class="sec-h"><h2 class="t1">2027 팀 KPI · 주간 추천</h2><span class="sh-n">승인 대기 ' + pending.length + '건</span></div>';
    h += '<p class="ann-note">' + esc((av.plan.title || "2027 KPI")) + ' · ' + (av.plan.status === "confirmed" ? '임원 컨펌 완료' : '임원 승인 전 초안') + '</p>';
    h += '<div class="ann-lead">' + (av.plan.annual || []).map(function (x) { return '<span class="al-chip">' + esc(x.label) + ' <b>' + esc(x.display || fmtKpiValue(x.id, x.target)) + '</b></span>'; }).join("") + '</div>';
    if (!pending.length) h += '<p class="ann-note">' + (approvedN ? '승인·맡김한 추천 ' + approvedN + '건은 팀원의 이번 주 할 일에 들어갔어요.' : '이번 주 팀 추천 업무는 아직 없어요.') + '</p>';
    else {
      pending.slice(0, 3).forEach(function (r) { h += annualTaskCardHTML(r, { canManage: true, tight: true }); });
      if (pending.length > 3) h += '<button class="more" type="button" data-act="open-rec-list">팀 추천 ' + pending.length + '건 전체 보기' + icon("i-chev") + '</button>';
      if (approvedN) h += '<p class="ann-note">승인·맡김 완료 ' + approvedN + '건</p>';
    }
    h += '<p class="ann-note">팀장이 승인하면 팀원의 이번 주 할 일에 들어가요. 받는 사람은 수락하거나 조정을 요청할 수 있어요.</p></section>';
    return h;
  }
  function approvalAttrs(a) {
    var act = a.action || "";
    if (act === "open-task") return ' data-act="open-task" data-id="' + esc(a.task_id || a.id) + '"';
    if (act === "open-owner") return ' data-act="exec-owner" data-id="' + esc(a.task_id || a.id) + '"';
    if (act === "open-unassigned-mail") return ' data-act="open-unassigned-mail"';
    if (act === "open-annual") return ' data-act="exec-cat" data-v="annual"';
    if (act === "annual-review") return ' data-act="annual-review"';
    return ' data-act="exec-alert-go" data-v="' + esc(act) + '"';
  }
  function approvalKindLabel(k) {
    if (k === "kpi_plan") return "승인";
    if (k === "unassigned") return "담당 지정";
    if (k === "mail_unassigned") return "메일 배정";
    if (k === "payment") return "결제 확인";
    return "처리";
  }
  function approvalKindClass(k) {
    if (k === "kpi_plan") return " k-approve";
    if (k === "unassigned") return " k-assign";
    if (k === "mail_unassigned") return " k-mail";
    if (k === "payment") return " k-pay";
    return "";
  }
  function approvalDueHTML(a, cls) {
    if (!a.due) return "";
    var dd = dday(a.due);
    if (dd === null) return "";
    if (dd === 0) return '<span class="' + cls + ' today">오늘 마감</span>';
    if (dd < 0) return '<span class="' + cls + ' over">' + (-dd) + '일 지남</span>';
    return '<span class="' + cls + '">' + esc(fmtShortDate(a.due)) + ' 마감</span>';
  }
  /* v2027.7 정보 위계 — 1층: 핵심 요약 블록(숫자 3개, 리드 숫자 하나만 크게) + 경고 1줄 */
  function execSummaryHTML(e, s) {
    var ap = (s.approvals != null) ? s.approvals : (e.approvals || []).filter(function (a) { return a.kind !== "info"; }).length;
    var mailA = s.mail_awaiting || 0;
    var ws = weeklyPaceStats(weeklySets());
    var over = ws.odN;   /* 홈 칩 '지남'과 같은 수(이번 주 창 기준) */
    var h = '<div class="sumrow" role="group" aria-label="한눈 지표">';
    var ak = (e && e.approval_kinds) || {};
    var akParts = [];
    if (ak.unassigned) akParts.push('담당 지정 ' + ak.unassigned);
    if (ak.payment) akParts.push('입금 확인 ' + ak.payment);
    if (ak.mail_unassigned) akParts.push('메일 ' + ak.mail_unassigned);
    if (ak.kpi_plan) akParts.push('KPI ' + ak.kpi_plan);
    h += '<button class="blk sumcard" type="button" data-act="exec-cat" data-v="approvals"><span class="sc-k2">처리할 것</span><span class="sum-v"><b class="num">' + ap + '</b><small>건</small></span><span class="sum-sub">' + (akParts.length ? akParts.join(' · ') : ' ') + '</span></button>';
    h += '<button class="blk sumcard" type="button" data-act="tab" data-v="today"><span class="sc-k2">주간 완료율</span><span class="sum-v"><b class="num">' + ws.donePct + '</b><small>%</small></span><span class="sum-sub">완료 ' + ws.fixedDone + '/' + weeklySets().fixed.length + ' · 진행률 ' + ws.pct + '% · <span class="nw">기한 지남 <b class="num">' + over + '</b></span></span><span class="sum-bar" aria-hidden="true"><i style="width:' + ws.donePct + '%"></i></span></button>';
    h += '<button class="blk sumcard" type="button" data-act="open-mail-reply"><span class="sc-k2">미회신 메일</span><span class="sum-v"><b class="num">' + mailA + '</b><small>통</small></span><span class="sum-sub"> </span></button>';
    h += '</div>';
    return h;
  }
  /* 1층 — 오늘 처리할 일: 상위 3건만, 제목 + 배지 1줄 */
  function execPriorityHTML(items) {
    var h = '<section class="blk pri-blk" aria-labelledby="priTitle">';
    h += '<div class="blk-h"><h2 class="blk-t" id="priTitle">먼저 처리할 것</h2><span class="blk-n">' + items.length + '건</span></div>';
    h += '<div class="pri-list">';
    items.forEach(function (a, i) {
      var tt = a.title || "", kl = approvalKindLabel(a.kind);
      if (tt.indexOf(kl + " · ") === 0) tt = tt.slice(kl.length + 3);   /* 태그와 같은 말이 제목에 반복되지 않게 */
      h += '<button class="pricard' + (i === 0 ? " lead" : "") + '" type="button"' + approvalAttrs(a) + '>' +
        '<span class="pri-t">' + esc(tt) + updDotHTML(!!ui.upd && ui.upd["a:" + a.id]) + '</span>' +
        '<span class="pri-m2"><span class="pri-tag' + approvalKindClass(a.kind) + '">' + esc(kl) + '</span>' +
        (i === 0 ? '<span class="pri-first">먼저 확인</span>' : '') +
        (a.meta ? '<span class="pri-meta">' + esc(a.due ? a.meta.replace(/ · \d{4}-\d{2}-\d{2}$/, "") : a.meta) + '</span>' : '<span class="pri-meta"></span>') +
        approvalDueHTML(a, "pri-due") + '</span>' +
        '</button>';
    });
    h += '</div></section>';
    return h;
  }
  /* 2층 — 나머지 처리할 것: 기본 접힘, 1줄 요약 행 + 누르면 상세 시트 */
  function execRestHTML(rest, infos) {
    var all = rest.concat(infos || []);
    if (!all.length) return "";
    var h = '<details class="blk rest-blk">';
    h += '<summary class="rest-sum"><span class="rest-t">처리할 것 전체</span><span class="rest-n">' + all.length + '건</span><span class="rest-chev" aria-hidden="true">' + icon("i-down", "chev") + '</span></summary>';
    h += '<div class="rest-list">';
    all.forEach(function (a) {
      var rt = a.title || "", rl = approvalKindLabel(a.kind);
      if (a.kind !== "info" && rt.indexOf(rl + " · ") === 0) rt = rt.slice(rl.length + 3);
      h += '<button class="restrow' + (a.kind === "info" ? " info" : "") + '" type="button"' + approvalAttrs(a) + '>' +
        '<span class="restrow-t">' + esc(rt) + '</span>' +
        approvalDueHTML(a, "restrow-d") + icon("i-chev", "chev") + '</button>';
    });
    h += '</div></details>';
    return h;
  }
  /* v2027.19 (4회전 P0): 진행률 탭 주석 — 결제 대기 5건을 이번 주 할 일(분모)에서 빼고,
     마감 5 · 예정 11 · 날짜 없음 20 · 완료 8 = 44 로 구성을 나눠 적는다. */
  function progressDenomHTML(p) {
    var dn = (p && p.denom) || null;
    if (!dn) return '<p class="t2 head-sub">전체 업무 ' + ((p && (p.all_total || p.total)) || 0) + '건 중 이번 주 할 일 ' + ((p && p.total) || 0) + '건 기준 · 지남은 엑셀에 날짜가 적힌 일만 셉니다</p>';
    var h = '<div class="denom-note p18-denom">';
    h += '<p class="t2 head-sub p19-line1">완료율 <b class="num">' + (p.done_pct || 0) + '</b>% = 완료 <b class="num">' + (p.done || 0) + '</b> ÷ 이번 주 할 일 <b class="num">' + (p.total || 0) + '</b>건 — 마감 <b class="num">' + dn.due + '</b> · 예정 <b class="num">' + dn.plan + '</b> · 날짜 없음 <b class="num">' + (dn.nodate - dn.done_nodate) + '</b> · 완료 <b class="num">' + dn.done_nodate + '</b></p>';
    h += '<p class="t2 head-sub p19-line2">전체 <b class="num">' + dn.all_total + '</b>건 기준 완료율 <b class="num">' + dn.all_done_pct + '</b>%(' + dn.all_done + '/' + dn.all_total + ') · 날짜 적힌 ' + dn.dated + '건 중 완료 ' + dn.done_dated + '건</p>';
    h += '<p class="ann-note p19-line3">이번 주 할 일 밖: 결제 대기 ' + dn.pay + '건(입금 대기 — 분모에서 제외) · 이번 주 밖 날짜 ' + dn.out_week_dated + '건 · 원본 엑셀 75건 → 옛 업무 8건 제외(67) → 같은 일 중복 2건 합침(65) · 원본 유지</p>';
    h += '<p class="ann-note p18-formula">' + esc(p.formula || "") + '</p>';
    h += '</div>';
    return h;
  }
  function execHTML() {
    var e = curExec();
    if (!e) return loadingHTML();
    var s = e.summary || {}, cat = ui.execCat || "approvals";
    var h = [];
    h.push(execCatsHTML());
    if (cat === "approvals") {
      var acts = (e.approvals || []).filter(function (a) { return a.kind !== "info"; });
      var infos = (e.approvals || []).filter(function (a) { return a.kind === "info"; });
      /* 우선순위: 기한 지난 것 → 오늘 → 이후 → 기한 없음 (교차검증 P1: 상위 3건을 자르기 전에 정렬) */
      acts.sort(function (a, b) { var da = a.due || "9999-99-99", db = b.due || "9999-99-99"; return da < db ? -1 : da > db ? 1 : 0; });
      h.push(execSummaryHTML(e, s));
      if (!acts.length) {
        h.push('<section class="blk empty-blk"><p class="b2">지금 처리할 것이 없어요.</p><p class="m">새 승인 요청이 생기면 여기에 올라와요.</p></section>');
      } else {
        var topActs = acts.slice(0, 3);
        h.push('<div class="duo">');
        h.push(execPriorityHTML(topActs));
        h.push(weeklyCompactHTML(3));
        h.push('</div>');
        h.push(execRestHTML(acts, infos));
      }
    } else if (cat === "progress") {
      var p = e.progress || {};
      var dp = p.done_pct || 0;
      h.push('<section class="exec-sec"><p class="t2">이번 주 마무리 · 이번 주 할 일 ' + (p.total || 0) + '건</p><div class="head-row"><h1 class="h1">주간 완료율</h1><p class="d-wrap"><span class="d num">' + dp + '</span><span class="d-unit">%</span></p></div>');
      h.push(kpiBar(dp, 100));
      h.push('<p class="t2 head-sub">완료 ' + (p.done || 0) + ' / ' + (p.total || 0) + ' · 진행률 ' + (p.pct || 0) + '% · 진행 ' + (p.doing || 0) + ' · 확인 ' + (p.check || 0) + ' · 할 일 ' + (p.todo || 0) + ' · 지남 ' + (p.overdue || 0) + (p.overdue_due != null ? '(마감 ' + p.overdue_due + ' · 예정 ' + p.overdue_plan + ')' : '') + (p.overdue_all > p.overdue ? ' (+지난주 ' + (p.overdue_all - p.overdue) + ')' : '') + '</p>');
      /* v2027.18 (3회전 P0-2): 완료율 분모 주석을 진행률 화면에 직접 표시 */
      h.push(progressDenomHTML(p));
      h.push('</section>');
      h.push('<section class="exec-sec"><div class="sec-h"><h2 class="t1">팀별 완료율</h2><span class="sh-n">5팀 · 이번 주 할 일 ' + (p.total || 0) + '건 기준</span></div>');
      (p.by_team || []).forEach(function (t) {
        h.push('<button class="teamprog" type="button" data-act="open-team-page" data-d="' + esc(t.d) + '"><span class="tp-main"><span class="tp-name">' + esc(t.d) + '</span><span class="tp-sub">이번 주 ' + t.n + '건 · 완료 ' + t.done + ' · 진행 ' + t.doing + ' · 확인 ' + (t.check || 0) + ' · 할 일 ' + (t.todo || 0) + ' · 지남 ' + t.overdue + '</span></span><span class="tp-pct num">' + (t.n < 3 ? t.done + '/' + t.n + '<small>건</small>' : (t.done_pct != null ? t.done_pct : t.pct) + '<small>%</small>') + '</span>' + icon("i-chev", "chev") + '</button>');
      });
      h.push('</section>');
    } else if (cat === "assignees") {
      h.push('<section class="exec-sec"><div class="sec-h"><h2 class="t1">담당자별 업무</h2><span class="sh-n">' + (e.assignees || []).length + '명</span></div>');
      var sortedAssignees = (e.assignees || []).slice().sort(function (x, y) {
        if ((x.d === "임원") !== (y.d === "임원")) return x.d === "임원" ? 1 : -1;
        return (y.overdue || 0) - (x.overdue || 0) || (x.d || "").localeCompare(y.d || "", "ko");
      });
      sortedAssignees.forEach(function (a) {
        var _dp = (a.done_pct != null) ? a.done_pct : null;
        var right = a.n_tasks ? (a.n_pace ? (a.n_pace < 3 ? '<span class="pr-right"><b class="num">' + a.done + '/' + a.n_pace + '<small>건</small></b><span>완료 · 이번 주 3건 미만은 진행률을 내지 않아요</span></span>' : '<span class="pr-right"><b class="num">' + _dp + '<small>%</small></b><span>완료 ' + a.done + '/' + a.n_pace + ' · 진행률 ' + a.pct + '%</span></span>') : '<span class="pr-right"><b class="num">—</b><span>이번 주 0건</span></span>') : '<span class="pr-right"><b class="num">—</b><span>주간업무 0</span></span>';
        h.push('<button class="personrow" type="button" data-act="open-assignee" data-v="' + esc(a.n) + '"><span class="pr-main"><span class="pr-name">' + esc(a.l || a.n) + (a.overdue ? ' <span class="pr-over">지남 ' + (a.overdue - (a.overdue_prev || 0)) + (a.overdue_prev ? ' · 이월 ' + a.overdue_prev : '') + '</span>' : '') + '</span><span class="pr-sub">' + esc(a.d) + (a.t ? ' · ' + esc(a.t) : '') + ' · 업무 ' + a.n_tasks + (a.n_pace != null && a.n_pace !== a.n_tasks ? ' (이번 주 ' + a.n_pace + ')' : '') + (a.n_pace ? ' · 완료 ' + a.done : '') + '</span></span>' +
          right + icon("i-chev", "chev") + '</button>');
      });
      var _asum = (e.assignees || []).reduce(function (x, a) { return x + (a.n_tasks || 0); }, 0);
      var _atot = (e.summary && e.summary.all_total) || (e.progress && e.progress.all_total) || 0;
      var _ut = 0, _ub = 0;
      (curTasks() || []).forEach(function (t) { var ow = t.ow || []; if (!ow.length) _ub += 1; else if (ow.every(isDeptName)) _ut += 1; });
      h.push('<p class="ann-note">담당자별 합 ' + _asum + '건 + 팀 담당 ' + _ut + '건 · 빈칸 ' + _ub + '건 = ' + _atot + '건 (그중 미완료 ' + (e.unassigned || []).length + '건은 처리할 것에서 지정할 수 있어요)</p>');
      h.push('</section>');
    } else if (cat === "recs") {
      var ccE = curCoach();
      h.push(ccE ? teamsCoachHTML(ccE) : loadingHTML());
    } else {
      h.push('<div class="exec-annual">' + annualHTML({ role: "exec", plan: e.plan, items: e.recs || [], coverage: e.coverage, quarter: e.plan && e.quarter }, { limit: 5 }) + '</div>');
    }
    return h.join("");
  }
  function alertsSheetHTML() {
    var h = sheetHead("실시간 알림", "새 메일 · 새 결재");
    h += '<div class="sh-body">';
    if (!ALERT.known) h += '<p class="note">아직 첫 확인 전이에요. 잠시 뒤 다시 열어 주세요.</p>';
    var m = ALERT.items.mail || [], a = ALERT.items.approvals || [], o = ALERT.items.overdue || [];
    if (!m.length && !a.length && !o.length) h += '<p class="b2">지금 새로 뜬 알림이 없어요.</p>';
    if (m.length) {
      h += '<h3 class="cpanel-h">확인할 메일 ' + m.length + '통</h3>';
      m.slice(0, 8).forEach(function (x) { h += '<button class="prow" type="button" data-act="open-mail" data-id="' + esc(x.id) + '"><span class="pr-main"><span class="pr-t">' + esc(x.subject || "(제목 없음)") + '</span><span class="pr-m">' + esc((x.sender || "") + (x.owner ? ' · ' + x.owner : '')) + '</span></span>' + icon("i-chev", "chev") + '</button>'; });
    }
    if (a.length) {
      h += '<h3 class="cpanel-h">결재·승인 ' + a.length + '건</h3>';
      a.slice(0, 8).forEach(function (x) { h += '<button class="prow" type="button" data-act="alert-approval" data-id="' + esc(x.id) + '" data-k="' + esc(x.kind || "") + '"><span class="pr-main"><span class="pr-t">' + esc(x.title || "") + '</span></span>' + icon("i-chev", "chev") + '</button>'; });
    }
    if (o.length) {
      h += '<h3 class="cpanel-h">기한 지난 업무 ' + o.length + '건</h3>';
      o.slice(0, 8).forEach(function (x) { h += '<button class="prow" type="button" data-act="open-task" data-id="' + esc(x.id) + '"><span class="pr-main"><span class="pr-t">' + esc(x.t || "") + '</span><span class="pr-m">' + esc(fmtShortDate(x.due)) + ' 마감</span></span>' + icon("i-chev", "chev") + '</button>'; });
    }
    h += '<p class="note">앱이 열려 있는 동안 45초마다, 그리고 화면으로 돌아올 때 새 메일·결재를 확인해요. 앱이 닫혀 있으면 다음에 열 때 놓친 알림을 모아 보여 드려요.</p>';
    h += '</div>';
    return h;
  }
  function findAnnualRec(id) {
    var av = annualView(); if (!av) return null;
    var items = av.items || [];
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }
  function recSheetHTML(id) {
    var r = findAnnualRec(id);
    if (!r) return sheetHead("KPI 주간 추천", "찾을 수 없어요") + '<div class="sh-body"><p class="b2">이미 바뀐 추천이에요.</p></div>';
    var c = r.contrib || {};
    var h = sheetHead("2027 KPI 역산 · " + (r.kpi_label || r.kpi_id), esc(r.title));
    h += '<div class="sh-body"><dl class="kvs">';
    h += '<div class="kv"><dt>담당</dt><dd class="strong">' + esc(r.owner) + ' <span class="muted">· ' + esc(r.dept) + '</span></dd></div>';
    h += '<div class="kv"><dt>기여</dt><dd class="strong">' + esc(recShortContribution(r)) + '</dd></div>';
    if (c.formula) h += '<div class="kv"><dt>계산</dt><dd>' + esc(c.formula) + '</dd></div>';
    h += '<div class="kv"><dt>마감</dt><dd>' + esc(fmtDateWD(r.due)) + '</dd></div>';
    h += '<div class="kv"><dt>상태</dt><dd class="strong">' + esc(recStatusLabel(r)) + '</dd></div>';
    if (r.why) h += '<div class="kv"><dt>왜 이 일</dt><dd>' + esc(r.why) + '</dd></div>';
    if (r.action) h += '<div class="kv"><dt>하는 방법</dt><dd>' + esc(r.action) + '</dd></div>';
    if (r.note) h += '<div class="kv"><dt>조정 메모</dt><dd>' + esc(r.note) + '</dd></div>';
    if ((r.evidence || []).length) h += '<div class="kv"><dt>근거</dt><dd>' + r.evidence.map(function (x) { return esc(x); }).join('<br>') + '</dd></div>';
    h += '</dl>';
    var canMgr = (ui.scope === "team" && recCanManage()) || (S.exec && ui.scope === "all");
    h += '<div class="sheet-actions">' + recActionButtonsHTML(r, { canManage: canMgr }) + '</div>';
    h += '<button class="btn full" type="button" data-act="sheet-close">닫기</button></div>';
    return h;
  }
  function recListSheetHTML() {
    var av = annualView(); var items = (av && av.items) || [];
    var canMgr = (ui.scope === "team" && recCanManage());
    var h = sheetHead("2027 KPI 역산", "주간 추천 업무 " + items.length + "건");
    h += '<div class="sh-body">';
    items.forEach(function (r) { h += annualTaskCardHTML(r, { tight: true, noActions: !canMgr, canManage: canMgr }); });
    h += '</div>';
    return h;
  }
  function assigneeSheetHTML(name) {
    var e = curExec(); if (!e) return "";
    var a = null; (e.assignees || []).forEach(function (x) { if (x.n === name) a = x; });
    if (!a) return sheetHead("담당자", esc(name)) + '<div class="sh-body"><p class="b2">담당자 정보를 찾을 수 없어요.</p></div>';
    var recs = (e.recs || []).filter(function (r) { return r.owner === name; });
    var h = sheetHead(esc(a.d + (a.t ? ' · ' + a.t : '')), esc(a.l || a.n));
    h += '<div class="sh-body"><p class="b2">이번 주 업무 <b>' + a.n_tasks + '건</b> · 완료 ' + a.done + ' · 진행 ' + a.doing + ' · 지남 ' + a.overdue + ' · 진행률 <b>' + a.pct + '%</b></p>';
    h += kpiBar(a.pct, 100);
    if ((a.tasks || []).length) {
      h += '<h3 class="cpanel-h">주간업무</h3>';
      a.tasks.forEach(function (t) { h += '<button class="prow" type="button" data-act="open-task" data-id="' + esc(t.id) + '"><span class="pr-main"><span class="pr-t">' + esc(t.t) + '</span><span class="pr-m">' + esc(t.sl || "") + (t.due ? ' · ' + esc(fmtShortDate(t.due)) : '') + '</span></span>' + icon("i-chev", "chev") + '</button>'; });
    }
    if (recs.length) {
      h += '<h3 class="cpanel-h">KPI 주간 추천 ' + recs.length + '건</h3>';
      recs.forEach(function (r) { h += annualTaskCardHTML(r, { tight: true, noActions: true }); });
    }
    h += '</div>';
    return h;
  }
  function annualReviewSheetHTML() {
    var av = annualView(); if (!av || !av.plan) return "";
    var P = av.plan;
    var h = sheetHead("2027 KPI 추천안", "이 목표로 컨펌할까요?");
    h += '<div class="sh-body"><dl class="kvs">';
    (P.annual || []).forEach(function (x) { h += '<div class="kv"><dt>' + esc(x.label) + '</dt><dd class="strong">' + esc(x.display || fmtKpiValue(x.id, x.target)) + '</dd></div>'; });
    h += '<div class="kv"><dt>분기 매출</dt><dd>' + ["Q1", "Q2", "Q3", "Q4"].map(function (q) { return q + ' ' + fmtEok((P.quarters[q] || {}).rev || 0); }).join(' · ') + '</dd></div>';
    h += '<div class="kv"><dt>컨펌 후</dt><dd>모든 임원·팀장·팀원에게 이번 주 KPI 역산 추천 업무가 자동 생성돼요. 팀원 추천은 팀장이 승인해요.</dd></div>';
    h += '</dl><div class="sheet-actions"><button class="btn primary full" type="button" data-act="annual-confirm-yes">이대로 승인 · 컨펌</button>';
    h += '<button class="btn full" type="button" data-act="annual-edit">수정 후 컨펌</button><button class="btn full" type="button" data-act="sheet-close">취소</button></div>';
    h += '<p class="note">승인 전에는 아무 업무도 생성되지 않아요. 수정에서 숫자를 바꾸면 분기 합계와 역산이 자동으로 다시 계산됩니다.</p></div>';
    return h;
  }
  function recAdjustSheetHTML(id) {
    var r = findAnnualRec(id);
    if (!r) return sheetHead("KPI 주간 추천", "찾을 수 없어요");
    var h = sheetHead("KPI 주간 추천 · 조정 요청", esc(r.title));
    h += '<div class="sh-body"><p class="b2">기한·부하가 맞지 않으면 이유를 한 줄 적어 팀장에게 보내세요. 팀장이 승인하면 새 일정으로 정리해요.</p>';
    h += '<textarea class="cnote-in" id="recAdjMemo" rows="2" placeholder="예: 이번 주 납품 2건과 겹쳐 다음 주 수요일로 부탁드려요" aria-label="조정 사유"></textarea>';
    h += '<div class="sheet-actions"><button class="btn primary full" type="button" data-act="rec-adjust-send" data-id="' + esc(id) + '">조정 요청 보내기</button><button class="btn full" type="button" data-act="sheet-close">취소</button></div></div>';
    return h;
  }
  function annualEditSheetHTML() {
    var av = annualView(); if (!av || !av.plan) return "";
    var P = av.plan, qs = P.quarters || {}, asm = P.assumptions || {};
    function annVal(id) { var x = (P.annual || []).filter(function (y) { return y.id === id; })[0]; return x ? x.target : 0; }
    function leadVal(id) { var x = (P.leading || []).filter(function (y) { return y.id === id; })[0]; return x ? x.target : 0; }
    var h = '<div class="sh-head"><span class="t2">2027 KPI</span><button class="sh-close" type="button" data-act="sheet-close" aria-label="닫기">' + icon("i-x") + '</button></div><h2 class="sh-title" id="sheetTitle">수정 후 컨펌</h2>';
    h += '<div class="sh-body"><p class="note">분기 매출·영업이익 합계가 연간 목표와 같아야 저장됩니다.</p>';
    h += '<div class="aform-grid">';
    h += '<label class="afield"><span>연간 매출(억원)</span><input id="ae_rev" inputmode="decimal" value="' + esc(eokInput(annVal("rev"))) + '"></label>';
    h += '<label class="afield"><span>연간 영업이익(억원)</span><input id="ae_op" inputmode="decimal" value="' + esc(eokInput(annVal("op"))) + '"></label>';
    h += '<label class="afield"><span>반복매출 비중(%)</span><input id="ae_recurring" inputmode="numeric" value="' + esc(annVal("recurring")) + '"></label>';
    h += '<label class="afield"><span>A/S 기한 초과(건)</span><input id="ae_as_zero" inputmode="numeric" value="' + esc(annVal("as_zero")) + '"></label>';
    h += '<label class="afield"><span>TM 접촉(개소/년)</span><input id="ae_tm" inputmode="numeric" value="' + esc(leadVal("tm")) + '"></label>';
    h += '<label class="afield"><span>메일 처리율(%)</span><input id="ae_mail" inputmode="numeric" value="' + esc(leadVal("mail")) + '"></label>';
    h += '<label class="afield"><span>지연 당일 보고(%)</span><input id="ae_ontime" inputmode="numeric" value="' + esc(leadVal("ontime")) + '"></label>';
    h += '</div><h3 class="cpanel-h">분기 목표 (억원)</h3><div class="aform-q">';
    ["Q1", "Q2", "Q3", "Q4"].forEach(function (q) {
      var z = qs[q] || {};
      h += '<div class="af-qrow"><b>' + q + '</b><label class="afield"><span>매출</span><input id="ae_' + q + '_rev" inputmode="decimal" value="' + esc(eokInput(z.rev || 0)) + '"></label><label class="afield"><span>영업이익</span><input id="ae_' + q + '_op" inputmode="decimal" value="' + esc(eokInput(z.op || 0)) + '"></label><label class="afield"><span>반복매출 누적 %</span><input id="ae_' + q + '_rec" inputmode="numeric" value="' + esc(z.recurring || 0) + '"></label></div>';
    });
    h += '</div><details class="ann-detail"><summary>전환 가정 수정 (고급)</summary><div class="aform-grid">';
    h += '<label class="afield"><span>평균 견적(만원)</span><input id="ae_avg" inputmode="numeric" value="' + esc(Math.round((asm.avg_deal || 0) / 10000)) + '"></label>';
    h += '<label class="afield"><span>수주율(%)</span><input id="ae_win" inputmode="numeric" value="' + esc(asm.win_rate || 30) + '"></label>';
    h += '<label class="afield"><span>미팅→견적(%)</span><input id="ae_quote" inputmode="numeric" value="' + esc(asm.quote_rate || 60) + '"></label>';
    h += '<label class="afield"><span>접촉→미팅(%)</span><input id="ae_meet" inputmode="numeric" value="' + esc(asm.meeting_rate || 40) + '"></label>';
    h += '<label class="afield"><span>고정비(억원)</span><input id="ae_fixed" inputmode="decimal" value="' + esc(eokInput(asm.fixed_cost || 0)) + '"></label>';
    h += '</div></details>';
    if (ui.annualErr) h += '<p class="code-err" role="alert">' + esc(ui.annualErr) + '</p>';
    h += '<div class="sheet-actions"><button class="btn primary full" type="button" data-act="annual-save-confirm">이 수정으로 컨펌 완료</button>';
    h += '<button class="btn full" type="button" data-act="annual-save">수정 저장 (초안 유지)</button><button class="btn full" type="button" data-act="sheet-close">취소</button></div></div>';
    return h;
  }

  /* ── 전체 업무 목록 ────────────────────────────────────────── */
  function isOwnedTask(t) {
    if (t.st === "done") return true;
    var ow = t.ow || [];
    if (!ow.length) return false;
    for (var i = 0; i < ow.length; i++) if (!isDeptName(ow[i])) return true;
    return false;
  }
  function listBase() {
    var T = curTasks();
    if (ui.list.d) T = T.filter(function (t) { return t.d === ui.list.d; });
    if (ui.list.who) T = T.filter(function (t) { return (t.ow || []).indexOf(ui.list.who) >= 0; });
    return T;
  }
  function listCounts(T) {
    var c = { all: T.length, urgent: 0, over: 0, today: 0, week: 0, later: 0, olddue: 0, nodue: 0, done: 0, pay: 0, sales: 0, unassigned: 0 };
    T.forEach(function (t) {
      c[bucket(t)]++;   /* v2027.18: 결제 대기(pay)도 bucket이 세므로 여기서 한 번만 센다 */
      if (bucket(t) === "over" || bucket(t) === "today") c.urgent++;
      if (t.st === "check" && t.sr === "영업") c.sales++;
      if (!isOwnedTask(t)) c.unassigned++;   /* 담당이 비었거나 팀 이름만 적힌 일 — 경영 화면 '담당 미정'과 같은 기준 */
    });
    return c;
  }
  var LIST_FILTERS = [
    ["all", "전체"], ["urgent", "오늘 챙길"], ["week", "향후 7일"], ["later", "그 뒤"], ["pay", "결제 대기"],
    ["nodue", "날짜 없음"], ["done", "완료"], ["unassigned", "팀 담당·미정"]
  ];
  // 필터 8개: 한 줄에 고정 3개(전체·오늘 챙길·팀 담당·미정)만 두고, 나머지는 '필터' 시트에서 한눈에 본다(가로 스크롤로 잘리지 않게).
  var LIST_MAIN_FILTERS = ["all", "urgent", "unassigned"];
  var LIST_FILTER_DESC = {
    all: "모든 업무", urgent: "엑셀 날짜가 오늘 전(지남) 또는 오늘", week: "오늘 이후 7일 안 마감·예정(다음 주 포함)", later: "그 뒤 예정",
    pay: "결제 대기 — 세금계산서 발행·대금청구 완료, 입금을 기다리는 일", nodue: "마감일 칸이 비어 있음 — 지남으로 세지 않음",
    unassigned: "담당이 비었거나 팀 이름만 적힌 일(미완료)", done: "완료로 표시한 일"
  };
  var LIST_FILTER_GROUPS = [
    ["언제", ["all", "urgent", "week", "later", "nodue"]],
    ["구분", ["pay", "unassigned", "done"]]
  ];
  function listFilterName(k) { for (var i = 0; i < LIST_FILTERS.length; i++) if (LIST_FILTERS[i][0] === k) return LIST_FILTERS[i][1]; return "필터"; }
  function matchLF(t, f) {
    if (f === "all") return true;
    if (f === "urgent") { var bk = bucket(t); return bk === "over" || bk === "today"; }
    if (f === "pay") return !!t.pay;
    if (f === "sales") return t.st === "check" && t.sr === "영업";
    if (f === "unassigned") return !isOwnedTask(t);
    return bucket(t) === f;
  }
  function listFiltered() {
    var q = (ui.list.q || "").trim().toLowerCase();
    var T = listBase().filter(function (t) {
      if (!matchLF(t, ui.list.f)) return false;
      if (!q) return true;
      return [t.t, t.c, t.ol, t.k, t.d, t.dt, t.ow.join(" ")].join(" ").toLowerCase().indexOf(q) >= 0;
    });
    T.sort(function (a, b) {
      var ba = B_ORDER[bucket(a)], bb = B_ORDER[bucket(b)];
      if (ba !== bb) return ba - bb;
      var da = sortDate(a) || "9999", db = sortDate(b) || "9999";
      if (da !== db) return da < db ? -1 : 1;
      return 0;
    });
    return T;
  }
  function listTitle() {
    if (ui.list.f === "urgent" && !ui.list.who && !ui.list.d) return (ui.scope === "mine" ? "오늘 내 업무" : (ui.scope === "team" ? "오늘 팀 업무" : "오늘 회사 업무"));
    if (ui.list.who) { var p = person(ui.list.who); return (p ? p.l : ui.list.who) + " 업무"; }
    if (ui.list.d) return (ui.list.d === ui.team ? "우리 팀" : ui.list.d) + " 업무";
    if (ui.scope === "mine") return (ui.me ? (person(ui.me) ? person(ui.me).l : ui.me) : "내 일") + " 업무";
    if (ui.scope === "team") return (ui.team || "우리 팀") + " 업무";
    return "회사 전체 업무";
  }
  function taskRowHTML(t, o) {
    o = o || {};
    var pill = duePill(t);
    var done = isDone(t);
    var meta = [];
    var isCarry = t.src === "old";
    if (isCarry) meta.push('<span class="tag old">후속 승격</span>');
    var _crt = carryRec(t.id); if (_crt && _crt.s === "next") meta.push('<span class="tag">다음 주로 넘김</span>');
    if (pullRec(t.id)) meta.push('<span class="tag">이번 주로 당김</span>');
    if (o.owner !== false) meta.push(esc(ownerLabel(t)));
    if (t.c) meta.push(esc(t.c));
    var vd = ui.scope === "mine" ? ((person(ui.me) || {}).d || "") : ui.scope === "team" ? (ui.team || "") : "";
    var tag = (vd && t.d && t.d !== vd) ? '<span class="tag team">전사</span>' : '';
    var check = o.check === false ? '' :
      '<button class="tcheck" type="button" data-act="task-toggle" data-id="' + esc(t.id) + '" aria-pressed="' + done + '" aria-label="' + esc(t.t.slice(0, 24)) + (done ? ' 완료 해제' : ' 완료 표시') + '">' + icon(done ? "i-check" : "i-circle") + '</button>';
    return '<div class="taskrow-wrap b-' + bucket(t) + (isCarry ? " carry" : "") + (done ? " done" : "") + '">' + check +
      '<button class="taskrow' + (done ? " done" : "") + '" type="button" data-act="open-task" data-id="' + esc(t.id) + '">' +
      '<span class="rt-main"><span class="rt-title">' + tag + esc(t.t) + '</span>' +
      (meta.length ? '<span class="rt-meta">' + meta.join(' · ') + '</span>' : '') + '</span>' +
      (pill ? pillHTML(pill) : '') + '</button></div>';
  }
  function listBodyHTML() {
    var T = listFiltered();
    var LIM = ui.list.limit;
    var h = [];
    if (!T.length) {
      h.push('<div class="empty"><p class="b2">' + (ui.list.q ? '검색 결과가 없어요.' : '해당하는 일이 없어요.') + '</p>' +
        (ui.list.q ? '<button class="btn" type="button" data-act="list-qclear">검색 지우기</button>' : '') + '</div>');
    } else {
      T.slice(0, LIM).forEach(function (t) { h.push(taskRowHTML(t, { owner: true })); });
      if (T.length > LIM) h.push('<button class="more" type="button" data-act="list-more">' + (T.length - LIM) + '건 더 보기' + icon("i-chev") + '</button>');
    }
    return h.join("");
  }
  function listHTML() {
    var base = listBase();
    var q0 = (ui.list.q || "").trim().toLowerCase();
    if (q0) base = base.filter(function (t) { return [t.t, t.c, t.ol, t.k, t.d, t.dt, t.ow.join(" ")].join(" ").toLowerCase().indexOf(q0) >= 0; });
    var c = listCounts(base);
    var h = [];
    h.push('<div class="search">' + icon("i-search") +
      '<input id="q" type="search" inputmode="search" autocomplete="off" placeholder="제목·고객·담당자 검색" value="' + esc(ui.list.q) + '" aria-label="업무 검색">' +
      '<button class="clr" id="qclr" type="button" data-act="list-qclear"' + (ui.list.q ? '' : ' hidden') + '>지우기</button></div>');
    var hidF = LIST_MAIN_FILTERS.indexOf(ui.list.f) < 0;
    h.push('<div class="filters" style="margin-top:4px">' + LIST_MAIN_FILTERS.map(function (k) {
      return '<button class="fchip" type="button" aria-pressed="' + (ui.list.f === k) + '" data-act="list-filter" data-v="' + k + '">' + listFilterName(k) + '<span class="fc-n">' + c[k] + '</span></button>';
    }).join("") +
      '<button class="fchip fmore' + (hidF ? ' on' : '') + '" type="button" data-act="list-filter-open" aria-haspopup="dialog">' + (hidF ? listFilterName(ui.list.f) + '<span class="fc-n">' + c[ui.list.f] + '</span>' : '필터') + icon("i-down", "chev") + '</button></div>');
    h.push('<div id="listBody" style="margin-top:8px">' + listBodyHTML() + '</div>');
    return h.join("");
  }
  function renderListBody() {
    var el = $("listBody");
    if (el) el.innerHTML = listBodyHTML();
    updateSubN(listFiltered().length);
  }
  // 검색어가 바뀌면 필터 칩 숫자도 검색 결과 기준으로 다시 센다.
  function updateListChips() {
    var q0 = (ui.list.q || "").trim().toLowerCase();
    var base = listBase();
    if (q0) base = base.filter(function (t) { return [t.t, t.c, t.ol, t.k, t.d, t.dt, t.ow.join(" ")].join(" ").toLowerCase().indexOf(q0) >= 0; });
    var c = listCounts(base);
    Array.prototype.forEach.call(document.querySelectorAll(".filters .fchip[data-v]"), function (b) {
      var k = b.getAttribute("data-v"), sp = b.querySelector(".fc-n");
      if (sp) sp.textContent = c[k];
    });
    var fm = document.querySelector(".filters .fmore");
    if (fm) {
      var hid = LIST_MAIN_FILTERS.indexOf(ui.list.f) < 0;
      fm.innerHTML = (hid ? listFilterName(ui.list.f) + '<span class="fc-n">' + c[ui.list.f] + '</span>' : "필터") + icon("i-down", "chev");
    }
  }
  function updateSubN(n) {
    var sn = $("subN");
    if (sn) sn.textContent = n + "건";
  }
  // 업무 필터 시트 — 9개 필터를 언제/구분으로 나눠 한눈에 (설명·건수·선택 표시)
  function filterSheetHTML() {
    var q0 = (ui.list.q || "").trim().toLowerCase();
    var base = listBase();
    if (q0) base = base.filter(function (t) { return [t.t, t.c, t.ol, t.k, t.d, t.dt, t.ow.join(" ")].join(" ").toLowerCase().indexOf(q0) >= 0; });
    var c = listCounts(base);
    var h = sheetHead("업무 목록", "필터");
    h += '<div class="sh-body">';
    LIST_FILTER_GROUPS.forEach(function (g) {
      h += '<h3 class="fopt-h">' + esc(g[0]) + '</h3><div class="fopts">';
      g[1].forEach(function (k) {
        var on = ui.list.f === k;
        h += '<button class="fopt" type="button" aria-pressed="' + on + '" data-act="list-filter-set" data-v="' + k + '">' +
          '<span class="fopt-main"><span class="fopt-l">' + esc(listFilterName(k)) + '</span><span class="fopt-d">' + esc(LIST_FILTER_DESC[k] || "") + '</span></span>' +
          '<span class="fopt-n num">' + c[k] + '</span>' + (on ? '<span class="fopt-on" aria-hidden="true">' + icon("i-check") + '</span>' : '') + '</button>';
      });
      h += '</div>';
    });
    if (q0) h += '<p class="note">검색어 ‘' + esc(ui.list.q) + '’에 맞는 업무만 세고 있어요.</p>';
    h += '<p class="note p19-origin">원본 엑셀 75건 중 2026년 1~11월 옛 업무 8건 제외(67건) → 같은 일 중복 2건 합침(65건, 원본 유지) · 결제 대기 5건은 이번 주 할 일(완료율 분모)에서 빼요</p>';
    h += '</div>';
    return h;
  }

  /* ── 정리한 옛 프로젝트(2026-12-22 전수 검증 아카이브) ───────── */
  function archiveRowHTML(it) {
    var carried = it.cat === "carried";
    return '<div class="taskrow-wrap"><button class="taskrow" type="button" data-act="open-archive-item" data-id="' + esc(it.id) + '">' +
      '<span class="rt-main"><span class="rt-title"><span class="tag old">' + (carried ? "후속 승격" : "종결") + '</span>' + esc(it.name) + '</span>' +
      '<span class="rt-meta">' + esc(it.sub) + (it.last ? ' · 마지막 기록 ' + esc(fmtShortDate(it.last)) : '') + '</span></span>' +
      '<span class="rt-side">' + icon("i-chev", "chev") + '</span></button></div>';
  }
  function archiveHTML() {
    var st = curArchive();
    var items = st.items || [];
    var h = [];
    h.push('<section class="page-head"><p class="t2">옛 프로젝트 · ' + esc(st.verified_at || "") + ' 검증</p>');
    h.push('<p class="t2 head-sub">종결 <b class="num">' + (st.closed || 0) + '</b><span class="dot">·</span>후속 승격 <b class="num">' + (st.carried || 0) + '</b></p></section>');
    h.push('<p class="note">옛 시트 40건을 대조해 종결은 보관, 후속은 전체 업무로 옮겼어요.</p>');
    if (items.length) {
      h.push('<div style="margin-top:12px">');
      items.forEach(function (it) { h.push(archiveRowHTML(it)); });
      h.push('</div>');
    } else {
      h.push('<div class="empty"><p class="b2">표시할 항목이 없어요.</p></div>');
    }
    return h.join("");
  }
  function archiveSheetHTML(id) {
    var it = archiveItem(id);
    if (!it) return "";
    var carried = it.cat === "carried";
    var h = sheetHead("옛 프로젝트 · " + (carried ? "후속 승격" : "종결"), esc(it.name));
    h += '<div class="sh-body"><dl class="kvs">';
    h += '<div class="kv"><dt>분류</dt><dd class="strong">' + (carried ? "후속 승격 → 전체 업무" : "종결") + (it.sub ? ' <span class="muted">· ' + esc(it.sub) + '</span>' : '') + '</dd></div>';
    if (carried && it.carry_title) h += '<div class="kv"><dt>승격 업무</dt><dd>' + esc(it.carry_title) + ' <span class="muted">· 담당 ' + esc(it.carry_owner || "담당 미정") + '</span></dd></div>';
    h += '<div class="kv"><dt>사유</dt><dd>' + esc(it.reason) + '</dd></div>';
    if (it.ev && it.ev.length) h += '<div class="kv"><dt>근거</dt><dd>' + it.ev.map(esc).join('<br>') + '</dd></div>';
    h += '<div class="kv"><dt>옛 담당</dt><dd>' + esc(it.owner || "담당 미정") + (it.dept ? ' <span class="muted">· ' + esc(it.dept) + '</span>' : '') + '</dd></div>';
    if (it.amount) h += '<div class="kv"><dt>금액</dt><dd>' + Number(it.amount).toLocaleString("ko-KR") + '원</dd></div>';
    h += '<div class="kv"><dt>마지막 기록</dt><dd>' + esc(it.last ? fmtDate(it.last) : "기록 없음") + '</dd></div>';
    if (it.next) h += '<div class="kv"><dt>원문 메모</dt><dd>' + esc(it.next) + '</dd></div>';
    h += '</dl>';
    if (carried && it.carry) {
      var ct = null;
      curTasks().forEach(function (x) { if (x.id === it.carry) ct = x; });
      if (ct) h += '<div class="sheet-actions"><button class="btn primary full" type="button" data-act="open-task" data-id="' + esc(it.carry) + '">승격된 후속 업무 보기</button></div>';
      else h += '<p class="note">후속 업무 ' + esc(it.carry) + '로 승격됐어요. 이 범위 화면에는 담당이 달라 보이지 않을 수 있어요.</p>';
    }
    h += '<p class="s foot" style="margin-top:12px">검증 ' + esc(it.verified || "") + ' · 옛 시트 ' + esc(it.id) + '</p></div>';
    return h;
  }
  /* ── 시트(상세) ────────────────────────────────────────────── */
  /* ── 자주 쓰는 사이트 모음 (2026-12-24 대표 지시) ─────────────────
     보안 원칙: 비밀번호는 소스·공개 저장소·암호문 스냅샷 어디에도 싣지 않는다.
     아이디·로그인 방식만 두고 비밀번호 자리는 "안전 보관 중 · 요청 시 안내" 안내만 표시. */
  var SITES = {
    official: [
      { n: "창조인 본사", u: "https://www.changjoinkorea.kr/", h: "changjoinkorea.kr", how: "공개", ic: "i-home" },
      { n: "안전해요", u: "https://safe-edu-test.changjoin-dev.workers.dev/", h: "safe-edu-test.changjoin-dev.workers.dev", how: "공개", ic: "i-shield" },
      { n: "안전백화점", u: "https://www.xn--3h3b79n97bob892j.com/", h: "안전백화점.com", how: "공개", ic: "i-store" },
      { n: "창조인아트", u: "https://aram260-s.github.io/changjoin-art/dark/", h: "창조인아트 다크 사이트", how: "공개", ic: "i-palette" },
      { n: "창조인아트 스토어", u: "https://smartstore.naver.com/changjoin_art", h: "smartstore.naver.com/changjoin_art", how: "공개", ic: "i-cart" }
    ],
    work: [
      { n: "안전해요 관리자", u: "https://safe-edu-test.changjoin-dev.workers.dev/admin", h: "…/admin · 2겹 잠금", id: "admin", how: "Cloudflare 이메일 코드(changjoin119@naver.com) → 앱 관리자", pw: 1, ic: "i-sliders" },
      { n: "하이웍스 오피스 (대표메일)", u: "https://login.office.hiworks.com/changjoin.com", h: "office@changjoin.com", id: "office", how: "아이디·비밀번호", pw: 1, ic: "i-mail" },
      { n: "스마트스토어 센터", u: "https://sell.smartstore.naver.com/", h: "sell.smartstore.naver.com", how: "네이버 로그인", ic: "i-store" },
      { n: "나라장터 (G2B)", u: "https://www.g2b.go.kr/", h: "g2b.go.kr", how: "공동인증서·아이디", ic: "i-bank" },
      { n: "홈택스", u: "https://www.hometax.go.kr/", h: "hometax.go.kr", how: "공동인증서·간편인증", ic: "i-doc" },
      { n: "SMPP 공공구매정보망", u: "https://www.smpp.go.kr/", h: "smpp.go.kr · 등록 메일 changjoin1@naver.com", id: "chj2017", how: "아이디·비밀번호", ic: "i-layers" },
      { n: "Cloudflare", u: "https://dash.cloudflare.com/", h: "dash.cloudflare.com", id: "changjoin119@naver.com", how: "아이디·비밀번호", pw: 1, ic: "i-cloud" },
      { n: "GitHub", u: "https://github.com/aram260-s", h: "github.com/aram260-s", id: "aram260-s", how: "Apple로 로그인", pw: 1, ic: "i-code" },
      { n: "사내 NAS", u: "https://quickconnect.to/changjoin119", h: "quickconnect.to/changjoin119", id: "won", how: "아이디·비밀번호", ic: "i-server" },
      { n: "산업안전상생재단 (ISPF)", u: "https://ispf.or.kr/", h: "ispf.or.kr", id: "changjoin", how: "아이디·비밀번호", pw: 1, ic: "i-heart" },
      { n: "네이버 메일", u: "https://mail.naver.com/", h: "mail.naver.com", id: "dldbrud5260@naver.com", how: "네이버 로그인", pw: 1, ic: "i-mail" },
      { n: "Google (메일·드라이브·캘린더)", u: "https://drive.google.com/", h: "drive.google.com", id: "dldbrud5260@gmail.com", how: "Google 로그인", pw: 1, ic: "i-globe" }
    ]
  };
  /* 개인 커스터마이징: 순서(os_sites_order_v1) · 내 사이트(os_sites_custom_v1) · 숨김(os_sites_hidden_v1) — 모두 localStorage */
  var SITE_KEY = "os_sites_order_v1", SITE_CUSTOM_KEY = "os_sites_custom_v1", SITE_HIDDEN_KEY = "os_sites_hidden_v1";
  function sitesCustom() {
    var a = jsget(SITE_CUSTOM_KEY, []);
    if (!Array.isArray(a)) return [];
    return a.filter(function (x) { return x && typeof x.id === "string" && x.n && x.u; });
  }
  function sitesHidden() { var a = jsget(SITE_HIDDEN_KEY, []); return Array.isArray(a) ? a : []; }
  function siteGroupOf(k) { return k.charAt(0) === "o" ? "official" : (k.charAt(0) === "w" ? "work" : "custom"); }
  function sitesOrder() {
    var defOff = [], defWork = [], cust = sitesCustom(), defCust = [];
    SITES.official.forEach(function (x, i) { defOff.push("o" + i); });
    SITES.work.forEach(function (x, i) { defWork.push("w" + i); });
    cust.forEach(function (x) { defCust.push(x.id); });
    var hidden = sitesHidden(), sv = jsget(SITE_KEY, null) || {};
    var out = { official: [], work: [], custom: [], hidden: hidden };
    [["official", sv.official, defOff], ["work", sv.work, defWork], ["custom", sv.custom, defCust]].forEach(function (g) {
      var seen = {};
      var saved = Array.isArray(g[1]) ? g[1] : null;
      if (saved) saved.forEach(function (k) {
        if (typeof k === "string" && g[2].indexOf(k) >= 0 && !seen[k]) { seen[k] = 1; out[g[0]].push(k); }
      });
      g[2].forEach(function (k) {
        if (seen[k]) return;
        if (g[0] === "custom") out.custom.push(k);
        else if (!saved && hidden.indexOf(k) < 0) out[g[0]].push(k);
      });
    });
    return out;
  }
  function sitesSave(st) {
    jsset(SITE_KEY, { official: st.official, work: st.work, custom: st.custom });
    jsset(SITE_HIDDEN_KEY, st.hidden || []);
  }
  function siteOf(g, k) {
    if (g === "official") return SITES.official[parseInt(k.slice(1), 10)];
    if (g === "work") return SITES.work[parseInt(k.slice(1), 10)];
    var cs = sitesCustom();
    for (var i = 0; i < cs.length; i++) if (cs[i].id === k) return cs[i];
    return null;
  }
  function siteMove(k, dir) {
    var g = siteGroupOf(k), st = sitesOrder(), arr = st[g].slice(), i = arr.indexOf(k), j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    arr[i] = arr[j]; arr[j] = k; st[g] = arr; sitesSave(st);
  }
  function siteDelete(k) {
    var g = siteGroupOf(k), st = sitesOrder();
    st[g] = st[g].filter(function (x) { return x !== k; });
    if (g === "custom") jsset(SITE_CUSTOM_KEY, sitesCustom().filter(function (x) { return x.id !== k; }));
    else st.hidden = st.hidden.concat([k]);
    sitesSave(st);
  }
  function siteAdd(n, u) {
    var cs = sitesCustom();
    var id = "u" + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100);
    cs.push({ id: id, n: n, u: u, h: u.replace(/^https?:\/\//i, "").replace(/\/$/, ""), how: "내 사이트", ic: "i-globe", mine: 1 });
    jsset(SITE_CUSTOM_KEY, cs);
    var st = sitesOrder(); st.custom = st.custom.concat([id]); sitesSave(st);
    return id;
  }
  function siteRestore() { lsd(SITE_KEY); lsd(SITE_HIDDEN_KEY); }
  function siteCardEditHTML(s, key, first, last) {
    var h = '<div class="sitecard sitecard-ed">';
    h += '<span class="sc-top"><span class="sc-ico" aria-hidden="true">' + icon(s.ic || "i-globe") + '</span><span class="sc-n">' + esc(s.n) + '</span></span>';
    h += '<span class="sc-h">' + esc(s.h || s.u) + '</span>';
    h += '<span class="sc-edit"><button class="sc-arrow" type="button" data-act="site-move" data-k="' + esc(key) + '" data-d="-1" aria-label="' + esc(s.n) + ' 위로"' + (first ? " disabled" : "") + '>▲ 위로</button>' +
      '<button class="sc-arrow" type="button" data-act="site-move" data-k="' + esc(key) + '" data-d="1" aria-label="' + esc(s.n) + ' 아래로"' + (last ? " disabled" : "") + '>▼ 아래로</button>' +
      '<button class="sc-del" type="button" data-act="site-del" data-k="' + esc(key) + '" aria-label="' + esc(s.n) + ' 삭제">삭제</button></span>';
    h += '</div>';
    return h;
  }
  function siteCardHTML(s) {
    var ico = '<span class="sc-ico" aria-hidden="true">' + icon(s.ic || "i-globe") + '</span>';
    var h = '<a class="sitecard" href="' + esc(s.u) + '" target="_blank" rel="noopener noreferrer">';
    h += '<span class="sc-top">' + ico + '<span class="sc-n">' + esc(s.n) + '</span><span class="sc-go" aria-hidden="true">' + icon("i-chev") + '</span></span>';
    h += '<span class="sc-h">' + esc(s.h) + '</span>';
    if (s.id) h += '<span class="sc-row"><span class="sc-k">아이디</span><span class="sc-v">' + esc(s.id) + '</span></span>';
    h += '<span class="sc-row"><span class="sc-k">로그인</span><span class="sc-v">' + esc(s.how || "—") + '</span></span>';
    if (s.how !== "공개") h += '<span class="sc-row sc-pw"><span class="sc-k">비밀번호</span><span class="sc-v">' + (s.pw ? "안전 보관 중 · 요청 시 안내" : "보관 안 됨 · 요청 시 안내") + '</span></span>';
    h += '</a>';
    return h;
  }
  function sitesSheetHTML() {
    var ord = sitesOrder(), ed = !!ui.siteEdit, add = !!ui.siteAdd;
    var h = sheetHead("자주 쓰는 사이트 · 관리자 모음", "사이트 모음");
    h += '<div class="sh-body">';
    h += '<p class="site-note">비밀번호는 여기에 저장하지 않아요. <b>안전 금고</b>에 보관된 값을 일등에게 요청하면 안전하게 채워 드려요.</p>';
    h += '<div class="site-tools"><span class="site-tools-t">' + (ed ? "▲▼로 순서를 바꾸고 삭제할 수 있어요. 바꾼 내용은 이 기기에 저장돼요." : "자주 쓰는 순서로 바꾸고 내 사이트를 더해 두면 다음에 열 때도 그대로예요.") + '</span>' +
      '<span class="site-btns"><button class="site-edit" type="button" data-act="site-add-open" aria-expanded="' + (add ? "true" : "false") + '">＋ 사이트 추가</button>' +
      '<button class="site-edit' + (ed ? " on" : "") + '" type="button" data-act="sites-order" aria-pressed="' + (ed ? "true" : "false") + '">' + (ed ? "편집 완료" : "순서 편집") + '</button></span></div>';
    if (add) {
      h += '<div class="site-addf"><label>이름<input id="siteNewName" type="text" placeholder="예: 우리 동네 병원" autocomplete="off" maxlength="40"></label>' +
        '<label>주소<input id="siteNewUrl" type="url" inputmode="url" placeholder="example.com (https:// 자동)" autocomplete="off" maxlength="300"></label>' +
        '<div class="site-add-btns"><button class="btn full" type="button" data-act="site-add-save">추가</button><button class="btn ghost full" type="button" data-act="site-add-cancel">취소</button></div>' +
        '<p class="site-add-err" id="siteAddErr" role="status"></p></div>';
    }
    if (ed) h += '<button class="site-restore" type="button" data-act="sites-restore">기본 목록 복원</button>';
    [["official", "공식 사이트"], ["work", "관리자 · 업무 도구"], ["custom", "내 사이트"]].forEach(function (g) {
      var keys = ord[g[0]];
      h += '<h3 class="site-h">' + g[1] + '</h3><div class="site-grid">';
      if (!keys.length) {
        h += g[0] === "custom"
          ? '<p class="site-empty">내 사이트가 아직 없어요. 위의 <b>＋ 사이트 추가</b>로 자주 쓰는 사이트를 더해 보세요.</p>'
          : '<p class="site-empty">이 목록의 사이트가 모두 숨겨져 있어요. <b>기본 목록 복원</b>으로 되돌릴 수 있어요.</p>';
      }
      keys.forEach(function (k, i) {
        var st = siteOf(g[0], k); if (!st) return;
        h += ed ? siteCardEditHTML(st, k, i === 0, i === keys.length - 1) : siteCardHTML(st);
      });
      h += '</div>';
    });
    h += '<button class="btn full site-close" type="button" data-act="sheet-close">' + (ed ? "편집 완료하고 닫기" : "닫기") + '</button>';
    h += '</div>';
    return h;
  }
  function sheetHead(eyebrow, title) {
    return '<div class="sh-head"><span class="t2">' + esc(eyebrow) + '</span><button class="sh-close" type="button" data-act="sheet-close" aria-label="닫기">' + icon("i-x") + '</button></div>' +
      '<h2 class="sh-title" id="sheetTitle">' + title + '</h2>';
  }
  function pickPersonBtn(p, note) {
    var now = (ui.me === p.n) ? '<span class="pp-now">지금 보는 중</span>' : '';
    return '<button class="pick-person" type="button" data-act="pick-person" data-v="' + esc(p.n) + '">' +
      '<span class="pp-n">' + esc(p.n) + '</span><span class="pp-t">' + esc((p.t || "") + (note ? " · " + note : "")) + '</span>' + now + '</button>';
  }
  // "누구신가요?" — 팀별로 묶고, 각 팀 안은 직급 높은 순(임원 → 본부장/실장 → 팀장 → 파트장 → 선임 → 매니저).
  function pickerHTML() {
    var h = '<div class="pick-head"><h2 id="sheetTitle">' + (ui.me === null ? "누구신가요?" : "누구의 화면을 볼까요?") + '</h2>' +
      '<p>이름만 고르면 바로 시작해요.</p></div>';
    var groups = D.org.groups || [];
    if (!groups.length) {
      // 구버전 호환(서버가 groups를 안 줄 때)
      D.org.depts.forEach(function (d) {
        var ppl = teamPeople(d).filter(function (p) { return !p.x; });
        if (!ppl.length) return;
        h += '<div class="pick-dept"><h3>' + esc(d) + '</h3>';
        ppl.forEach(function (p) { h += pickPersonBtn(p); });
        h += '</div>';
      });
      h += '<button class="pick-exec" type="button" data-act="pick-exec">회사 전체 보기<small>임원 접근코드</small></button>';
      h += '<button class="pick-exec" type="button" data-act="open-org">공식 조직도 보기</button>';
      return h;
    }
    groups.forEach(function (g) {
      if (g.k === "exec") {
        h += '<div class="pick-dept"><h3>임원 ' + icon("i-lock", "lock") + '</h3>';
        (g.people || []).forEach(function (p) {
          var now = (ui.me === "") ? '<span class="pp-now">지금 보는 중</span>' : '';
          h += '<button class="pick-person" type="button" data-act="pick-exec" data-v="' + esc(p.n) + '"><span class="pp-n">' + esc(p.n) + '</span><span class="pp-t">' + esc(p.t || "") + '</span>' + now + '</button>';
        });
        h += '</div>';
        return;
      }
      if (g.k === "division") {
        h += '<div class="pick-dept pick-div"><h3>' + esc(g.d) + '</h3>';
        if (g.lead) h += pickPersonBtn(g.lead, g.lead.note || "");
        (g.teams || []).forEach(function (tm) {
          h += '<div class="pick-sub"><h4>' + esc(tm.d) + '</h4>';
          if ((tm.people || []).length) tm.people.forEach(function (p) { h += pickPersonBtn(p); });
          else if (tm.note) h += '<p class="pick-note">' + esc(tm.note) + '</p>';
          h += '</div>';
        });
        h += '</div>';
        return;
      }
      var ppl = g.people || [];
      if (!ppl.length) return;
      h += '<div class="pick-dept"><h3>' + esc(g.d) + '</h3>';
      ppl.forEach(function (p) { h += pickPersonBtn(p); });
      h += '</div>';
    });
    h += '<button class="pick-exec" type="button" data-act="open-org">공식 조직도 보기</button>';
    return h;
  }
  function ownerPickSheetHTML(id) {
    var t = null;
    curTasks().forEach(function (x) { if (x.id === id) t = x; });
    var dept = (t && t.d) || ui.team || "";
    var ppl = teamPeople(dept).filter(function (p) { return !p.x; });
    var h = '<div class="pick-head"><p class="t2">담당 지정</p><h2 id="sheetTitle">누구에게 맡길까요?</h2>' +
      (t ? '<p class="owner-pick-note">' + esc(t.t) + '</p>' : '') + '</div>';
    h += '<div class="pick-dept"><h3>' + esc(dept) + '</h3>';
    ppl.forEach(function (p) {
      h += '<button class="pick-person" type="button" data-act="task-owner-set" data-id="' + esc(id) + '" data-v="' + esc(p.n) + '"><span class="pp-n">' + esc(p.n) + '</span><span class="pp-t">' + esc(p.t || "") + '</span></button>';
    });
    h += '</div>';
    h += '<div class="sheet-actions"><button class="btn full" type="button" data-act="sheet-close">취소</button></div>';
    return h;
  }
  function teamPickerHTML() {
    var h = '<div class="pick-head"><h2 id="sheetTitle">어느 팀을 볼까요?</h2></div>';
    D.org.depts.forEach(function (d) {
      var n = curTasks().filter(function (t) { return t.d === d; }).length;
      h += '<button class="pick-person" type="button" data-act="pick-team-set" data-v="' + esc(d) + '"><span class="pp-n">' + esc(d) + '</span><span class="pp-t">' + (teamPeople(d).length) + '명</span>' + (ui.team === d ? '<span class="pp-now">지금 보는 중</span>' : '') + '</button>';
    });
    return h;
  }
  function personPickListHTML(sheet) {
    var ho = ui.ownerPick === "handover";
    var h = '<div class="pick-head"><h2 id="sheetTitle">' + (ho ? "누구에게 넘길까요?" : "담당 바꾸기") + '</h2><p>' +
      (ho ? "고르면 내 목록에서 바로 빠지고 그 담당의 목록으로 가요." : "이 메일을 맡을 사람을 골라 주세요.") + '</p></div>';
    h += '<div class="search pp-search">' + icon("i-search") +
      '<input id="ppq" type="search" inputmode="search" autocomplete="off" placeholder="이름·팀 검색" aria-label="담당자 검색"></div>';
    D.org.depts.forEach(function (d) {
      var ppl = teamPeople(d).filter(function (p) { return !(ui.me && p.n === ui.me); });
      if (!ppl.length) return;
      h += '<div class="pick-dept" data-dept="' + esc(d) + '"><h3>' + esc(d) + '</h3>';
      ppl.forEach(function (p) {
        var o = effOwner({ id: sheet.id });
        var now = (!ho && o && o.indexOf(p.n) >= 0) ? '<span class="pp-now">지금 담당</span>' : '';
        h += '<button class="pick-person" type="button" data-act="mail-assign" data-id="' + esc(sheet.id) + '" data-v="' + esc(p.n) + '" data-q="' + esc((p.n + " " + (p.t || "") + " " + d).toLowerCase()) + '"><span class="pp-n">' + esc(p.n) + '</span><span class="pp-t">' + esc(p.t || "") + '</span>' + now + '</button>';
      });
      h += '</div>';
    });
    h += '<div class="sheet-actions">' +
      (ho ? '<button class="btn" type="button" data-act="sheet-back">돌아가기</button>' : '') + '</div>';
    return h;
  }
  function codeSheetHTML() {
    var h = '<div class="pick-head"><p class="t2">임원 전용</p><h2 id="sheetTitle">임원 접근코드 8자리</h2><p>회사 전체 업무와 메일은 임원 접근코드를 넣어야 열려요.</p></div>';
    h += '<form class="code-form" id="codeForm" autocomplete="off">' +
      '<input class="code-input" id="codeInput" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" placeholder="" aria-label="임원 접근코드 8자리" aria-describedby="codeErr">' +
      '<p class="code-err" id="codeErr" role="alert">' + esc(ui.codeErr || "") + '</p>' +
      '<div class="btnrow"><button class="btn primary grow" type="submit" id="codeGo">열기</button><button class="btn grow" type="button" data-act="sheet-close">취소</button></div></form>';
    h += '<p class="note">임원 잠금은 ‘임원 잠금’을 누르거나 앱을 닫으면 다시 잠겨요.</p>';
    return h;
  }
  function taskSheetHTML(id) {
    var t = null;
    curTasks().forEach(function (x) { if (x.id === id) t = x; });
    if (!t) return '';
    var dueTxt, dueCls = "";
    var isCarry = t.src === "old";
    var rdv = isCarry ? carryRd(t.id) : null;
    if (isCarry) {
      if (rdv) {
        var ddv = dday(rdv);
        dueTxt = fmtDateWD(rdv) + " · " + (ddv < 0 ? (-ddv) + "일 지남" : ddv === 0 ? "오늘" : ddv + "일 남음") + " (확정)";
        if (ddv < 0) dueCls = " over"; else if (ddv === 0) dueCls = " today";
      } else {
        dueTxt = (t.when || "미정") + (t.plan ? " · " + fmtShortDate(t.plan) + " 검토 제안 (미확정)" : "");
      }
    } else if (t.due) {
      var d = dday(t.due);
      dueTxt = "마감 " + fmtDateWD(t.due) + (t.st !== "done" ? (d < 0 ? " · " + (-d) + "일 지남" : d === 0 ? " · 오늘" : " · " + d + "일 남음") : "");
      if (t.st !== "done" && d < 0) dueCls = " over";
      else if (t.st !== "done" && d === 0) dueCls = " today";
    } else if (t.plan) {
      dueTxt = fmtDateWD(t.plan) + " · 세부내용 날짜";
    } else if (t.pay) {
      dueTxt = "결제 대기" + (t.pay_days != null ? " · " + t.pay_days + "일째" : "") + (t.pay_since ? " (청구일 " + fmtDateWD(t.pay_since) + ")" : "") + " — 대금청구 완료·입금 대기" + (t.old ? " (시트 옛 마감일 " + fmtDateWD(t.old) + ")" : "");
    } else if (t.old) {
      dueTxt = fmtDateWD(t.old) + " · 날짜 확인 필요";
    } else {
      dueTxt = "마감일 없음";
    }
    var dateLabel = isCarry ? (rdv ? "확정 검토일" : "제안 검토일") : t.due ? "마감" : t.plan ? "예정" : t.pay ? "결제" : t.old ? "옛 마감" : "마감";
    var h = sheetHead(scopeLabel() + " · " + (t.k || t.sl || "업무"), esc(t.t));
    h += '<div class="sh-body"><dl class="kvs">';
    h += '<div class="kv"><dt>담당</dt><dd class="strong">' + esc(ownerLabel(t)) + (t.d ? ' <span class="muted">· ' + esc(t.d) + '</span>' : '') + '</dd></div>';
    if (t.c) h += '<div class="kv"><dt>고객</dt><dd>' + esc(t.c) + '</dd></div>';
    if (isCarry) h += '<div class="kv"><dt>출처</dt><dd>옛 시트 ' + esc(t.frm || "") + ' · ' + esc(t.fn || "") + ' <span class="muted">(2026-12-22 검증)</span></dd></div>';
    h += '<div class="kv"><dt>' + dateLabel + '</dt><dd class="strong' + dueCls + '">' + esc(dueTxt) + '</dd></div>';
    if (isCarry) {
      var cs0 = carryCs(t.id);
      h += '<div class="kv"><dt>검토 상태</dt><dd class="strong">' + esc(CARRY_ST[carrySt(t.id)]) + (cs0 ? ' <span class="muted">· ' + esc((cs0.n || "") + " " + fmtDateTime(cs0.at)) + '</span>' : "") + '</dd></div>';
      h += '<div class="kv"><dt>옛 시트 상태</dt><dd>' + esc(t.sl) + (t.sr && t.sr !== "과업중" ? ' <span class="muted">(' + esc(t.sr) + ')</span>' : '') + '</dd></div>';
    } else {
      h += '<div class="kv"><dt>상태</dt><dd>' + esc(t.sl) + (t.sr && t.sr !== "과업중" ? ' <span class="muted">(' + esc(t.sr) + ')</span>' : '') + '</dd></div>';
    }
    if (t.dt) h += '<div class="kv"><dt>' + (isCarry ? '검증 메모' : '최근 진행') + '</dt><dd>' + esc(t.dt) + '</dd></div>';
    h += '</dl>';
    if (isCarry) {
      h += '<p class="note">옛 시트에서 승격한 후속 업무예요.</p>';
      h += carryPanelHTML(t);
    } else {

      h += delayPanelHTML(t);
      if (t.st !== "done") {
        var tdMark = ls("td:" + t.id) === "1";
        var tdBy = jsget("tdby:" + t.id, null);
        /* v2027.19 (4회전 P1): 결제 대기 건은 '완료'가 아니라 '입금 확인' 버튼 */
        var _doneLbl = t.pay ? '입금 확인' : '완료 표시';
        h += '<div class="sheet-actions"><button class="btn ' + (tdMark ? '' : 'primary') + ' full" type="button" data-act="task-done" data-id="' + esc(t.id) + '">' + (tdMark ? _doneLbl + ' 해제' : _doneLbl) + '</button></div>';
        h += '<p class="note">' + (tdMark ? esc((tdBy && tdBy.n ? tdBy.n + " · " + fmtDateTime(tdBy.at) : "") + " " + _doneLbl) : (t.pay ? '입금이 확인되면 눌러 주세요 · 이 앱에만 저장' : '완료 표시는 이 앱에만 저장')) + '</p>';
        if (t.pay) h += '<p class="note">결제 대기 ' + (t.pay_days != null ? t.pay_days + '일째 · ' : '') + '입금 확인으로 표시해도 이번 주 완료율(이번 주 할 일)에는 넣지 않아요 — 결제 대기 건은 완료율 계산에서 빼요.</p>';
      }
    }
    h += '</div>';
    return h;
  }
  // 후속 승격 업무 실무 처리 — 검토일 확정 · 검토 상태 · 메모 (앱에 저장)
  function carryPanelHTML(t) {
    var id = t.id;
    var rd = carryRd(id), cs = carryCs(id), st = carrySt(id), notes = carryNotes(id);
    var h = '<div class="cpanel">';
    h += '<h3 class="cpanel-h">검토일 확정</h3>';
    if (rd) {
      var rb = carryRdBy(id);
      h += '<p class="c-done">확정 <b>' + esc(fmtDateWD(rd)) + '</b>' + (rb ? ' <span class="muted">· ' + esc((rb.n || "") + " " + fmtDateTime(rb.at)) + '</span>' : '') + '</p>';
      h += '<div class="crow"><input class="cdate" id="cdate" type="date" value="' + esc(rd) + '" aria-label="검토일 변경"><button class="btn" type="button" data-act="carry-date" data-id="' + esc(id) + '">이 날로 변경</button></div>';
      h += '<button class="clink" type="button" data-act="carry-date-clear" data-id="' + esc(id) + '">확정 취소(제안일로 되돌리기)</button>';
    } else {
      h += '<div class="crow"><input class="cdate" id="cdate" type="date" value="' + esc(t.plan || TODAY) + '" aria-label="검토일"><button class="btn primary" type="button" data-act="carry-date" data-id="' + esc(id) + '">이 날로 확정</button></div>';
      h += '<p class="m c-hint">제안일 ' + esc(fmtShortDate(t.plan || "")) + ' (미확정)</p>';
      h += '<div class="cquick">' + [["오늘", TODAY], ["내일", isoAdd(TODAY, 1)], ["다음 주 월", nextMon(TODAY)]].map(function (q) {
        return '<button class="cq" type="button" data-act="carry-date-set" data-id="' + esc(id) + '" data-v="' + q[1] + '">' + q[0] + ' ' + esc(fmtShortDate(q[1])) + '</button>';
      }).join("") + '</div>';
    }
    h += '<h3 class="cpanel-h">검토 상태</h3><div class="cseg" role="group" aria-label="검토 상태">' +
      ["todo", "doing", "hold", "done"].map(function (k) {
        return '<button class="cseg-b" type="button" aria-pressed="' + (st === k) + '" data-act="carry-status" data-id="' + esc(id) + '" data-v="' + k + '">' + CARRY_ST[k] + '</button>';
      }).join("") + '</div>';
    if (cs) h += '<p class="m c-hint">' + esc(CARRY_ST[cs.s]) + ' · ' + esc((cs.n || "") + " " + fmtDateTime(cs.at)) + '</p>';
    h += '<h3 class="cpanel-h">메모' + (notes.length ? ' <span class="cpanel-n">' + notes.length + '</span>' : '') + '</h3>';
    if (notes.length) {
      h += '<div class="cnotes">';
      notes.slice().reverse().forEach(function (n, ri) {
        var idx = notes.length - 1 - ri;
        h += '<div class="cnote"><span class="cnote-t">' + esc(n.t) + '</span><span class="cnote-m">' + esc((n.n || "") + " · " + fmtDateTime(n.at)) + '</span>' +
          '<button class="cnote-x" type="button" data-act="carry-note-del" data-id="' + esc(id) + '" data-i="' + idx + '" aria-label="메모 삭제">' + icon("i-x") + '</button></div>';
      });
      h += '</div>';
    }
    h += '<textarea class="cnote-in" id="cnote" rows="2" placeholder="진행 상황·연락 결과를 한 줄로 (예: 견적 재발송, 수요일 통화 예정)" aria-label="메모 입력"></textarea>';
    h += '<button class="btn full" type="button" data-act="carry-note-add" data-id="' + esc(id) + '">메모 저장</button>';
    h += '</div>';
    return h;
  }
  function afterCarryChange() {
    if (ui.sheet && ui.sheet.k === "task") renderSheet(true);
    if (ui.view && ui.view.k === "list") { renderListBody(); updateListChips(); } else if (!ui.view) renderView();
    renderChrome();
  }
  function partItemsHTML(p, key) {
    var a = p.axes ? p.axes[key] : null;
    if (!a) return "";
    var h = sheetHead(p.l + " · " + a.label, esc(a.na ? "해당 없음" : a.pct + "%"));
    h += '<div class="sh-body"><p class="b2">' + esc(a.basis) + '</p>' + (a.note ? '<p class="note kpi-note">' + esc(a.note) + '</p>' : '');
    h += '<p class="m kpi-weight">가중치 ' + a.weight + '% · ' + esc(p.role.label) + ' 직무</p>';
    if (a.na) {
      h += '<p class="note">' + (key === "ontime" ? "기한이 온 12월 마감(시트 마감일 칸)이 있는 일이 없어 이 항목은 빼고 나머지로 환산했어요." : key === "mail" ? "담당 메일이 3통 미만이라 표본이 작아 이 항목은 빼고 나머지로 환산했어요." : "맡은 주간업무가 없어 이 항목은 빼고 나머지로 환산했어요.") + '</p></div>';
      return h;
    }
    h += '</div>';
    if (key === "mail") {
      var ids = a.ids || [];
      h += '<div style="margin-top:8px">';
      ids.forEach(function (mid) {
        var m = null; mailAll().forEach(function (x) { if (String(x.id) === String(mid)) m = x; });
        if (!m) return;
        h += mailRowHTML(m);
      });
      h += '</div>';
      return h;
    }
    var ids2 = a.ids || [];
    h += '<div style="margin-top:8px">';
    ids2.forEach(function (tid) {
      var t = null; curTasks().forEach(function (x) { if (x.id === tid) t = x; });
      if (t) h += taskRowHTML(t, { owner: false });
    });
    h += '</div>';
    return h;
  }
  function personBreakdownHTML(name, topEyebrow) {
    var p = kpiFind(name);
    if (!p) return sheetHead(topEyebrow || "내 KPI", esc(name)) + '<div class="sh-body"><p class="b2">이번 주 KPI 기록이 없어요.</p></div>';
    var h = sheetHead(topEyebrow || (p.d + " · 내 KPI"), esc(p.n + (p.t ? " " + p.t : "")));
    h += '<div class="sh-body"><div class="score-block">' + (p.reach == null ? '<span class="d num">—</span>' : '<span class="d num">' + p.reach + '</span><span class="d-unit">%</span>') + '<span class="lv">' + esc(p.status) + '</span></div>';
    h += '<p class="m" style="margin-top:8px">' + esc(p.role.label) + ' · 목표 ' + p.goal + '%' + (p.reach == null ? ' · 유효한 축 2개 미만' : '') + '</p>';
    if (p.reach != null) h += kpiBar(p.reach, p.goal);
    h += '<dl class="kvs" style="margin-top:16px">';
    ["progress", "ontime", "mail"].forEach(function (k) {
      var a = p.axes[k];
      h += '<div class="kv"><dt>' + esc(a.label) + '</dt><dd class="strong">' + (a.na ? "해당 없음" : a.pct + "%") + ' <span class="muted">· 가중치 ' + a.weight + '% · ' + esc(a.basis) + '</span></dd></div>';
    });
    h += '</dl><p class="note">' + esc((curKpi() && curKpi().note) || "") + '</p></div>';
    return h;
  }
  function teamSheetHTML(dept) {
    var t = null;
    if (curKpi()) curKpi().teams.forEach(function (x) { if (x.d === dept) t = x; });
    if (!t) return sheetHead("내 KPI", esc(dept)) + '<div class="sh-body"><p class="b2">이번 주 KPI 기록이 없어요.</p></div>';
    var h = sheetHead("내 KPI · 팀", esc(dept));
    h += '<div class="sh-body"><p class="b2">팀 평균 도달률 <b class="num">' + (t.avg == null ? "—" : t.avg + "%") + '</b> · 전체 ' + t.all_n + '명 · 집계 ' + t.n + '명 · 유효 ' + (t.valid_n == null ? 0 : t.valid_n) + '명 · 목표 ' + (curKpi() ? curKpi().goal : 80) + '%</p>';
    h += kpiBar(t.avg, curKpi() ? curKpi().goal : 80);
    h += '</div><div style="margin-top:12px">';
    (t.members || []).forEach(function (m) {
      h += '<button class="memberrow" type="button" data-act="kpi-person" data-n="' + esc(m.n) + '"><span class="mr-name">' + esc(m.n) + '<small>' + esc(m.t || m.role) + (m.reach == null ? ' · 자료 부족' + (m.why_none ? ' — ' + esc(m.why_none) : '') : '') + '</small></span>' +
        (m.reach == null ? '<span class="mr-score none">—</span>' : '<span class="mr-score num">' + m.reach + '<small>%</small></span>') + '</button>';
    });
    h += '</div>';
    if (t.idle && t.idle.length) h += '<p class="note">기록 없는 팀원 ' + t.idle.length + '명</p>';
    h += '<div class="sheet-actions"><button class="btn primary full" type="button" data-act="open-team-page" data-d="' + esc(dept) + '">팀 페이지 보기</button></div>';
    return h;
  }
  function rulesSheetHTML() {
    var L = curKpi();
    var goal = L ? L.goal : 80;
    var h = sheetHead("내 KPI", "KPI · 추천 기준");
    h += '<div class="sh-body"><dl class="kvs">' +
      '<div class="kv"><dt>업무 진행률</dt><dd>이번 주 할 일이 얼마나 나아갔나 — 홈 ‘주간 진행률’·경영 ‘금주 진행률’과 같은 식<span class="muted">완료 100 · 확인 80 · 진행 55 · 할 일 0% · 마감일 칸이 비면 금요 마감으로 셈</span></dd></div>' +
      '<div class="kv"><dt>기한 도래 업무 처리율</dt><dd>엑셀에 날짜(마감 또는 예정)가 적힌 일 중 날짜가 오늘까지 온 일을 끝낸 비율<span class="muted">날짜가 빈 일은 지남·기한 도래 업무 처리율에 넣지 않아요 · 기한이 온 일이 없으면 이 축은 빼고 환산</span></dd></div>' +
      '<div class="kv"><dt>메일 처리율</dt><dd>내 담당 메일 중 ‘처리됨’·‘회신 불필요’로 표시한 비율<span class="muted">‘회신 불필요’는 분자·분모에서 빼요 · 담당 메일 3통 미만은 빼요 · 실제 답장 발송은 하이웍스가 원천</span></dd></div>' +
      '<div class="kv"><dt>종합 도달률</dt><dd>직무별 가중치로 3축을 합친 비율 · 목표 ' + goal + '%<span class="muted">해당 없음 항목은 빼고 나머지 가중치로 환산 · ' + (goal - 20) + '% 이상 ‘조금 남음’</span></dd></div>' +
      '<div class="kv"><dt>직무별 가중치</dt><dd>' + (L ? L.roles.filter(function (r) { return r.key !== "common"; }).map(function (r) { return esc(r.label) + ' ' + r.w.progress + '/' + r.w.ontime + '/' + r.w.mail; }).join(' · ') : '') + '<span class="muted">진척/마감/메일 순 · 공통 ' + (L && L.roles[L.roles.length - 1] ? L.roles[L.roles.length - 1].w.progress + '/' + L.roles[L.roles.length - 1].w.ontime + '/' + L.roles[L.roles.length - 1].w.mail : '40/30/30') + '</span></dd></div>' +
      '<div class="kv"><dt>표본 규칙</dt><dd>이번 주 할 일 3건 미만·담당 메일 3통 미만·기한 온 마감 없음은 그 축을 빼요<span class="muted">유효한 축이 2개 미만이면 ‘자료 부족’ · 유효 집계 3명 미만인 팀은 직원 화면에서 팀 평균을 숨겨요</span></dd></div>' +
      '<div class="kv"><dt>완료 표시</dt><dd>완료 체크·지연 보고는 이 앱에 저장돼요<span class="muted">업무 데이터는 12월 4주 주간업무 엑셀 한 파일만 씁니다 · 목록의 지남은 마감일 칸이 비면 금요 마감으로 셉니다</span></dd></div>' +
      '<div class="kv"><dt>넘긴 메일</dt><dd>넘긴 메일은 내 목록에서 빠지지만 처리율 분모에는 남아요<span class="muted">받는 사람의 처리율 분모에는 들어가요(처리해야 오름)</span></dd></div>' +
      '<div class="kv"><dt>공개 범위</dt><dd>직원은 본인 도달률만 · 임원(회사 전체)은 팀·개인 도달률 · 우리 팀은 팀 평균만</dd></div>' +
      '<div class="kv"><dt>추천 · 맡김</dt><dd>KPI 3축이 부족한 사람에게 구체적 실행 항목과 마감 기한을 제안하고, 팀장·실장·임원이 <b>승인·맡김</b>하면 받는 사람의 ‘내 업무’로 들어가요<span class="muted">맡김 상한: 진행 3건 · 하루 2건 · 같은 추천 7일 금지 · 같은 팀(사업본부 실장은 산하 3개 팀) 밖·본인에게 맡길 수 없음 · P0(A/S)는 하루 2건·7일 금지 예외 · 받는 사람은 [조정 요청] 가능</span></dd></div>' +
      '<div class="kv"><dt>누가 보나</dt><dd>팀원별 도달률·추천은 본인과 팀장·임원만 · 본인 추천은 [내 업무에 담기]로 오늘 할 일에 고정</dd></div>' +
      '<div class="kv"><dt>팀 페이지</dt><dd>우리 팀의 KPI 탭 = 팀 페이지 · 분기 KPI와 KPI 안의 추천 항목 · 담당자 미지정은 팀장이 바로 지정<span class="muted">브랜드마케팅팀은 A/S 없음 — A/S 는 관리팀·제작시공팀만</span></dd></div>' +
      '<div class="kv"><dt>참고</dt><dd>급여·성과급·인사평가 아님 · 개인 매출 안 씀 · 순위·경쟁 없음</dd></div>' +
      '<div class="kv"><dt>기준</dt><dd>' + esc(WEEK.title || "12월 4주 주간업무") + ' 게시판 + 최근 14일 대표메일' + (L && L.based_on && L.based_on.dismissed ? ' · 직접 표시 ' + L.based_on.dismissed + '통 반영' : '') + '</dd></div>' +
      '</dl></div>';
    return h;
  }
  function mailSheetHTML(id) {
    var m = null; mailAll().forEach(function (x) { if (String(x.id) === String(id)) m = x; });
    if (!m) return '';
    if (ui.ownerPick) return personPickListHTML({ id: id });
    var stt = mailEffState(m);
    var stateTxt = stt === "unread" ? "미열람" : stt === "awaiting" ? "미회신" : stt === "handled" ? "처리됨" : "회신 불필요";
    var h = sheetHead(stateTxt + " · " + (m.source_label || "대표메일"), esc(m.subject || "(제목 없음)"));
    h += '<div class="sh-body">';
    // ① 최상단: 핵심 요약 — 본문과 섞이지 않게 테두리·면·라벨이 뚜렷한 네모 박스
    var sumTxt = String(m.summary || "").trim();
    var bodyTxt = String(m.body || "").trim();
    var hwLabel = stt === "handled" ? "하이웍스에서 보기" : "하이웍스에서 답장";
    if (!sumTxt && !bodyTxt) {
      h += '<p class="msum msum-none" aria-label="핵심 요약 없음"><b class="msum-l">핵심 요약</b> 본문이 아직 안 들어왔어요 — 아래 ‘' + hwLabel + '’에서 원문을 확인해 주세요.</p>';
    } else {
      h += '<section class="msum" aria-label="핵심 요약"><p class="msum-l">핵심 요약</p>';
      if (sumTxt) h += '<p class="msum-t">' + esc(sumTxt) + '</p>';
      else h += '<p class="msum-t muted">요약 없음 — 원문을 확인해 주세요</p>';
      h += '</section>';
      // ② 구분선 아래: 메일 본문 내용(원문)
      h += '<div class="mbody-h"><span class="t">메일 본문</span></div>';
      if (bodyTxt) h += '<div class="mbody" tabindex="0">' + esc(bodyTxt) + '</div>';
      else h += '<p class="mbody-none">본문은 아직 안 들어왔어요 · ‘' + hwLabel + '’에서 원문을 확인해 주세요.</p>';
    }
    // ③ 메타
    h += '<dl class="kvs kvs-meta">';
    h += '<div class="kv"><dt>보낸 사람</dt><dd class="strong">' + esc(m.sender || "—") + '</dd></div>';
    h += '<div class="kv"><dt>받은 때</dt><dd>' + esc(fmtDateTime(m.received_at)) + (m.received_at && dday(String(m.received_at).slice(0, 10)) < 0 ? ' <span class="muted">· ' + (-dday(String(m.received_at).slice(0, 10))) + '일째</span>' : '') + '</dd></div>';
    var o = effOwner(m);
    var handTag = m.handed_from ? ((ui.me && m.handed_from === ui.me) ? ' · 내가 넘김' : ' · 넘겨받음') : (mailLocalOverride(m) ? ' · 내가 넘김' : '');
    h += '<div class="kv"><dt>담당</dt><dd class="strong">' + esc(o || "미지정") + (handTag ? ' <span class="muted">' + handTag + '</span>' : '') + '</dd></div>';
    if (m.client) h += '<div class="kv"><dt>고객</dt><dd>' + esc(m.client) + '</dd></div>';
    h += '</dl>';
    h += '<div class="sheet-actions">';
    h += '<a class="btn primary full" href="https://mails.office.hiworks.com/list/inbox" target="_blank" rel="noopener">' + hwLabel + ' ↗</a>';
    // 넘겨주기 버튼은 1개로 통합(‘내 담당 아님 · 다른 담당자 넘겨주기’)
    h += '<button class="btn full handover" type="button" data-act="mail-handover" data-id="' + esc(m.id) + '">내 담당 아님 · 다른 담당자 넘겨주기</button>';
    if (ui.me && isDeptName(effOwner(m))) h += '<button class="btn full" type="button" data-act="mail-take" data-id="' + esc(m.id) + '">이 메일 내가 맡기</button>';
    if (stt !== "dismissed") {
      var isDone = ls("mh:" + m.id) === "1";
      h += '<button class="btn full" type="button" data-act="mail-mark" data-id="' + esc(m.id) + '">' + (isDone ? '처리됨 표시 해제' : '처리됨으로 표시') + '</button>';
    }
    if (stt !== "handled") {
      if (mailDismissed(m)) h += '<button class="btn full" type="button" data-act="mail-undismiss" data-id="' + esc(m.id) + '">회신 불필요 해제</button>';
      else h += '<button class="btn full" type="button" data-act="mail-dismiss" data-id="' + esc(m.id) + '">회신 불필요</button>';
    }
    h += '</div></div>';
    return h;
  }
  function noiseSheetHTML(id) {
    var n = null; mailNoise().forEach(function (x) { if (String(x.id) === String(id)) n = x; });
    if (!n) return '';
    var h = sheetHead((n.reason || "회신 불필요") + " · " + (n.source_label || "대표메일"), esc(n.subject || "(제목 없음)"));
    h += '<div class="sh-body"><dl class="kvs">';
    h += '<div class="kv"><dt>보낸 사람</dt><dd class="strong">' + esc(n.sender || "—") + '</dd></div>';
    h += '<div class="kv"><dt>받은 때</dt><dd>' + esc(n.time_label || "") + '</dd></div>';
    h += '<div class="kv"><dt>분류</dt><dd>' + esc(n.reason || "회신 불필요") + '</dd></div>';
    h += '</dl><p class="note">광고·자동알림 등 회신이 필요 없는 메일로 분류했어요. 원문은 하이웍스에서 볼 수 있어요.</p>';
    h += '<div class="sheet-actions"><a class="btn full" href="https://mails.office.hiworks.com/list/inbox" target="_blank" rel="noopener">하이웍스에서 보기 ↗</a></div></div>';
    return h;
  }
  /* ── v2027.20 (5회전 P1 ②): 이월 정리 시트 ─────────────────────────────
     이번 주에 못 끝낸 일을 다음 주로 넘긴다. 넘길 때는 다음 주 예정에서 1건을 골라
     이번 주로 당겨와야(1:1 맞교환) 한다 — 넘길 수 있는 최대 건수 = 다음 주 예정 건수. */
  function carrySwapCandidates() {
    return curTasks().filter(function (t) { var sd = sortDate(t); return !isDone(t) && !t.pay && !carryRec(t.id) && !pullRec(t.id) && sd && sd > TODAY && sd <= WEEK_END; })
      .sort(function (a, b) { var da = sortDate(a), db = sortDate(b); return da < db ? -1 : da > db ? 1 : 0; });
  }
  function carryOpenList() {
    var fx = weeklySets().fixed;
    return curTasks().filter(function (t) { var c = carryRec(t.id); return !isDone(t) && !t.pay && (fx.indexOf(t) >= 0 || (c && c.s === "next")); })
      .sort(function (a, b) {
        var ca = (carryRec(a.id) && carryRec(a.id).s === "next") ? 0 : 1, cb = (carryRec(b.id) && carryRec(b.id).s === "next") ? 0 : 1;
        if (ca !== cb) return ca - cb;
        return ((bucket(a) === "over" ? 0 : 1) - (bucket(b) === "over" ? 0 : 1)) || (sortDate(a) < sortDate(b) ? -1 : sortDate(a) > sortDate(b) ? 1 : 0);
      });
  }
  function carrySheetHTML() {
    var s = ui.sheet || {};
    var cap = carryCapacity(), used = carryUsed();
    var h = '';
    if (s.pick) {
      var src = null; curTasks().forEach(function (t) { if (t.id === s.pick) src = t; });
      var cands = carrySwapCandidates();
      h = sheetHead("이월 정리 · 2단계", "무엇을 이번 주로 당겨올까요?");
      h += '<div class="sh-body"><p class="b2">' + esc(src ? src.t : "") + ' 을(를) 다음 주로 넘겨요.<br>같은 분량으로 <b>다음 주 예정 1건</b>을 이번 주로 당겨와 맞바꿔요.</p>';
      h += '<div class="cand-list">';
      if (!cands.length) h += '<p class="note">맞바꿀 다음 주 예정 일이 없어요. 남은 일은 이번 주 안에 처리하거나, 새 날짜와 사유를 적어 지연 보고를 남겨 주세요.</p>';
      cands.forEach(function (t) {
        h += '<button class="prow" type="button" data-act="carry-swap" data-id="' + esc(s.pick) + '" data-v="' + esc(t.id) + '"><span class="pr-main"><span class="pr-t">' + esc(t.t) + '</span><span class="pr-m">' + esc(ownerLabel(t)) + ' · ' + esc(fmtShortDate(sortDate(t))) + ' 예정</span></span>' + icon("i-chev", "chev") + '</button>';
      });
      h += '</div>';
      h += '<div class="sheet-actions"><button class="btn full" type="button" data-act="carry-back">돌아가기</button></div></div>';
      return h;
    }
    var left = carryOpenList();
    var leftN = left.filter(function (t) { var c = carryRec(t.id); return !(c && c.s === "next"); }).length;
    h = sheetHead("이월 정리", "이번 주에 남은 " + leftN + "건");
    h += '<div class="sh-body">';
    h += '<p class="b2">다음 주로 넘길 수 있는 건 최대 <b class="num">' + cap + '</b>건이에요. 넘길 일 1건마다 다음 주 예정 1건을 이번 주로 당겨와 <b>1:1로 맞바꿔요</b>.' + (used ? ' 지금 ' + used + '건 넘김.' : '') + '</p>';
    if (used) h += '<p class="note">넘긴 ' + used + '건은 이번 주 할 일에서 빠지고 다음 주로 가요. 되돌리려면 되돌리기를 눌러요.</p>';
    h += '<div class="cand-list">';
    if (!left.length) h += '<p class="note">이번 주에 남은 일이 없어요.</p>';
    left.forEach(function (t) {
      var cr = carryRec(t.id);
      var isNext = cr && cr.s === "next";
      h += '<div class="carry-row"><button class="prow" type="button" data-act="open-task" data-id="' + esc(t.id) + '"><span class="pr-main"><span class="pr-t">' + esc(t.t) + '</span><span class="pr-m">' + esc(ownerLabel(t)) + (isNext ? ' · 다음 주로 넘김' : (sortDate(t) ? ' · ' + esc(fmtShortDate(sortDate(t))) + (t.due ? ' 마감' : ' 예정') : ' · 날짜 없음')) + '</span></span></button>';
      if (isNext) h += '<button class="btn mini" type="button" data-act="carry-undo" data-id="' + esc(t.id) + '">되돌리기</button>';
      else if (cap - used > 0) h += '<button class="btn mini primary" type="button" data-act="carry-pick" data-id="' + esc(t.id) + '">다음 주로 넘기기</button>';
      else h += '<span class="note">맞바꿀 다음 주 예정이 없어요</span>';
      h += '</div>';
    });
    h += '</div>';
    h += '<div class="sheet-actions"><button class="btn full" type="button" data-act="sheet-close">닫기</button></div></div>';
    return h;
  }
  function sheetHTML() {
    var s = ui.sheet;
    if (!s) return "";
    if (s.k === "pick") return pickerHTML();
    if (s.k === "team") return teamPickerHTML();
    if (s.k === "code") return codeSheetHTML();
    if (s.k === "owner") return ownerPickSheetHTML(s.id);
    if (s.k === "task") return taskSheetHTML(s.id);
    if (s.k === "mail") return mailSheetHTML(s.id);
    if (s.k === "noise") return noiseSheetHTML(s.id);
    if (s.k === "archive") return archiveSheetHTML(s.id);
    if (s.k === "rules") return rulesSheetHTML();
    if (s.k === "sites") return sitesSheetHTML();
    if (s.k === "myhr") return myhrSheetHTML(s.n);
    if (s.k === "kpi-team") return teamSheetHTML(s.d);
    if (s.k === "filter") return filterSheetHTML();
    if (s.k === "kpi-person") return personBreakdownHTML(s.n, s.eyebrow);
    if (s.k === "kpi-axis") { var p = kpiFind(s.n); return p ? partItemsHTML(p, s.key) : ""; }
    if (s.k === "pulse") return pulseSheetHTML();
    if (s.k === "assign") return assignSheetHTML(s.id);
    if (s.k === "adjust") return adjustSheetHTML(s.id);
    if (s.k === "org") return orgSheetHTML();
    if (s.k === "alerts") return alertsSheetHTML();
    if (s.k === "rec") return recSheetHTML(s.id);
    if (s.k === "rec-list") return recListSheetHTML();
    if (s.k === "assignee") return assigneeSheetHTML(s.v || s.n);
    if (s.k === "annual-review") return annualReviewSheetHTML();
    if (s.k === "annual-edit") return annualEditSheetHTML();
    if (s.k === "rec-adjust") return recAdjustSheetHTML(s.id);
    if (s.k === "carry") return carrySheetHTML();
    if (s.k === "info") return infoSheetHTML();
    return "";
  }
  /* v2027.24: 푸터(주간 목록 제목·갱신 시각·버전)는 ☰ '설정·정보 > 정보'로 옮겼다 */
  function infoSheetHTML() {
    var syncT = WEEK.fetched_at ? String(WEEK.fetched_at).replace("T", " ").slice(0, 16) : "";
    var h = sheetHead("정보", "업무 OS");
    h += '<div class="sh-body"><dl class="kvs">';
    h += '<div class="kv"><dt>주간 목록</dt><dd>' + esc(WEEK.title || "주간업무") + '</dd></div>';
    h += '<div class="kv"><dt>기간</dt><dd>' + esc(WEEK.start || "—") + ' ~ ' + esc(WEEK.end || "—") + '</dd></div>';
    h += '<div class="kv"><dt>갱신</dt><dd>' + esc(syncT || "—") + '</dd></div>';
    h += '<div class="kv"><dt>버전</dt><dd>' + esc(APP_VER) + '</dd></div>';
    h += '</dl></div>';
    h += '<div class="sheet-actions"><button class="btn full" type="button" data-act="sheet-close">닫기</button></div>';
    return h;
  }
  function openSheet(s) { ui.sheet = s; ui.ownerPick = false; ui.codeErr = ""; renderSheet(true); }
  function closeSheet() { if (!ui.sheet) return; ui.sheet = null; ui.ownerPick = false; ui.codeErr = ""; renderSheet(false); }
  function renderSheet(open) {
    var sh = $("sheet"), sc = $("scrim");
    var sKey = ui.sheet ? (ui.sheet.k + ":" + (ui.sheet.id || ui.sheet.n || ui.sheet.d || "")) : "";
    var same = !!(sKey && sKey === renderSheet._key);
    if (open && ui.sheet) {
      var prevScroll = same ? sh.scrollTop : 0;
      sh.innerHTML = '<div class="sheet-grip"></div>' + sheetHTML();
      sh.scrollTop = prevScroll;
      sh.hidden = false; sc.hidden = false;
      $("app").classList.add("sheet-open");
      try {
        Array.prototype.forEach.call(document.querySelectorAll('[aria-current="true"]'), function (n) { n.removeAttribute("aria-current"); });
        var map = { mail: "open-mail", task: "open-task", archive: "open-archive-item", noise: "open-noise" };
        if (map[ui.sheet.k]) {
          var el2 = document.querySelector('[data-act="' + map[ui.sheet.k] + '"][data-id="' + String(ui.sheet.id).replace(/"/g, '\\"') + '"]');
          if (el2) el2.setAttribute("aria-current", "true");
        }
      } catch (e) { /* 무시 */ }
      requestAnimationFrame(function () { sc.classList.add("on"); sh.classList.add("on"); });
      renderSheet._key = sKey;
      if (!same) setTimeout(function () {
        var ci = $("codeInput");
        if (ci) { ci.focus(); return; }
        var pp = $("ppq");
        if (pp) { pp.focus(); return; }
        var clo = sh.querySelector(".sh-close");
        if (clo) clo.focus();
      }, 40);
    } else {
      renderSheet._key = "";
      sh.classList.remove("on"); sc.classList.remove("on");
      $("app").classList.remove("sheet-open");
      setTimeout(function () { if (!ui.sheet) { sh.hidden = true; sc.hidden = true; } }, 220);
    }
  }
  function showToast(msg, undoFn) {
    ui.toast = { msg: msg, undo: undoFn || null };
    var el = $("toast");
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (undoFn ? '<button class="undo" type="button" data-act="toast-undo">되돌리기</button>' : '');
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(hideToast, undoFn ? 5000 : 2600);
  }
  function hideToast() { ui.toast = null; var el = $("toast"); if (el) el.hidden = true; }

  /* ── 데이터 불러오기 ───────────────────────────────────────── */
  function postHandover(id, to, from) {
    try {
      return fetchJSON("api/mail/handover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: String(id), to: to || "", from: from || "" }) });
    } catch (e) { return Promise.resolve(null); }
  }
  function myhrSave(name) {
    if (window.__STATIC_DEPLOY__) { showToast(window.__STATIC_READONLY_MSG__ || "읽기 전용이에요"); return; }
    var errEl = $("myhrErr");
    function num(id) {
      var el = $(id); if (!el) return null;
      var s = String(el.value == null ? "" : el.value).replace(/,/g, "").trim();
      if (!s) return null;
      var n = Number(s);
      return isNaN(n) ? s : n;
    }
    function txt(id) { var el = $(id); return el ? String(el.value || "").trim() : ""; }
    var payload = {
      name: name, by: (ui.me && ui.me !== "") ? ui.me : "임원",
      eval: { period: txt("mhEvPeriod"), grade: txt("mhEvGrade"), score: num("mhEvScore"), comment: txt("mhEvComment") },
      leave: { year: num("mhLvYear"), total: num("mhLvTotal"), used: num("mhLvUsed"), note: txt("mhLvNote") },
      attendance: { month: txt("mhAtMonth"), present: num("mhAtPresent"), late: num("mhAtLate"), absent: num("mhAtAbsent"), leave: num("mhAtLeave"), note: txt("mhAtNote") }
    };
    var btn = document.querySelector('[data-act="myhr-save"]');
    if (btn) btn.disabled = true;
    if (errEl) errEl.textContent = "";
    postJSON("api/myhr/save", payload).then(function (res) {
      if (res && res.s === 200 && res.j && res.j.ok) {
        MYHRC = {};
        closeSheet();
        fetchMyhr(true);
        if (ui.tab === "my" && !ui.view) renderView();
        renderChrome();
        showToast(name + "님 내 정보 정보를 저장했어요");
      } else {
        if (btn) btn.disabled = false;
        var msg = (res && res.j && res.j.error) || "저장하지 못했어요";
        if (errEl) errEl.textContent = msg;
        showToast(msg);
      }
    }).catch(function () { if (btn) btn.disabled = false; showToast("연결하지 못했어요"); });
  }
  function authHeaders() { var h = {}; if (S.tok) h["X-Exec-Token"] = S.tok; return h; }
  function fetchJSON(url, opts) {
    return fetch(url, opts || { headers: authHeaders() }).then(function (r) {
      return r.json().then(function (j) { return { s: r.status, j: j }; }).catch(function () { return { s: r.status, j: null }; });
    });
  }
  function ensureScope(force) {
    if (ui.scope === "all" && !S.exec) return;
    if (ui.scope === "team" && !ui.team) return;
    if (ui.scope === "mine" && !ui.me) return;
    var k = scopeKey();
    if (!force && SCOPED[k]) { fetchMail(); fetchKpi(); fetchCoach(); fetchExec(); fetchAnnual(); fetchMyhr(); startAlertPolling(); pollAlerts(); return; }
    fetchJSON("api/data?" + scopeQS()).then(function (res) {
      if (res.s === 403) { if (ui.scope === "all") onExecLost(); return; }
      if (res.s !== 200 || !res.j || !res.j.ok) return;
      SCOPED[k] = { tasks: res.j.tasks || [], archive: res.j.archive || {} };
      fetchMail(force); fetchKpi(force); fetchCoach(force); fetchExec(force); fetchAnnual(force); fetchMyhr(force);
      startAlertPolling(); pollAlerts();
      renderChrome(); renderView();
    }).catch(function () { /* 오프라인: 있던 화면 유지 */ });
  }
  function fetchMail(force) {
    if (ui.scope === "all" && !S.exec) return;
    if (ui.scope === "team" && !ui.team) return;
    if (ui.scope === "mine" && !ui.me) return;
    var k = scopeKey();
    if (!force && MAILC[k]) return;
    fetchJSON("api/mail?" + scopeQS()).then(function (res) {
      if (res.s === 403) { if (ui.scope === "all") onExecLost(); return; }
      if (res.s !== 200 || !res.j) { MAILERR[k] = 1; if (scopeKey() === k) { renderChrome(); if (!ui.view) renderView(); } return; }
      delete MAILERR[k];
      MAILC[k] = res.j;
      if (scopeKey() === k) { renderChrome(); if (!ui.view) renderView(); }
    }).catch(function () { MAILERR[k] = 1; });
  }
  function fetchKpi(force) {
    if (ui.scope === "all" && !S.exec) return;
    if (ui.scope === "team" && !ui.team) return;
    if (ui.scope === "mine" && !ui.me) return;
    var k = scopeKey();
    if (!force && KPIC[k]) return;
    var xd = dismissedIds().join(",");
    var hd = handledIds().join(",");
    fetchJSON("api/kpi?" + scopeQS() + (xd ? "&xd=" + encodeURIComponent(xd) : "") + (hd ? "&hd=" + encodeURIComponent(hd) : "") + moParam()).then(function (res) {
      if (res.s === 403) { if (ui.scope === "all") onExecLost(); return; }
      if (res.s !== 200 || !res.j) return;
      KPIC[k] = res.j;
      if (scopeKey() === k) {
        if (!ui.view && ui.tab === "kpi") renderView();
        if (ui.sheet && (ui.sheet.k === "rules" || ui.sheet.k === "kpi-team" || ui.sheet.k === "kpi-person" || ui.sheet.k === "kpi-axis")) renderSheet(true);
      }
    }).catch(function () {});
  }
  function refreshKpi() { KPIC = {}; fetchKpi(true); COACHC = {}; fetchCoach(true); MYHRC = {}; fetchMyhr(true); refreshExecAnnual(); }  // 코치(추천·배지)·내 정보 KPI도 같은 메일 표시를 쓰므로 함께 새로 받는다
  function refreshExecAnnual() { EXECC = {}; ANNUALC = {}; fetchExec(true); fetchAnnual(true); }
  function fetchCoach(force) {
    if (ui.scope === "all" && !S.exec) return;
    if (ui.scope === "team" && !ui.team) return;
    if (ui.scope === "mine" && !ui.me) return;
    var k = scopeKey();
    if (!force && COACHC[k]) return;
    var cxd = dismissedIds().join(",");
    var chd = handledIds().join(",");
    fetchJSON("api/coach?" + scopeQS() + (cxd ? "&xd=" + encodeURIComponent(cxd) : "") + (chd ? "&hd=" + encodeURIComponent(chd) : "") + moParam(), { headers: authHeaders() }).then(function (res) {
      if (res.s === 403) { if (ui.scope === "all") onExecLost(); return; }
      if (res.s !== 200 || !res.j || !res.j.ok) return;
      COACHC[k] = res.j;
      if (scopeKey() === k) {
        renderChrome();
        if (!ui.view) renderView();
      }
    }).catch(function () {});
  }
  function refreshCoach() { COACHC = {}; fetchCoach(true); }
  function fetchMyhr(force) {
    if (ui.scope === "all" && !S.exec) return;
    if (ui.scope === "team" && !ui.team) return;
    if (ui.scope === "mine" && !ui.me) return;
    var k = scopeKey();
    if (!force && MYHRC[k]) return;
    fetchJSON("api/myhr?" + scopeQS(), { headers: authHeaders() }).then(function (res) {
      if (res.s === 403) { if (ui.scope === "all") onExecLost(); return; }
      if (res.s !== 200 || !res.j || !res.j.ok) return;
      MYHRC[k] = res.j;
      if (scopeKey() === k) {
        if (!ui.view && ui.tab === "my") renderView();
        if (ui.sheet && ui.sheet.k === "myhr") renderSheet(true);
        renderChrome();
      }
    }).catch(function () {});
  }
  function fetchExec(force) {
    if (!S.exec || ui.scope !== "all") return;
    var k = scopeKey();
    if (!force && EXECC[k]) return;
    fetchJSON("api/exec").then(function (res) {
      if (res.s === 403) { onExecLost(); return; }
      if (res.s !== 200 || !res.j || !res.j.ok) return;
      EXECC[k] = res.j;
      if (scopeKey() === k) {
        if (!ui.view && (ui.tab === "exec" || ui.tab === "today")) renderView();
        renderChrome();
      }
    }).catch(function () {});
  }
  function fetchAnnual(force) {
    if (ui.scope === "all" && !S.exec) return;
    if (ui.scope === "team" && !ui.team) return;
    if (ui.scope === "mine" && !ui.me) return;
    var k = scopeKey();
    if (!force && ANNUALC[k]) return;
    fetchJSON("api/annual?" + scopeQS()).then(function (res) {
      if (res.s === 403) { if (ui.scope === "all") onExecLost(); return; }
      if (res.s !== 200 || !res.j || !res.j.ok) return;
      ANNUALC[k] = res.j;
      if (scopeKey() === k) {
        if (!ui.view && (ui.tab === "exec" || ui.tab === "kpi" || ui.tab === "coach" || ui.tab === "today")) renderView();
        if (ui.sheet && (ui.sheet.k === "rec" || ui.sheet.k === "rec-list")) renderSheet(true);
        renderChrome();
      }
    }).catch(function () {});
  }
  function doDispatch(toN, ridN) {
    var recN = findRecFor(toN, ridN);
    if (!recN) { showToast("추천을 찾지 못했어요"); return; }
    postJSON("api/coach/dispatch", { from: (ui.me || ""), to: toN, rec: recN }).then(function (res) {
      if (res && res.s === 200 && res.j && res.j.ok) {
        showToast((res.j.item.to_label || toN) + "님에게 맡겼어요");
      } else {
        showToast((res && res.j && res.j.error) || "맡기지 못했어요");
      }
      COACHC = {}; fetchCoach(true);
    }).catch(function () { showToast("연결하지 못했어요"); });
  }
  function postJSON(url, body) {
    var h = authHeaders(); h["Content-Type"] = "application/json";
    return fetchJSON(url, { method: "POST", headers: h, body: JSON.stringify(body || {}) });
  }
  function renderView() {
    var v = $("view");
    var html;
    if (ui.view && ui.view.k === "list") html = listHTML();
    else if (ui.view && ui.view.k === "archive") html = archiveHTML();
    else if (ui.view && ui.view.k === "week") html = weekAllHTML();
    else if (ui.view && ui.view.k === "people") html = peopleHTML();
    else if (ui.view && ui.view.k === "carry") html = carryHTML();
    else if (ui.tab === "exec") html = execHTML();
    else if (ui.tab === "today") html = todayHTML();
    else if (ui.tab === "mail") html = mailHTML();
    else if (ui.tab === "my") html = myHTML();
    else if (ui.tab === "kpi") html = kpiHTML();
    else if (ui.tab === "coach") html = coachHTML();
    else html = "";
    v.innerHTML = html;
    if (ui.view && ui.view.k === "list") updateSubN(listFiltered().length);
  }

  /* ── 임원 접근코드 ──────────────────────────────────────────────── */
  function submitCode() {
    var inp = $("codeInput");
    var err = $("codeErr");
    var code = (inp ? inp.value : "").replace(/\D/g, "");
    if (code.length !== 8) { ui.codeErr = "8자리 숫자를 넣어 주세요."; if (err) err.textContent = ui.codeErr; if (inp) inp.focus(); return; }
    var btn = $("codeGo");
    if (btn) btn.disabled = true;
    fetch("api/exec/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code }) })
      .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (res) {
        if (res.j && res.j.ok && res.j.token) {
          S.tok = res.j.token; S.exec = true; sss("os_exec_tok", S.tok);
          ui.me = ""; sss("os_me", "__exec");
          applyDefaultScope();
          if (ui.scope !== "all") ui.scope = "all";
          ui.tab = "today"; ui.execCat = "approvals";
          ui.view = null; ui.mailDept = ""; ui.mailOwner = ""; ui.mailRole = "all"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false; ui.mailLimit = 20;
          closeSheet(); renderAll(); ensureScope(true); window.scrollTo(0, 0);
          /* v2027.3: 잠금 해제 토스트 없음 — 화면 전환으로 충분, 잠금은 ☰ 메뉴 안에 있다 */
        } else if (res.s === 429 || (res.j && res.j.error === "locked")) {
          ui.codeErr = "잠시 후 다시 시도해 주세요 (" + ((res.j && res.j.retry_after) || 60) + "초)";
          if (err) err.textContent = ui.codeErr;
          if (btn) btn.disabled = false;
          if (inp) { inp.value = ""; inp.focus(); }
        } else {
          var left = (res.j && res.j.left) ? res.j.left : null;
          ui.codeErr = "접근코드가 맞지 않아요." + (left != null ? " " + left + "번 남았어요." : "");
          if (err) err.textContent = ui.codeErr;
          if (btn) btn.disabled = false;
          if (inp) { inp.value = ""; inp.focus(); }
        }
      })
      .catch(function () {
        ui.codeErr = "연결하지 못했어요. 다시 시도해 주세요.";
        if (err) err.textContent = ui.codeErr;
        if (btn) btn.disabled = false;
      });
  }
  document.addEventListener("submit", function (e) {
    if (e.target && e.target.id === "codeForm") { e.preventDefault(); submitCode(); }
  });

  /* ── KPI·알림 동작 도우미 ──────────────────────────────────── */
  function afterAnnualChange() {
    EXECC = {}; ANNUALC = {};
    renderChrome(); renderView();
    fetchExec(true); fetchAnnual(true);
  }
  function recTaskAction(id, action, note) {
    postJSON("api/annual/task", { id: id, action: action, by: ui.me || "", note: note || "" }).then(function (res) {
      if (!(res && res.s === 200 && res.j && res.j.ok)) {
        showToast((res && res.j && res.j.error) || "처리하지 못했어요");
        return;
      }
      var msg = action === "accept" ? "수락했어요. 팀장 승인을 기다려요" : action === "approve" ? "승인하고 맡기기했어요" : action === "dismiss" ? "보류했어요" : action === "done" ? "완료로 표시했어요" : action === "adjust" ? "조정 요청을 보냈어요" : "되돌렸어요";
      showToast(msg);
      if (action === "adjust" && ui.sheet && ui.sheet.k === "rec-adjust") closeSheet();
      afterAnnualChange();
    }).catch(function () { showToast("연결하지 못했어요"); });
  }
  function fieldNum(id, mult) {
    var el = $(id);
    if (!el) return NaN;
    var v = String(el.value == null ? "" : el.value).replace(/,/g, "").trim();
    if (!v || isNaN(Number(v))) return NaN;
    return Math.round(Number(v) * (mult || 1));
  }
  function readAnnualEdits() {
    var ids = ["ae_rev", "ae_op", "ae_recurring", "ae_as_zero", "ae_tm", "ae_mail", "ae_ontime"];
    for (var i = 0; i < ids.length; i++) { var v = fieldNum(ids[i], 1); if (isNaN(v)) { showToast("숫자를 빠짐없이 넣어 주세요"); return null; } }
    var qs = {};
    for (var qi = 0; qi < 4; qi++) {
      var q = "Q" + (qi + 1);
      var rev = fieldNum("ae_" + q + "_rev", 100000000);
      var op = fieldNum("ae_" + q + "_op", 100000000);
      var rec = fieldNum("ae_" + q + "_rec", 1);
      if (isNaN(rev) || isNaN(op) || isNaN(rec)) { showToast("분기 숫자를 빠짐없이 넣어 주세요"); return null; }
      qs[q] = { rev: rev, op: op, recurring: rec };
    }
    var avg = fieldNum("ae_avg", 10000), win = fieldNum("ae_win", 1), quote = fieldNum("ae_quote", 1), meet = fieldNum("ae_meet", 1), fixed = fieldNum("ae_fixed", 100000000);
    if ([avg, win, quote, meet, fixed].some(isNaN)) { showToast("전환 가정 숫자를 확인해 주세요"); return null; }
    return {
      annual: { rev: fieldNum("ae_rev", 100000000), op: fieldNum("ae_op", 100000000), recurring: fieldNum("ae_recurring", 1), as_zero: fieldNum("ae_as_zero", 1) },
      leading: { tm: fieldNum("ae_tm", 1), mail: fieldNum("ae_mail", 1), ontime: fieldNum("ae_ontime", 1) },
      quarters: qs,
      assumptions: { avg_deal: avg, win_rate: win, quote_rate: quote, meeting_rate: meet, fixed_cost: fixed }
    };
  }
  function saveAnnualPlan(action, noEdits) {
    var body = { action: action, by: ui.me === "" && S.exec ? "임원" : (ui.me || "임원") };
    if (!noEdits) {
      var edits = readAnnualEdits();
      if (!edits) return;
      body.edits = edits;
    }
    postJSON("api/annual/plan", body).then(function (res) {
      if (!(res && res.s === 200 && res.j && res.j.ok)) {
        ui.annualErr = (res && res.j && res.j.error) || "저장하지 못했어요.";
        if (ui.sheet && ui.sheet.k === "annual-edit") renderSheet(true); else showToast(ui.annualErr);
        return;
      }
      ui.annualErr = "";
      if (ui.sheet && (ui.sheet.k === "annual-edit" || ui.sheet.k === "annual-review")) closeSheet();
      showToast(action === "approve" ? "2027 KPI 컨펌 완료 · 주간 추천을 만들었어요" : "수정 저장했어요 (초안)");
      afterAnnualChange();
    }).catch(function () { showToast("연결하지 못했어요"); });
  }
  function runExecAlertAction(a) {
    if (!a) return;
    if (a === "annual-review") { openSheet({ k: "annual-review" }); return; }
    if (a === "open-mail-reply") {
      ui.tab = "mail"; ui.view = null; ui.mailRole = "all"; ui.mailDept = ""; ui.mailOwner = ""; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false; ui.mailLimit = 20;
      renderAll(); window.scrollTo(0, 0); return;
    }
    if (a === "open-list-overdue") {
      ui.list = { q: "", f: "urgent", d: "", who: "", limit: 40 }; ui.view = { k: "list" };
      renderAll(); window.scrollTo(0, 0); return;
    }
  }

  /* ── 이벤트 ────────────────────────────────────────────────── */
  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!el) return;
    var act = el.getAttribute("data-act");
    var id = el.getAttribute("data-id");
    var v = el.getAttribute("data-v");

    if (act === "drawer-open") { ui.drawer = true; renderDrawer(); return; }
    if (act === "drawer-close") { ui.drawer = false; renderDrawer(); return; }
    if (act === "tab") { setTab(v); return; }
    if (act === "scope-set") { setScope(v); return; }
    if (act === "exec-cat") { ui.execCat = v || "approvals"; renderAll(); window.scrollTo(0, 0); return; }
    if (act === "open-alerts") { if (ui.drawer) { ui.drawer = false; renderDrawer(); } openSheet({ k: "alerts" }); return; }
    if (act === "open-carry") { openSheet({ k: "carry" }); return; }
    if (act === "carry-pick") { openSheet({ k: "carry", pick: id }); return; }
    if (act === "carry-back") { openSheet({ k: "carry" }); return; }
    if (act === "carry-swap") {
      jsset("carr:" + id, { s: "next", to: carryNextDay(), swap: v, n: whoShort(), at: nowISO() });
      jsset("pull:" + v, { to: carryNextDay(), fro: id, n: whoShort(), at: nowISO() });
      openSheet({ k: "carry" });
      renderAll(); refreshKpi();
      showToast("맞바꿔 넘겼어요 — 다음 주로 1건, 이번 주로 1건");
      return;
    }
    if (act === "carry-undo") {
      var c0 = carryRec(id) || {};
      lsd("carr:" + id); if (c0.swap) lsd("pull:" + c0.swap);
      openSheet({ k: "carry" });
      renderAll(); refreshKpi();
      showToast("이월을 되돌렸어요");
      return;
    }
    if (act === "live-go") {
      var lt = ui.liveAlert || {};
      if (lt.kind === "summary") { openSheet({ k: "alerts" }); }
      else if (lt.mail_id) { openSheet({ k: "mail", id: lt.mail_id }); }
      else if (lt.target === "annual-review") { openSheet({ k: "annual-review" }); }
      else if (lt.kind === "mail") { ui.tab = "mail"; ui.view = null; renderAll(); window.scrollTo(0, 0); }
      else if (lt.kind === "approval" && curExec()) { ui.tab = "exec"; ui.execCat = "approvals"; renderAll(); window.scrollTo(0, 0); }
      return;
    }
    if (act === "exec-alert-go") { runExecAlertAction(v); return; }
    if (act === "exec-owner") { if (id) openSheet({ k: "owner", id: id }); return; }
    if (act === "annual-review") {
      if (!S.exec) return;
      ui.annualErr = ""; openSheet({ k: "annual-review" }); return;
    }
    if (act === "annual-edit") { ui.annualErr = ""; openSheet({ k: "annual-edit" }); return; }
    if (act === "annual-confirm-yes") { saveAnnualPlan("approve", true); return; }
    if (act === "annual-save") { saveAnnualPlan("revise"); return; }
    if (act === "annual-save-confirm") { saveAnnualPlan("approve"); return; }
    if (act === "open-rec") { if (id) openSheet({ k: "rec", id: id }); return; }
    if (act === "open-rec-list") { openSheet({ k: "rec-list" }); return; }
    if (act === "open-assignee") { openSheet({ k: "assignee", v: v }); return; }
    if (act === "alert-approval") {
      var ak = el.getAttribute("data-k") || "";
      if (ak === "kpi_plan") { openSheet({ k: "annual-review" }); return; }
      if (ak === "info") return;
      if (ak === "payment" || ak === "unassigned") { var tid2 = id.indexOf(":") >= 0 ? id.split(":")[1] : id; openSheet({ k: "task", id: tid2 }); return; }
      openSheet({ k: "rec", id: id }); return;
    }
    if (act === "rec-accept") { recTaskAction(id, "accept"); return; }
    if (act === "rec-approve") { recTaskAction(id, "approve"); return; }
    if (act === "rec-dismiss") { recTaskAction(id, "dismiss"); return; }
    if (act === "rec-done") { recTaskAction(id, "done"); return; }
    if (act === "rec-reopen") { recTaskAction(id, "reopen"); return; }
    if (act === "rec-adjust") { if (id) openSheet({ k: "rec-adjust", id: id }); return; }
    if (act === "rec-adjust-send") {
      var rmemo = $("recAdjMemo") ? String($("recAdjMemo").value || "").trim() : "";
      recTaskAction(id, "adjust", rmemo || "일정 조정 요청"); return;
    }
    if (act === "open-list-overdue") {
      ui.list = { q: "", f: "urgent", d: "", who: "", limit: 40 }; ui.view = { k: "list" };
      renderAll(); window.scrollTo(0, 0); return;
    }
    if (act === "exec-lock") { if (window.__STATIC_DEPLOY__) { location.reload(); return; } execLock(); return; }
    if (act === "pick-open") { openSheet({ k: "pick", mode: "switch" }); return; }
    if (act === "pick-team") { openSheet({ k: "team" }); return; }
    if (act === "pick-person") { pickPerson(v); return; }
    if (act === "pick-exec") {
      if (!S.exec) { openSheet({ k: "code", next: "pick-exec" }); return; }
      pickPerson(""); return;
    }
    if (act === "pick-team-set") {
      ui.team = v; sss("os_team", v); ui.scope = "team"; ui.view = null;
      ui.mailDept = ""; ui.mailOwner = ""; ui.mailRole = "all"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false;
      closeSheet(); renderAll(); ensureScope(); window.scrollTo(0, 0); return;
    }
    if (act === "sheet-close") { ui.siteEdit = false; ui.siteAdd = false; closeSheet(); return; }
    if (act === "sites-order") { ui.siteEdit = !ui.siteEdit; renderSheet(true); return; }
    if (act === "site-move") { siteMove(el.getAttribute("data-k") || "", parseInt(el.getAttribute("data-d") || "0", 10)); renderSheet(true); return; }
    if (act === "site-del") { siteDelete(el.getAttribute("data-k") || ""); renderSheet(true); return; }
    if (act === "sites-restore") { siteRestore(); renderSheet(true); return; }
    if (act === "site-add-open") { ui.siteAdd = !ui.siteAdd; renderSheet(true); if (ui.siteAdd) setTimeout(function () { var f = document.getElementById("siteNewName"); if (f) f.focus(); }, 60); return; }
    if (act === "site-add-cancel") { ui.siteAdd = false; renderSheet(true); return; }
    if (act === "site-add-save") {
      var nf = document.getElementById("siteNewName"), uf = document.getElementById("siteNewUrl"), ef = document.getElementById("siteAddErr");
      var nm = nf ? String(nf.value || "").replace(/\s+/g, " ").trim() : "";
      var ur = uf ? String(uf.value || "").trim() : "";
      var err = "";
      if (!nm) err = "이름을 적어 주세요.";
      else if (!ur) err = "주소를 적어 주세요.";
      else {
        if (!/^https?:\/\//i.test(ur)) ur = "https://" + ur;
        if (!/^https?:\/\/[^\s\/?#]+\.[^\s\/?#]+(\/\S*)?$/i.test(ur) || /\s/.test(ur) || ur.length > 300) err = "주소를 확인해 주세요. 예: example.com";
      }
      if (err) { if (ef) ef.textContent = err; if (!nm && nf) nf.focus(); else if (uf) uf.focus(); return; }
      siteAdd(nm, ur); ui.siteAdd = false; renderSheet(true); return;
    }
    if (act === "back") { ui.view = null; ui.drawer = false; ui.list.q = ""; renderAll(); window.scrollTo(0, 0); return; }
    if (act === "open-view") { ui.view = { k: v || "week" }; ui.drawer = false; renderAll(); window.scrollTo(0, 0); return; }
    if (act === "open-info") { ui.drawer = false; renderDrawer(); openSheet({ k: "info" }); return; }

    if (act === "task-owner-open") { if (id) openSheet({ k: "owner", id: id }); return; }
    if (act === "task-owner-set") {
      var owId = el.getAttribute("data-id") || id;
      postJSON("api/task/owner", { id: owId, to: v, by: ui.me || "" }).then(function (res) {
        if (res && res.s === 200 && res.j && res.j.ok) {
          showToast((res.j.label || v) + "님에게 맡겼어요");
          closeSheet();
          SCOPED = {}; KPIC = {}; COACHC = {}; MAILC = {};
          renderChrome(); renderView(); ensureScope(true);
        } else showToast((res && res.j && res.j.error) || "지정하지 못했어요");
      }).catch(function () { showToast("연결하지 못했어요"); });
      return;
    }
    if (act === "open-task") { openSheet({ k: "task", id: id }); return; }
    if (act === "open-mail") { openSheet({ k: "mail", id: id }); return; }
    if (act === "open-noise") { openSheet({ k: "noise", id: id }); return; }
    if (act === "mail-owner-open") {
      // 상세에서 '담당 바꾸기'면 사람 고르기, 목록의 그룹이면 그 담당으로 걸러 보기
      if (ui.sheet && ui.sheet.k === "mail") { ui.sheet = { k: "mail", id: id }; ui.ownerPick = "change"; renderSheet(true); return; }
      ui.mailRole = "all"; ui.mailDept = ""; ui.mailOwner = v || "__none"; ui.mailF = "reply"; ui.mailLimit = 20;
      renderView(); window.scrollTo(0, 0); return;
    }
    if (act === "list-filter-open") { openSheet({ k: "filter" }); return; }
    if (act === "list-filter-set") { ui.list.f = v; ui.list.limit = 40; closeSheet(); renderView(); return; }
    if (act === "mail-handover") {
      if (ui.sheet && ui.sheet.k === "mail") { ui.sheet = { k: "mail", id: id }; ui.ownerPick = "handover"; renderSheet(true); }
      return;
    }
    if (act === "sheet-back") { ui.ownerPick = false; renderSheet(true); return; }
    if (act === "mail-assign") {
      if (window.__STATIC_DEPLOY__) { closeSheet(); showToast(window.__STATIC_READONLY_MSG__); return; }
      var prevMo = ls("mo:" + id);
      var wasHandover = ui.ownerPick === "handover";
      if (v === "__none") lss("mo:" + id, "__none"); else lss("mo:" + id, v);
      var mmA = null; mailAll().forEach(function (x) { if (String(x.id) === String(id)) mmA = x; });
      var fromA = (mmA && mmA.handed_from) ? mmA.handed_from : (ui.me || "");
      ui.ownerPick = false;
      if (wasHandover) closeSheet(); else renderSheet(true);
      renderView(); renderChrome(); refreshKpi();
      // 서버에 넘긴 기록을 저장 → 받는 사람의 목록에도 들어간다(저장 실패 시 이 앱 저장값으로만 동작).
      postHandover(id, v, fromA).then(function (res) {
        if (res && res.s === 200 && res.j && res.j.ok) lsd("mo:" + id);
        MAILC = {}; fetchMail(true); refreshKpi();
        if (ui.sheet && ui.sheet.k === "mail") renderSheet(true);
      });
      var who = v === "__none" ? "미지정" : v;
      showToast(wasHandover ? who + "님에게 넘겼어요" : "담당을 " + who + "님으로 바꿨어요", function () {
        if (prevMo === null) lsd("mo:" + id); else lss("mo:" + id, prevMo);
        renderView(); renderChrome();
        postHandover(id, (prevMo && prevMo !== "__none") ? prevMo : "", "").then(function () {
          MAILC = {}; fetchMail(true); refreshKpi();
          if (ui.sheet && ui.sheet.k === "mail") renderSheet(true);
        });
      });
      return;
    }
    if (act === "mail-mark") {
      if (window.__STATIC_DEPLOY__) { closeSheet(); showToast(window.__STATIC_READONLY_MSG__); return; }
      var wasM = ls("mh:" + id) === "1";
      if (wasM) lsd("mh:" + id); else lss("mh:" + id, "1");
      postJSON("api/mail/mark", { id: String(id), by: ui.me || "", action: wasM ? "unhandled" : "handled" }).catch(function () {});
      closeSheet();
      if (!ui.view) renderView();
      renderChrome(); refreshKpi();
      showToast(wasM ? "처리됨 표시를 풀었어요" : "처리됨으로 표시했어요", function () {
        if (wasM) lss("mh:" + id, "1"); else lsd("mh:" + id);
        if (!ui.view) renderView(); renderChrome(); refreshKpi();
      });
      return;
    }
    if (act === "open-mail-reply") {
      ui.tab = "mail"; ui.view = null; ui.mailRole = "all"; ui.mailDept = ""; ui.mailOwner = ""; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false; ui.mailLimit = 20;
      renderAll(); window.scrollTo(0, 0); return;
    }
    if (act === "open-unassigned-mail") {
      ui.tab = "mail"; ui.view = null; ui.mailRole = "all"; ui.mailDept = ""; ui.mailOwner = "__none"; ui.mailF = "reply"; ui.mailQ = ""; ui.mailHanded = false; ui.mailLimit = 20;
      renderAll(); window.scrollTo(0, 0); return;
    }
    if (act === "mail-dismiss") {
      if (window.__STATIC_DEPLOY__) { closeSheet(); showToast(window.__STATIC_READONLY_MSG__); return; }
      lss("rf:" + id, "1");
      postJSON("api/mail/mark", { id: String(id), by: ui.me || "", action: "dismissed" }).catch(function () {});
      closeSheet();
      if (!ui.view) renderView();
      renderChrome(); refreshKpi();
      showToast("회신 불필요로 표시했어요", function () {
        lsd("rf:" + id); if (!ui.view) renderView(); renderChrome(); refreshKpi();
      });
      return;
    }
    if (act === "mail-undismiss") {
      if (window.__STATIC_DEPLOY__) { closeSheet(); showToast(window.__STATIC_READONLY_MSG__); return; }
      postJSON("api/mail/mark", { id: String(id), by: ui.me || "", action: "undismissed" }).catch(function () {});
      lsd("rf:" + id); closeSheet();
      if (!ui.view) renderView();
      renderChrome(); refreshKpi();
      showToast("회신 불필요를 풀었어요", function () { lss("rf:" + id, "1"); if (!ui.view) renderView(); renderChrome(); refreshKpi(); });
      return;
    }
    if (act === "mail-search-clear") {
      ui.mailQ = ""; ui.mailLimit = 20; ui.noiseLimit = 20;
      renderView(); return;
    }
    if (act === "mail-handed-toggle") {
      ui.mailHanded = !ui.mailHanded; ui.mailQ = ""; ui.mailLimit = 20;
      renderView(); window.scrollTo(0, 0); return;
    }
    if (act === "mail-take") {
      if (window.__STATIC_DEPLOY__) { closeSheet(); showToast(window.__STATIC_READONLY_MSG__); return; }
      var prevTake = ls("mo:" + id);
      lss("mo:" + id, ui.me || "");
      closeSheet(); renderView(); renderChrome();
      postHandover(id, ui.me || "", "").then(function (res) {
        if (res && res.s === 200 && res.j && res.j.ok) lsd("mo:" + id);
        MAILC = {}; fetchMail(true); refreshKpi();
      });
      showToast("이 메일을 내가 맡았어요", function () {
        if (prevTake === null) lsd("mo:" + id); else lss("mo:" + id, prevTake);
        renderView(); renderChrome();
        postHandover(id, (prevTake && prevTake !== "__none") ? prevTake : "", "").then(function () {
          MAILC = {}; fetchMail(true); refreshKpi();
        });
      });
      return;
    }
    if (act === "toast-undo") {
      if (ui.toast && ui.toast.undo) { var fn = ui.toast.undo; hideToast(); fn(); }
      return;
    }

    if (act === "open-pulse") { openSheet({ k: "pulse" }); return; }
    if (act === "open-org") { openSheet({ k: "org" }); return; }
    if (act === "open-assign") { openSheet({ k: "assign", id: id }); return; }
    if (act === "assign-close") { closeSheet(); return; }
    if (act === "rec-open") {
      var rk = el.getAttribute("data-k");
      if (rk === "task") openSheet({ k: "task", id: id });
      else if (rk === "mail") openSheet({ k: "mail", id: id });
      return;
    }
    if (act === "rec-dispatch") {
      var toN = el.getAttribute("data-to"), ridN = el.getAttribute("data-rid");
      el.disabled = true;
      doDispatch(toN, ridN);
      return;
    }
    if (act === "assign-done" || act === "assign-cancel" || act === "assign-reopen") {
      var aAct = act === "assign-done" ? "done" : act === "assign-cancel" ? "cancel" : "reopen";
      postJSON("api/coach/assign", { id: id, action: aAct, by: (ui.me || "") }).then(function (res) {
        if (res && res.s === 200 && res.j && res.j.ok) {
          showToast(aAct === "done" ? "맡긴 일을 확인했어요" : aAct === "cancel" ? "맡긴 일을 취소했어요" : "맡긴 일을 되돌렸어요");
          if (ui.sheet && ui.sheet.k === "assign") closeSheet();
        } else {
          showToast((res && res.j && res.j.error) || "처리하지 못했어요");
        }
        COACHC = {}; fetchCoach(true);
      }).catch(function () { showToast("연결하지 못했어요"); });
      return;
    }
    if (act === "assign-adjust") { openSheet({ k: "adjust", id: id }); return; }
    if (act === "assign-adjust-send") {
      var adjV = el.getAttribute("data-v") || "조정 요청";
      var adjM = $("adjMemo") ? String($("adjMemo").value || "").trim() : "";
      var reason = adjV + (adjM ? " · " + adjM.slice(0, 80) : "");
      postJSON("api/coach/assign", { id: id, action: "adjust", by: (ui.me || ""), reason: reason }).then(function (res) {
        if (res && res.s === 200 && res.j && res.j.ok) {
          showToast("조정 요청을 보냈어요");
          closeSheet();
        } else showToast((res && res.j && res.j.error) || "요청하지 못했어요");
        COACHC = {}; fetchCoach(true);
      }).catch(function () { showToast("연결하지 못했어요"); });
      return;
    }
    if (act === "rec-fix") {
      var prid = el.getAttribute("data-rid") || "";
      if (!prid) return;
      if (isFixed(prid)) lsd("fix:" + prid); else lss("fix:" + prid, "1");
      renderView();
      showToast(isFixed(prid) ? "내 업무에 고정했어요" : "고정을 풀었어요");
      return;
    }
    if (act === "delay-save") {
      if (window.__STATIC_DEPLOY__) { showToast(window.__STATIC_READONLY_MSG__); return; }
      var dta = $("dlr"), ddt = $("dld");
      var dr = dta ? String(dta.value || "").trim() : "";
      var dnd = ddt ? ddt.value : "";
      if (!dr) { showToast("사유를 한 줄 넣어 주세요"); if (dta) dta.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dnd)) { showToast("새 마감일을 골라 주세요"); return; }
      jsset("dl:" + id, { r: dr.slice(0, 200), nd: dnd, n: whoShort(), at: nowISO() });
      renderSheet(true);
      COACHC = {}; fetchCoach(true);
      showToast("지연 보고를 저장했어요");
      return;
    }
    if (act === "delay-edit") { lsd("dl:" + id); renderSheet(true); return; }

    if (act === "open-team-page") {
      if (!viewerCanTeam()) { showToast("팀 전체는 팀장·임원만 볼 수 있어요"); return; }
      ui.scope = "team"; ui.team = el.getAttribute("data-d") || ui.team || ""; sss("os_team", ui.team);
      ui.view = null; ui.tab = "kpi";
      closeSheet(); renderAll(); ensureScope(true); window.scrollTo(0, 0);
      return;
    }
    if (act === "open-list") {
      ui.list = { q: "", f: el.getAttribute("data-f") || "all", d: el.getAttribute("data-d") || "", who: el.getAttribute("data-who") || "", limit: 40 };
      ui.view = { k: "list" };
      ui.drawer = false;
      renderAll(); window.scrollTo(0, 0);
      return;
    }
    if (act === "list-filter") { ui.list.f = v; ui.list.limit = 40; renderView(); return; }
    if (act === "list-qclear") { ui.list.q = ""; ui.list.limit = 40; renderView(); return; }
    if (act === "list-clear") { ui.list.q = ""; ui.list.limit = 40; ui.list.f = "all"; renderView(); return; }
    if (act === "list-more") { ui.list.limit += 40; renderListBody(); return; }
    if (act === "open-archive") { ui.view = { k: "archive" }; renderAll(); window.scrollTo(0, 0); return; }
    if (act === "open-archive-item") { openSheet({ k: "archive", id: id }); return; }

    if (act === "task-done" || act === "task-toggle") {
      var isCr = false;
      curTasks().forEach(function (x) { if (x.id === id && x.src === "old") isCr = true; });
      if (isCr) {
        // 후속 승격 17건: 완료는 '검토 상태 = 완료'로 저장(누가·언제 함께)
        var prevCsT = ls("cs:" + id);
        var wasCrDone = carrySt(id) === "done";
        if (wasCrDone) lsd("cs:" + id); else jsset("cs:" + id, { s: "done", n: whoShort(), at: nowISO() });
        afterCarryChange(); refreshKpi();
        showToast(wasCrDone ? "완료를 풀었어요" : "완료로 표시했어요", function () {
          if (prevCsT === null) lsd("cs:" + id); else lss("cs:" + id, prevCsT);
          afterCarryChange(); refreshKpi();
        });
        return;
      }
      var wasTd = ls("td:" + id) === "1";
      var prevTdBy = ls("tdby:" + id);
      if (wasTd) { lsd("td:" + id); lsd("tdby:" + id); }
      else { lss("td:" + id, "1"); jsset("tdby:" + id, { n: whoShort(), at: nowISO() }); }
      if (act === "task-done" && ui.sheet) renderSheet(true);
      if (ui.view && ui.view.k === "list") renderListBody(); else renderView();
      renderChrome(); refreshKpi();
      showToast(wasTd ? "완료를 풀었어요" : "완료로 표시했어요 · 이 기기에만 저장", function () {
        if (wasTd) { lss("td:" + id, "1"); if (prevTdBy !== null) lss("tdby:" + id, prevTdBy); }
        else { lsd("td:" + id); lsd("tdby:" + id); }
        if (act === "task-done" && ui.sheet) renderSheet(true);
        if (ui.view && ui.view.k === "list") renderListBody(); else renderView();
        renderChrome(); refreshKpi();
      });
      return;
    }

    if (act === "carry-date" || act === "carry-date-set") {
      var val = act === "carry-date-set" ? v : (($("cdate") && $("cdate").value) || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) { showToast("날짜를 먼저 골라 주세요"); return; }
      var prevRd = ls("rd:" + id), prevRdBy = ls("rdby:" + id);
      lss("rd:" + id, val); jsset("rdby:" + id, { n: whoShort(), at: nowISO() });
      afterCarryChange();
      showToast("검토일을 " + fmtShortDate(val) + "(으)로 확정했어요", function () {
        if (prevRd === null) lsd("rd:" + id); else lss("rd:" + id, prevRd);
        if (prevRdBy === null) lsd("rdby:" + id); else lss("rdby:" + id, prevRdBy);
        afterCarryChange();
      });
      return;
    }
    if (act === "carry-date-clear") {
      var prevRdC = ls("rd:" + id), prevRdByC = ls("rdby:" + id);
      lsd("rd:" + id); lsd("rdby:" + id);
      afterCarryChange();
      showToast("검토일 확정을 취소했어요(제안일로 되돌림)", function () {
        if (prevRdC !== null) lss("rd:" + id, prevRdC);
        if (prevRdByC !== null) lss("rdby:" + id, prevRdByC);
        afterCarryChange();
      });
      return;
    }
    if (act === "carry-status") {
      var prevCs = ls("cs:" + id);
      if (v === "todo") lsd("cs:" + id); else jsset("cs:" + id, { s: v, n: whoShort(), at: nowISO() });
      afterCarryChange();
      showToast("검토 상태를 ‘" + CARRY_ST[v] + "’로 바꿨어요", function () {
        if (prevCs === null) lsd("cs:" + id); else lss("cs:" + id, prevCs);
        afterCarryChange();
      });
      return;
    }
    if (act === "carry-note-add") {
      var ta = $("cnote"), txt = ta ? String(ta.value || "").trim() : "";
      if (!txt) { showToast("메모를 먼저 입력해 주세요"); if (ta) ta.focus(); return; }
      var prevNt = ls("nt:" + id);
      var arrN = carryNotes(id);
      arrN.push({ t: txt.slice(0, 300), n: whoShort(), at: nowISO() });
      jsset("nt:" + id, arrN);
      afterCarryChange();
      showToast("메모를 저장했어요", function () {
        if (prevNt === null) lsd("nt:" + id); else lss("nt:" + id, prevNt);
        afterCarryChange();
      });
      return;
    }
    if (act === "carry-note-del") {
      var prevNtD = ls("nt:" + id), idxN = parseInt(el.getAttribute("data-i"), 10), arrD = carryNotes(id);
      if (!isNaN(idxN) && idxN >= 0 && idxN < arrD.length) {
        arrD.splice(idxN, 1);
        if (arrD.length) jsset("nt:" + id, arrD); else lsd("nt:" + id);
      }
      afterCarryChange();
      showToast("메모를 지웠어요", function () {
        if (prevNtD === null) lsd("nt:" + id); else lss("nt:" + id, prevNtD);
        afterCarryChange();
      });
      return;
    }

    if (act === "mail-role") {
      ui.mailRole = v; ui.mailDept = ""; ui.mailOwner = ""; ui.mailLimit = 20; ui.noiseLimit = 20;
      renderView(); window.scrollTo(0, 0); return;
    }
    if (act === "mail-filter") { ui.mailF = v; ui.mailLimit = 20; renderView(); return; }
    if (act === "mail-dept-open") { ui.mailRole = "all"; ui.mailOwner = ""; ui.mailDept = v; ui.mailF = "reply"; ui.mailLimit = 20; renderView(); window.scrollTo(0, 0); return; }
    if (act === "mail-drill-clear") { ui.mailDept = ""; ui.mailOwner = ""; renderView(); return; }
    if (act === "mail-more") { ui.mailLimit += 20; renderView(); return; }
    if (act === "noise-more") { ui.noiseLimit += 20; renderView(); return; }

    if (act === "open-rules") { openSheet({ k: "rules" }); return; }
    if (act === "myhr-open") { if (!v) return; openSheet({ k: "myhr", n: v }); return; }
    if (act === "myhr-save") { myhrSave(v); return; }
    if (act === "sites-open") { ui.siteEdit = false; ui.siteAdd = false; if (ui.drawer) { ui.drawer = false; renderDrawer(); } openSheet({ k: "sites" }); return; }
    if (act === "kpi-team") { openSheet({ k: "kpi-team", d: el.getAttribute("data-d") }); return; }
    if (act === "kpi-person") { openSheet({ k: "kpi-person", n: el.getAttribute("data-n") }); return; }
    if (act === "kpi-axis") { openSheet({ k: "kpi-axis", n: el.getAttribute("data-n"), key: el.getAttribute("data-k") }); return; }
  });

  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t && t.id === "q") {
      ui.list.q = t.value; ui.list.limit = 40;
      var clr = $("qclr");
      if (clr) clr.hidden = !t.value;
      renderListBody();
      updateListChips();
    }
    if (t && t.id === "mq") {
      ui.mailQ = t.value; ui.mailLimit = 20; ui.noiseLimit = 20;
      var mc = $("mqclr");
      if (mc) mc.hidden = !t.value;
      var mb = $("mailBody");
      if (mb) mb.innerHTML = mailBodyHTML();
    }
    if (t && t.id === "ppq") {
      var q = t.value.trim().toLowerCase();
      Array.prototype.forEach.call(document.querySelectorAll(".sheet .pick-dept"), function (box) {
        var shown = 0;
        Array.prototype.forEach.call(box.querySelectorAll(".pick-person"), function (b) {
          var hit = !q || (b.getAttribute("data-q") || "").indexOf(q) >= 0;
          b.hidden = !hit; if (hit) shown++;
        });
        box.hidden = shown === 0;
      });
    }
    if (t && t.id === "codeInput") { ui.codeErr = ""; var er = $("codeErr"); if (er) er.textContent = ""; }
    if (t && (t.id === "mhLvTotal" || t.id === "mhLvUsed")) {
      var tot = parseFloat(($("mhLvTotal") || {}).value), used = parseFloat(($("mhLvUsed") || {}).value);
      var re = $("mhLvRemain");
      if (re) re.textContent = isNaN(tot) ? "—" : ((isNaN(used) ? tot : Math.round((tot - used) * 10) / 10) + "일");
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && ui.sheet) closeSheet();
  });
  $("scrim").addEventListener("click", closeSheet);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && WHO.ready) { ensureScope(true); pollAlerts(); }
  });
  window.addEventListener("focus", function () { if (WHO.ready) pollAlerts(); });
  window.addEventListener("online", function () { if (WHO.ready) { ensureScope(true); pollAlerts(); } });

  /* ── 실시간 알람 polling (앱이 열려 있는 동안 + 포커스·가시성 복귀) ── */
  function alertSeenLoad(key) {
    try { var o = JSON.parse(ss("alerts_seen:" + key) || "null"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; }
  }
  function alertSeenSave(key) {
    var o = { mail: Object.keys(ALERT.seenMail || {}).slice(-200), appr: Object.keys(ALERT.seenAppr || {}).slice(-200) };
    try { sss("alerts_seen:" + key, JSON.stringify(o)); } catch (e) { /* 무시 */ }
  }
  function pollAlerts(silent) {
    if (window.__STATIC_DEPLOY__) return;
    if (ui.scope === "all" && !S.exec) return;
    if (ui.scope === "team" && !ui.team) return;
    if (ui.scope === "mine" && !ui.me) return;
    var key = alertKey();
    if (ALERT.busy) return;
    ALERT.busy = true;
    fetchJSON("api/alerts?" + scopeQS()).then(function (res) {
      ALERT.busy = false;
      if (res.s === 403) { if (ui.scope === "all") onExecLost(); return; }
      if (res.s !== 200 || !res.j || !res.j.ok) return;
      var j = res.j;
      ALERT.counts = j.counts || {};
      ALERT.items = { mail: j.mail || [], approvals: j.approvals || [], overdue: j.overdue || [] };
      var mailIds = {}, apprIds = {};
      ALERT.items.mail.forEach(function (x) { mailIds[String(x.id)] = 1; });
      ALERT.items.approvals.forEach(function (x) { apprIds[String(x.id)] = 1; });
      if (!ALERT.known || ALERT.key !== key) {
        var saved = alertSeenLoad(key);
        (saved.mail || []).forEach(function (id) { if (mailIds[String(id)]) ALERT.seenMail[String(id)] = 1; });
        (saved.appr || []).forEach(function (id) { if (apprIds[String(id)]) ALERT.seenAppr[String(id)] = 1; });
        // 첫 확인에는 토스트를 띄우지 않고, 현재 있는 항목을 '이미 본 것'으로 둔다.
        Object.keys(mailIds).forEach(function (id) { ALERT.seenMail[id] = 1; });
        Object.keys(apprIds).forEach(function (id) { ALERT.seenAppr[id] = 1; });
        ALERT.known = true; ALERT.key = key;
        alertSeenSave(key);
        // 앱을 닫아둔 동안 쌓인 미열람·승인 대기 건은 다음에 열 때 배너로 먼저 보여 준다(토스트 폭주는 없음).
        var baseN = (ALERT.counts.mail || 0) + (ALERT.counts.approvals || 0);
        /* v2027.3: 첫 로드 요약 배너 제거 — 종 배지와 같은 숫자를 두 번 보여 주지 않는다 */
        renderChrome();
        if (ui.sheet && ui.sheet.k === "alerts") renderSheet(true);
        return;
      }
      var newMail = ALERT.items.mail.filter(function (x) { return !ALERT.seenMail[String(x.id)]; });
      var newAppr = ALERT.items.approvals.filter(function (x) { return !ALERT.seenAppr[String(x.id)]; });
      newMail.forEach(function (x) { ALERT.seenMail[String(x.id)] = 1; });
      newAppr.forEach(function (x) { ALERT.seenAppr[String(x.id)] = 1; });
      if (newMail.length || newAppr.length) alertSeenSave(key);
      if (!silent && (newMail.length || newAppr.length)) {
        var txt = newMail.length ? ("새 메일 " + newMail.length + "통 · " + (newMail[0].subject || "").slice(0, 36)) : ("새 결재 " + newAppr.length + "건 · " + (newAppr[0].title || "").slice(0, 36));
        ui.liveAlert = {
          text: txt, kind: newMail.length ? "mail" : "approval",
          mail_id: newMail.length ? String(newMail[0].id) : "",
          target: newAppr.length && newAppr[0].kind === "kpi_plan" ? "annual-review" : ""
        };
        showToast(txt);
        if (newMail.length) { MAILC = {}; fetchMail(true); }
      }
      renderChrome();
      if (ui.sheet && ui.sheet.k === "alerts") renderSheet(true);
    }).catch(function () { ALERT.busy = false; });
  }
  function startAlertPolling() {
    if (ALERT.timer) return;
    ALERT.timer = setInterval(function () { if (document.visibilityState === "visible") pollAlerts(); }, 45000);
  }

  /* ── 시작 ──────────────────────────────────────────────────── */
  function init() {
    var saved = ss("os_me");
    var savedTeam = ss("os_team") || "";
    var tok = ss("os_exec_tok") || "";
    S.tok = tok;
    var whoP = fetch("api/whoami").then(function (r) { return r.json(); }).catch(function () { return {}; });
    var chkP = tok ? fetch("api/exec/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: tok }) })
      .then(function (r) { return r.json(); }).catch(function () { return { ok: false }; }) : Promise.resolve({ ok: false });
    Promise.all([whoP, chkP]).then(function (arr) {
      var w = arr[0] || {}, ck = arr[1] || {};
      WHO.owner = !!w.owner;
      WHO.ready = true;
      S.exec = !!(ck && ck.ok);
      if (S.tok && !S.exec) { S.tok = ""; ssd("os_exec_tok"); }
      if (saved === null) {
        ui.me = null;
        ui.scope = S.exec ? "all" : "mine";
        renderAll();
        setTimeout(function () { openSheet({ k: "pick", mode: "first" }); }, 40);
        return;
      }
      if (saved === "__exec") {
        if (S.exec) { ui.me = ""; ui.tab = "today"; }
        else { ui.me = null; ssd("os_me"); }
      } else ui.me = saved;
      ui.team = savedTeam;
      if (ui.me === null) { ui.scope = "mine"; } else applyDefaultScope();
      renderAll();
      if (ui.scope === "team" && !ui.team) openSheet({ k: "team" });
      startAlertPolling();
      ensureScope();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
