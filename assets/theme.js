/**
 * 版式令牌注入器
 * ---------------------------------------------------------------
 * 后台改了 content/theme.json 之后，前台不需要重新构建 CSS：
 * 这里把令牌写成 <html> 上的内联 CSS 变量，样式表照旧用 var() 读取。
 *
 * 两个原则：
 * 1. 只做“倍率乘法”，不改断点自己的 clamp 曲线，所以调档不会打乱响应式；
 * 2. 值等于默认值时不写入，避免给元素增加无意义的内联样式（也方便排查）。
 *
 * 取值顺序：window.DSG_EMBEDDED.theme（同步，零闪动）→ content/theme.json
 */
(function (global) {
  "use strict";

  var DEFAULT = {
    /* 2026-12-01：新增 cardTitle / cardText / cardBtn / cardShare 四个档位。
       背景：活动条目的字号原来写死在 dsg-2026.css 里，后台三个字号档位只管
       首屏标题和区块标题，怎么拖都不动卡片，用户去后台找不到地方调。
       现在把这四处也接成倍率，默认 1 = 与现在的样子完全一致。 */
    scale: {
      hero: 1, display: 1, h2: 1, h3: 1, sectionY: 1, sectionYSm: 1,
      cardTitle: 1, cardText: 1, cardBtn: 1, cardShare: 1
    },
    layout: { pageMax: 1240, gutterMin: 20, gutterVw: 5, gutterMax: 64 },
    shape: { radius: 8 },
    image: { heroBg: "" },
    /* 2026-12-02：活动条目「分享至：微信」按钮的显隐开关。
       all 是一刀切（false = 全部隐藏），下面三类各自独立。
       写成 <html data-share-*>，由样式表隐藏，不依赖 Alpine 状态，
       首屏不会先闪出来再消失。 */
    share: { all: "on", summit: "on", city: "on", elite: "on" },
    color: {
      ink: "#111315", ink2: "#1d2328", muted: "#6a7178", line: "#dfe4e8",
      paper: "#f7f6f1", gold: "#b8924a", teal: "#00c0b0", blue: "#1070f8",
      green: "#41765f",
      /* 2026-11-19：把首屏底色、深色区底色、深色区文字也纳入可配置，
         原来这三个值是写死在样式表里的（#0d182d / #0b0d10 / #f7f8fa）。 */
      heroBase: "#0d182d", darkBase: "#0b0d10", onDark: "#f7f8fa"
    }
  };

  var COLOR_VARS = {
    ink: "--ink", ink2: "--ink-2", muted: "--muted", line: "--line",
    paper: "--paper", gold: "--gold", teal: "--teal", blue: "--blue", green: "--green",
    heroBase: "--hero-base", darkBase: "--dark-base", onDark: "--on-dark"
  };

  var LOCKED_LAYOUT_CSS = `
@media (min-width: 861px) {
  :root {
    --page-max: 1760px;
    --gutter: 72px;
    --page-w: min(1760px, calc(100% - 144px));
    --site-max: 1760px;
    --site-pad: 72px;
  }
  .site-header, .hero, .section, .about-hero, .about-overview,
  .innovation-leadership, .program-hero, .footer {
    width: min(1760px, calc(100% - 144px)) !important;
    max-width: 1760px !important;
    margin-left: auto !important;
    margin-right: auto !important;
  }
  .site-header > .nav {
    width: 100% !important;
    max-width: none !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding-left: 72px !important;
    padding-right: 72px !important;
  }
  .container {
    width: min(1760px, calc(100% - 144px)) !important;
    max-width: 1760px !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding-left: 72px !important;
    padding-right: 72px !important;
  }
  .section > .container,
  .program-hero > .container, .about-overview > .container,
  .innovation-leadership > .container, .dt-body > .container {
    width: 100% !important;
    max-width: none !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding-left: 72px !important;
    padding-right: 72px !important;
  }
  .hero > .hero-inner {
    width: 100% !important;
    max-width: none !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding-left: 72px !important;
  }
  .act-sum > .container, .dt-brief > .container, .ev-banner > .container {
    width: min(1760px, calc(100% - 144px)) !important;
    max-width: 1760px !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding-left: 72px !important;
    padding-right: 72px !important;
  }
  .footer {
    padding-left: 72px !important;
    padding-right: 72px !important;
  }
  .footer-inner {
    width: 100% !important;
    max-width: none !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
}
`;

  function injectLockedLayout() {
    var inject = function (doc) {
      try {
        if (!doc || !doc.head || !doc.createElement) return;
        if (doc.getElementById("dsg-locked-layout")) return;
        var style = doc.createElement("style");
        style.id = "dsg-locked-layout";
        style.setAttribute("data-source", "theme.js");
        style.textContent = LOCKED_LAYOUT_CSS;
        doc.head.appendChild(style);
      } catch (e) { /* 注入失败时保留原页面，不影响脚本其它逻辑 */ }
    };

    inject(document);
    document.addEventListener("DOMContentLoaded", function () {
      var frame = document.getElementById("finFrame");
      if (!frame) return;
      var timer = setInterval(function () {
        try {
          var doc = frame.contentDocument;
          if (doc && doc.head && doc.body) {
            inject(doc);
            clearInterval(timer);
          }
        } catch (e) { /* 跨域或尚未可访问时继续等 */ }
      }, 100);
      frame.addEventListener("load", function () {
        try { inject(frame.contentDocument); } catch (e) { /* 忽略 */ }
        clearInterval(timer);
      });
      setTimeout(function () { clearInterval(timer); }, 15000);
    });
  }

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : fallback;
  }

  function scaleOf(cfg, key) {
    var v = (cfg.scale || {})[key];
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : DEFAULT.scale[key];
  }

  function rawOf(cfg, group, key) {
    var v = (cfg[group] || {})[key];
    return v == null ? DEFAULT[group][key] : v;
  }

  function apply(cfg) {
    if (!cfg || typeof cfg !== "object") cfg = {};
    var root = document.documentElement;
    var set = function (name, value, isDefault) {
      if (isDefault) root.style.removeProperty(name);
      else root.style.setProperty(name, value);
    };

    // 字号与纵向节奏：纯倍率
    [
      ["hero", "--t-hero"], ["display", "--t-display"], ["h2", "--t-h2"],
      ["h3", "--t-h3"], ["sectionY", "--t-sec"], ["sectionYSm", "--t-sec-sm"],
      ["cardTitle", "--t-card-title"], ["cardText", "--t-card-text"],
      ["cardBtn", "--t-card-btn"], ["cardShare", "--t-card-share"]
    ].forEach(function (pair) {
      var v = scaleOf(cfg, pair[0]);
      set(pair[1], String(v), Math.abs(v - DEFAULT.scale[pair[0]]) < 1e-6);
    });

    // 栅格
    var pageMax = num(rawOf(cfg, "layout", "pageMax"), DEFAULT.layout.pageMax);
    set("--page-max", pageMax + "px", pageMax === DEFAULT.layout.pageMax);

    var gMin = num(rawOf(cfg, "layout", "gutterMin"), DEFAULT.layout.gutterMin);
    var gVw = num(rawOf(cfg, "layout", "gutterVw"), DEFAULT.layout.gutterVw);
    var gMax = num(rawOf(cfg, "layout", "gutterMax"), DEFAULT.layout.gutterMax);
    var gutter = "clamp(" + gMin + "px, " + gVw + "vw, " + gMax + "px)";
    var gutterDefault = gMin === DEFAULT.layout.gutterMin &&
      gVw === DEFAULT.layout.gutterVw && gMax === DEFAULT.layout.gutterMax;
    set("--gutter", gutter, gutterDefault);

    // 圆角
    var radius = num(rawOf(cfg, "shape", "radius"), DEFAULT.shape.radius);
    set("--radius", radius + "px", radius === DEFAULT.shape.radius);

    // 颜色
    Object.keys(COLOR_VARS).forEach(function (key) {
      var val = String(rawOf(cfg, "color", key) || "").trim();
      if (!val) { root.style.removeProperty(COLOR_VARS[key]); return; }
      set(COLOR_VARS[key], val, val.toLowerCase() === String(DEFAULT.color[key]).toLowerCase());
    });

    // 首屏背景图：留空表示沿用样式表里的默认图（内容不做任何改变）。
    // 用绝对地址写入，避免 url() 的相对路径按 <html> 内联样式解析而 404。
    var heroBg = String(rawOf(cfg, "image", "heroBg") || "").trim();
    if (heroBg) {
      var abs = heroBg;
      try { abs = new URL(heroBg, location.href).href; } catch (e) { /* 保持原样 */ }
      root.style.setProperty("--hero-bg", 'url("' + abs + '")');
    } else {
      root.style.removeProperty("--hero-bg");
    }

    global.DSG_THEME = cfg;

    // 分享按钮显隐：写成 <html> 上的属性，样式表按属性选择器隐藏
    var share = cfg.share || {};
    root.setAttribute("data-share-all", String(share.all) === "off" ? "off" : "on");
    ["summit", "city", "elite"].forEach(function (k) {
      root.setAttribute("data-share-" + k, String(share[k]) === "off" ? "off" : "on");
    });

    document.dispatchEvent(new CustomEvent("dsg:theme", { detail: cfg }));
  }

  function fromEmbedded() {
    var emb = global.DSG_EMBEDDED;
    return emb && emb.theme && typeof emb.theme === "object" ? emb.theme : null;
  }

  /* 后台「外观」改完存在同源 localStorage 里（还没导出/发布时）。
     前台把它叠在已发布配置上 —— 后台把分享按钮关了、字号拖了，刷新前台就照做，
     不用先导出 theme.json 再构建。

     2026-12-02：草稿带构建戳。戳对不上＝发布前的旧设置，直接忽略，
     否则旧草稿会一直盖住新发布的值（「后台改了、线上没变」）。 */
  function fromDraft() {
    try {
      var raw = global.localStorage.getItem("dsg-admin-theme-v1");
      var env = raw ? JSON.parse(raw) : null;
      if (!env || typeof env !== "object" || !env.__stamp || !env.data) return null;
      if (global.DSG_DATA_STAMP && env.__stamp !== global.DSG_DATA_STAMP) return null;
      return typeof env.data === "object" ? env.data : null;
    } catch (err) { return null; }
  }

  function merge(base, over) {
    if (!over) return base;
    var out = {};
    var g, k;
    for (g in base) out[g] = base[g];
    for (g in over) {
      if (over[g] && typeof over[g] === "object" && !Array.isArray(over[g])
          && base[g] && typeof base[g] === "object") {
        out[g] = {};
        for (k in base[g]) out[g][k] = base[g][k];
        for (k in over[g]) out[g][k] = over[g][k];
      } else {
        out[g] = over[g];
      }
    }
    return out;
  }

  function load() {
    var sync = fromEmbedded();
    var draft = fromDraft();
    if (sync) apply(merge(sync, draft));
    // file:// 下直接双击打开时只认内嵌快照（fetch 会被 CORS 拦，报了也没用）；
    // 线上（http/https）先套快照保证首屏不闪，再拉一次源文件——
    // 后台改完 content/theme.json 后刷新即生效，不必重建内嵌快照。
    if (sync && location.protocol === "file:") return;
    fetch("content/theme.json", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) { if (cfg) apply(merge(cfg, fromDraft())); })
      .catch(function () { /* 读不到就沿用已应用的值，不影响渲染 */ });
  }

  global.DSGTheme = { apply: apply, load: load, defaults: DEFAULT };
  injectLockedLayout();
  load();
})(window);
