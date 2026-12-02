/* ============================================================
   活动条目轮播（2026-12-02 起随站上线，线上线下同一套规则）

   轮不轮播由后台「外观 → 活动条目轮播」里那一类是否勾「启用」决定：
   勾了＝滚动展示，取消＝原来的上下排列。前台不再自己判断环境，
   也不再看 ?carousel=1 这类参数。

   配置来源，按优先级：
     1. 同源 localStorage 里后台刚改的草稿（带当前构建戳才认）
     2. assets/embedded-data.js 里打包好的 content/carousel.json

   交互细节沿用 12-01 晚的定稿：
     · 箭头在条目外面，离卡片有明确间距（不压住条目）
     · 不显示 "3 / 5" 页码
     · 方向恒定：右箭头永远是「下一个从右边进来」，左箭头永远「上一个从左边进来」
     · 自动轮播间隔读配置（默认 5 秒），鼠标悬停暂停

   无限循环：把整组卡片前后各克隆一份，滚到克隆区后在动画结束瞬间平移一整组
   （画面完全一样，看不出来），这样永远不会出现「滚到头再倒回去」。
   ============================================================ */
(function () {
  "use strict";

  var DEFAULTS = { enabled: false, mode: "auto", axis: "x", step: 1, interval: 5, loop: true };
  var CLONE_CLASS = "is-clone";

  function clamp(v, lo, hi) {
    v = parseInt(v, 10);
    if (isNaN(v)) return lo;
    return Math.min(hi, Math.max(lo, v));
  }

  /* 后台「外观 → 活动条目轮播」的草稿存在同源 localStorage 里。
     前台读配置时把它叠在已发布配置之上 —— 后台勾了/取消了，前台刷新就照做，
     不需要等重新构建。

     2026-12-02：草稿外层带构建戳。戳和当前 embedded-data 对不上，说明这是
     上一次发布前的旧设置，直接丢掉——不然旧草稿会一直盖住新配置，
     出现「后台取消了轮播、线上还在轮播」。 */
  function adminDraft() {
    try {
      var raw = window.localStorage.getItem("dsg-admin-carousel-v1");
      var env = raw ? JSON.parse(raw) : null;
      if (!env || typeof env !== "object") return null;
      if (!env.__stamp || !env.data || typeof env.data !== "object") return null;
      if (window.DSG_DATA_STAMP && env.__stamp !== window.DSG_DATA_STAMP) return null;
      return env.data;
    } catch (err) { return null; }
  }

  function readConf(type) {
    var all = (window.DSG_EMBEDDED && window.DSG_EMBEDDED.carousel) || {};
    var ov = adminDraft() || {};
    var c = {};
    var k;
    for (k in all[type] || {}) c[k] = all[type][k];
    for (k in ov[type] || {}) c[k] = ov[type][k];
    return {
      /* 没有配置就按「不轮播」处理：宁可上下排列，也不能凭空自己滚起来 */
      enabled: c.enabled === undefined ? false : (c.enabled !== false && String(c.enabled) !== "false"),
      mode: c.mode === "manual" ? "manual" : "auto",
      axis: c.axis === "y" ? "y" : "x",
      step: clamp(c.step != null ? c.step : DEFAULTS.step, 1, 6),
      interval: clamp(c.interval != null ? c.interval : DEFAULTS.interval, 1, 10),
      loop: c.loop !== false && String(c.loop) !== "false",
    };
  }

  function init(root) {
    var list = root.querySelector(".ev2-list");
    if (!list) return;
    var ctrl = root.querySelector(".ev2-ctrl");
    var prev = root.querySelector('[data-dir="-1"]');
    var next = root.querySelector('[data-dir="1"]');

    var conf = DEFAULTS;
    var timer = null;
    var settleTimer = null;
    var paused = false;
    var built = 0;          // 已克隆的组数（0 或 1），用来判断是否需要重建

    /* ---------- 基础测量 ---------- */

    function allCards() {
      return Array.prototype.filter.call(list.children, function (el) {
        return el.nodeType === 1 && el.classList.contains("ev2");
      });
    }
    function realCards() {
      return allCards().filter(function (el) { return !el.classList.contains(CLONE_CLASS); });
    }
    function nReal() { return realCards().length; }

    function typeOf() {
      var first = realCards()[0];
      if (!first) return "city";
      var cls = first.className || "";
      if (cls.indexOf("ev2-summit") >= 0) return "summit";
      if (cls.indexOf("ev2-elite") >= 0) return "elite";
      return "city";
    }

    function vertical() { return conf.axis === "y"; }

    function stepSize() {
      var first = realCards()[0] || allCards()[0];
      if (!first) return 0;
      var st = window.getComputedStyle(list);
      if (vertical()) {
        var gapY = parseFloat(st.rowGap) || 16;
        return first.getBoundingClientRect().height + gapY;
      }
      var gapX = parseFloat(st.columnGap) || 20;
      return first.getBoundingClientRect().width + gapX;
    }

    function pos() { return vertical() ? list.scrollTop : list.scrollLeft; }

    function setPos(v) {
      if (vertical()) list.scrollTop = v; else list.scrollLeft = v;
    }

    /* ---------- 无限循环：前后各克隆一组 ---------- */

    function clearClones() {
      allCards().forEach(function (el) {
        if (el.classList.contains(CLONE_CLASS)) el.parentNode.removeChild(el);
      });
      built = 0;
    }


    /* 克隆出来的卡片只是用来填画面，必须彻底摘掉 Alpine 指令。
       否则 Alpine 会把这些节点当成新的 x-for 项重新求值，
       表达式里的 e 已经不在作用域里，整页刷屏报 "e is not defined"。 */
    function stripAlpine(node) {
      var els = [node].concat(Array.prototype.slice.call(node.querySelectorAll("*")));
      els.forEach(function (el) {
        Array.prototype.slice.call(el.attributes || []).forEach(function (a) {
          var n = a.name;
          if (n.indexOf("x-") === 0 || n.charAt(0) === ":" || n.charAt(0) === "@") {
            el.removeAttribute(n);
          }
        });
        el.removeAttribute("data-id");
        try {
          el._x_ignore = true;
          el._x_dataStack = undefined;
          el._x_bindings = undefined;
        } catch (err) { /* 忽略 */ }
      });
      return node;
    }

    function makeClone(el) {
      var c = el.cloneNode(true);
      c.classList.add(CLONE_CLASS);
      c.setAttribute("aria-hidden", "true");
      stripAlpine(c);
      Array.prototype.forEach.call(c.querySelectorAll("a,button"), function (t) { t.tabIndex = -1; });
      return c;
    }

    function buildLoop() {
      clearClones();
      var n = nReal();
      if (n < 2 || !conf.loop) {
        setPos(0);
        return;
      }
      var originals = realCards();
      // 前面一组：保持原顺序，插到最前面
      var before = document.createDocumentFragment();
      originals.forEach(function (el) { before.appendChild(makeClone(el)); });
      list.insertBefore(before, originals[0]);
      // 后面一组
      var after = document.createDocumentFragment();
      originals.forEach(function (el) { after.appendChild(makeClone(el)); });
      list.appendChild(after);
      built = 1;
      // 落点：第一张真实卡片
      jumpTo(n);
    }

    /* 瞬时跳（不带动画，也不让 scroll-snap 抢位置） */
    function jumpTo(index) {
      var s = stepSize();
      if (!s) return;
      var prevSnap = list.style.scrollSnapType;
      var prevBehavior = list.style.scrollBehavior;
      list.style.scrollSnapType = "none";
      list.style.scrollBehavior = "auto";
      setPos(index * s);
      window.requestAnimationFrame(function () {
        list.style.scrollSnapType = prevSnap || "";
        list.style.scrollBehavior = prevBehavior || "";
      });
    }

    /* 滚出边界后，把位置平移一整组，视觉上无缝 */
    function normalize() {
      if (!built) return;
      var n = nReal();
      var s = stepSize();
      if (!n || !s) return;
      var idx = Math.round(pos() / s);
      var target = null;
      if (idx < n) target = idx + n;              // 滚进了前克隆区
      else if (idx >= 2 * n) target = idx - n;    // 滚进了后克隆区
      if (target === null) return;
      jumpTo(target);
    }

    /* ---------- 控件状态 ---------- */

    function sync() {
      var n = nReal();
      if (!conf.enabled) { if (ctrl) ctrl.hidden = true; return; }
      if (ctrl) ctrl.hidden = n <= 1;
      var single = n <= 1;
      if (prev) prev.disabled = single || (!conf.loop && atStart());
      if (next) next.disabled = single || (!conf.loop && atEnd());
    }

    function atStart() { return pos() <= 2; }
    function atEnd() {
      if (built) return false;
      var max = vertical() ? list.scrollHeight - list.clientHeight : list.scrollWidth - list.clientWidth;
      return pos() >= max - 2;
    }

    /* ---------- 翻页：方向恒定 ---------- */

    function go(dir) {
      if (!conf.enabled) return false;
      var n = nReal();
      if (n <= 1) return false;
      if (!conf.loop && ((dir > 0 && atEnd()) || (dir < 0 && atStart()))) return false;
      var s = stepSize();
      if (!s) return false;
      // 一次滚 conf.step 张；平滑滚动，方向由 dir 决定，永远不反向
      var delta = dir * conf.step * s;
      if (vertical()) {
        list.scrollTo({ top: pos() + delta, behavior: "smooth" });
      } else {
        list.scrollTo({ left: pos() + delta, behavior: "smooth" });
      }
      return true;
    }

    /* ---------- 自动播 ---------- */

    function stopAuto() {
      if (timer) { clearTimeout(timer); timer = null; }
    }

    function scheduleAuto() {
      stopAuto();
      if (conf.mode !== "auto" || nReal() <= 1) return;
      if (paused || document.hidden) return;
      timer = setTimeout(function () {
        var moved = go(1);
        if (!moved && !conf.loop) { stopAuto(); return; }
        scheduleAuto();
      }, conf.interval * 1000);
    }

    function restartAuto() {
      stopAuto();
      setTimeout(scheduleAuto, 700);
    }

    if (prev) prev.addEventListener("click", function () { go(-1); restartAuto(); });
    if (next) next.addEventListener("click", function () { go(1); restartAuto(); });

    /* 滚动停下后再做一次归一化，避免在动画中间跳位置 */
    list.addEventListener("scroll", function () {
      sync();
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(function () {
        normalize();
        sync();
      }, 140);
    }, { passive: true });

    window.addEventListener("resize", function () {
      if (!built) { sync(); return; }
      jumpTo(nReal());   // 尺寸变了，重新落到第一张真实卡片
      sync();
    });

    root.addEventListener("mouseenter", function () { paused = true; stopAuto(); });
    root.addEventListener("mouseleave", function () { paused = false; scheduleAuto(); });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stopAuto(); else scheduleAuto();
    });

    /* ---------- 鼠标拖动（触屏交给浏览器原生滑动） ---------- */

    var down = false, startPoint = 0, startPos = 0, dragged = false;

    list.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch") return;
      down = true;
      dragged = false;
      startPoint = vertical() ? e.clientY : e.clientX;
      startPos = pos();
      list.classList.add("is-drag");
      stopAuto();
    });

    window.addEventListener("pointermove", function (e) {
      if (!down) return;
      var d = (vertical() ? e.clientY : e.clientX) - startPoint;
      if (Math.abs(d) > 4) dragged = true;
      setPos(startPos - d);
    });

    window.addEventListener("pointerup", function (e) {
      if (!down) return;
      down = false;
      list.classList.remove("is-drag");
      var s = stepSize();
      if (!s) return;
      var i = Math.round(pos() / s);
      var d = (vertical() ? e.clientY : e.clientX) - startPoint;
      if (Math.abs(d) > 40) i += (d < 0 ? 1 : -1);
      if (built) {
        // 克隆模式下不限制范围，交给 normalize 收口
        var lo = conf.loop ? 0 : nReal() - 1;
        var hi = conf.loop ? allCards().length - 1 : nReal() - 1;
        i = Math.min(hi, Math.max(lo, i));
      } else {
        i = Math.min(nReal() - 1, Math.max(0, i));
      }
      jumpTo(i);
      restartAuto();
    });

    /* 拖动松手会顺带触发 click，别让它跳进详情页 */
    list.addEventListener("click", function (e) {
      if (!dragged) return;
      dragged = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    list.addEventListener("dragstart", function (e) { e.preventDefault(); });

    /* ---------- 切换类型：按该类型的配置重来 ---------- */

    var lastSig = "";
    function applyConf() {
      conf = readConf(typeOf());
      document.documentElement.setAttribute("data-ev2-axis", conf.axis);
      if (!conf.enabled) {
        /* 后台「启用」没勾：这一类就老老实实上下排列，
           不克隆、不自动播、箭头整块收起。 */
        root.classList.add("is-static");
        stopAuto();
        clearClones();
        setPos(0);
        if (ctrl) ctrl.hidden = true;
        return;
      }
      root.classList.remove("is-static");
      buildLoop();
      sync();
      restartAuto();
    }

    function onCardsChanged() {
      var n = nReal();
      var sig = typeOf() + ":" + n;
      if (sig === lastSig) return;
      lastSig = sig;
      applyConf();
    }

    if (window.MutationObserver) {
      var mo = new MutationObserver(function () { onCardsChanged(); });
      mo.observe(list, { childList: true });
    }

    window.addEventListener("storage", function (ev) {
      if (ev.key && ev.key !== "dsg-admin-carousel-v1") return;
      lastSig = "";
      applyConf();
    });

    onCardsChanged();
    // 图片尺寸可能改变第一张卡的高度，稍后再对齐一次
    setTimeout(function () { if (built) jumpTo(nReal()); sync(); }, 400);
  }

  function boot() {
    /* 2026-12-02：取消「只在本机轮播」的硬限制。
       轮还是停，完全由后台「外观 → 活动条目轮播」里那个「启用」决定：
       勾了就是轮播，没勾就是原来的上下排列。线上线下同一个规则。 */
    document.documentElement.classList.add("is-ev2-carousel");
    Array.prototype.forEach.call(document.querySelectorAll("[data-ev2-carousel]"), init);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
