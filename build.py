#!/usr/bin/env python3
"""골라줘 정적 사이트 빌더 (셈터와 같은 방식).

사용법:  python3 build.py   -> dist/ 에 사이트 생성
테스트:  node tests/core.test.js
설정:    config.json (주소, 광고 ID, 사이트 인증 코드)
새 도구: pages.py 의 TOOLS 에 항목 추가 + src/js/app.js 에 init 함수 추가
"""
import hashlib
import html
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
from pages import TOOLS, ABOUT, INDEX_LIST_TITLE  # noqa: E402

CFG = json.load(open(os.path.join(ROOT, "config.json"), encoding="utf-8"))
DIST = os.path.join(ROOT, "dist")
BASE = CFG["base_url"].rstrip("/")
NAME = CFG["site_name"]
TAG = CFG["site_tagline"]
SISTERS = [
    ("https://hibil202.github.io/Semteo/", "🧮", "셈터 생활 계산기", "연말정산·실업급여·퇴직금·대출 이자 계산과 인터넷 속도 측정"),
    ("https://hibil202.github.io/car/", "🚗", "차셈 자동차 계산기", "자동차세·연납 할인·취득세·할부 이자·유류비 계산"),
    ("https://hibil202.github.io/welfare-calculator/", "♿", "복지계산기", "장애인 가구 전기·가스·통신비·자동차세 감면 계산"),
    ("https://hibil202.github.io/creator-toolkit/", "🎬", "HookCraft 크리에이터 툴킷", "유튜브 썸네일 미리보기, 제목 점검, 쇼츠 대본 시간 계산"),
]


def e(s):
    return html.escape(s, quote=True)


def src_hash():
    h = hashlib.sha1()
    for d, _, fs in sorted(os.walk(os.path.join(ROOT, "src"))):
        for f in sorted(fs):
            h.update(open(os.path.join(d, f), "rb").read())
    return h.hexdigest()[:8]


VER = src_hash()


def path_of(t):
    return "/" if not t["slug"] else "/%s/" % t["slug"]


def head_extra():
    out = []
    if CFG.get("google_site_verification"):
        out.append('<meta name="google-site-verification" content="%s">' % e(CFG["google_site_verification"]))
    if CFG.get("naver_site_verification"):
        out.append('<meta name="naver-site-verification" content="%s">' % e(CFG["naver_site_verification"]))
    if CFG.get("adsense_client"):
        out.append('<meta name="google-adsense-account" content="%s">' % e(CFG["adsense_client"]))
        out.append('<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=%s" crossorigin="anonymous"></script>' % e(CFG["adsense_client"]))
    return "\n".join(out)


def ga4_html():
    """구글 애널리틱스 4. config.json 의 google_analytics 값이 있으면 모든 페이지 <head> 맨 앞에 넣음."""
    ga = CFG.get("google_analytics")
    if not ga:
        return ""
    ga = e(ga)
    return ('<!-- Google tag (gtag.js) · GA4 %s -->\n'
            '<script async src="https://www.googletagmanager.com/gtag/js?id=%s"></script>\n'
            '<script>\nwindow.dataLayer = window.dataLayer || [];\nfunction gtag(){dataLayer.push(arguments);}\n'
            "gtag('js', new Date());\ngtag('config', '%s');\nwindow.__GA4_STATIC = true;\n</script>" % (ga, ga, ga))


def tabs(cur):
    return '<nav class="tabs" aria-label="도구">%s</nav>' % "".join(
        '<a href="%s"%s>%s %s</a>' % (path_of(t), ' class="on" aria-current="page"' if t["slug"] == cur else "", t["icon"], e(t["tab"])) for t in TOOLS)


def sisters_html():
    items = "".join('<li><a href="%s"><i class="ic" aria-hidden="true">%s</i><b>%s</b><small>%s</small></a></li>' % (u, ic, e(n), e(d)) for u, ic, n, d in SISTERS)
    return '<section class="sis"><h2>함께 쓰면 좋은 무료 도구</h2><ul class="tools">%s</ul></section>' % items


def others_html(cur):
    items = "".join('<li><a href="%s"><i class="ic" aria-hidden="true">%s</i><b>%s</b><small>%s</small></a></li>' % (path_of(t), t["icon"], e(t["name"]), e(t["short"]))
                    for t in TOOLS if t["slug"] != cur)
    return '<h2>%s</h2><ul class="tools">%s</ul>' % (INDEX_LIST_TITLE, items)


