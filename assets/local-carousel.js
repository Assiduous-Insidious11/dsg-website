/* ============================================================
   本机预览专用（2026-12-01）：活动条目左右轮播的交互。
   —— 不上线。上线前删掉 events.html 末尾引用本文件的那一行即可。

   一条一屏：
     · 箭头翻页（到底自动置灰，不循环）
     · 鼠标按住拖动
     · 触屏左右滑
     · 切换类型（峰会 / 城市沙龙 / 六人谈）后自动回到第一张
   卡片本身没动，还是 Alpine 渲染的那套，这里只负责“怎么滚”。
   ============================================================ */
(function () {
  "use strict";

  function init(root) {
    var list = root.querySelector(".ev2-list");
    if (!list) return;
    var ctrl = root.querySelector(".ev2-ctrl");
    var prev = root.querySelector('[data-dir="-1"]');
    var next = root.querySelector('[data-dir="1"]');
    var label = root.querySelector("[data-count]");

    function cards() {
      return Array.prototype.filter.call(list.children, function (el) {
        return el.nodeType === 1 && el.classList.contains("ev2");
      });
    }
    function step() {
      var first = cards()[0];
      if (!first) return list.clientWidth || 1;
      var gap = parseFloat(window.getComputedStyle(list).columnGap) || 20;
      return first.getBoundingClientRect().width + gap;
    }
    function index() {
      var s = step();
      return s ? Math.round(list.scrollLeft / s) : 0;
    }
    function sync() {
      var n = cards().length;
      var i = Math.max(0, Math.min(index(), n - 1));
      if (label) label.textContent = n ? (i + 1) + " / " + n : "";
      if (prev) prev.disabled = i <= 0;
      if (next) next.disabled = i >= n - 1;
      if (ctrl) ctrl.hidden = n <= 1;
    }
    function go(dir) {
      list.scrollBy({ left: dir * step(), behavior: "smooth" });
    }

    if (prev) prev.addEventListener("click", function () { go(-1); });
    if (next) next.addEventListener("click", function () { go(1); });

    var ticking = false;
    list.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () { ticking = false; sync(); });
    }, { passive: true });
    window.addEventListener("resize", sync);

    /* 鼠标拖动：触屏交给浏览器原生滑动，不拦截。
       松手按方向定去向——拖过 40px 就翻一页，别让人拖半张卡还被弹回原处。 */
    var down = false, startX = 0, startLeft = 0, moved = false;
    list.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch") return;
      down = true;
      moved = false;
      startX = e.clientX;
      startLeft = list.scrollLeft;
      list.classList.add("is-drag");
    });
    window.addEventListener("pointermove", function (e) {
      if (!down) return;
      var dx = e.clientX - startX;
      if (Math.abs(dx) > 4) moved = true;
      list.scrollLeft = startLeft - dx;
    });
    window.addEventListener("pointerup", function (e) {
      if (!down) return;
      down = false;
      list.classList.remove("is-drag");
      var s = step();
      if (!s) return;
      var n = cards().length;
      var i = Math.round(startLeft / s);
      if (Math.abs(e.clientX - startX) > 40) i += (e.clientX < startX ? 1 : -1);
      i = Math.max(0, Math.min(i, n - 1));
      list.scrollTo({ left: i * s, behavior: "smooth" });
    });
    /* 拖动松手的那一下会顺带触发 click，别让它跳进详情页 */
    list.addEventListener("click", function (e) {
      if (!moved) return;
      moved = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    /* 图片和链接的浏览器原生拖拽会抢掉手势，这里一律挡掉 */
    list.addEventListener("dragstart", function (e) { e.preventDefault(); });

    /* Alpine 每次切换类型都会重建卡片：条数变了就回到第一张 */
    var lastCount = -1;
    if (window.MutationObserver) {
      new MutationObserver(function () {
        var n = cards().length;
        if (n === lastCount) return;
        lastCount = n;
        list.scrollLeft = 0;
        sync();
      }).observe(list, { childList: true });
    }

    lastCount = cards().length;
    sync();
  }

  function boot() {
    /* 安全阀：只在本机（localhost / 127.0.0.1 / file://）或显式加了 ?carousel=1 时生效。
       线上域名一律不启用 —— 万一误发布，访客看到的还是原来的上下排列。 */
    var host = location.hostname;
    var local = host === "localhost" || host === "127.0.0.1" || host === "::1" || location.protocol === "file:";
    var forced = /[?&]carousel=1\b/.test(location.search);
    if (!local && !forced) return;
    document.documentElement.classList.add("is-ev2-carousel");
    Array.prototype.forEach.call(document.querySelectorAll("[data-ev2-carousel]"), init);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
