// node tests/core.test.js
const assert = require("assert");
const G = require("../src/js/core.js");
let n = 0;
function t(name, fn) { fn(); n++; }

t("parseItems", () => {
  assert.deepStrictEqual(G.parseItems(" 짜장면\n짬뽕, 탕수육\n\n ,볶음밥 "), ["짜장면", "짬뽕", "탕수육", "볶음밥"]);
  assert.strictEqual(G.parseItems(Array(150).fill("a").join("\n")).length, 100);
});

t("rnd 범위와 고른 분포", () => {
  const c = [0, 0, 0];
  for (let i = 0; i < 30000; i++) { const v = G.rnd(3); assert(v >= 0 && v < 3); c[v]++; }
  c.forEach(x => assert(Math.abs(x - 10000) < 600, "치우침 " + c));
});

t("shuffle 원소 보존", () => {
  const a = [1, 2, 3, 4, 5, 6, 7];
  for (let i = 0; i < 50; i++) assert.deepStrictEqual(G.shuffle(a).sort(), a);
});

t("사다리: 이웃 가로선 없음, 모든 칸 최소 1개, 결과는 순열", () => {
  for (let n = 2; n <= 12; n++) for (let k = 0; k < 40; k++) {
    const L = G.makeLadder(n);
    L.forEach(row => row.forEach((v, c) => { if (v) assert(!row[c + 1], "이웃 가로선"); }));
    for (let c = 0; c < n - 1; c++) assert(L.some(row => row[c]), "빈 칸 " + c);
    const res = G.ladderResult(L, n);
    assert.deepStrictEqual(res.slice().sort((a, b) => a - b), [...Array(n).keys()]);
  }
});

t("사다리 경로 수동 확인", () => {
  const L = [[true, false], [false, true], [true, false]];
  // 0 -> 1 -> 2 -> 2 ; 1 -> 0 -> 0 -> 1 ; 2 -> 2 -> 1 -> 0
  assert.deepStrictEqual(G.ladderResult(L, 3), [2, 1, 0]);
});

t("팀 나누기", () => {
  const names = ["a", "b", "c", "d", "e", "f", "g"];
  const t3 = G.splitTeams(names, 3, "teams");
  assert.strictEqual(t3.length, 3);
  assert.deepStrictEqual(t3.flat().sort(), names);
  assert(Math.max(...t3.map(x => x.length)) - Math.min(...t3.map(x => x.length)) <= 1);
  const s2 = G.splitTeams(names, 2, "size");
  assert.strictEqual(s2.length, 4);
  assert.strictEqual(G.splitTeams(["a", "b"], 5, "teams").length, 2);
});

t("숫자 뽑기", () => {
  for (let i = 0; i < 200; i++) {
    const r = G.pickNumbers(1, 10, 10, true);
    assert.deepStrictEqual(r.slice().sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  }
  assert.strictEqual(G.pickNumbers(1, 3, 9, true).length, 3);
  assert.strictEqual(G.pickNumbers(1, 3, 9, false).length, 9);
  assert.deepStrictEqual(G.pickNumbers(5, 1, 3, true), []);
  const big = G.pickNumbers(1, 1e7, 50, true);
  assert.strictEqual(new Set(big).size, 50);
  const L = G.lotto();
  assert.strictEqual(L.main.length, 6);
  assert(!L.main.includes(L.bonus));
  [...L.main, L.bonus].forEach(x => assert(x >= 1 && x <= 45));
});

t("룰렛 각도 → 칸 (목표 회전이 그 칸에 멈춤)", () => {
  assert.strictEqual(G.wheelIndex(0.01, 4), 3);
  assert.strictEqual(G.wheelIndex(-0.01, 4), 0);
  for (let n = 2; n <= 30; n++) for (let i = 0; i < n; i++) for (const j of [0, 0.5, 1]) {
    const cur = Math.random() * 100;
    const tr = G.targetRotation(cur, i, n, 5, j);
    assert(tr >= cur + 5 * Math.PI * 2 - 1e-9);
    assert.strictEqual(G.wheelIndex(tr, n), i, `n=${n} i=${i}`);
  }
});

console.log("통과: " + n + "개 묶음");
