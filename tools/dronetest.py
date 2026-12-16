#!/usr/bin/env python3
"""드론 레이스 검증: 여러 명 레이스를 돌려 완주·충돌·카메라 구도를 확인하고 스크린샷을 남긴다.

서버:  python3 tools/dronetest.py --serve dist            (로컬 dist 를 띄워 검증)
실서버: python3 tools/dronetest.py --url https://hibil202.github.io/random-picker/drone-race/
옵션:  --n 30  --shots  --tag 이름
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading
import time

from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--url", default="")
ap.add_argument("--serve", default="")
ap.add_argument("--n", type=int, default=30)
ap.add_argument("--shots", action="store_true")
ap.add_argument("--tag", default="run")
ap.add_argument("--out", default="/workspace/downloads/drone-race-2026-12-16")
ap.add_argument("--wait", type=int, default=170)
ap.add_argument("--raw", action="store_true", help="디버그 훅 없이도 측정(스크린샷 전용)")
args = ap.parse_args()

NAMES = ["민준", "서연", "도윤", "하은", "지호", "수아", "예준", "지유", "시우", "서윤",
         "주원", "하린", "지훈", "채원", "건우", "지아", "우진", "윤서", "선우", "다은",
         "연우", "수빈", "유준", "예린", "정우", "소율", "승현", "가은", "준서", "나윤"]

PROBE = """() => {
  const d = window.__droneRace;
  if (!d) return {err: 'no debug hook'};
  const sim = d.sim(); if (!sim) return {err: 'no sim'};
  const cam = d.cam();
  const live = sim.balls.filter(b => !b.done);
  let sMin = 9, sMax = -9, onTrack = 0, stuck = 0;
  live.forEach(b => { const s = (b.s - 0.02) / (0.978 - 0.02); sMin = Math.min(sMin, s); sMax = Math.max(sMax, s); });
  return {
    t: +sim.t.toFixed(1), phase: d.phase(), started: sim.started, finished: sim.finished.length,
    live: live.length, spread: +(((sMax - sMin) * 0.958) * d.tracks()).toFixed(1),
    dist: cam.dist, fov: +cam.fov.toFixed(1), height: cam.height, zoom: +(cam.zoom||0).toFixed(2),
    hits: d.stats(), balls: sim.balls.length,
    times: sim.finished.map(w => { const b = sim.balls.find(x => x.who === w); return +b.time.toFixed(1); }),
    minH: +Math.min.apply(null, sim.balls.map(b => b.h)).toFixed(2)
  };
}"""


def serve(path):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=path)
    socketserver.TCPServer.allow_reuse_address = True
    for port in (8765, 8766, 8767, 8768):
        try:
            httpd = socketserver.TCPServer(("127.0.0.1", port), handler)
            break
        except OSError:
            continue
    th = threading.Thread(target=httpd.serve_forever, daemon=True)
    th.start()
    httpd.port = httpd.server_address[1]
    return httpd


def probe(page):
    return page.evaluate(PROBE)


def main():
    os.makedirs(args.out, exist_ok=True)
    httpd = serve(args.serve) if args.serve else None
    url = args.url or "http://127.0.0.1:%d/drone-race/" % httpd.port
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            page = b.new_page(viewport={"width": 430, "height": 880}, device_scale_factor=2)
            logs = []
            page.on("console", lambda m: logs.append(m.type + ": " + m.text))
            page.on("pageerror", lambda e: logs.append("pageerror: " + str(e)))
            page.goto(url, wait_until="networkidle", timeout=60000)
            page.wait_for_timeout(3000)
            page.click('[data-tool="drone-race"] [data-fill="%d"]' % args.n)
            page.wait_for_timeout(900)
            print("hook:", page.evaluate("() => !!window.__droneRace"))
            if args.shots:
                page.screenshot(path=os.path.join(args.out, "%s-idle.png" % args.tag))
            page.click('[data-tool="drone-race"] .rgo')
            t0 = time.time()
            samples, last_fin = [], -1
            shots_at = [6, 14, 24, 34, 44, 54]
            si = 0
            while time.time() - t0 < args.wait:
                page.wait_for_timeout(1000)
                st = probe(page)
                st["wall"] = round(time.time() - t0, 1)
                samples.append(st)
                if args.shots and si < len(shots_at) and st.get("wall", 0) >= shots_at[si]:
                    page.screenshot(path=os.path.join(args.out, "%s-%02ds.png" % (args.tag, shots_at[si])))
                    si += 1
                if st.get("finished", 0) != last_fin:
                    last_fin = st.get("finished", 0)
                    print(json.dumps(st, ensure_ascii=False))
                if st.get("phase") == "done":
                    break
            if args.shots:
                page.screenshot(path=os.path.join(args.out, "%s-final.png" % args.tag))
            fin = samples[-1] if samples else {}
            print("---- final ----")
            print(json.dumps({k: v for k, v in fin.items() if k != "times"}, ensure_ascii=False))
            print("times:", fin.get("times"))
            print("---- series (every 5s) ----")
            for st in samples[::5]:
                if "err" in st:
                    print(st); continue
                print("t=%5.1f fin=%2d live=%2d spread=%5.1fu dist=%4.1f h=%4.1f fov=%2.0f z=%.2f" % (
                    st["t"], st["finished"], st["live"], st["spread"], st["dist"], st["height"], st["fov"], st.get("zoom",0)))
            print("---- console (last 14) ----")
            for l in logs[-14:]:
                print(l[:300])
            b.close()
    finally:
        if httpd:
            httpd.shutdown()


if __name__ == "__main__":
    main()
