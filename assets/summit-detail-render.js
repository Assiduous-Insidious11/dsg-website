/* 年度峰会详情渲染共用模块：后台「预览效果」与真实前台 activity.html 共用同一套数据绑定逻辑。
   数据源：后台「保存并发布」写入 content/events.json 的 summitDetail。 */
(function () {
  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildSrcdoc(rawTplWithToken, detail, opts) {
    opts = opts || {};
    var tpl = String(rawTplWithToken || "");
    if (tpl.indexOf("@@DSG_CLOSE_SCRIPT@@") === -1) {
      // 若传入的已是还原后的模板字符串，原样兼容
    }
    var f = detail || {};
    var origMatch = tpl.match(/window\.DSG_DATA = (\{[\s\S]*?\});/);
    var origD = origMatch ? JSON.parse(origMatch[1]) : {};

    var spList = Array.isArray(f.speakers) ? f.speakers : (origD.speakers || []);
    var speakers = spList.map(function (sp) {
      var name = sp.name || "";
      var tag = sp.tag || sp.company || "";
      var q0 = sp.question != null ? sp.question : ("› 谁是" + name + "？");
      var q1 = sp.session != null ? sp.session : "";
      var d0 = sp.intro != null ? sp.intro : "";
      var d1 = sp.topic != null ? sp.topic : "";
      // 若服务端清洗后的字段是 intro/topic，则转为前台双槽位数组；若原本已带 descriptions 数组则保留
      if (sp.questions == null && Array.isArray(sp.descriptions) && sp.intro == null) {
        d0 = sp.descriptions[0] || "";
        d1 = sp.descriptions[1] || "";
      }
      if (sp.questions == null && sp.question == null && sp.intro == null) {
        q0 = "› 谁是" + name + "？";
      }
      return Object.assign({}, sp, {
        name: name, alt: sp.alt || name, tag: tag,
        questions: [q0, q1],
        descriptions: [d0, d1],
        tagsHtml: "<span></span><span>" + escHtml(tag) + "</span>"
      });
    });

    var statsItems = (f.stats && Array.isArray(f.stats.items) && f.stats.items.length)
      ? f.stats.items
      : (origD.stats && origD.stats.items) || [];
    var logosObj = f.logos || {};

    var mergedD = Object.assign({}, origD, {
      hero: Object.assign({}, origD.hero || {}, f.hero || {}),
      section: Object.assign({}, origD.section || {}, f.section || {}),
      speakers: speakers,
      stats: { backgroundTitle: (f.stats && f.stats.backgroundTitle) || "参会对象", items: statsItems },
      logos: logosObj,
      attendees: Object.assign({}, origD.attendees || {}, f.attendees || {})
    });

    var rawHero = f.hero || {};
    var rawSec = f.section || {};
    var dateRows = [];
    if (Array.isArray(rawHero.dateRows)) {
      rawHero.dateRows.forEach(function(r){
        r = r || {};
        var d = String(r.date == null ? "" : r.date);
        var t = String(r.theme == null ? "" : r.theme);
        if (d.trim() || t.trim()) dateRows.push({ date: d, theme: t });
      });
    } else {
      if (mergedD.hero.date1 || mergedD.hero.theme1) dateRows.push({ date: mergedD.hero.date1 || "", theme: mergedD.hero.theme1 || "" });
      if (mergedD.hero.date2 || mergedD.hero.theme2) dateRows.push({ date: mergedD.hero.date2 || "", theme: mergedD.hero.theme2 || "" });
    }
    var overviewList = [];
    if (Array.isArray(rawSec.overviewList)) {
      rawSec.overviewList.forEach(function(v){
        var s = v == null ? "" : String(v);
        if (s.trim()) overviewList.push(s);
      });
    } else {
      if (mergedD.section.overview1 && String(mergedD.section.overview1).trim()) overviewList.push(mergedD.section.overview1);
      if (mergedD.section.overview2 && String(mergedD.section.overview2).trim()) overviewList.push(mergedD.section.overview2);
    }
    mergedD.hero.date1 = dateRows.length > 0 ? dateRows[0].date : "";
    mergedD.hero.theme1 = dateRows.length > 0 ? dateRows[0].theme : "";
    mergedD.hero.date2 = dateRows.length > 1 ? dateRows[1].date : "";
    mergedD.hero.theme2 = dateRows.length > 1 ? dateRows[1].theme : "";
    mergedD.section.overview1 = overviewList.length > 0 ? overviewList[0] : "";
    mergedD.section.overview2 = overviewList.length > 1 ? overviewList[1] : "";
    var jsonStr = JSON.stringify(mergedD).replace(/</g, "\\u003c");

    var prepScript = `
(function(){
  window.__dsgSkipLegacySpeakerBind = true;
  var D = window.DSG_DATA;
  var PREP = window.__DSG_DETAIL_PREP;
  function q(s, r){ return (r || document).querySelector(s); }
  function qa(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function setText(el, v){ if(el) el.textContent = v == null ? '' : String(v); }
  function setAttr(el, k, v){ if(el && v != null) el.setAttribute(k, String(v)); }

  var box = q('.FiveItemcarousel');
  if(box && PREP && PREP.speakers){
    var oldCards = qa('.dsg-speaker-card', box);
    var tplCard = null;
    for(var i=0;i<oldCards.length;i++){
      if(qa('.dsg-speaker-question', oldCards[i]).length >= 2){ tplCard = oldCards[i]; break; }
    }
    if(!tplCard) tplCard = oldCards[0];
    if(tplCard){
      var frag = document.createDocumentFragment();
      PREP.speakers.forEach(function(s){
        var card = tplCard.cloneNode(true);
        card.setAttribute('style', '--sp-accent:' + (s.colorAccent || '#fcff34') + ';--sp-tag-bg:' + (s.colorTagBg || '#751c04') + ';--sp-bio-bg:' + (s.colorBioBg || '#050505'));
        card.setAttribute('data-anim', s.anim || 'default');
        if(s.anim === 'direct' || s.anim === 'none') card.setAttribute('data-no-type', '1');
        else card.removeAttribute('data-no-type');
        var img = q('.dsg-speaker-photo', card);
        setAttr(img, 'src', s.photo); setAttr(img, 'alt', s.alt || s.name);
        setText(q('.dsg-speaker-name', card), s.name);
        setText(q('.dsg-speaker-bio-name', card), s.name);
        ['.dsg-speaker-role', '.dsg-speaker-bio-role'].forEach(function(sel){
          var p = q(sel, card);
          if(p){
            p.textContent = '';
            p.appendChild(document.createTextNode((s.role || '') + ' '));
            var c = document.createElement('color');
            c.textContent = s.company ? s.company : '\\u00a0';
            p.appendChild(c);
          }
        });
        setText(q('.dsg-speaker-tag', card), s.tag || s.company || '');
        var qs = qa('.dsg-speaker-question', card);
        var ds = qa('.dsg-speaker-desc', card);
        while(qs.length < 2 && qs.length){
          var qn = qs[qs.length-1].cloneNode(false); qs[0].parentNode.appendChild(qn); qs = qa('.dsg-speaker-question', card);
        }
        while(ds.length < 2 && ds.length){
          var dn = ds[ds.length-1].cloneNode(false); ds[0].parentNode.appendChild(dn); ds = qa('.dsg-speaker-desc', card);
        }
        var qt = s.questions || [s.name, ''];
        var dt = s.descriptions || ['', ''];
        if(qs[0]){ setText(qs[0], qt[0]); qs[0].style.display = qt[0] ? '' : 'none'; }
        if(qs[1]){ setText(qs[1], qt[1]); qs[1].style.display = qt[1] ? '' : 'none'; }
        if(ds[0]){ setAttr(ds[0], 'data-text', dt[0] || ''); ds[0].textContent = ''; ds[0].style.display = dt[0] ? '' : 'none'; }
        if(ds[1]){ setAttr(ds[1], 'data-text', dt[1] || ''); ds[1].textContent = ''; ds[1].style.display = dt[1] ? '' : 'none'; }
        var tg = q('.dsg-speaker-tags', card);
        if(tg) tg.innerHTML = '<span></span><span></span>';
        if(tg && tg.lastElementChild) tg.lastElementChild.textContent = s.tag || s.company || '';
        frag.appendChild(card);
      });
      box.innerHTML = '';
      box.appendChild(frag);
    }
  }

  var statRow = q('.dsg-stats-block .StastMainContianer .row');
  if(statRow && D.stats && D.stats.items && D.stats.items.length){
    var items = D.stats.items.slice(0, 12);
    var tplCol = statRow.children[0];
    if(tplCol){
      var n = items.length;
      var perRow = n <= 5 ? n : 5;
      var pct = (100 / perRow).toFixed(4);
      var frag = document.createDocumentFragment();
      items.forEach(function(it){
        var col = tplCol.cloneNode(true);
        col.className = 'dsg-stat-col';
        col.style.cssText = 'flex:0 0 ' + pct + '%;max-width:' + pct + '%;box-sizing:border-box;padding:0 6px;';
        var c = q('.dsg-counter', col);
        if(c){
          c.setAttribute('data-count', String(it.value == null ? '0' : it.value).replace(/[^0-9]/g, '') || '0');
          c.innerHTML = '0';
        }
        var plus = q('.dsg-plus', col);
        if(plus){
          plus.textContent = it.suffix != null ? it.suffix : '+';
          plus.style.display = (it.suffix && String(it.suffix).length) ? '' : 'none';
        }
        setText(q('p', col), it.label || '');
        frag.appendChild(col);
      });
      statRow.innerHTML = '';
      statRow.appendChild(frag);
      statRow.style.display = 'flex';
      statRow.style.flexWrap = 'wrap';
      statRow.style.justifyContent = 'center';
      statRow.style.marginLeft = '0';
      statRow.style.marginRight = '0';
    }
  }

  function rebuildLogoBox(box, arr){
    if(!box || !arr) return;
    if(!arr.length){ box.innerHTML = ''; return; }
    var first = q('.item', box);
    if(!first) return;
    var frag = document.createDocumentFragment();
    arr.forEach(function(lg){
      var it = first.cloneNode(true);
      var img = q('img', it);
      if(img){ setAttr(img, 'src', lg.src); setAttr(img, 'alt', lg.alt || lg.name || ''); img.removeAttribute('srcset'); img.setAttribute('loading', 'eager'); }
      frag.appendChild(it);
    });
    box.innerHTML = '';
    box.appendChild(frag);
  }
  rebuildLogoBox(q('.FiveLogoCarousel'), D.logos && D.logos.row1);
  rebuildLogoBox(q('.FiveLogoCarousel_II'), D.logos && D.logos.row2);
})();
`;

    var customCss = `
<style id="dsgSummitMaintainCss">
#speakerZone .dsg-speaker-card p.dsg-speaker-bio-role color{color:var(--sp-accent,#fcff34)}
#speakerZone .dsg-speaker-card .dsg-speaker-tags span{background:var(--sp-tag-bg,#751c04)}
#speakerZone .dsg-speaker-card .dsg-speaker-bio{background:var(--sp-bio-bg,#050505)}
#speakerZone .dsg-speaker-card .dsg-speaker-bio.dsg-is-typing .dsg-speaker-desc{border-right-color:var(--sp-accent,#f4513b)}
@keyframes dsgCardFadeUp{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:translateY(0)}}
@keyframes dsgCardZoom{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}
#speakerZone .dsg-speaker-card[data-anim="fade-up"]{animation:dsgCardFadeUp .75s ease both}
#speakerZone .dsg-speaker-card[data-anim="zoom"]{animation:dsgCardZoom .75s ease both}
#speakerZone .dsg-speaker-card[data-anim="none"] .dsg-speaker-photo,
#speakerZone .dsg-speaker-card[data-anim="none"] .dsg-speaker-bio,
#speakerZone .dsg-speaker-card[data-anim="none"] .dsg-speaker-info{transition:none!important}
.dsg-logos-carousel .dsg-logo-box{display:block;width:100%;aspect-ratio:7/3;position:relative}
.dsg-logos-carousel .dsg-logo-box a{display:block;width:100%;height:100%;line-height:0}
.dsg-logos-carousel .dsg-logo-box img{width:100%!important;height:100%!important;max-width:100%;object-fit:contain;display:block}
.dsg-stats-block .StastMainContianer .row{display:flex!important;flex-wrap:wrap!important;justify-content:center!important;align-items:stretch;margin-left:0!important;margin-right:0!important}
.dsg-stats-block .StastMainContianer .row > .dsg-stat-col{display:flex;flex-direction:column;justify-content:center}
@media (max-width: 767px){.dsg-stats-block .StastMainContianer .row > .dsg-stat-col{flex:0 0 50%!important;max-width:50%!important}}
</style>`;

    tpl = tpl.replace(/window\.DSG_DATA = \{[\s\S]*?\};/, "window.DSG_DATA = " + jsonStr + ";");
    // 覆盖首屏内容时屏蔽旧版「本机浏览器保存的首屏编辑」localStorage 覆盖，保证后台发布值不被旧本机缓存顶掉
    if (opts.neutralizeLocalHero !== false) {
      tpl = tpl.replace('var KEY = "dsg-hero-data-v1";', 'var KEY = "dsg-hero-ephemeral-render";');
    }
    tpl = tpl.replace(
      "qa('#speakerZone .dsg-speaker-card').forEach(function(card,i){",
      "qa('#speakerZone .dsg-speaker-card').forEach(function(card,i){ if(window.__dsgSkipLegacySpeakerBind) return;"
    );
    tpl = tpl.replace(
      "var cards = document.querySelectorAll('.dsg-speaker-card');",
      "var cards = document.querySelectorAll('.dsg-speaker-card'); if(window.__dsgSkipLegacySpeakerBind) return;"
    );
    tpl = tpl.replace(
      "IsHovering = true;\n        StartTyping();",
      "IsHovering = true;\n        if (Card.getAttribute('data-no-type') === '1') { Bio.classList.remove('dsg-is-typing'); Descriptions.forEach(function(D, i){ D.textContent = FullTexts[i] || ''; }); } else { StartTyping(); }"
    );
    tpl = tpl.replace(
      "if (!IsHovering) {",
      "if (Card.getAttribute('data-anim') === 'none') { window.clearInterval(TypingTimer); Bio.classList.remove('dsg-is-typing'); return; }\n            if (!IsHovering) {"
    );

    var closeToken = "@@DSG_CLOSE_SCRIPT@@";
    var injectBlock =
      closeToken + ">\n<script>\nwindow.__DSG_DETAIL_PREP = " +
      JSON.stringify({ speakers: speakers, dateRows: dateRows, overviewList: overviewList }).replace(/</g, "\\u003c") +
      ";\n</" + "script>\n<script>\n" + prepScript + "\n</" + "script>\n";

    var dataScriptCloseIdx = tpl.indexOf(closeToken, tpl.indexOf("window.DSG_DATA = "));
    if (dataScriptCloseIdx !== -1) {
      tpl = tpl.slice(0, dataScriptCloseIdx) + injectBlock + tpl.slice(dataScriptCloseIdx + closeToken.length + 1);
    }
    tpl = tpl.replace("</head>", customCss + "\n</head>");

    if (opts.guardLinks) {
      var guardScript = `<script>
document.addEventListener('click', function(e){
  var t = e.target && e.target.closest ? e.target.closest('a') : null;
  if(t && t.getAttribute('href') && t.getAttribute('href') !== '#'){ e.preventDefault(); }
}, true);
</` + "script>";
      tpl = tpl.replace("</body>", guardScript + "\n</body>");
    }

    var tailScript = "<" + "script>\n" + "(function(){\n  var dateTpl = null, ovTpl = null, lastDateJson = null, lastOvJson = null;\n  function q(s, rt){ return (rt || document).querySelector(s); }\n  function applyDynamicSlots(){\n    var P = window.__DSG_DETAIL_PREP || {};\n    var datesBox = q('.dates');\n    if (datesBox) {\n      if (!dateTpl) dateTpl = q('.date', datesBox);\n      var rows = Array.isArray(P.dateRows) ? P.dateRows : [];\n      var dj = JSON.stringify(rows);\n      if (dateTpl && dj !== lastDateJson) {\n        lastDateJson = dj;\n        var frag = document.createDocumentFragment();\n        rows.forEach(function(row){\n          var node = dateTpl.cloneNode(true);\n          var allD = node.querySelectorAll('[data-field]');\n          for (var i = 0; i < allD.length; i++) allD[i].removeAttribute('data-field');\n          var children = node.children;\n          var dEl = children && children[0] ? children[0] : null;\n          var tEl = q('.d-theme', node) || (children && children.length > 1 ? children[1] : null);\n          if (dEl) dEl.textContent = row.date || '';\n          if (tEl) { tEl.textContent = row.theme || ''; tEl.style.display = row.theme ? '' : 'none'; }\n          frag.appendChild(node);\n        });\n        datesBox.innerHTML = '';\n        datesBox.appendChild(frag);\n        datesBox.style.display = rows.length ? '' : 'none';\n      }\n    }\n    var ovBox = q('.gx-stage-text');\n    if (ovBox) {\n      if (!ovTpl) ovTpl = q('p', ovBox);\n      var ovs = Array.isArray(P.overviewList) ? P.overviewList : [];\n      var oj = JSON.stringify(ovs);\n      if (ovTpl && oj !== lastOvJson) {\n        lastOvJson = oj;\n        var ofrag = document.createDocumentFragment();\n        ovs.forEach(function(html){\n          var p = ovTpl.cloneNode(false);\n          p.removeAttribute('data-field');\n          p.innerHTML = html || '';\n          ofrag.appendChild(p);\n        });\n        ovBox.innerHTML = '';\n        ovBox.appendChild(ofrag);\n      }\n    }\n  }\n  applyDynamicSlots();\n  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyDynamicSlots);\n  window.addEventListener('load', applyDynamicSlots);\n  setTimeout(applyDynamicSlots, 80);\n  setTimeout(applyDynamicSlots, 500);\n})();" + "\n</" + "script>";

    tpl = tpl.replace("</body>", tailScript + "\n</body>");
    return tpl.split("@@DSG_CLOSE_SCRIPT@@").join("</" + "script");
  }

  /* 拉取后台正式台账里已发布该峰会的 summitDetail：
     优先走后端接口（禁缓存）；静态托管环境回退 fetch content/events.json（同样禁缓存+时间戳）。 */
  function fetchPublishedDetail(evId) {
    if (!evId) return Promise.resolve(null);
    function pickFrom(list) {
      if (!Array.isArray(list)) return null;
      var want = String(evId).toUpperCase();
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e || String(e.id || "").toUpperCase() !== want) continue;
        if (e.publishStatus === "unlisted") return null;
        if (e.summitDetail && typeof e.summitDetail === "object") return { event: e, detail: e.summitDetail };
        return null;
      }
      return null;
    }
    function tryApi() {
      return fetch("/api/summit-events?t=" + Date.now(), { cache: "no-store", credentials: "same-origin" })
        .then(function (r) { if (!r.ok) throw new Error("api " + r.status); return r.json(); })
        .then(function (d) { return pickFrom(d && d.publishedEvents); });
    }
    function tryFile() {
      return fetch("content/events.json?t=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("json " + r.status); return r.json(); })
        .then(function (arr) { return pickFrom(Array.isArray(arr) ? arr : (arr && arr.events)); });
    }
    var isLocalBackend = (location.hostname === "127.0.0.1" || location.hostname === "localhost");
    var chain = isLocalBackend ? tryApi().catch(tryFile) : tryFile();
    return chain.catch(function () { return null; });
  }

  window.DSGSummitRender = {
    buildSrcdoc: buildSrcdoc,
    fetchPublishedDetail: fetchPublishedDetail
  };
})();
