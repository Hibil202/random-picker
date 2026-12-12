// 골라줘 공통 계산: 공정한 무작위, 섞기, 사다리, 팀 나누기, 숫자 뽑기, 룰렛 각도
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Golla = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  var MAX_ITEMS = 100;

  // 0 이상 n 미만의 정수. 브라우저 암호 난수로 치우침 없이 뽑음
  function rnd(n) {
    if (!(n > 0)) return 0;
    var c = root && root.crypto;
    if (c && c.getRandomValues) {
      var a = new Uint32Array(1);
      var lim = Math.floor(4294967296 / n) * n;
      do { c.getRandomValues(a); } while (a[0] >= lim);
      return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = rnd(i + 1);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // 줄바꿈이나 쉼표로 나눈 항목 목록
  function parseItems(text) {
    return String(text || "")
      .split(/[\n,，]/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length > 0; })
      .slice(0, MAX_ITEMS);
  }

  function pick(arr, k) {
    return shuffle(arr).slice(0, Math.max(0, Math.min(k, arr.length)));
  }

  // 사다리: rows 줄 × (n-1) 칸. 같은 줄에서 가로선이 이웃하지 않음. 이웃한 두 세로줄 사이에 가로선이 최소 1개
  function makeLadder(n, rows) {
    rows = rows || Math.max(8, n * 2);
    var r, c, rungs = [];
    for (r = 0; r < rows; r++) {
      var row = [];
      for (c = 0; c < n - 1; c++) row.push(!row[c - 1] && rnd(5) < 2);
      rungs.push(row);
    }
    for (c = 0; c < n - 1; c++) {
      var has = false;
      for (r = 0; r < rows; r++) if (rungs[r][c]) has = true;
      if (has) continue;
      var free = [];
      for (r = 0; r < rows; r++) if (!rungs[r][c - 1] && !rungs[r][c + 1]) free.push(r);
      if (!free.length) { r = rnd(rows); rungs[r][c - 1] = false; rungs[r][c + 1] = false; free = [r]; }
      rungs[free[rnd(free.length)]][c] = true;
    }
    return rungs;
  }

  // 위 start 번 줄에서 내려가며 지나는 자리. 반환: {end, points:[[col,row],...]}
  function tracePath(rungs, start) {
    var col = start, pts = [[col, -1]];
    for (var r = 0; r < rungs.length; r++) {
      if (rungs[r][col]) { pts.push([col, r]); col++; pts.push([col, r]); }
      else if (col > 0 && rungs[r][col - 1]) { pts.push([col, r]); col--; pts.push([col, r]); }
    }
    pts.push([col, rungs.length]);
    return { end: col, points: pts };
  }

  function ladderResult(rungs, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(tracePath(rungs, i).end);
    return out;
  }

  // 팀 나누기. mode "teams": k팀으로, mode "size": 한 팀 k명씩
  function splitTeams(names, k, mode) {
    var list = shuffle(names);
    var nTeams = mode === "size" ? Math.max(1, Math.ceil(list.length / Math.max(1, k))) : Math.max(1, Math.min(k, list.length));
    var teams = [];
    for (var i = 0; i < nTeams; i++) teams.push([]);
    list.forEach(function (name, i) { teams[i % nTeams].push(name); });
    return teams;
  }

  // 숫자 뽑기
  function pickNumbers(min, max, count, unique) {
    min = Math.ceil(min); max = Math.floor(max); count = Math.floor(count);
    if (!(max >= min) || !(count > 0)) return [];
    var span = max - min + 1;
    if (unique) {
      if (count > span) count = span;
      if (span <= 10000) {
        var all = [];
        for (var v = min; v <= max; v++) all.push(v);
        return pick(all, count);
      }
      var seen = {}, out = [];
      while (out.length < count) { var x = min + rnd(span); if (!seen[x]) { seen[x] = 1; out.push(x); } }
      return out;
    }
    var res = [];
    for (var i = 0; i < count; i++) res.push(min + rnd(span));
    return res;
  }

  function lotto() {
    var seven = pickNumbers(1, 45, 7, true);
    var main = seven.slice(0, 6).sort(function (a, b) { return a - b; });
    return { main: main, bonus: seven[6] };
  }

  // 룰렛: 첫 칸은 12시 방향에서 시계 방향으로 시작, 바늘은 12시. 바퀴를 시계 방향으로 rot(라디안) 돌렸을 때 바늘 아래 칸
  var TAU = Math.PI * 2;
  function wheelIndex(rot, n) {
    var seg = TAU / n;
    var a = ((-rot % TAU) + TAU) % TAU;
    return Math.min(n - 1, Math.floor(a / seg));
  }

  // idx 칸이 바늘 아래 오도록 하는 최종 회전값 (현재 값보다 spins 바퀴 이상 더)
  function targetRotation(current, idx, n, spins, jitter) {
    var seg = TAU / n;
    var j = typeof jitter === "number" ? jitter : 0.5;
    var want = TAU - (idx + 0.15 + 0.7 * j) * seg; // 칸 가장자리 15%는 피함
    var base = current - (current % TAU) + spins * TAU;
    var t = base + want;
    while (t < current + spins * TAU) t += TAU;
    return t;
  }

  return {
    rnd: rnd, shuffle: shuffle, parseItems: parseItems, pick: pick,
    makeLadder: makeLadder, tracePath: tracePath, ladderResult: ladderResult,
    splitTeams: splitTeams, pickNumbers: pickNumbers, lotto: lotto,
    wheelIndex: wheelIndex, targetRotation: targetRotation, MAX_ITEMS: MAX_ITEMS
  };
});