CP_DISCLOSURE = "이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."


def coupang_html():
    """쿠팡파트너스 다이나믹 배너 + 공정위 문구. config.json의 coupang.banner_id가 없으면 아무것도 안 넣음."""
    c = CFG.get("coupang") or {}
    if not c.get("banner_id"):
        return ""
    opts = json.dumps({"id": int(c["banner_id"]), "template": "carousel", "trackingCode": c["tracking_code"],
                       "height": "140", "tsource": ""})
    # 화면 폭에 맞춰 배너 너비를 정함(최대 680). 쿠팡 스크립트는 이 자리에 배너를 끼워 넣음.
    return ('<section class="cp" aria-label="쿠팡 상품"><p class="cp-t">%s</p><div class="cp-b">'
            '<script src="https://ads-partners.coupang.com/g.js"></script>'
            '<script>(function(o){var p=document.currentScript.parentNode;o.width=String(Math.min(680,p.clientWidth||340));'
            'new PartnersCoupang.G(o)})(%s)</script></div><p class="cp-d">%s</p></section>') % (e(c.get("title", "")), opts, CP_DISCLOSURE)


def layout(path, title, desc, body, jsonld=None, scripts=True, cur=None, extra_js=()):
    url = BASE + path
    ld = "\n".join('<script type="application/ld+json">%s</script>' % json.dumps(x, ensure_ascii=False) for x in (jsonld or []))
    js = ('<script src="/js/core.js?v=%s" defer></script><script src="/js/app.js?v=%s" defer></script>' % (VER, VER)) if scripts else ""
    if scripts:
        js += "".join('<script src="/js/%s?v=%s" defer></script>' % (f, VER) for f in extra_js)
    nav = tabs(cur) if cur is not None else tabs("__none__")
    return f"""<!doctype html>
<html lang="ko">
<head>
{ga4_html()}
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="object-src 'none'; base-uri 'self'; upgrade-insecure-requests">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{e(NAME)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{e(url)}">
<meta property="og:locale" content="ko_KR">
<meta property="og:image" content="{BASE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#f2f4f6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#101013" media="(prefers-color-scheme: dark)">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="apple-mobile-web-app-title" content="{e(NAME)}">
<link rel="stylesheet" href="/style.css?v={VER}">
{head_extra()}
{ld}
</head>
<body>
<header class="top"><div class="in"><a class="logo" href="/">{e(NAME)}<span>!</span></a>
<nav class="top"><a href="/about/">소개</a></nav></div></header>
<main>
{nav}
{body}
</main>
<footer class="bot"><div class="in">
<p><a href="/about/">사이트 소개</a><a href="/privacy/">개인정보처리방침</a><a href="/terms/">이용약관</a><a href="/contact/">문의</a></p>
<p class="sisl">다른 무료 도구: <a href="https://hibil202.github.io/">쓸모 전체 도구</a><a href="https://hibil202.github.io/Semteo/">셈터 생활 계산기</a><a href="https://hibil202.github.io/car/">차셈</a><a href="https://hibil202.github.io/welfare-calculator/">복지계산기</a><a href="https://hibil202.github.io/creator-toolkit/">HookCraft</a></p>
<p>{e(NAME)} · {e(TAG)}. 결과는 브라우저 안에서 무작위로 정해지며, 도박이나 공식 추첨에는 쓰지 마세요.</p>
</div></footer>
{js}
<script src="/js/site.js?v={VER}" defer></script>
<script src="https://hibil202.github.io/pwa-hint.js" data-name="골라줘" defer></script>
</body>
</html>
"""


def relativize(path, content):
    """사이트 안 링크를 상대 경로로: github.io/저장소이름/ 아래에서도 동작하게."""
    if path == "/404.html":
        return re.sub(r'(href|src)="/(?!/)', lambda m: '%s="%s/' % (m.group(1), BASE), content)
    depth = path.strip("/").count("/") + (1 if path.endswith("/") and path != "/" else 0)
    pre = "../" * depth
    return re.sub(r'(href|src)="/(?!/)([^"]*)"', lambda m: '%s="%s"' % (m.group(1), (pre + m.group(2)) or "./"), content)


def write(path, content):
    if path.endswith("/") or path.endswith(".html"):
        content = relativize(path if path.startswith("/") else "/" + path, content)
    full = os.path.join(DIST, path.strip("/"), "index.html") if path.endswith("/") else os.path.join(DIST, path.strip("/"))
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f:
        f.write(content)


