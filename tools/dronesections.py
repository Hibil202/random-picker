#!/usr/bin/env python3
"""장애물 구간별 화면 점검: 공을 구간 앞에 세워 두고 카메라 구도를 스크린샷으로 남긴다."""
import argparse
import functools
import http.server
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--serve", default="dist")
ap.add_argument("--out", default="/workspace/.tmp/tour")
args = ap.parse_args()
os.makedirs(args.out, exist_ok=True)

SECTIONS = [
    ("01-zigzag", 0.055), ("02-pins", 0.098), ("03-hammer", 0.132), ("04-branch1", 0.186),
    ("05-seesaw", 0.212), ("06-steps", 0.252), ("07-gears", 0.292), ("08-diagonal", 0.336),
    ("09-press", 0.396), ("10-branch2-roller", 0.438), ("11-door", 0.476), ("12-sweeper", 0.524),
    ("13-jumpcanyon", 0.588), ("14-boulder", 0.626), ("15-funnel", 0.660), ("16-seesawgear", 0.694),
    ("17-pressblock", 0.756), ("18-doorroller", 0.788), ("19-branch3", 0.822), ("20-gates", 0.856),
    ("21-finale", 0.916),
]

PLACE = """(s) => {
  const d = window.__droneRace; const sim = d.sim();
  sim.started = false; sim.t = 0;
  sim.balls.forEach((b, i) => {
    const col = i % 10, row = Math.floor(i / 10);
    b.s = s - row * 0.0045 + 0.0006 * 0; b.u = -3.9 + col * 0.87; b.h = 0; b.vs = 0; b.vu = 0; b.vh = 0;
    b.done = false; b.place = 0;
  });
  return sim.balls.length;
}"""


def main():
    socketserver.TCPServer.allow_reuse_address = True
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=args.serve)
    httpd = socketserver.TCPServer(("127.0.0.1", 8792), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    url = "http://127.0.0.1:%d/drone-race/" % httpd.server_address[1]
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            page = b.new_page(viewport={"width": 430, "height": 880}, device_scale_factor=1)
            page.on("pageerror", lambda e: print("pageerror:", e))
            page.goto(url, wait_until="networkidle", timeout=60000)
            page.wait_for_timeout(2500)
            page.click('[data-tool="drone-race"] [data-fill="30"]')
            page.wait_for_timeout(700)
            page.click('[data-tool="drone-race"] .rgo')
            page.wait_for_timeout(3600)   # 카운트다운 후 run 상태로
            L = page.evaluate("() => window.__droneRace.tracks()")
            for name, s0 in SECTIONS:
                page.evaluate(PLACE, s0 - 13.0 / L)
                page.wait_for_timeout(1600)
                page.locator('[data-tool="drone-race"] .rstage').screenshot(path=os.path.join(args.out, name + ".png"))
                print("shot", name)
            b.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
