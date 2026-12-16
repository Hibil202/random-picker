# -*- coding: utf-8 -*-
"""골라줘 페이지 내용. 도구 하나 = TOOLS 항목 하나. slug "" 는 첫 화면."""


def wheel_box(key, items, presets, title="룰렛 돌리기"):
    chips = "".join('<button type="button" data-set="%s">%s</button>' % ("|".join(v), n) for n, v in presets)
    return f"""<div class="card tool" data-tool="wheel" data-key="{key}">
<div class="wheel-wrap"><span class="pin" aria-hidden="true"></span><canvas role="img" aria-label="{title} 판"></canvas>
<button type="button" class="hub" data-spin>START</button></div>
<div class="wres" aria-live="polite"></div>
<p class="hist"></p>
<button type="button" class="btn" data-spin>{title}</button>
<h2 class="sr">항목 고치기</h2>
<p class="lab">빠르게 채우기</p>
<div class="presets">{chips}</div>
<label class="f"><span class="t">룰렛 항목 <small class="small">(한 줄에 하나씩, 최대 100개)</small></span><textarea class="items" rows="6">{chr(10).join(items)}</textarea></label>
<div class="row-btns"><button type="button" class="btn-sub" data-shuffle>순서 섞기</button><button type="button" class="btn-sub" data-clear>모두 지우기</button></div>
<label class="chk"><input type="checkbox" class="rm"> 당첨된 항목은 다음 판에서 빼기</label>
</div>"""


PRESETS = [
    ("점심 메뉴", ["김치찌개", "짜장면", "돈가스", "초밥", "제육볶음", "국밥", "파스타", "햄버거"]),
    ("커피 내기", ["커피 쏘기", "통과", "통과", "통과", "통과", "통과"]),
    ("벌칙", ["노래 한 곡", "애교 3종", "팔굽혀펴기 10개", "음료 쏘기", "통과!", "옆 사람 칭찬"]),
    ("예 / 아니오", ["예", "아니오"]),
    ("1~10", [str(i) for i in range(1, 11)]),
    ("요일", ["월", "화", "수", "목", "금", "토", "일"]),
]

LUNCH = [
    ("전체", ["김치찌개", "된장찌개", "제육볶음", "국밥", "비빔밥", "짜장면", "짬뽕", "마라탕", "초밥", "돈가스", "라멘", "파스타", "햄버거", "샐러드", "떡볶이", "김밥"]),
    ("한식", ["김치찌개", "된장찌개", "순두부찌개", "제육볶음", "불고기", "국밥", "비빔밥", "냉면", "칼국수", "삼계탕", "갈비탕", "보쌈"]),
    ("중식", ["짜장면", "짬뽕", "탕수육", "볶음밥", "마라탕", "마파두부", "양장피", "깐풍기"]),
    ("일식", ["초밥", "돈가스", "라멘", "우동", "규동", "회덮밥", "소바", "오므라이스"]),
    ("양식", ["파스타", "피자", "햄버거", "스테이크", "리조또", "샐러드", "샌드위치", "수제버거"]),
    ("분식", ["떡볶이", "김밥", "라면", "순대", "튀김", "쫄면", "만두", "어묵"]),
    ("저녁·야식", ["치킨", "족발", "삼겹살", "곱창", "피자", "회", "닭발", "보쌈"]),
]


LADDER = """<div class="card tool" data-tool="ladder">
<div class="lad-set">
<label class="f"><span class="t">참가 인원</span><select class="ln">""" + "".join(
    '<option value="%d"%s>%d명</option>' % (i, " selected" if i == 4 else "", i) for i in range(2, 11)) + """</select></label>
<p class="lab">참가자 이름</p>
<div class="lgrid lnames"></div>
<p class="lab">결과 (사다리 아래)</p>
<div class="lgrid lresults"></div>
<div class="presets"><button type="button" data-fill="one">당첨 1명</button><button type="button" data-fill="two">당첨 2명</button><button type="button" data-fill="coffee">커피 쏘기</button><button type="button" data-fill="order">순서 정하기</button></div>
<label class="chk"><input type="checkbox" class="lhide" checked> 결과를 가려 두고 하나씩 열기</label>
<button type="button" class="btn lgo">사다리 만들기</button>
</div>
<div class="lad-board" hidden>
<p class="small">위의 이름을 누르면 사다리를 타고 내려가요.</p>
<div class="ltop"></div>
<svg aria-label="사다리"></svg>
<div class="lbot"></div>
<div class="lout" aria-live="polite"></div>
<div class="res-act"><button type="button" class="btn-sub lall">전체 결과 보기</button><button type="button" class="btn-sub lagain">새 사다리로 다시</button><button type="button" class="btn-sub ledit">이름·결과 고치기</button><button type="button" class="btn-sub lcopy">결과 복사</button><span class="share-msg lmsg"></span></div>
</div>
</div>"""

