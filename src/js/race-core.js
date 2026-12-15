// 골라줘 구슬 레이스: 코스와 물리 (Matter.js 사용). 브라우저와 node 시험에서 함께 씀
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GollaRace = api;
})(typeof self !== "undefined" ? self : this, function () {
  var W = 360;            // 코스 폭 (월드 단위)
  var FINISH = 5200;      // 결승선 높이 (약 2배로 확장)
  var STEP = 1000 / 120;  // 물리 한 걸음(ms)
  var VMAX = 11;          // 공 최고 속도

  function create(M, opts) {
    var Bodies = M.Bodies, Body = M.Body, Composite = M.Composite, Events = M.Events;
    var rand = opts.rand || Math.random;
    var n = opts.names.length;
    var R = n <= 8 ? 10 : n <= 14 ? 9 : n <= 22 ? 8 : 7;
    var engine = M.Engine.create({ positionIterations: 8, velocityIterations: 6 });
    engine.gravity.y = 0.78;
    var world = engine.world;
    var shapes = [];      // 그리기용 정적 모양
    var movers = [];      // 움직이는 장애물
    var sensors = [];     // 부스터·구멍
    var bumpers = [];
    var t = 0;            // 경과 시간(ms)

    var STATIC = { isStatic: true, friction: 0.02, restitution: 0.25 };
    function add(b) { Composite.add(world, b); return b; }
    function seg(x1, y1, x2, y2, th, kind) {
      th = th || 10;
      var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
      var b = add(Bodies.rectangle((x1 + x2) / 2, (y1 + y2) / 2, len + th, th,
        Object.assign({}, STATIC, { angle: Math.atan2(dy, dx), chamfer: { radius: th / 2 - 0.5 } })));
      shapes.push({ k: kind || "seg", x1: x1, y1: y1, x2: x2, y2: y2, th: th });
      return b;
    }
    function peg(x, y, r) {
      add(Bodies.circle(x, y, r, Object.assign({}, STATIC, { restitution: 0.4 })));
      shapes.push({ k: "peg", x: x, y: y, r: r });
    }
    function bumper(x, y, r) {
      var b = add(Bodies.circle(x, y, r, Object.assign({}, STATIC, { restitution: 0.9, label: "bumper" })));
      var o = { k: "bumper", x: x, y: y, r: r, hit: 0, body: b };
      shapes.push(o); bumpers.push(o);
    }
    function windmill(x, y, r, w, arms) {
      var parts = [];
      for (var i = 0; i < (arms || 2); i++) {
        parts.push(Bodies.rectangle(x, y, r * 2, 10, { angle: Math.PI * i / (arms || 2), chamfer: { radius: 4.5 } }));
      }
      var b = Body.create({ parts: parts, isStatic: true, friction: 0.05, restitution: 0.3 });
      Body.setAngle(b, rand() * Math.PI);
      add(b);
      movers.push({ k: "mill", body: b, w: w, x: x, y: y, r: r, arms: arms || 2 });
    }
    function paddle(x0, x1, y, len, period) {
      var b = add(Bodies.rectangle((x0 + x1) / 2, y, len, 10, Object.assign({}, STATIC, { chamfer: { radius: 4.5 } })));
      movers.push({ k: "paddle", body: b, x0: x0, x1: x1, y: y, len: len, period: period, ph: rand() * Math.PI * 2 });
    }
    function seesaw(x, y, len) {
      var b = add(Bodies.rectangle(x, y, len, 10, { friction: 0.05, frictionAir: 0.04, density: 0.004, chamfer: { radius: 4.5 } }));
      Body.setAngle(b, (rand() - 0.5) * 0.5);
      add(M.Constraint.create({ pointA: { x: x, y: y }, bodyB: b, pointB: { x: 0, y: 0 }, length: 0, stiffness: 1 }));
      movers.push({ k: "seesaw", body: b, x: x, y: y, len: len });
      shapes.push({ k: "pivot", x: x, y: y });
    }
    // 진자 망치: 축에 매달린 망치가 좌우로 크게 흔들리며 공을 쳐 냄
    function hammer(px, py, len, hr, amp, period) {
      var rod = Bodies.rectangle(px, py + len / 2, 10, len, { chamfer: { radius: 4.5 } });
      var head = Bodies.rectangle(px, py + len, hr * 2.6, hr * 1.7, { chamfer: { radius: 8 }, label: "hammer" });
      var b = Body.create({ parts: [rod, head], isStatic: true, friction: 0.02, restitution: 0.55, label: "hammer" });
      add(b);
      var m = { k: "hammer", body: b, x: px, y: py, len: len, hr: hr, amp: amp, period: period, ph: rand() * Math.PI * 2, ang: 0 };
      b.mover = m;
      movers.push(m);
      shapes.push({ k: "pivot", x: px, y: py, big: 1 });
      return m;
    }
    function booster(x1, y1, x2, y2, power) {
      var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
      sensors.push({ k: "boost", x1: x1, y1: y1, x2: x2, y2: y2, ux: dx / len, uy: dy / len, len: len, power: power });
    }
    function jump(x, y, dir) {
      sensors.push({ k: "jump", x: x, y: y, dir: dir, r: 16 });
    }
    function portal(x, y, r, tx, ty, kind) {
      sensors.push({ k: "portal", x: x, y: y, r: r, tx: tx, ty: ty, kind: kind });
    }

    // ---- 벽 ----
    seg(0, -400, 0, FINISH + 200, 16, "wall");
    seg(W, -400, W, FINISH + 200, 16, "wall");

    // ---- 출발 상자와 문 ----
    var gate = add(Bodies.rectangle(W / 2, 168, W, 10, Object.assign({}, STATIC)));
    shapes.push({ k: "gate", y: 168, body: gate });
    // 깔때기
    seg(8, 190, 132, 246); seg(352, 190, 228, 246);

    // ---- 1. 핀볼 숲: 못 + 범퍼 ----
    var bump1 = [[108, 418], [252, 418], [180, 546]];
    function nearBump(list, x, y) { return list.some(function (q) { var dx = q[0] - x, dy = q[1] - y; return dx * dx + dy * dy < 30 * 30; }); }
    for (var row = 0; row < 12; row++) {
      var y = 290 + row * 32, off = row % 2 ? 20 : 0;
      for (var x = 40 + off; x <= 320; x += 40) if (!nearBump(bump1, x, y)) peg(x, y, 4.5);
    }
    bump1.forEach(function (q) { bumper(q[0], q[1], 15); });

    // ---- 2. 큰 풍차 ----
    seg(8, 690, 130, 752); seg(352, 690, 230, 752);
    windmill(180, 842, 80, 0.034, 2);
    bumper(48, 915, 12); bumper(312, 915, 12);

    // ---- 3. 지그재그 미끄럼틀: 부스터 + 점프대 ----
    seg(8, 970, 290, 1040); jump(286, 1028, 1);
    booster(60, 983, 220, 1023, 0.9);
    seg(352, 1100, 70, 1170); jump(74, 1158, -1);
    booster(300, 1113, 140, 1153, 0.9);
    seg(8, 1230, 290, 1300); jump(286, 1288, 1);
    bumper(150, 1222, 9);
    seg(352, 1360, 70, 1430); jump(74, 1418, -1);
    booster(310, 1370, 150, 1410, 1.1);

    // ---- 4. 갈림길: 왼쪽 회전 막대 / 오른쪽 범퍼 ----
    seg(8, 1452, 128, 1492); seg(352, 1452, 232, 1492);
    add(Bodies.fromVertices(180, 1560, [[{ x: 180, y: 1530 }, { x: 214, y: 1578 }, { x: 146, y: 1578 }]], Object.assign({}, STATIC, { restitution: 0.4 })));
    shapes.push({ k: "wedge", pts: [[180, 1530], [214, 1578], [146, 1578]] });
    seg(180, 1578, 180, 1820, 8);
    windmill(92, 1640, 50, 0.07, 2);
    windmill(92, 1760, 50, -0.07, 3);
    bumper(226, 1625, 14); bumper(312, 1662, 14); bumper(240, 1720, 14); bumper(310, 1775, 12);

    // ---- 5. 쌍둥이 풍차 ----
    seg(8, 1845, 140, 1905); seg(352, 1845, 220, 1905);
    windmill(110, 1995, 62, 0.045, 2);
    windmill(250, 1995, 62, -0.045, 2);

    // ---- 6. 시소 ----
    seg(8, 2085, 90, 2120); seg(352, 2085, 270, 2120);
    seesaw(180, 2170, 150);
    peg(60, 2210, 6); peg(300, 2210, 6);

    // ---- 7. 핀볼 숲 2 + 움직이는 막대 ----
    for (var r2 = 0; r2 < 5; r2++) {
      var y2 = 2250 + r2 * 36, o2 = r2 % 2 ? 24 : 0;
      for (var x2 = 40 + o2; x2 <= 320; x2 += 48) if (!nearBump([[84, 2318], [276, 2318]], x2, y2)) peg(x2, y2, 5);
    }
    bumper(84, 2318, 13); bumper(276, 2318, 13);
    paddle(70, 290, 2430, 90, 2600);

    // ---- 8. 더블 햄머 게이트 (좌우 엇박자 진자 망치) ----
    hammer(120, 2610, 76, 16, 0.95, 1450);
    hammer(240, 2750, 76, 16, 0.95, 1650);
    bumper(48, 2720, 12); bumper(312, 2840, 12);

    // ---- 9. 3연속 스핀 룰렛 존 (4날·3날 풍차) ----
    seg(8, 2940, 115, 2985); seg(352, 2940, 245, 2985);
    windmill(180, 3060, 56, 0.048, 4);
    windmill(96, 3210, 56, -0.055, 3);
    windmill(264, 3210, 56, 0.055, 3);
    peg(180, 3250, 7);
    bumper(46, 3140, 11); bumper(314, 3140, 11);

    // ---- 10. 시소 릴레이 & 슈퍼 점프 캐년 ----
    seesaw(105, 3410, 126);
    peg(180, 3460, 6);
    seesaw(255, 3510, 126);
    seg(8, 3590, 260, 3665); jump(254, 3652, 1);
    booster(45, 3600, 215, 3650, 1.25);
    seg(352, 3720, 100, 3795); jump(106, 3782, -1);
    booster(315, 3730, 145, 3780, 1.25);

    // ---- 11. 갈림길 아레나: 왼쪽 무빙 패들+범퍼 / 오른쪽 4날 풍차+범퍼 ----
    seg(8, 3840, 126, 3882); seg(352, 3840, 234, 3882);
    add(Bodies.fromVertices(180, 3915, [[{ x: 180, y: 3885 }, { x: 214, y: 3933 }, { x: 146, y: 3933 }]], Object.assign({}, STATIC, { restitution: 0.4 })));
    shapes.push({ k: "wedge", pts: [[180, 3885], [214, 3933], [146, 3933]] });
    seg(180, 3933, 180, 4200, 8);
    bumper(55, 3965, 12); bumper(135, 3995, 12); bumper(95, 4125, 13);
    paddle(40, 142, 4050, 56, 1900);
    windmill(270, 4025, 54, -0.06, 4);
    bumper(235, 4145, 12); bumper(305, 4165, 12);

    // ---- 12. 파이널 믹서: 핀볼 + 쌍둥이 무빙 패들 ----
    seg(8, 4290, 130, 4345); seg(352, 4290, 230, 4345);
    for (var r3 = 0; r3 < 4; r3++) {
      var y3 = 4405 + r3 * 38, o3 = r3 % 2 ? 22 : 0;
      for (var x3 = 42 + o3; x3 <= 318; x3 += 46) if (!nearBump([[90, 4460], [270, 4460], [180, 4550]], x3, y3)) peg(x3, y3, 5);
    }
    bumper(90, 4460, 13); bumper(270, 4460, 13); bumper(180, 4550, 15);
    paddle(55, 295, 4640, 82, 2100);
    paddle(65, 305, 4725, 82, 1750);

    // ---- 13. 최후의 심판: 빅 진자 망치 → 부스터 깔때기 → 결승 ----
    hammer(180, 4815, 88, 19, 1.05, 1350);
    seg(8, 4985, 142, 5065); booster(30, 4995, 125, 5052, 1.3);
    seg(352, 4985, 218, 5065); booster(330, 4995, 235, 5052, 1.3);

    // ---- 공 ----
    var order = opts.order || opts.names.map(function (_, i) { return i; });
    var balls = [];
    var cols = Math.max(4, Math.floor((W - 40) / (R * 2 + 6)));
    order.forEach(function (who, k) {
      var cx = 24 + R + (k % cols) * (R * 2 + 6) + rand() * 4;
      var cy = 150 - R - Math.floor(k / cols) * (R * 2 + 5) - rand() * 3;
      var b = Bodies.circle(Math.min(cx, W - 12 - R), cy, R, { restitution: 0.32, friction: 0.01, frictionAir: 0.006, density: 0.002, label: "ball" });
      b.who = who;
      add(b);
      balls.push({ who: who, body: b, done: false, place: 0, best: cy, still: 0, nudges: 0, backUsed: false, warped: 0, trail: [] });
    });

    var finished = [];
    var escapes = 0;
    var started = false;
    var hits = [];

    Events.on(engine, "collisionStart", function (ev) {
      ev.pairs.forEach(function (p) {
        var a = p.bodyA, b = p.bodyB;
        var bump = a.label === "bumper" ? a : b.label === "bumper" ? b : null;
        var ball = a.label === "ball" ? a : b.label === "ball" ? b : null;
        if (bump && ball) {
          var dx = ball.position.x - bump.position.x, dy = ball.position.y - bump.position.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
          Body.setVelocity(ball, { x: ball.velocity.x + dx / d * 3.2, y: ball.velocity.y + dy / d * 3.2 });
          bumpers.forEach(function (o) { if (o.body === bump) o.hit = t; });
          hits.push({ k: "bump", x: bump.position.x, y: bump.position.y });
        }
        var ham = a.label === "hammer" || (a.parent && a.parent.label === "hammer") ? a : b.label === "hammer" || (b.parent && b.parent.label === "hammer") ? b : null;
        if (ham && ball && t - (ball.smashed || -9999) > 500) {
          ball.smashed = t;
          var hm = ham.mover || (ham.parent && ham.parent.mover) || movers.filter(function (o) { return o.k === "hammer"; })[0];
          var sp = Math.abs(hm.body.angularVelocity) * hm.len;
          if (sp > 0.8) {
            var dir = hm.body.angularVelocity > 0 ? -1 : 1; // 망치가 움직이는 쪽으로 날려 보냄
            Body.setVelocity(ball, { x: ball.velocity.x + dir * (1.5 + sp * 0.6), y: ball.velocity.y - 1.5 - rand() * 2 });
            hits.push({ k: "smash", x: ball.position.x, y: ball.position.y, who: ball.who });
          }
        }
      });
    });

    function open() {
      if (started) return;
      started = true;
      Composite.remove(world, gate);
      shapes = shapes.filter(function (s) { return s.k !== "gate"; });
    }

    function moveMovers(dt) {
      var k = dt / (1000 / 60);
      movers.forEach(function (m) {
        if (m.k === "mill") {
          Body.setAngle(m.body, m.body.angle + m.w * k);
          Body.setAngularVelocity(m.body, m.w * k);
        } else if (m.k === "paddle") {
          var s = (Math.sin(t / m.period * Math.PI * 2 + m.ph) + 1) / 2;
          var nx = m.x0 + (m.x1 - m.x0) * s;
          var vx = nx - m.body.position.x;
          Body.setPosition(m.body, { x: nx, y: m.y });
          Body.setVelocity(m.body, { x: vx / k, y: 0 });
        } else if (m.k === "seesaw") {
          var lim = 0.42;
          if (m.body.angle > lim) { Body.setAngle(m.body, lim); Body.setAngularVelocity(m.body, Math.min(0, m.body.angularVelocity)); }
          if (m.body.angle < -lim) { Body.setAngle(m.body, -lim); Body.setAngularVelocity(m.body, Math.max(0, m.body.angularVelocity)); }
        } else if (m.k === "hammer") {
          var a = m.amp * Math.sin(t / m.period * Math.PI * 2 + m.ph);
          var da = a - m.ang;
          Body.rotate(m.body, da, { x: m.x, y: m.y });
          Body.setAngularVelocity(m.body, da / k);
          // 회전으로 생긴 무게중심 이동을 속도로 알려 줘야 공이 제대로 튕김
          var c = m.body.position, ox = c.x - m.x, oy = c.y - m.y;
          Body.setVelocity(m.body, { x: -oy * da / k, y: ox * da / k });
          m.ang = a;
        }
      });
    }

    function sense(B) {
      var p = B.body.position;
      sensors.forEach(function (s) {
        if (s.k === "boost") {
          // 선분과 가까우면 진행 방향으로 밀어 줌
          var ax = p.x - s.x1, ay = p.y - s.y1, proj = ax * s.ux + ay * s.uy;
          if (proj < 0 || proj > s.len) return;
          var px = ax - proj * s.ux, py = ay - proj * s.uy;
          if (px * px + py * py < (R + 9) * (R + 9) && py < 0) {
            Body.setVelocity(B.body, { x: B.body.velocity.x + s.ux * s.power * 0.25, y: B.body.velocity.y + s.uy * s.power * 0.25 });
            s.hit = t;
          }
        } else if (s.k === "jump") {
          var jx = p.x - s.x, jy = p.y - s.y;
          if (jx * jx + jy * jy > (s.r + R) * (s.r + R) || t - (B.jumped || -9999) < 600) return;
          B.jumped = t;
          Body.setVelocity(B.body, { x: s.dir * (3 + rand() * 1.5), y: -4.5 - rand() * 2 });
          s.hit = t;
          hits.push({ k: "jump", x: s.x, y: s.y });
        } else if (s.k === "portal") {
          var dx = p.x - s.x, dy = p.y - s.y;
          if (dx * dx + dy * dy > (s.r + R * 0.6) * (s.r + R * 0.6)) return;
          if (s.kind === "back") { if (B.backUsed) return; B.backUsed = true; if (rand() < 0.45) return; }
          if (t - B.warped < 800) return;
          B.warped = t;
          hits.push({ k: "warp", x: s.x, y: s.y, tx: s.tx, ty: s.ty, who: B.who, kind: s.kind });
          Body.setPosition(B.body, { x: s.tx + (rand() - 0.5) * 30, y: s.ty });
          Body.setVelocity(B.body, { x: (rand() - 0.5) * 2, y: 1 });
          B.best = Math.min(B.best, s.ty);
          s.hit = t;
        }
      });
    }

    function step() {
      t += STEP;
      moveMovers(STEP);
      M.Engine.update(engine, STEP);
      for (var i = 0; i < balls.length; i++) {
        var B = balls[i];
        if (B.done) continue;
        var b = B.body, p = b.position;
        var sp = Body.getSpeed(b);
        if (sp > VMAX) Body.setSpeed(b, VMAX);
        sense(B);
        // 코스 밖으로 나가면 가까운 위쪽으로 되돌림
        if (p.x < 8 || p.x > W - 8 || p.y < -500 || p.y > FINISH + 150 || isNaN(p.x)) {
          escapes++;
          Body.setPosition(b, { x: 120 + rand() * 120, y: Math.max(260, Math.min(p.y, FINISH) - 60) });
          Body.setVelocity(b, { x: 0, y: 0 });
        }
        if (p.y >= FINISH) {
          B.done = true; B.place = finished.length + 1; B.time = t;
          finished.push(B.who);
          Composite.remove(world, b);
          continue;
        }
        // 끼임 감지: 1.2초 이상 못 내려가면 안쪽으로 튕기고, 계속 막히면 바로 아래 중앙으로 빼냄
        if (started) {
          if (p.y > B.best + 8) { B.best = p.y; B.still = 0; B.nudges = 0; }
          else B.still += STEP;
          if (B.still > 1200) {
            B.still = 0; B.nudges++;
            var toCenter = p.x < W / 2 ? 1 : -1;
            Body.setVelocity(b, { x: toCenter * (3.5 + rand() * 2.5), y: -3.2 - rand() * 1.5 });
            if (B.nudges >= 2) {
              var nx = Math.max(48, Math.min(W - 48, p.x + toCenter * 38 + (rand() - 0.5) * 20));
              Body.setPosition(b, { x: nx, y: p.y + 18 });
              Body.setVelocity(b, { x: toCenter * 1.5, y: 2 });
            }
          }
        }
      }
    }

    function standings() {
      var live = balls.filter(function (B) { return !B.done; }).sort(function (a, b) { return b.body.position.y - a.body.position.y; });
      return finished.concat(live.map(function (B) { return B.who; }));
    }

    return {
      W: W, FINISH: FINISH, STEP: STEP, R: R,
      engine: engine, balls: balls, shapes: shapes, movers: movers, sensors: sensors, bumpers: bumpers,
      open: open, step: step, standings: standings,
      finished: finished,
      escapes: function () { return escapes; },
      time: function () { return t; },
      started: function () { return started; },
      takeHits: function () { var h = hits; hits = []; return h; }
    };
  }

  return { create: create, W: W, FINISH: FINISH, STEP: STEP };
});
