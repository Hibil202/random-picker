// 골라줘 공통: 공유하기
(function () {
  document.querySelectorAll("[data-share]").forEach(function (b) {
    b.addEventListener("click", function () {
      var msg = b.parentNode.querySelector(".share-msg");
      var data = { title: document.title, url: location.href };
      if (navigator.share) { navigator.share(data).catch(function () {}); return; }
      var done = function () { if (msg) msg.textContent = "주소를 복사했어요. 카톡이나 문자에 붙여 넣으세요."; };
      if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(done, function () { if (msg) msg.textContent = data.url; });
      else if (msg) msg.textContent = data.url;
    });
  });
})();
// 지금 보고 있는 탭을 가운데로
(function () {
  var t = document.querySelector(".tabs"), on = t && t.querySelector(".on");
  if (on) t.scrollLeft = on.offsetLeft - (t.clientWidth - on.clientWidth) / 2;
})();
