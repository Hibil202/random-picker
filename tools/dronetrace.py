#!/usr/bin/env python3
"""드론 레이스 주행 추적: 모든 공의 위치를 0.5초마다 기록해 정체 구간을 찾는다."""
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
ap.add_argument("--serve", default="dist")
ap.add_argument("--n", type=int, default=30)
ap.add_argument("--wait", type=int, default=120)
ap.add_argument("--out", default="/workspace/.tmp/trace.json")
args = ap.parse_args()

NAMES = ["민준", "서연", "도윤", "하은", "지호", "수아", "예준", "지유", "시우", "서윤",
         "주원", "하린", "지훈", "채원", "건우", "지아", "우진", "윤서", "선우", "다은",
         "연우", "수빈", "유준", "예린", "정우", "소율", "승현", "가은", "준서", "나윤"]

DUMP = """() => {
  const d = window.__droneRace; const sim = d.sim();
  return { t: sim.t, phase: d.phase(), L: d.tracks(),
    balls: sim.balls.map(b => [b.s, +b.u.toFixed(2), +b.h.toFixed(2), +b.vs.toFixed(1), b.done ? 1 : 0]) };
}"""


def main():
    socketserver.TCPServer.allow_reuse_address = True
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=args.serve)
    httpd = socketserver.TCPServer(("127.0.0.1", 8791), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    url = "http://127.0.0.1:%d/drone-race/" % httpd.server_address[1]
    frames = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            page = b.new_page(viewport={"width": 430, "height": 880})
            page.on("pageerror", lambda e: print("pageerror:", e))
            page.goto(url, wait_until="networkidle", timeout=60000)
            page.wait_for_timeout(2500)
            page.click('[data-tool="drone-race"] [data-fill="%d"]' % args.n)
            page.wait_for_timeout(700)
            page.click('[data-tool="drone-race"] .rgo')
            t0 = time.time()
            while time.time() - t0 < args.wait:
                page.wait_for_timeout(500)
                frames.append(page.evaluate(DUMP))
                if frames[-1]["phase"] == "done":
                    break
            b.close()
    finally:
        httpd.shutdown()
    L = frames[-1]["L"]
    json.dump({"L": L, "frames": frames}, open(args.out, "w"))
    print("frames:", len(frames), "L:", round(L, 1))
    # 각 공의 정체(0.8초 이상 전진 없음) 구간 모으기
    stalls = {}
    n = len(frames[0]["balls"])
    for i in range(n):
        prev = None
        run = 0
        for f in frames:
            s = f["balls"][i][0]
            if f["balls"][i][4]:
                break
            if prev is not None and s - prev < 0.15 / L:
                run += 1
            else:
                run = 0
            prev = s
            if run == 2:  # 1초간 0.15유닛 미만
                key = round(s * 40) / 40
                stalls[key] = stalls.get(key, 0) + 1
    print("정체 지점(누적):")
    for k in sorted(stalls, key=lambda x: -stalls[x])[:12]:
        print("  s=%.3f (누적 %d회)" % (k, stalls[k]))
    # 각 공 평균/최종
    last = frames[-1]["balls"]
    fin = sum(1 for b in last if b[4])
    print("완주 %d/%d" % (fin, n))
    for i, b in enumerate(last):
        if not b[4]:
            print("  미완주 공%d: s=%.3f u=%.2f h=%.2f vs=%.1f" % (i, b[0], b[1], b[2], b[3]))


if __name__ == "__main__":
    main()