def strip(s):
    return html.unescape(re.sub("<[^>]+>", "", s))


def tool_page(t):
    path = path_of(t)
    faq = "".join('<details><summary>%s</summary><p>%s</p></details>' % (e(q), a) for q, a in t["faq"])
    home = not t["slug"]
    top = (f'<section class="hero"><h1>{e(t["h1"])}</h1><p class="lead">{e(t["lead"])}</p></section>' if home else
           f'<h1>{e(t["h1"])}</h1><p class="lead">{e(t["lead"])}</p>')
    body = f"""{top}
{t['form']}
<div class="share"><button type="button" class="btn-sub" data-share>공유하기</button><span class="share-msg" aria-live="polite"></span></div>
<div class="ad"></div>
<article class="content">
{t['content']}
<h2>자주 묻는 질문</h2>
<div class="faq">{faq}</div>
</article>
{coupang_html()}
{others_html(t['slug'])}
{sisters_html()}
<p class="small">최종 확인일: {e(CFG['updated'])}</p>
"""
    crumbs = [{"@type": "ListItem", "position": 1, "name": NAME, "item": BASE + "/"}]
    if not home:
        crumbs.append({"@type": "ListItem", "position": 2, "name": t["name"], "item": BASE + path})
    jsonld = [
        {"@context": "https://schema.org", "@type": "WebApplication", "name": t["h1"], "url": BASE + path,
         "applicationCategory": "UtilitiesApplication", "operatingSystem": "All", "inLanguage": "ko",
         "offers": {"@type": "Offer", "price": "0", "priceCurrency": "KRW"}, "description": t["desc"]},
        {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": strip(a)}} for q, a in t["faq"]]},
        {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": crumbs},
    ]
    if home:
        jsonld.append({"@context": "https://schema.org", "@type": "WebSite", "name": NAME, "url": BASE + "/", "inLanguage": "ko", "description": t["desc"]})
    title = "%s | %s" % (t["title"], NAME)
    write(path, layout(path, title, t["desc"], body, jsonld, cur=t["slug"], extra_js=t.get("js", ())))


def privacy():
    u = CFG["updated"]
    return f"""<p>골라줘(이하 ‘사이트’)는 이용자의 개인정보를 소중히 여기며, 「개인정보 보호법」 등 관련 법령을 지킵니다. 이 방침은 {u}부터 적용됩니다.</p>
<h2>1. 수집하는 개인정보</h2><p>사이트는 회원가입이 없으며 이름, 연락처 등 개인을 식별하는 정보를 직접 수집하지 않습니다. 룰렛 항목, 참가자 이름 등 입력한 내용은 이용자의 브라우저 안에서만 처리되고 서버로 전송되지 않습니다. 다음 이용을 위해 이용자 기기의 브라우저 저장소에만 보관되며, 브라우저 설정이나 각 도구의 ‘지우기’로 언제든 지울 수 있습니다. 룰렛의 ‘공유하기’를 누르면 항목이 공유 주소에 담기므로, 주소를 받은 사람은 그 항목을 볼 수 있습니다.</p>
<h2>2. 자동으로 수집되는 정보와 쿠키</h2><p>사이트 운영과 광고 제공 과정에서 방문 기록, 브라우저 종류, 기기 정보, IP 주소, 쿠키 등이 자동으로 생성·수집될 수 있습니다.</p>
<h2>3. 광고와 제3자 쿠키</h2><p>사이트는 Google AdSense 등 제3자 광고 서비스를 이용할 수 있습니다.</p>
<ul><li>Google을 포함한 제3자 광고 사업자는 쿠키를 사용하여 이용자가 이 사이트나 다른 웹사이트를 방문한 기록을 바탕으로 광고를 게재합니다.</li>
<li>Google은 광고 쿠키를 사용하여 이용자의 이 사이트 및 다른 사이트 방문 기록을 바탕으로 맞춤 광고를 제공할 수 있습니다.</li>
<li>쿠팡 파트너스 상품 영역은 쿠팡(주)이 제공하며, 쿠팡이 상품 추천과 구매 확인을 위해 쿠키를 사용할 수 있습니다.</li>
<li>이용자는 <a href="https://adssettings.google.com" rel="nofollow">Google 광고 설정</a>에서 맞춤 광고를 해제할 수 있으며, <a href="https://www.aboutads.info/choices/" rel="nofollow">aboutads.info</a>에서 다른 제3자 사업자의 맞춤 광고 쿠키 사용을 해제할 수 있습니다.</li>
<li>Google이 데이터를 사용하는 방식은 <a href="https://policies.google.com/technologies/partner-sites" rel="nofollow">Google 파트너 사이트 정책</a>에서 확인할 수 있습니다.</li></ul>
<h2>4. 방문 통계(Google Analytics 4)</h2><p>사이트 개선을 위해 방문자 수 확인에 Google Analytics 4(측정 ID G-KHGJPR4GH3)를 사용합니다. 페이지 조회·유입 경로·대략적인 접속 지역 같은 집계 데이터만 수집하며, 사이트 운영자는 이를 개인을 식별하는 목적으로 사용하지 않습니다. Google의 처리 방식은 <a href="https://policies.google.com/privacy/partners" rel="nofollow">Google 파트너 사이트 개인정보 안내</a>에서 확인할 수 있고, <a href="https://tools.google.com/dlpage/gaoptout" rel="nofollow">Google 애널리틱스 차단 브라우저 부가기능</a>으로 수집을 거부할 수 있습니다.</p>
<h2>5. 쿠키 거부 방법</h2><p>이용자는 브라우저 설정에서 쿠키 저장을 거부하거나 삭제할 수 있습니다. 쿠키를 거부해도 도구는 그대로 이용할 수 있습니다.</p>
<h2>6. 문의</h2><p>개인정보 관련 문의는 <a href="/contact/">문의 페이지</a>를 이용해 주세요.</p>
<h2>7. 변경</h2><p>이 방침이 바뀌면 이 페이지에 알립니다. 최종 수정일: {u}</p>"""


def terms():
    return f"""<h2>1. 목적</h2><p>이 약관은 골라줘(이하 ‘사이트’)가 제공하는 랜덤 도구 서비스의 이용 조건을 정합니다.</p>
<h2>2. 서비스 내용</h2><p>사이트는 구슬 레이스 뽑기, 룰렛, 사다리타기, 제비뽑기, 팀 나누기, 랜덤 숫자 뽑기 등 무작위 선택 도구를 무료로 제공합니다. 서비스 내용은 사전 공지 없이 바뀌거나 중단될 수 있습니다.</p>
<h2>3. 이용 제한</h2><p>사이트의 도구를 도박, 사행 행위, 법적 효력이 필요한 공식 추첨에 사용해서는 안 됩니다.</p>
<h2>4. 책임의 한계</h2><p>결과는 이용자의 브라우저에서 무작위로 정해지며, 사이트는 결과를 이용해 생긴 분쟁이나 손해에 책임지지 않습니다.</p>
<h2>5. 저작권</h2><p>사이트의 글과 디자인의 저작권은 사이트 운영자에게 있습니다. 출처를 밝히면 개인적·비상업적 목적으로 인용할 수 있습니다.</p>
<h2>6. 광고</h2><p>사이트에는 제3자 광고가 표시될 수 있으며, 광고 내용과 광고주와의 거래는 해당 광고주의 책임입니다.</p>
<p>시행일: {CFG['updated']}</p>"""


def contact():
    email = CFG.get("contact_email") or ""
    line = ('<p>이메일: <a href="mailto:%s">%s</a></p>' % (email, email)) if email else "<p>이메일 주소는 곧 안내됩니다.</p>"
    return "<p>오류 제보, 추가했으면 하는 도구, 기타 문의는 아래로 보내 주세요. 확인 후 반영하겠습니다.</p>" + line


def static_pages():
    for slug, h1, desc, content in [
        ("about", "골라줘 소개", "골라줘는 구슬 레이스 뽑기, 룰렛, 사다리타기, 제비뽑기, 팀 나누기를 무료로 쓰는 랜덤 도구 모음입니다.", ABOUT),
        ("privacy", "개인정보처리방침", "골라줘 개인정보처리방침", privacy()),
        ("terms", "이용약관", "골라줘 이용약관", terms()),
        ("contact", "문의", "골라줘 문의하기", contact()),
    ]:
        body = '<h1>%s</h1><article class="content">%s</article>' % (e(h1), content)
        write("/%s/" % slug, layout("/%s/" % slug, "%s | %s" % (h1, NAME), desc, body, scripts=False))


def extras():
    urls = [path_of(t) for t in TOOLS] + ["/about/", "/privacy/", "/terms/", "/contact/"]
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sm += ["<url><loc>%s</loc><lastmod>%s</lastmod></url>" % (e(BASE + u), CFG["updated"]) for u in urls]
    sm.append("</urlset>")
    write("sitemap.xml", "\n".join(sm) + "\n")
    write("robots.txt", "User-agent: *\nAllow: /\n\nSitemap: %s/sitemap.xml\n" % BASE)
    if CFG.get("adsense_client"):
        write("ads.txt", "google.com, %s, DIRECT, f08c47fec0942fa0\n" % CFG["adsense_client"].replace("ca-pub-", "pub-"))
    write("favicon.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7048e8"/>'
          '<circle cx="32" cy="34" r="20" fill="#fff"/><path d="M32 34 L32 14 A20 20 0 0 1 49 24 Z" fill="#e64980"/>'
          '<path d="M32 34 L49 24 A20 20 0 0 1 49 44 Z" fill="#ffd43b"/><path d="M26 4 h12 l-6 10z" fill="#1b1f24"/></svg>\n')
    app_icons()
    write("404.html", layout("/404.html", "페이지를 찾을 수 없어요 | " + NAME, "요청한 페이지가 없습니다.",
                             '<h1>페이지를 찾을 수 없어요</h1><p><a href="/">구슬 레이스 하러 가기</a> · <a href="/roulette/">룰렛 돌리기</a></p>', scripts=False))
    write(".nojekyll", "")
    og_image()


FAVICON = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7048e8"/>'
           '<circle cx="32" cy="34" r="20" fill="#fff"/><path d="M32 34 L32 14 A20 20 0 0 1 49 24 Z" fill="#e64980"/>'
           '<path d="M32 34 L49 24 A20 20 0 0 1 49 44 Z" fill="#ffd43b"/><path d="M26 4 h12 l-6 10z" fill="#1b1f24"/></svg>')


def app_icons():
    """홈 화면 추가용 아이콘(PNG)과 웹앱 매니페스트."""
    full = FAVICON.replace('rx="14"', 'rx="0"')
    try:
        import cairosvg
        for n, sz in (("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)):
            cairosvg.svg2png(bytestring=full.encode(), write_to=os.path.join(DIST, n), output_width=sz, output_height=sz)
    except Exception as ex:  # 아이콘 생성 도구가 없으면 건너뜀
        print("아이콘 PNG 생략:", ex)
    man = {"name": "%s - %s" % (NAME, TAG), "short_name": NAME, "start_url": "./", "scope": "./", "display": "standalone",
           "background_color": "#f2f4f6", "theme_color": "#f2f4f6", "lang": "ko",
           "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
                     {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"}]}
    write("site.webmanifest", json.dumps(man, ensure_ascii=False, indent=1) + "\n")


def og_image():
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return
    fp = "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"
    if not os.path.exists(fp):
        return
    im = Image.new("RGB", (1200, 630), "#7048e8")
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((60, 60, 1140, 570), 40, fill="#ffffff")
    cols = ["#ff6b6b", "#ffa94d", "#ffd43b", "#69db7c", "#4dabf7", "#b197fc"]
    for i, c in enumerate(cols):
        d.pieslice((760, 150, 1090, 480), -90 + i * 60, -30 + i * 60, fill=c, outline="#ffffff", width=4)
    d.polygon([(905, 130), (945, 130), (925, 175)], fill="#1b1f24")
    big, mid, sm = (ImageFont.truetype(fp, n) for n in (120, 50, 34))
    d.text((120, 130), NAME + "!", font=big, fill="#1b1f24")
    d.text((120, 300), "고르기 어려울 땐 돌려 보세요", font=mid, fill="#1b1f24")
    d.text((120, 390), "룰렛 · 사다리타기 · 제비뽑기", font=sm, fill="#5b6573")
    d.text((120, 440), "팀 나누기 · 로또 번호 · 점심 메뉴", font=sm, fill="#5b6573")
    d.text((120, 500), "무료 · 가입 없이 바로", font=sm, fill="#7048e8")
    im.save(os.path.join(DIST, "og.png"), optimize=True)


def main():
    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST)
    shutil.copytree(os.path.join(ROOT, "src", "js"), os.path.join(DIST, "js"))
    shutil.copy(os.path.join(ROOT, "src", "static", "style.css"), os.path.join(DIST, "style.css"))
    for t in TOOLS:
        tool_page(t)
    static_pages()
    extras()
    n = sum(len(f) for _, _, f in os.walk(DIST))
    print("완료: dist/ 에 파일 %d개 (도구 %d개)" % (n, len(TOOLS)))


if __name__ == "__main__":
    main()