DRAW = """<div class="card tool" data-tool="draw">
<label class="f"><span class="t">참가자 이름 <small class="small">(한 줄에 하나씩, 최대 100명)</small></span><textarea rows="6">민준
서연
도윤
하은
지호
수아</textarea></label>
<label class="f"><span class="t">뽑을 인원</span><input class="dk" type="number" inputmode="numeric" min="1" max="100" value="1"></label>
<label class="chk"><input type="checkbox" class="dkeep"> 뽑힌 사람은 목록에서 빼기 (차례로 계속 뽑을 때)</label>
<button type="button" class="btn dgo">제비뽑기</button>
<div class="dout" aria-live="polite"></div>
<p class="dleft small"></p>
<div class="res-act"><button type="button" class="btn-sub dcopy">결과 복사</button><span class="share-msg dmsg"></span></div>
</div>"""

TEAM = """<div class="card tool" data-tool="team">
<label class="f"><span class="t">이름 <small class="small">(한 줄에 하나씩, 최대 100명)</small></span><textarea rows="7">민준
서연
도윤
하은
지호
수아
예준
지우</textarea></label>
<fieldset><legend>나누는 방법</legend><div class="opts">
<label><input type="radio" name="tmode" value="teams" checked> 팀 수로 나누기</label>
<label><input type="radio" name="tmode" value="size"> 한 팀 인원으로 나누기</label></div></fieldset>
<label class="f"><span class="t tklabel">팀 수</span><input class="tk" type="number" inputmode="numeric" min="1" max="50" value="2"></label>
<button type="button" class="btn tgo">팀 나누기</button>
<div class="tout" aria-live="polite"></div>
<div class="res-act"><button type="button" class="btn-sub tcopy">결과 복사</button><span class="share-msg tmsg"></span></div>
</div>"""

NUMBER = """<div class="card tool" data-tool="number">
<div class="row"><label class="f"><span class="t">최소</span><input class="nmin" type="number" inputmode="numeric" value="1"></label>
<label class="f"><span class="t">최대</span><input class="nmax" type="number" inputmode="numeric" value="100"></label></div>
<label class="f"><span class="t">뽑을 개수</span><input class="ncnt" type="number" inputmode="numeric" min="1" max="1000" value="1"></label>
<label class="chk"><input type="checkbox" class="nuniq" checked> 같은 숫자 안 나오게</label>
<label class="chk"><input type="checkbox" class="nsort"> 작은 수부터 정렬</label>
<button type="button" class="btn ngo">숫자 뽑기</button>
<h2>로또 번호 생성기</h2>
<label class="f"><span class="t">게임 수</span><select class="nsets"><option>1</option><option>2</option><option>3</option><option>4</option><option selected>5</option></select></label>
<button type="button" class="btn nlotto">로또 번호 뽑기</button>
<div class="nout" aria-live="polite"></div>
<div class="res-act"><button type="button" class="btn-sub ncopy">결과 복사</button><span class="share-msg nmsg"></span></div>
</div>"""


RACE = """<div class="card tool race" data-tool="race">
<div class="rstage">
<canvas class="rcv" role="img" aria-label="구슬 레이스 코스"></canvas>
<div class="rrank" aria-hidden="true"></div>
<div class="rtoast" aria-hidden="true"></div>
<div class="rcount" aria-hidden="true"></div>
<p class="rhint">이름을 넣고 <b>레이스 시작</b>을 누르세요</p>
</div>
<button type="button" class="btn rgo">레이스 시작</button>
<div class="rres" aria-live="polite"></div>
<div class="res-act ract" hidden><button type="button" class="btn-sub ragain">같은 멤버로 다시</button><button type="button" class="btn-sub rcopy">결과 복사</button><span class="share-msg rmsg"></span></div>
<fieldset><legend>누가 당첨될까요?</legend><div class="opts"><label><input type="radio" name="rmode" value="first" checked> 1등이 당첨</label><label><input type="radio" name="rmode" value="last"> 꼴등이 당첨</label></div></fieldset>
<p class="lab">빠르게 채우기</p>
<div class="presets"><button type="button" data-fill="4">4명</button><button type="button" data-fill="6">6명</button><button type="button" data-fill="10">10명</button><button type="button" data-fill="20">20명</button><button type="button" data-fill="30">30명</button><button type="button" data-fill="num">1번~10번</button></div>
<label class="f"><span class="t">참가자 <small class="small">(한 줄에 하나씩, 최대 30명)</small></span><textarea rows="6">민준
서연
도윤
하은
지호
수아</textarea></label>
<p class="lab">공 색깔 <small class="small">(누르면 바뀌어요)</small></p>
<div class="rchips"></div>
<div class="row-btns"><button type="button" class="btn-sub rshuffle">순서 섞기</button><button type="button" class="btn-sub rclear">모두 지우기</button></div>
</div>"""


