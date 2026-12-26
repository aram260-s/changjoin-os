/* 창조인 업무 OS — GitHub Pages 정적 미리보기 (v2027.23 · 강한 접근 코드판).
   평문 데이터는 이 파일과 snapshot.js에 없다. 접근 코드로 AES-GCM 복호화가 성공해야만
   app.js를 불러오고, 화면은 읽기 전용 스냅샷을 fetch 심으로 읽는다.
   저장(POST)은 하지 않는다 — 이 링크는 보기 전용이다. */
(function () {
  "use strict";
  var ENC = window.__OS_SNAPSHOT_ENC__ || {};
  var READONLY = "외부 읽기용 링크에서는 저장되지 않습니다(보기 전용)";
  var EXEC_TOKEN = "static-enc-session";
  var MAX_FAIL = 5, LOCK_MS = 300000, MIN_LEN = 8;
  var SNAP = null, unlocked = false, fails = 0, lockUntil = 0;
  var booted = false;
  window.__STATIC_DEPLOY__ = true;
  window.__STATIC_READONLY_MSG__ = READONLY;

  function b64(s) {
    var bin = atob(s), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  function decrypt(code) {
    if (!window.crypto || !window.crypto.subtle) return Promise.reject(new Error("이 브라우저에서는 암호화 미리보기를 열 수 없어요."));
    var te = new TextEncoder();
    return crypto.subtle.importKey("raw", te.encode(String(code || "")), "PBKDF2", false, ["deriveKey"])
      .then(function (baseKey) {
        return crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: b64(ENC.salt), iterations: ENC.iter || 600000, hash: "SHA-256" },
          baseKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      }).then(function (key) {
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(ENC.iv), tagLength: 128 }, key, b64(ENC.ct));
      }).then(function (buf) {
        return JSON.parse(new TextDecoder().decode(buf));
      });
  }

  function jsonRes(obj, status) {
    return Promise.resolve(new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    }));
  }
  function parseBody(init) {
    try {
      if (!init || init.body == null) return {};
      if (typeof init.body === "string") return JSON.parse(init.body);
      if (typeof init.body === "object") return init.body;
    } catch (e) {}
    return {};
  }
  function headerToken(init) {
    try {
      var h = init && init.headers;
      if (!h) return "";
      if (typeof h.get === "function") return h.get("X-Exec-Token") || "";
      for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k) && k.toLowerCase() === "x-exec-token") return h[k] || "";
    } catch (e) {}
    return "";
  }
  function teamAllowed(team, me, init) {
    if (headerToken(init) === EXEC_TOKEN) return true;
    var org = (SNAP && SNAP.load && SNAP.load.org) || {};
    var ppl = org.people || [];
    for (var i = 0; i < ppl.length; i++) {
      var p = ppl[i];
      if (p.n !== me || !p.lead) continue;
      if (p.d === team) return true;
      if (me === "심인섭" && ["제작시공팀", "개발기획팀", "행사기획팀"].indexOf(team) >= 0) return true;
    }
    return false;
  }
  var origFetch = window.fetch ? window.fetch.bind(window) : null;

  window.fetch = function (input, init) {
    var raw = (typeof input === "string") ? input : ((input && input.url) || "");
    var u;
    try { u = new URL(raw, window.location.href); } catch (e) { return jsonRes({ ok: false, error: READONLY }, 400); }
    var m = u.pathname.match(/\/api\/(.+)$/);
    if (!m) return origFetch ? origFetch(input, init) : jsonRes({ ok: false, error: "no network" }, 400);
    var ep = m[1].replace(/\/+$/, "");
    var method = String((init && init.method) || "GET").toUpperCase();

    if (ep === "whoami") return jsonRes({ ok: true, role: "member", owner: false, exec: unlocked });
    if (ep === "exec/check") {
      var b0 = parseBody(init);
      return jsonRes({ ok: !!(unlocked && b0 && b0.token === EXEC_TOKEN) });
    }
    if (ep === "exec/unlock") {
      var b = parseBody(init) || {};
      var code = String(b.code || "").trim();
      var now = Date.now();
      if (lockUntil > now) return jsonRes({ ok: false, error: "locked", retry_after: Math.ceil((lockUntil - now) / 1000) }, 429);
      if (code.length < MIN_LEN) {
        fails += 1;
        return jsonRes({ ok: false, error: "wrong", left: Math.max(0, MAX_FAIL - fails) }, 403);
      }
      return decrypt(code).then(function (snap) {
        SNAP = snap; unlocked = true; fails = 0;
        window.initialData = SNAP.load || window.initialData;
        return jsonRes({ ok: true, token: EXEC_TOKEN, ttl: 43200 });
      }).catch(function () {
        fails += 1;
        if (fails >= MAX_FAIL) { lockUntil = Date.now() + LOCK_MS; fails = 0; return jsonRes({ ok: false, error: "locked", retry_after: LOCK_MS / 1000 }, 429); }
        return jsonRes({ ok: false, error: "wrong", left: MAX_FAIL - fails }, 403);
      });
    }
    if (method !== "GET") return jsonRes({ ok: false, code: "read_only", error: READONLY }, 200);
    if (!unlocked || !SNAP) return jsonRes({ ok: false, code: "locked", error: "접근 코드를 먼저 넣어 주세요." }, 403);

    if (ep === "load") return jsonRes(SNAP.load || {});
    if (ep === "health") return jsonRes({ ok: true, today: (SNAP.meta || {}).today || "" });
    if (ep === "alerts") return jsonRes({ ok: true, server_time: "", synced_at: "", counts: { mail: 0, overdue: 0, approvals: 0 }, mail: [], approvals: [], overdue: [] });
    if (ep === "exec") {
      if (headerToken(init) !== EXEC_TOKEN) return jsonRes({ ok: false, code: "exec_only", error: "회사 전체는 임원만 볼 수 있어요." }, 403);
      return jsonRes(SNAP.exec.all);
    }
    var scope = u.searchParams.get("scope") || "all";
    var team = u.searchParams.get("team") || "";
    var me = u.searchParams.get("me") || "";
    if (ep === "annual") {
      var ak;
      if (scope === "all") { if (headerToken(init) !== EXEC_TOKEN) return jsonRes({ ok: false, code: "exec_only", error: "회사 전체는 임원만 볼 수 있어요." }, 403); ak = "all"; }
      else if (scope === "team") {
        if (!teamAllowed(team, me, init)) return jsonRes({ ok: false, code: "leader_only", error: "팀 KPI는 팀장·임원만 볼 수 있어요." }, 403);
        ak = "team:" + team + "|me:" + me;
      }
      else ak = "mine:" + me;
      var aj = (SNAP.annual || {})[ak];
      if (!aj) return jsonRes({ ok: false, code: "not_in_snapshot", error: "미리보기 스냅샷에 없는 범위예요." }, 404);
      return jsonRes(aj);
    }
    var TABLES = { data: SNAP.data, mail: SNAP.mail, kpi: SNAP.kpi, league: SNAP.kpi, coach: SNAP.coach, myhr: SNAP.myhr };
    var table = TABLES[ep];
    if (!table) return jsonRes({ ok: false, error: "not found" }, 404);
    if (scope === "all" && headerToken(init) !== EXEC_TOKEN) return jsonRes({ ok: false, code: "exec_only", error: "회사 전체는 임원만 볼 수 있어요." }, 403);
    if (scope === "team" && !teamAllowed(team, me, init)) return jsonRes({ ok: false, code: "leader_only", error: "팀 전체는 팀장·임원만 볼 수 있어요." }, 403);
    var key;
    if (scope === "all") key = "all";
    else if (scope === "team") key = (ep === "coach") ? ("team:" + team + "|me:" + me) : ("team:" + team);
    else key = "mine:" + me;
    var payload = table[key];
    if (!payload) return jsonRes({ ok: false, code: "not_in_snapshot", error: "미리보기 스냅샷에 없는 범위예요." }, 404);
    return jsonRes(payload);
  };

  function startApp() {
    if (booted) return;
    booted = true;
    window.initialData = SNAP.load;
    var s = document.createElement("script");
    s.src = "app.js";
    s.onload = function () { document.body.classList.remove("static-locked"); };
    document.body.appendChild(s);
  }

  function initGate() {
    var form = document.getElementById("sgForm"), inp = document.getElementById("sgCode"), err = document.getElementById("sgErr"), btn = document.getElementById("sgGo");
    document.body.classList.add("static-locked");
    if (!form) { startApp(); return; }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var code = String(inp.value || "").trim();
      if (code.length < MIN_LEN) { err.textContent = "접근 코드를 넣어 주세요."; inp.focus(); return; }
      var now = Date.now();
      if (lockUntil > now) { err.textContent = "잠시 후 다시 시도해 주세요 (" + Math.ceil((lockUntil - now) / 1000) + "초)"; return; }
      btn.disabled = true; err.textContent = "암호화된 미리보기를 여는 중…";
      decrypt(code).then(function (snap) {
        SNAP = snap; unlocked = true; fails = 0;
        try { sessionStorage.setItem("os_exec_tok", EXEC_TOKEN); sessionStorage.setItem("os_me", "__exec"); } catch (e2) {}
        var gate = document.getElementById("staticGate");
        if (gate) gate.hidden = true;
        startApp();
      }).catch(function () {
        fails += 1; btn.disabled = false; inp.value = ""; inp.focus();
        if (fails >= MAX_FAIL) { lockUntil = Date.now() + LOCK_MS; fails = 0; err.textContent = "5회 틀렸어요. 5분 뒤 다시 시도해 주세요."; return; }
        err.textContent = "접근 코드가 맞지 않아요. " + (MAX_FAIL - fails) + "번 남았어요.";
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initGate);
  else initGate();
})();