DRONE_RACE = RACE.replace('data-tool="race"', 'data-tool="drone-race"').replace('aria-label="구슬 레이스 코스"', 'aria-label="3D 드론 마블 레이스 코스"').replace('<div class="rtoast" aria-hidden="true"></div>\n', '')


TOOLS = [
{
"slug": "", "tab": "구슬 레이스", "icon": "🏁", "name": "구슬 레이스 뽑기", "short": "공을 동시에 굴려 1등·꼴등을 뽑는 레이스 추첨",
"js": ["matter.min.js", "race-core.js", "race.js"],
"title": "구슬 레이스 뽑기 · 공 굴리기 추첨 - 무료 마블 레이스",
"h1": "구슬 레이스 뽑기",
"desc": "참가자마다 색깔 공을 하나씩 정하고 하나 둘 셋에 동시에 굴려 결승선 순서로 당첨자를 뽑는 무료 구슬 레이스(공 굴리기 추첨). 풍차, 갈림길, 점프대, 범퍼, 진자 망치를 지나며 순위가 계속 바뀌어요. 커피 내기, 순서 정하기, 벌칙 뽑기에 휴대폰으로 바로.",
"lead": "이름마다 공이 하나씩. 출발하면 물리 엔진으로 진짜처럼 굴러가고, 결승선 순서대로 순위가 정해져요.",
"form": RACE,
"content": """<h2>구슬 레이스 뽑기, 이렇게 쓰세요</h2>
<p>참가자 칸에 이름을 한 줄에 하나씩 적으면 이름마다 색깔 공이 하나씩 생겨요. 공 색깔은 아래 칩을 눌러 바꿀 수 있어요. ‘레이스 시작’을 누르면 3, 2, 1 카운트다운 뒤 출발 문이 열리고 모든 공이 동시에 굴러 내려가요. 화면은 선두 공을 따라가고, 위쪽에 지금 1·2·3위가 실시간으로 보여요.</p>
<ul><li><b>1등이 당첨</b>: 결승선에 가장 먼저 닿은 공이 당첨이에요. 경품 추첨, 발표자 뽑기에 좋아요.</li>
<li><b>꼴등이 당첨</b>: 마지막까지 남은 공이 당첨이에요. 커피 내기, 벌칙 정하기처럼 끝까지 손에 땀을 쥐게 돼요.</li>
<li><b>순서 정하기</b>: 레이스가 끝나면 모든 공의 도착 순서와 기록이 나와서 발표 순서나 게임 순서를 한 번에 정할 수 있어요.</li></ul>
<h2>코스에는 이런 장애물이 있어요</h2>
<ul><li><b>핀볼 숲</b>: 촘촘한 못과 튕겨 내는 범퍼 사이를 지나며 공들이 흩어져요.</li>
<li><b>풍차·스핀 룰렛</b>: 돌아가는 2·3·4날 날개가 공을 쳐 내거나 실어 넘겨요. 타이밍에 따라 순위가 크게 바뀌어요.</li>
<li><b>점프대와 가속 레일</b>: 지그재그 미끄럼틀과 캐년에서 공이 가속하고 튀어 올라 다음 구간으로 넘어가요.</li>
<li><b>갈림길과 시소 릴레이</b>: 회전 막대, 연속 시소, 좌우로 오가는 무빙 패들이 공의 길을 바꿔요.</li>
<li><b>더블·라스트 진자 망치</b>: 구간 중간과 결승선 앞에서 커다란 망치가 좌우로 흔들려 마지막까지 순위가 뒤집혀요.</li></ul>
<p>공과 장애물은 빛과 그림자가 있는 입체 화면으로 그려져요. 입체 화면을 지원하지 않는 기기에서는 같은 레이스가 평면 화면으로 보여요.</p>
<h2>정말 공정한가요?</h2>
<p>출발 상자 안 공의 자리는 브라우저의 암호용 난수로 섞어서 정하고, 그 뒤 움직임은 실제 물리 법칙(중력, 충돌, 반발)을 계산하는 물리 엔진이 정해요. 풍차의 처음 각도, 시소 기울기, 망치가 흔들리는 박자도 매번 무작위라서 같은 멤버로 다시 해도 결과가 달라요. 누구의 이름이나 색깔도 결과에 영향을 주지 않아요.</p>
<p>결과를 바로 정하고 싶다면 <a href="/roulette/">룰렛 돌리기</a>나 <a href="/draw/">제비뽑기</a>가 더 빨라요.</p>""",
"faq": [
("몇 명까지 함께 달릴 수 있나요?", "2명부터 30명까지 달릴 수 있어요. 인원이 많아지면 공이 조금 작아지고, 모든 공 위에 이름표가 항상 붙어 있어요."),
("한 판은 얼마나 걸리나요?", "보통 1등은 20~30초, 마지막 공까지는 30~45초쯤 걸려요. 결승이 박빙이면 화면이 잠깐 느리게 흘러가요."),
("공이 끼어서 멈추면 어떻게 되나요?", "한 자리에 오래 머문 공은 살짝 튕겨 다시 굴러가게 해 두어서 레이스가 멈추지 않아요."),
("같은 이름을 두 번 적으면요?", "‘민준’, ‘민준2’처럼 뒤에 번호를 붙여 서로 다른 공으로 달려요."),
("입력한 이름이 저장되나요?", "서버로는 보내지 않아요. 다음에 다시 쓰기 편하도록 이 기기의 브라우저에만 저장되고, ‘모두 지우기’로 언제든 지울 수 있어요."),
],
},
{
"slug": "drone-race", "tab": "드론 레이스", "icon": "🛸", "name": "3D 드론 마블 레이스", "short": "드론 시점으로 따라가며 즐기는 3D 구슬 레이스 추첨",
"js": ["drone-race.js"],
"title": "3D 드론 마블 레이스 · 입체 구슬 추첨 - 무료 마블 레이싱",
"h1": "3D 드론 마블 레이스",
"desc": "유튜브 인기 3D 마블 레이스처럼 드론 카메라가 구슬들을 뒤따라가며 굽이치는 3D 트랙을 질주하는 무료 추첨 게임. 진자 해머, 역회전 믹서, 슬라이딩 게이트, 중앙 분할 섬, 슬라럼 쐐기, 핀볼 숲, 점프 램프를 지나며 1등·꼴등을 정하세요.",
"lead": "드론 카메라가 구슬들을 뒤따라가며 굽이치는 3D 내리막 트랙을 달립니다.",
"form": DRONE_RACE,
"content": """<h2>3D 드론 마블 레이스, 이렇게 즐기세요</h2>
<p>유튜브에서 보던 3D 마블 레이싱처럼, 드론 시점 카메라가 선두 구슬(또는 꼴등)을 뒤따라가며 좌우로 굽이치고 아래로 떨어지는 입체 트랙을 달립니다.</p>
<ul><li><b>1등이 당첨</b>: 결승선을 가장 먼저 통과하는 구슬이 당첨이에요.</li>
<li><b>꼴등이 당첨</b>: 마지막까지 남은 구슬이 당첨이에요. 선두가 들어온 뒤에는 드론이 꼴등 구슬을 따라가요.</li></ul>
<h2>트랙 장애물</h2>
<ul><li><b>진자 해머</b>: 위에서 좌우로 그네처럼 흔들리는 커다란 해머예요. 한가운데를 지나는 순간 맞으면 옆으로 크게 튕겨 나가요.</li>
<li><b>역회전 믹서</b>: 좌우에서 서로 반대 방향으로 도는 회전 날개가 구슬을 쓸어 내요.</li>
<li><b>슬라이딩 게이트</b>: 좌우로 열렸다 닫히는 문이에요. 빈틈이 지나가는 순간을 노려야 해요.</li>
<li><b>중앙 분할 섬</b>: 트랙이 두 레인으로 갈라졌다가 다시 합쳐져요. 어느 쪽을 고르느냐에 따라 순위가 크게 바뀝니다.</li>
<li><b>슬라럼 쐐기</b>: 비스듬한 벽이 번갈아 놓여 있어 S자로 흔들리며 내려가야 해요.</li>
<li><b>핀볼 숲과 범퍼</b>: 촘촘한 기둥과 범퍼 사이를 통통 튕기며 지나가요.</li>
<li><b>물결 둔덕과 점프 램프</b>: 바닥 둔덕과 램프에서 구슬이 공중으로 튀어 올라요.</li></ul>
<h2>코너에서도 구슬이 잘 보이나요?</h2>
<p>드론 카메라는 코너를 돌 때 트랙 바깥쪽 위로 돌아가며 내려다봐요. 그래서 안쪽 벽에 시야가 가리지 않고 달리는 구슬들과 바로 앞 장애물이 한 화면에 담깁니다. 코너가 급할수록 드론이 더 높이 떠서 앞쪽 트랙까지 보여 줘요.</p>""",
"faq": [
("기존 구슬 레이스와 뭐가 다른가요?", "기존 구슬 레이스는 위에서 아래로 떨어지는 핀볼·풍차 코스이고, 드론 레이스는 3D로 굽이치는 트랙을 드론 카메라가 뒤따라가며 달리는 레이싱 방식이에요."),
("몇 명까지 달릴 수 있나요?", "2명부터 최대 30명까지 함께 달릴 수 있어요."),
("구슬이 트랙 밖으로 떨어지거나 끼나요?", "트랙 양쪽 투명 레일이 구슬을 단단히 잡아 주고, 좀처럼 앞으로 나가지 못하는 구슬은 물리가 살짝 밀어 줘서 30명이 함께 달려도 모두 결승선까지 완주해요. 구슬은 질량·마찰·반발을 계산하는 3D 물리 엔진(cannon-es)으로 실제처럼 구르고 튕겨요."),
("한 판은 얼마나 걸리나요?", "6명이면 1등이 40초 안팎, 마지막 구슬까지 50초쯤 걸려요. 슬라이딩 게이트에 걸리면 조금 더 걸릴 수 있어요."),
],
},
{
"slug": "roulette", "tab": "룰렛", "icon": "🎯", "name": "룰렛 돌리기", "short": "항목을 넣고 돌림판을 돌려 하나를 골라요",
"title": "룰렛 돌리기 · 돌림판 - 무료 온라인 룰렛",
"h1": "룰렛 돌리기 · 돌림판",
"desc": "항목만 적으면 바로 돌아가는 무료 온라인 룰렛(돌림판). 점심 메뉴, 커피 내기, 벌칙, 당첨자 추첨까지 휴대폰에서 가입 없이 공정하게 정하세요. 만든 룰렛은 링크로 공유할 수 있어요.",
"lead": "아래 칸에 항목을 적고 START를 누르세요. 가입도 설치도 없어요.",
"form": wheel_box("main", PRESETS[0][1], PRESETS),
"content": """<h2>온라인 룰렛, 이렇게 쓰세요</h2>
<p>항목 칸에 고를 후보를 한 줄에 하나씩 적으면 돌림판이 바로 바뀌어요. 쉼표로 이어 적어도 됩니다. 가운데 START 버튼이나 아래 ‘룰렛 돌리기’ 버튼을 누르면 몇 초 동안 돌다가 바늘이 가리키는 칸이 결과로 나와요.</p>
<ul><li><b>점심 메뉴 정하기</b>: ‘점심 메뉴’ 버튼을 누르거나 가고 싶은 식당을 적어 보세요.</li>
<li><b>커피 내기·벌칙</b>: 당첨 칸 하나와 ‘통과’ 칸 여러 개를 넣으면 돼요.</li>
<li><b>발표 순서·당첨자 추첨</b>: 이름을 넣고 ‘당첨된 항목은 다음 판에서 빼기’를 켜면 한 명씩 차례로 뽑을 수 있어요.</li></ul>
<h2>정말 공정한가요?</h2>
<p>결과는 돌리기 전에 브라우저의 암호용 난수(crypto.getRandomValues)로 정해져요. 모든 칸이 똑같은 확률로 뽑히고, 칸 이름의 길이나 순서는 결과에 영향을 주지 않습니다. 같은 항목을 여러 번 적으면 그 항목이 뽑힐 확률이 그만큼 커지니, 확률을 다르게 하고 싶을 때 활용하세요.</p>
<h2>만든 룰렛 공유하기</h2>
<p>항목을 바꾸면 주소 끝에 항목이 함께 저장돼요. ‘공유하기’를 눌러 카톡으로 보내면 받은 사람도 같은 룰렛을 바로 돌릴 수 있어요. 입력한 항목은 이 기기에도 저장되어 다음에 들어와도 그대로 남아 있어요.</p>""",
"faq": [
("룰렛 항목은 몇 개까지 넣을 수 있나요?", "최대 100개까지 넣을 수 있어요. 항목이 많을수록 칸이 좁아져 글자가 잘릴 수 있으니 20개 안쪽이 보기 좋아요."),
("특정 항목이 더 잘 나오게 할 수 있나요?", "같은 항목을 두 번, 세 번 적으면 그만큼 칸이 늘어나 뽑힐 확률이 커져요. 예를 들어 ‘짜장면’을 두 번 적으면 다른 메뉴보다 두 배 잘 나와요."),
("입력한 항목이 어딘가에 저장되나요?", "서버로는 보내지 않아요. 다음에 다시 쓰기 편하도록 이 기기의 브라우저에만 저장되고, ‘모두 지우기’로 언제든 지울 수 있어요."),
("돌림판과 룰렛은 같은 건가요?", "네, 같은 도구예요. 원판 돌리기, 돌림판, 룰렛 돌리기 모두 이 화면에서 쓸 수 있어요."),
],
},
{
"slug": "ladder", "tab": "사다리타기", "icon": "🪜", "name": "사다리타기", "short": "이름과 결과를 넣고 사다리 게임",
"title": "사다리타기 - 무료 온라인 사다리 게임 (최대 10명)",
"h1": "사다리타기",
"desc": "참가자 이름과 결과만 적으면 바로 만드는 온라인 사다리타기. 커피 내기, 당첨자 뽑기, 순서 정하기를 휴대폰에서 가입 없이 공정하게. 최대 10명, 결과 가리기와 한 명씩 열기 지원.",
"lead": "인원을 고르고 이름과 결과를 적은 뒤 ‘사다리 만들기’를 누르세요.",
"form": LADDER,
"content": """<h2>사다리타기 하는 법</h2>
<ol><li>참가 인원을 고르고 위 칸에는 이름, 아래 칸에는 결과(당첨·꽝, 순서 등)를 적어요.</li>
<li>‘사다리 만들기’를 누르면 가로줄이 무작위로 놓인 새 사다리가 만들어져요.</li>
<li>이름을 하나씩 누르면 그 사람이 내려가는 길이 색깔 선으로 그려지고, 도착한 결과가 열려요. ‘전체 결과 보기’로 한 번에 볼 수도 있어요.</li></ol>
<h2>사다리 결과는 왜 겹치지 않을까</h2>
<p>사다리는 가로줄을 만날 때마다 옆으로 옮겨 가며 내려가요. 한 가로줄은 두 사람의 자리를 서로 바꾸는 것과 같아서, 아무리 복잡하게 그어도 두 사람이 같은 결과에 도착하는 일은 없어요. 그래서 결과 칸 수와 참가자 수가 같으면 모두가 하나씩 결과를 받습니다.</p>
<p>골라줘의 사다리는 같은 높이에 가로줄이 이어 붙지 않게 하고, 이웃한 두 줄 사이에는 가로줄이 최소 하나씩 들어가도록 만들어요. 가로줄 위치는 브라우저의 암호용 난수로 정해져서 누가 만들어도 미리 결과를 알 수 없어요.</p>
<h2>이럴 때 쓰기 좋아요</h2>
<ul><li>커피 쏘기, 밥값 내기 같은 내기</li><li>청소 당번, 발표 순서, 자리 배정</li><li>모임 경품 추첨, 반 친구들 역할 나누기</li></ul>""",
"faq": [
("몇 명까지 할 수 있나요?", "2명부터 10명까지 할 수 있어요. 더 많은 인원에서 몇 명만 뽑으려면 제비뽑기가 편해요."),
("결과를 미리 보지 못하게 할 수 있나요?", "‘결과를 가려 두고 하나씩 열기’를 켜 두면 결과 칸이 ?로 가려지고, 이름을 눌러 내려가야 열려요."),
("같은 사다리로 다시 할 수 있나요?", "이름을 다시 눌러도 같은 길로 내려가요. 새로 하려면 ‘새 사다리로 다시’를 누르면 가로줄이 새로 그어져요."),
("결과를 단톡방에 올리고 싶어요.", "‘결과 복사’를 누르면 ‘이름 → 결과’ 목록이 복사돼서 카톡에 바로 붙여 넣을 수 있어요."),
],
},
{
"slug": "draw", "tab": "제비뽑기", "icon": "🎟️", "name": "제비뽑기", "short": "명단에서 당첨자를 무작위로 뽑아요",
"title": "제비뽑기 - 이름 랜덤 뽑기 · 당첨자 추첨 무료",
"h1": "제비뽑기 · 랜덤 이름 뽑기",
"desc": "명단을 붙여 넣고 누르면 당첨자를 무작위로 뽑아 주는 온라인 제비뽑기. 여러 명 한 번에 뽑기, 뽑힌 사람 빼고 계속 뽑기, 결과 복사까지. 이벤트 추첨·발표자 뽑기에 무료로 쓰세요.",
"lead": "이름을 한 줄에 하나씩 적고 뽑을 인원을 정한 뒤 누르세요.",
"form": DRAW,
"content": """<h2>제비뽑기, 이렇게 쓰세요</h2>
<p>참가자 이름을 한 줄에 하나씩 적거나, 엑셀·단톡방에서 복사한 명단을 그대로 붙여 넣으세요. 쉼표로 이어진 명단도 알아서 나눠요. 뽑을 인원을 정하고 버튼을 누르면 이름이 빠르게 돌아가다 당첨자가 나와요.</p>
<ul><li><b>이벤트·경품 추첨</b>: 댓글 참여자 명단을 붙여 넣고 당첨 인원만큼 뽑으세요.</li>
<li><b>발표 순서</b>: ‘뽑힌 사람은 목록에서 빼기’를 켜고 한 명씩 누르면 차례대로 순서가 정해져요.</li>
<li><b>수업 시간 발표자</b>: 반 명단을 한 번 넣어 두면 다음 시간에도 그대로 남아 있어요.</li></ul>
<h2>공정하게 뽑히나요?</h2>
<p>당첨자는 브라우저의 암호용 난수로 명단을 고르게 섞은 뒤 앞에서부터 정해요. 모든 사람이 같은 확률로 뽑히고, 명단 순서는 결과에 영향을 주지 않아요. 여러 명을 뽑을 때 같은 사람이 두 번 뽑히는 일도 없어요.</p>
<p>공개 추첨이 필요하면 화면을 녹화하거나 결과를 바로 복사해 공지에 올리세요.</p>""",
"faq": [
("같은 이름이 두 명이면 어떻게 하나요?", "‘김민준A’, ‘김민준B’처럼 구분해서 적어 주세요. 똑같이 적으면 두 사람으로 따로 뽑혀요."),
("뽑힌 사람을 빼고 다시 뽑을 수 있나요?", "‘뽑힌 사람은 목록에서 빼기’를 켜고 뽑으면 당첨자가 명단에서 빠지고 남은 인원이 표시돼요."),
("명단이 저장되나요?", "이 기기의 브라우저에만 저장돼 다음에 열어도 남아 있어요. 서버로는 보내지 않아요."),
("한 번에 몇 명까지 뽑을 수 있나요?", "명단은 최대 100명이고, 그 안에서 원하는 만큼 뽑을 수 있어요."),
],
},
{
"slug": "team", "tab": "팀 나누기", "icon": "👥", "name": "팀 나누기", "short": "명단을 무작위로 팀·조 편성",
"title": "팀 나누기 - 랜덤 조 편성기 무료",
"h1": "팀 나누기 · 랜덤 조 편성",
"desc": "이름만 넣으면 팀 수나 한 팀 인원에 맞춰 무작위로 나눠 주는 랜덤 팀 나누기(조 편성기). 체육 수업, 회사 워크숍, 풋살·게임 팀 짜기에 무료로 쓰세요. 결과는 복사해 바로 공유.",
"lead": "명단을 적고 팀 수(또는 한 팀 인원)를 정한 뒤 누르세요.",
"form": TEAM,
"content": """<h2>팀 나누기, 두 가지 방법</h2>
<p><b>팀 수로 나누기</b>는 ‘3팀으로 나눠 줘’처럼 팀 개수를 정하는 방법이에요. 인원이 딱 나눠떨어지지 않으면 몇 팀에 한 명씩 더 들어가서 팀끼리 인원 차이는 많아야 한 명이에요.</p>
<p><b>한 팀 인원으로 나누기</b>는 ‘4명씩 조를 짜 줘’처럼 한 팀에 들어갈 사람 수를 정하는 방법이에요. 필요한 팀 수를 알아서 계산하고, 남는 사람은 여러 팀에 고르게 나눠 넣어요.</p>
<h2>이럴 때 쓰기 좋아요</h2>
<ul><li>체육 수업·운동회 팀 편성, 모둠 활동 조 짜기</li>
<li>회사 워크숍, 신입 교육 조 편성</li>
<li>풋살·농구·게임 내전 팀 짜기</li></ul>
<h2>마음에 안 들면 다시</h2>
<p>버튼을 다시 누르면 새로 섞어서 나눠요. 결과가 정해지면 ‘결과 복사’로 ‘1팀: 이름, 이름…’ 형태의 글을 복사해 단톡방이나 공지에 붙여 넣으세요.</p>""",
"faq": [
("팀마다 인원이 똑같이 나오나요?", "나눠떨어지면 똑같고, 아니면 팀끼리 많아야 한 명 차이로 고르게 나눠요."),
("실력이 비슷하게 나눌 수 있나요?", "지금은 완전 무작위로 나눠요. 실력을 맞추고 싶다면 잘하는 사람끼리 먼저 팀 수만큼 나눠 적고 따로 돌리는 방법을 쓰세요."),
("명단이 저장되나요?", "이 기기의 브라우저에만 저장돼 다음에도 그대로 쓸 수 있어요."),
],
},
{
"slug": "number", "tab": "숫자·로또", "icon": "🔢", "name": "랜덤 숫자 뽑기 · 로또 번호", "short": "범위 안 숫자 추첨, 로또 번호 생성",
"title": "랜덤 숫자 뽑기 · 로또 번호 생성기 무료",
"h1": "랜덤 숫자 뽑기 · 로또 번호 생성기",
"desc": "최소·최대 범위를 정해 랜덤 숫자를 뽑거나, 1부터 45까지 로또 번호 6개를 자동으로 만들어 주는 무료 번호 생성기. 중복 없이 여러 개 뽑기, 정렬, 결과 복사 지원.",
"lead": "범위와 개수를 정하고 누르세요. 로또 번호는 아래 버튼 하나면 돼요.",
"form": NUMBER,
"content": """<h2>랜덤 숫자 뽑기 쓰는 법</h2>
<p>최소와 최대 숫자, 뽑을 개수를 정하고 버튼을 누르세요. ‘같은 숫자 안 나오게’를 켜 두면 번호표 추첨처럼 한 번 나온 숫자는 다시 나오지 않아요. 끄면 주사위를 여러 번 던지듯 같은 숫자가 다시 나올 수 있어요.</p>
<ul><li><b>번호표 추첨</b>: 1부터 참가자 수까지, 당첨 인원만큼 뽑기</li>
<li><b>출석 번호로 발표자 정하기</b>: 1부터 반 인원까지 1개</li>
<li><b>주사위 대신</b>: 1부터 6까지, 중복 허용</li></ul>
<h2>로또 번호 생성기</h2>
<p>1부터 45까지 숫자 중 겹치지 않게 6개를 뽑아 작은 순서로 보여 줘요. 공은 실제 로또 공처럼 번호대별 색으로 표시돼요. 한 번에 최대 5게임까지 만들 수 있어요.</p>
<p>로또는 매 회차 모든 번호 조합의 당첨 확률이 똑같아요(1등 약 814만분의 1). 어떤 생성기도 당첨 확률을 높여 주지는 못하니, 재미로 번호를 고를 때만 쓰고 무리한 구매는 피하세요.</p>""",
"faq": [
("뽑힌 숫자는 정말 무작위인가요?", "브라우저의 암호용 난수로 뽑아서 범위 안 모든 숫자가 같은 확률로 나와요."),
("최대 몇 개까지 뽑을 수 있나요?", "한 번에 1,000개까지 뽑을 수 있어요. 중복 없이 뽑을 때는 범위 안 숫자 개수까지만 나와요."),
("로또 번호 생성기로 당첨 확률이 오르나요?", "아니요. 로또는 모든 조합의 확률이 같아서 어떤 방법으로 고르든 1등 확률은 약 814만분의 1로 같아요."),
],
},
{
"slug": "lunch", "tab": "점심 메뉴", "icon": "🍱", "name": "점심 메뉴 룰렛", "short": "오늘 뭐 먹지? 메뉴 추천 룰렛",
"title": "점심 메뉴 추천 룰렛 - 오늘 뭐 먹지?",
"h1": "점심 메뉴 추천 룰렛",
"desc": "오늘 뭐 먹지 고민될 때 돌리는 점심·저녁 메뉴 추천 룰렛. 한식, 중식, 일식, 양식, 분식, 야식 메뉴를 바로 골라 돌리고, 원하는 메뉴로 바꿔 동료와 공유하세요.",
"lead": "종류를 고르고 START를 누르세요. 메뉴는 마음대로 고칠 수 있어요.",
"form": wheel_box("lunch", LUNCH[0][1], LUNCH, "메뉴 룰렛 돌리기"),
"content": """<h2>오늘 뭐 먹지? 룰렛에 맡겨 보세요</h2>
<p>점심시간마다 반복되는 ‘아무거나’ 대화를 끝내는 가장 빠른 방법이에요. 위에서 한식·중식·일식 같은 종류를 고르면 그 종류의 대표 메뉴로 룰렛이 채워져요. 회사 근처에 없는 메뉴는 지우고, 자주 가는 식당 이름을 넣어도 돼요.</p>
<h2>팀원과 함께 쓰는 법</h2>
<ul><li>메뉴를 고친 뒤 ‘공유하기’를 누르면 같은 룰렛 주소가 복사돼요. 단톡방에 올려 두면 매일 같은 목록으로 돌릴 수 있어요.</li>
<li>어제 먹은 메뉴가 또 나오는 게 싫다면 ‘당첨된 항목은 다음 판에서 빼기’를 켜 두세요.</li>
<li>모두가 좋아하는 메뉴는 두 번 적어 두면 더 자주 나와요.</li></ul>
<h2>메뉴 고르기 작은 팁</h2>
<p>룰렛 결과가 나왔는데 아쉬운 마음이 든다면, 사실 먹고 싶은 게 따로 있다는 뜻일 수 있어요. 그럴 땐 그 메뉴로 정하는 것도 좋은 결정이에요.</p>""",
"faq": [
("메뉴를 직접 바꿀 수 있나요?", "네. 항목 칸에서 지우거나 새로 적으면 바로 룰렛에 반영되고, 이 기기에 저장돼요."),
("저녁 메뉴나 야식도 있나요?", "‘저녁·야식’ 버튼을 누르면 치킨, 족발, 삼겹살 같은 메뉴로 바뀌어요."),
("다른 사람에게 이 룰렛을 보낼 수 있나요?", "‘공유하기’를 누르면 지금 메뉴 목록이 담긴 주소가 복사돼요. 받은 사람이 열면 같은 룰렛이 나와요."),
],
},
]

INDEX_LIST_TITLE = "다른 랜덤 도구"

ABOUT = """<p>골라줘는 고르기 어려운 순간을 공정하고 재미있게 정해 주는 무료 랜덤 도구 모음입니다. 구슬 레이스 뽑기, 룰렛(돌림판), 사다리타기, 제비뽑기, 팀 나누기, 랜덤 숫자·로또 번호, 점심 메뉴 룰렛을 휴대폰에서 바로 쓸 수 있어요.</p>
<h2>원칙</h2><ul><li>모든 결과는 이용자의 브라우저 안에서 암호용 난수로 정해집니다. 운영자도 결과를 미리 알거나 바꿀 수 없어요.</li>
<li>입력한 이름과 항목은 서버로 보내지 않고 이 기기의 브라우저에만 저장합니다.</li>
<li>가입, 설치, 결제 없이 무료로 씁니다.</li></ul>
<h2>유의 사항</h2><p>골라줘는 재미와 편의를 위한 도구입니다. 금전이 걸린 도박이나 법적 효력이 필요한 공식 추첨에는 쓰지 마세요.</p>
<p>필요한 기능이나 잘못된 점은 <a href="/contact/">문의</a>로 알려 주세요.</p>"""
