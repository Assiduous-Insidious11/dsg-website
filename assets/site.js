/*!
 * DSG 官网前台数据层
 * ---------------------------------------------------------------
 * 原则（网站需求方向.docx）：
 * 1. 先设计数据，再设计页面 —— 一条活动只存一份，各页面读取同一数据源
 * 2. 只有 publishStatus === "published" 的数据才允许出现在正式页面
 * 3. 数字口径分 verified / estimated / pending，pending 一律不渲染
 * 4. 未取得授权的嘉宾不展示实名与头像
 */
(function (global) {
  "use strict";

  // 缓存版本号：内容更新时同步修改，用于绕过浏览器与 CDN 缓存
  var CONTENT_VERSION = "74fd5e11c72d";

  var CONTENT_FILES = {
    events: "events",
    articles: "articles",
    organizations: "organizations",
    speakers: "speakers",
    media: "media",
    aiCases: "ai-cases",
    legacyCases: "legacy-cases",
    pages: "pages"
  };

  function chinaParts() {
    var parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date()).reduce(function (acc, item) {
      acc[item.type] = item.value;
      return acc;
    }, {});
    return parts;
  }

  /**
   * 兼容层：把新内容模型映射回模板已在用的字段，
   * 同时把口径不全的数字收敛成 null（页面不得显示）。
   */
  function decorate(event, derivatives) {
    var scale = event.scale || {};
    var expected = (scale.expected || {}).value;
    var registered = (scale.registered || {}).value;
    var hero = event.heroImage || event.image || "assets/module-events-v2.png";
    // 内容层存原图，页面用构建生成的 WebP（原图保留，可随时回滚）
    var optimized = (derivatives || {})[hero];
    event.image = (optimized && optimized.webp) || hero;
    event.imageFallback = hero;
    /* 小尺寸缩略图（首页「近期活动」次卡）优先用实拍现场照：
       竖版海报塞进横条里只能截成一条白纸条，实拍照裁切后仍然可读。
       没有实拍就从图集里取第一张；两者都没有时留空，由模板走排版卡兜底。 */
    event.thumb = event.thumb || (event.gallery || [])[0] || "";
    event.capacity = expected == null ? null : expected;
    event.seatsLeft = (expected != null && registered != null) ? Math.max(expected - registered, 0) : null;
    return event;
  }

  /**
   * 往期案例卡上的「形式」标签。
   * 数据里 legacy-cases 的 format 大多是「峰会会后报告」「城市站会后报告」，
   * 那是内部归档时的文件名说法，直接印在卡片上等于向访客交代资料归档，
   * 对外只保留活动形态本身（峰会 / 城市站 / 私董会 …）。
   */
  function caseFormatLabel(item) {
    var f = String((item && item.format) || "").replace(/\s*会后报告\s*/g, "").trim();
    return f || (item && item.category) || "";
  }

  function metricText(metric, unit) {
    if (!metric || metric.value == null || metric.status === "pending") return "";
    // 后台可填 display 直接决定展示文本（例：「10000+」「1.2万」「300+」）。
    // 有了它就不必为了一个加号改数值，也不用在页面里写死；留空则走下面的自动规则。
    if (metric.display != null && String(metric.display).trim() !== "") {
      var shown = String(metric.display).trim();
      return unit ? shown + " " + unit : shown;
    }
    var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
    // 不再输出「约 / 大概 / ~」：数字要么是确切值，要么是 N+ 门槛值
    var n = Number(metric.value);
    var text;
    // 五位数以上折成「万」，否则 10000 位会顶破数字带（2026-11-18）
    // 英文版不能出现「万」：按英文习惯写 10,000
    if (n >= 10000) {
      text = isEn ? n.toLocaleString("en-US") : String(Math.round(n / 1000) / 10).replace(/\.0$/, "") + "万";
    } else {
      text = isEn ? n.toLocaleString("en-US") : String(metric.value);
      // 门槛值（至少 N）：显示「300+」，不加"约""大概"，避免把精确数写成估数
      if (metric.atLeast) text += "+";
    }
    return unit ? text + " " + unit : text;
  }

  global.DSG_CONTENT_VERSION = CONTENT_VERSION;
  /* 数据请求改为允许浏览器缓存（2026-11-23）：原来强行 no-store，每次点进任何页面
     都要把 events / legacy-cases / site 这些 JSON 重新下一遍，首屏数字与列表都得等。
     URL 上带 ?v=CONTENT_VERSION，内容一改版本号就变，天然能失效，走浏览器缓存即可。
     注意：以后改 content/*.json 必须同时改下面的 CONTENT_VERSION，否则用户那边
     最多可能看到 10 分钟前的旧内容（GitHub Pages 默认缓存 10 分钟）。 */
  global.fetchJsonFallback = async function (url) {
    try {
      var response = await fetch(url + "?v=" + CONTENT_VERSION, { cache: "default" });
      if (!response.ok) throw new Error("fetch failed " + url);
      return await response.json();
    } catch (err) {
      var key = url.split("/").pop().replace(".json", "");
      if (url.indexOf("content-en/") === 0) key = key + "-en";
      if (global.DSG_EMBEDDED && global.DSG_EMBEDDED[key]) return global.DSG_EMBEDDED[key];
      throw err;
    }
  };

  /* 轻提示：复制链接这类动作给一句反馈。
     没有它，点了按钮界面毫无变化，用户会以为没生效。 */
  global.__dsgToast = function (msg) {
    if (!msg) return;
    var el = global.document.querySelector(".dsg-toast");
    if (!el) {
      el = global.document.createElement("div");
      el.className = "dsg-toast";
      global.document.body.appendChild(el);
    }
    el.textContent = msg;
    global.requestAnimationFrame(function () { el.classList.add("is-on"); });
    global.clearTimeout(el.__t);
    el.__t = global.setTimeout(function () { el.classList.remove("is-on"); }, 2600);
  };

  global.dsgApp = function dsgApp(page) {
    /* 站点基础数据先取内嵌快照（2026-11-23）：
       assets/embedded-data.js 里有一份构建时生成的同源 site 快照，
       先把它当初始值，Alpine 一启动就能用，不用等 content/site.json 的网络请求；
       请求回来后再用最新数据整体覆盖。英文页取 site-en，避免中文口径在英文页闪一下。 */
    function embeddedSite() {
      var bag = global.DSG_EMBEDDED || {};
      var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
      return (isEn ? bag["site-en"] : bag.site) || bag.site || {};
    }
    var parts = chinaParts();
    var chinaToday = parts.year + "-" + parts.month + "-" + parts.day;
    var archiveCutoffYear = Number(parts.year) - 2;

    var defaultEvent = {
      id: "",
      type: "",
      title: "活动详情",
      eyebrow: "",
      date: chinaToday,
      dateText: "",
      time: "",
      city: "",
      venue: "",
      capacity: null,
      seatsLeft: null,
      status: "",
      image: "assets/module-events-v2.png",
      summary: "",
      tags: [],
      agenda: [],
      scale: {}
    };

    return {
      page: page,
      menuOpen: false,
      typeFilter: "all",
      // 活动条目点图放大：只存一个地址，空串即关闭
      zoomSrc: "",
      // 分享面板：当前要转发的活动（空=面板关闭），复制后的提示语
      shareEvent: null,
      shareCopied: "",
      selectedEvent: null,
      dayPanel: null,
      selectedVideo: null,
      dataReady: false,
      dataError: false,
      content: {
        events: [], articles: [], organizations: [], speakers: [], media: [],
        aiCases: [], legacyCases: [], pages: [], site: embeddedSite()
      },
      formState: { submitting: false, errors: {}, message: "", ok: false },
      /* 2026-12-02：详情页正文改成「推文原样搬入」。
         之前把推文抽象成 h/p/img 几种块再自己写 CSS，结果 PART 编号、
         渐变横幅、字距字号全走样（沙龙是粉色菱形 + 深蓝斜体描边，
         金融峰会是橙色渐变带 + 圆形数字，根本套不进一套样式）。
         这里直接取抓取时清洗过的正文 HTML（已去掉文末名片尾巴、图片已本地化），
         原样注入，页面只负责给它一块 677px 的版心。 */
      recapHtml: "",
      /* 2026-12-03 第四版：把推文切成两段——折叠前（大会概括）与折叠后（全文） */
      recapHead: "",
      recapTail: "",
      articleOpen: false,
      posterOpen: false,

      async init() {
        await this.loadContent();
        /* 2026-12-01：把 ?cat= 落成实际的分类筛选。
           原来 applyCatFromUrl() 只定义没调用，从年度峰会/城市沙龙/精英六人谈点进详情后
           按返回箭头回来，typeFilter 永远是 all，一律掉回「全部活动」的日历视图。
           这里补上调用，返回才能停在原来那一类的条目上。 */
        if (this.page === "events" || this.page === "calendar") this.applyCatFromUrl();
        if (this.page === "detail") this.loadRecapHtml();
        /* 首页「报名参会」直接跳到详情页并带 #register：
           落地即拉起报名弹层，省掉在详情页再找一次按钮。
           只在带 id 的详情页响应，避免首页 / 活动页被误触发。 */
        if (global.location.hash === "#register" && new URLSearchParams(global.location.search).get("id")) {
          this.openRegistration(this.currentEvent);
        }
      },

      async loadContent() {
        try {
          // 多语言内容层：英文页（lang="en"）优先加载 content-en/，缺失回退 content/
          var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
          var prefix = isEn ? "content-en/" : "content/";
          var fallbackPrefix = isEn ? "content-en/" : "content/";
          var names = Object.keys(CONTENT_FILES);
          /* site.json 与其他数据并发取（2026-11-23）：
             原来它排在 Promise.all 之后串行加载，必须等全部活动数据下载完才轮到它，
             首屏那五个数字因此永远是全页最后出现的内容。并到同一批请求里即可。
             取不到仍按老规矩退回空对象，页面不会因为少这个文件而挂掉。 */
          var siteTask = this.fetchJson(prefix + "site.json")
            .catch(function () { return global.fetchJsonFallback(fallbackPrefix + "site.json").catch(function () { return {}; }); });
          var results = await Promise.all(names.map((key) =>
            this.fetchJson(prefix + CONTENT_FILES[key] + ".json")
                .catch(function () { return global.fetchJsonFallback(fallbackPrefix + CONTENT_FILES[key] + ".json"); })
          ).concat([siteTask]));
          var loaded = {};
          names.forEach(function (key, index) { loaded[key] = results[index]; });
          loaded.site = results[results.length - 1];
          // Demo 模式发布桥接：后台点击"发布到前台（Demo）"后，
          // 数据写入 localStorage（dsg-demo-published-v1），前台优先读取，
          // 实现"后台发布 → 刷新前台即见"的演示闭环；正式上线由后端数据库驱动。
          // 英文页（lang="en"）不合并：后台发布数据为中文，若合并会污染英文页，
          // 英文页必须 100% 显示 content-en 英文内容。
          if (!isEn) try {
            var demoPublished = JSON.parse(global.localStorage.getItem("dsg-demo-published-v1") || "null");
            // 构建戳门槛（2026-11-16）：本地「发布到前台」快照是按 id 整体覆盖源数据的，
            // 几天前的旧快照一旦留下，就会把大部分活动覆盖成草稿状态，
            // 前台过滤 published 后只剩两三条，页面看着像数据丢了。
            // 快照的 stamp 必须等于当前 embedded-data 的构建戳，否则视为过期，直接删除。
            if (demoPublished && demoPublished.stamp !== (global.DSG_DATA_STAMP || "")) {
              global.localStorage.removeItem("dsg-demo-published-v1");
              demoPublished = null;
            }
            if (demoPublished && demoPublished.data) {
              // 合并发布队列：以源内容为基础，把发布数据按 id 合并进去。
              // 同 id 用发布数据覆盖（后台编辑过的内容），新 id 追加（后台新建的活动），
              // 其余源数据全部保留——绝不会把页面清空，只会增量更新。
              var mergeById = function (sourceList, publishedList) {
                if (!Array.isArray(publishedList) || !publishedList.length) return sourceList || [];
                var src = sourceList || [];
                var result = src.slice();
                publishedList.forEach(function (item) {
                  if (!item || !item.id) return;
                  var idx = result.findIndex(function (r) { return r && r.id === item.id; });
                  if (idx !== -1) result[idx] = item;
                  else result.push(item);
                });
                return result;
              };
              loaded.events = mergeById(loaded.events, demoPublished.data.events);
              loaded.aiCases = mergeById(loaded.aiCases, demoPublished.data.aiCases);
              loaded.articles = mergeById(loaded.articles, demoPublished.data.insights);
            }
          } catch (demoError) {
            console.warn("DSG demo published queue ignored", demoError);
          }
          // 发布状态门禁：非 published 一律不进页面数据
          var derivatives = {};
          (loaded.media || []).forEach(function (m) {
            if (m.derivatives && m.derivatives.webp) derivatives[m.path] = m.derivatives;
          });
          loaded.events = (loaded.events || []).map(function (e) { return decorate(e, derivatives); });
          loaded.articles = (loaded.articles || []).filter((a) => a.publishStatus === "published");
          loaded.aiCases = (loaded.aiCases || []).filter((a) => a.publishStatus === "published");
          loaded.organizations = (loaded.organizations || []).filter((o) => o.publishStatus === "published");
          loaded.speakers = (loaded.speakers || []).filter(function (s) {
            return s.publishStatus === "published" && (s.license || {}).status !== "unknown" && (s.license || {}).status !== "denied";
          });
          this.content = loaded;
          this.dataReady = true;
          this.injectStructuredData();
        } catch (error) {
          console.error("DSG content load failed", error);
          this.dataError = true;
          this.dataReady = true;
        }
      },

      async fetchJson(url) {
        // 双击 file:// 打开时浏览器禁止 fetch 本地 JSON，回退内嵌数据（assets/embedded-data.js）
        try {
          var response = await fetch(url + "?v=" + CONTENT_VERSION, { cache: "default" });
          if (!response.ok) throw new Error("Failed to load " + url);
          return await response.json();
        } catch (err) {
          var key = url.split("/").pop().replace(".json", "");
          if (url.indexOf("content-en/") === 0) key = key + "-en";
          if (global.DSG_EMBEDDED && global.DSG_EMBEDDED[key]) return global.DSG_EMBEDDED[key];
          throw err;
        }
      },

      // ------------------------------------------------------ 数据源
      get events() {
        return (this.content.events || []).filter((e) => e.publishStatus === "published");
      },
      /**
       * 首页「近期活动」排序（2026-11-12 晚）：
       * 11-06 评审要求「首页放时间最接近的近期活动」（销售负责人点名 11 月 13 日那场）。
       * 原来直接 events.slice(0,3)，取的是数据文件里的顺序，
       * 结果最近的 11-13 反而排到最后，前两张是 8 月和 3 月已结束的场次。
       * 现在：未开的按日期由近到远排前，已结束的按时间由新到旧补后。
       */
      get homeEvents() {
        var today = chinaToday;
        var all = this.events.slice();
        var upcoming = all.filter(function (e) { return (e.date || "") >= today; })
          .sort(function (a, b) { return a.date > b.date ? 1 : (a.date < b.date ? -1 : 0); });
        var past = all.filter(function (e) { return (e.date || "") < today; })
          .sort(function (a, b) { return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0); });
        return upcoming.concat(past);
      },
      /**
       * 首页「近期活动」只显示一场（2026-11-15 第二批 #12/#13）：
       * 取"下一场还没办的活动"；没有未来场次时返回 null，页面显示「敬请期待」。
       * 注意：不能用 homeEvents[0]，因为它在无未来场次时会把已办完的旧场顶上来。
       */
      get nextUpcomingEvent() {
        var today = chinaToday;
        var upcoming = this.events
          .filter(function (e) { return (e.date || "") >= today; })
          .sort(function (a, b) { return a.date > b.date ? 1 : (a.date < b.date ? -1 : 0); });
        if (upcoming.length) return upcoming[0];
        // 没有未开始场次时，兜底取日期最近的一场已结束活动（评审：首页放时间最接近的近期活动），
        // 不再直接回退空态；卡片状态文案由 eventPhaseLabel 显示"已结束"。
        var past = this.events
          .filter(function (e) { return (e.date || "") < today; })
          .sort(function (a, b) { return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0); });
        return past.length ? past[0] : null;
      },
      get articles() { return this.content.articles || []; },
      get aiCases() { return this.content.aiCases || []; },
      get insights() { return this.content.articles || []; },
      get organizations() { return this.content.organizations || []; },
      get speakers() { return this.content.speakers || []; },
      get media() { return this.content.media || []; },
      get pages() { return this.content.pages || []; },
      get site() { return this.content.site || {}; },
      get legacyCases() { return this.content.legacyCases || []; },
      get historicalCases() { return this.legacyCases; },
      get homeMetrics() {
        // 首页指标：已核实(verified)直接展示；估算(estimated)保留"约"字前缀上首页；
        // pending / 无值的口径一律不渲染。估算项须在 note 写明口径，不得使用 AI 生成数字。
        return (this.site.homeMetrics || []).filter(function (m) {
          return m.metric && m.metric.value != null &&
            (m.metric.status === "verified" || m.metric.status === "estimated");
        });
      },
      get contactInfo() { return this.site.contact || {}; },

      get summitCases() { return this.legacyCases.filter((i) => i.category === "峰会" || i.category === "年度峰会"); },
      get cityCases() { return this.legacyCases.filter((i) => i.category === "城市沙龙"); },
      get eliteCases() { return this.legacyCases.filter((i) => i.category === "精英六人谈"); },
      /* 「走进企业」案例：英文数据里这一类叫 "Enterprise Visit"，
         原来写死中文分类，导致英文页这块恒为空。 */
      get visitCases() {
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var key = isEn ? "Enterprise Visit" : "走进企业";
        return this.legacyCases.filter((i) => i.category === key);
      },
      recentCasesByCategory(category, limit) {
        limit = limit || 6;
        return this.legacyCases
          .filter((i) => i.category === category)
          .sort((a, b) => new Date(b.date) - new Date(a.date))
          .slice(0, limit)
          .map((i) => Object.assign({}, i, { format: caseFormatLabel(i) }));
      },

      get summits() { return this.events.filter((e) => e.type === "summit"); },
      get cityEvents() { return this.events.filter((e) => e.type === "city"); },
      get eliteEvents() { return this.events.filter((e) => e.type === "elite"); },

      /* ------------------------------------------------------------------
       * 活动三类分层（2026-11-17 改）
       * 依据案例集锦开篇的三大核心业务：年度峰会（千人，一年 2 次）、
       * DSG 全球供应链城市站（百人沙龙）、精英六人谈（10 人私董会）。
       * 与 11-16 评审一致：
       *   · 删「外部承办」——它是替别人办会，不是自己的可报名场次；
       *   · 删「闭门会」独立分类——闭门会与走进企业统一并入「精英六人谈」，
       *     category 已在 content/events.json 内改为 elite，此处不再单列。
       * ---------------------------------------------------------------- */
      get eventCategories() {
        var self = this;
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var defs = isEn ? [
          { key: "summit", label: "Annual Summit", desc: "1,000+ attendees, twice a year.", anchor: "summit" },
          { key: "city", label: "City Salon", desc: "100+ attendees, into regional industrial belts, bringing industry topics down to local companies.", anchor: "city" },
          { key: "elite", label: "Elite Six Talks", desc: "A 10-person private board, 1–2 sessions a week, one concrete problem per industry.", anchor: "elite" }
        ] : [
          { key: "summit", label: "年度峰会", desc: "千人规模，一年两场。", anchor: "summit" },
          { key: "city", label: "城市沙龙", desc: "百人规模，走进区域产业带，把行业议题落到本地企业。", anchor: "city" },
          { key: "elite", label: "精英六人谈", desc: "十人私董会，每周 1—2 场，按行业拆解一个具体问题。", anchor: "elite" }
        ];
        return defs.map(function (d) {
          d.events = self.events.filter(function (e) { return e.category === d.key; });
          d.count = d.events.length;
          return d;
        });
      },
      eventsOfCategory(key) {
        return this.events.filter(function (e) { return e.category === key; });
      },
      /** 活动页列表：同一类内按日期由新到旧，最新的排最前 */
      eventsOfCategorySorted(key) {
        return this.eventsOfCategory(key).slice().sort(function (a, b) {
          return (a.date || "") > (b.date || "") ? -1 : ((a.date || "") < (b.date || "") ? 1 : 0);
        });
      },
      /**
       * 活动页单类列表（2026-11-18 评审）：
       *   城市沙龙、精英六人谈各只列最近 6 场，按日期由新到旧，不写期号。
       *   方案主导人原话：只列最近 5、6 场就够，详细内容去日历里点，
       *   「不希望竞争对手太容易拷贝我」；搜索框与分页跳转也不要。
       */
      recentRows(key, limit) {
        return this.eventsOfCategorySorted(key).slice(0, limit || 6);
      },
      /** 最近 N 场之外还剩多少场，用于列表末尾那句提示 */
      hiddenCountOf(key, limit) {
        return Math.max(0, this.eventsOfCategory(key).length - (limit || 6));
      },
      /** 五类总览卡上的「最近一场」：日期 + 城市；没有场次时给一句兜底 */
      latestCategoryEvent(key) {
        var list = this.eventsOfCategorySorted(key);
        if (!list.length) return "按项目沟通档期";
        var e = list[0];
        var d = (e.date || "").replace(/-/g, ".");
        return "最近一场 " + d + (e.city ? " · " + e.city : "");
      },
      /** 页面上只展示有场次的类型，避免出现「0 场」的空栏目 */
      get visibleCategories() {
        return this.eventCategories.filter(function (c) { return c.count > 0; });
      },
      /**
       * 每类精选：先看素材厚度（真实照片 > 有交流话题 > 有参会名单 > 有会后资料），
       * 同样厚的按日期由新到旧。理由——评审要求「真实照片 + 真实 KV」，
       * 素材齐的场次才撑得住大幅版面。
       */
      featuredOfCategory(key, limit) {
        limit = limit || 3;
        var score = function (e) {
          return (e.photoCount > 0 ? 4 : 0) + ((e.topics || []).length ? 3 : 0) +
            ((e.attendees || []).length ? 2 : 0) + ((e.materials || []).length ? 1 : 0);
        };
        return this.eventsOfCategory(key).slice().sort(function (a, b) {
          var d = score(b) - score(a);
          if (d !== 0) return d;
          return (b.date || "") > (a.date || "") ? 1 : -1;
        }).slice(0, limit);
      },
      countOfCategory(key) {
        return this.eventsOfCategory(key).length;
      },

      /* ---------------------------- 首页「近期活动」 */
      /** 首页主卡：优先未开始场次，没有就取最近一场已结束（评审：放时间最接近的那场） */
      get homeFeaturedEvent() { return this.nextUpcomingEvent; },
      /** 首页次卡：主卡之外的最近两场，按时间倒排 */
      get homeSideEvents() {
        var main = this.homeFeaturedEvent;
        var today = chinaToday;
        return this.events.slice()
          .filter(function (e) { return !main || e.id !== main.id; })
          .filter(function (e) { return (e.date || "") < today; })
          .sort(function (a, b) { return (a.date || "") > (b.date || "") ? -1 : 1; })
          /* 2026-11-17：首页只留最近刚结束的一场。
             两场并排时，一场有实拍、一场只有排版卡，左右不平；
             单场横铺成一条，标题也能收在一行里。 */
          .slice(0, 1);
      },

      /* ---------------------------- 活动日历：按年 12 格 */
      get calendarYears() {
        var years = {};
        this.events.forEach(function (e) { years[(e.date || "").slice(0, 4)] = true; });
        years[parts.year] = true;
        return Object.keys(years).filter(Boolean).sort().reverse();
      },
      calendarYear: String(parts.year),
      get monthsGrid() {
        var year = Number(this.calendarYear);
        var self = this;
        var out = [];
        for (var m = 1; m <= 12; m += 1) {
          var mm = String(m).padStart(2, "0");
          var list = this.events.filter(function (e) { return (e.date || "").slice(0, 7) === year + "-" + mm; });
          var cats = [];
          list.forEach(function (e) { if (e.category && cats.indexOf(e.category) === -1) cats.push(e.category); });
          out.push({
            month: m, key: year + "-" + mm, count: list.length, cats: cats,
            events: list.sort(function (a, b) { return a.date > b.date ? 1 : -1; }),
            lead: list.length ? list[list.length - 1].title : ""
          });
        }
        return out;
      },
      activeMonth: null,
      openMonth(key) { this.activeMonth = key; },
      closeMonth() { this.activeMonth = null; },
      get activeMonthEvents() {
        if (!this.activeMonth) return [];
        var key = this.activeMonth;
        return this.events.filter(function (e) { return (e.date || "").slice(0, 7) === key; })
          .sort(function (a, b) { return a.date > b.date ? 1 : -1; });
      },
      get activeMonthLabel() {
        if (!this.activeMonth) return "";
        var p = this.activeMonth.split("-");
        return p[0] + " 年 " + Number(p[1]) + " 月";
      },

      /* ---------------------------- 活动页：系统日历（2026-11-17 评审）
       * 评审原话：“电脑日历不会 26 年 25 年 24 年那样，它直接……后台数据库肯定是
       * 年月日，在这上浮现出来不就行了吗，又不要写死的。”
       * 所以这里不按年分页，光标停在某一个月，年份与月份各一个下拉直接跳。
       * ---------------------------------------------------------- */
      get calYear() { return Number((this.calendarCursor || "").slice(0, 4)); },
      get calMonth() { return Number((this.calendarCursor || "").slice(5, 7)); },
      setCalYear(year) { this.setCalCursor(Number(year), this.calMonth); },
      setCalMonth(month) { this.setCalCursor(this.calYear, Number(month)); },
      setCalCursor(year, month) {
        this.calendarCursor = year + "-" + String(month).padStart(2, "0") + "-01";
      },
      /** 年份下拉：只列有场次的年份，加上当前年，升序 */
      get calYears() {
        var years = {};
        this.events.forEach(function (e) {
          var y = (e.date || "").slice(0, 4);
          if (y) years[y] = true;
        });
        years[parts.year] = true;
        return Object.keys(years).map(Number).sort(function (a, b) { return a - b; });
      },
      /**
       * 月历格子：周一为第一列（与系统日历一致），并把前后月的补格一起排出来，
       * 保证每一行都是满 7 格，行列永远齐。
       */
      get calCells() {
        var year = this.calYear;
        var month = this.calMonth;
        var cells = [];
        var i;
        var lead = (new Date(year, month - 1, 1).getDay() + 6) % 7;
        for (i = lead; i > 0; i -= 1) {
          cells.push(this.calCellOf(new Date(year, month - 1, 1 - i), true));
        }
        var days = new Date(year, month, 0).getDate();
        for (i = 1; i <= days; i += 1) {
          cells.push(this.calCellOf(new Date(year, month - 1, i), false));
        }
        var tail = (7 - (cells.length % 7)) % 7;
        for (i = 1; i <= tail; i += 1) {
          cells.push(this.calCellOf(new Date(year, month - 1, days + i), true));
        }
        return cells;
      },
      calCellOf(date, outside) {
        var iso = this.toISODate(date);
        return {
          key: iso,
          day: date.getDate(),
          iso: iso,
          outside: outside,
          today: iso === chinaToday,
          /* 补格只做占位，不挂活动，避免同一场在两个月里各出现一次 */
          events: outside ? [] : this.events.filter(function (e) { return e.date === iso; })
        };
      },

      /* 日历格子「+N」：当天超过 2 场时点开，列出当天全部场次（每条可进详情、可报名），
         不再让第 3 场起被折叠吞掉。评审原话：点一下要能看到。 */
      get dayPanelLabel() {
        if (!this.dayPanel) return "";
        var p = this.dayPanel.iso.split("-");
        return p[0] + " 年 " + Number(p[1]) + " 月 " + Number(p[2]) + " 日 · " + this.dayPanel.events.length + " 场";
      },
      openDayPanel(cell) {
        if (!cell || !cell.events || !cell.events.length) return;
        this.dayPanel = { iso: cell.iso, events: cell.events.slice() };
      },
      closeDayPanel() { this.dayPanel = null; },

      /* 合作伙伴墙：只取已授权展示的合作方与主办方，
         参会企业属于客户名单，不在站内公开列示（11-17 评审：不希望给竞争对手便利）。 */
      get partnerOrgs() {
        return (this.content.organizations || []).filter(function (o) {
          return o && (o.category === "合作方" || o.category === "主办方");
        });
      },
      get partnerRoles() {
        var set = {};
        this.partnerOrgs.forEach(function (o) { if (o.participationRole) set[o.participationRole] = true; });
        return Object.keys(set);
      },
      get partnerCities() {
        var set = {};
        (this.events || []).forEach(function (e) { if (e.city) set[e.city] = true; });
        return Object.keys(set).length;
      },

      /* ---------------------------- 活动页：类型筛选视图 */
      /** 当前筛选对应的类型定义（全部活动时为 null） */
      get activeCategory() {
        var key = this.typeFilter;
        var hit = this.eventCategories.filter(function (c) { return c.key === key; });
        return hit.length ? hit[0] : null;
      },
      get activeCategoryEvents() {
        return this.typeFilter === "all" ? [] : this.eventsOfCategorySorted(this.typeFilter);
      },

      /* ------------------------------------------------------------------
       * 类型列表：搜索 + 分页（2026-11-17 需求，对齐邮箱那套控件）
       * 三类各自记住自己的关键词 / 每页条数 / 当前页，互不干扰；
       * 换关键词自动回到第 1 页，换每页条数同理。
       * ---------------------------------------------------------------- */
      listQuery: { summit: "", city: "", elite: "" },
      listSize: { summit: 20, city: 20, elite: 20 },
      listPage: { summit: 1, city: 1, elite: 1 },

      /**
       * 一类活动的行序：
       *   精英六人谈按「期号」数字倒序（用户明确要求按数字排，不看录入顺序）；
       *   期号相同的按日期新的在前；没有期号的专场排在最后。
       *   其余类型按日期倒序。
       * 上一版是按日期排，于是出现 45 期(9.22) 排在 46 期(9.18) 前面的错位。
       */
      categoryRows(key) {
        var list = this.eventsOfCategory(key).slice();
        if (key === "elite") {
          list.sort(function (a, b) {
            var na = typeof a.sessionNo === "number" ? a.sessionNo : -1;
            var nb = typeof b.sessionNo === "number" ? b.sessionNo : -1;
            if (na !== nb) return nb - na;
            return (a.date || "") > (b.date || "") ? -1 : ((a.date || "") < (b.date || "") ? 1 : 0);
          });
          return list;
        }
        list.sort(function (a, b) {
          return (a.date || "") > (b.date || "") ? -1 : ((a.date || "") < (b.date || "") ? 1 : 0);
        });
        return list;
      },
      /** 一行可被搜到的全部文字：标题、城市、日期、期号、场地、话题、议程、摘要 */
      searchBlob(event) {
        var parts = [
          event.title, event.city, event.dateText, event.venue, event.summary, event.theme,
          event.categoryLabel, event.status,
          event.sessionNo ? ("第 " + event.sessionNo + " 期") : "",
          event.sessionNo ? String(event.sessionNo) : ""
        ];
        (event.topics || []).forEach(function (t) { parts.push(t.title, t.desc); });
        (event.agendaDetail || []).forEach(function (a) { parts.push(a.time, a.text); });
        (event.agenda || []).forEach(function (a) { parts.push(String(a)); });
        (event.tags || []).forEach(function (t) { parts.push(String(t)); });
        return parts.filter(Boolean).join(" ").toLowerCase();
      },
      /** 按关键词过滤后的行（关键词为空时返回全部） */
      listRows(key) {
        var q = String((this.listQuery && this.listQuery[key]) || "").trim().toLowerCase();
        var rows = this.categoryRows(key);
        if (!q) return rows;
        var words = q.split(/\s+/).filter(Boolean);
        var self = this;
        return rows.filter(function (e) {
          var blob = self.searchBlob(e);
          return words.every(function (w) { return blob.indexOf(w) !== -1; });
        });
      },
      listTotal(key) { return this.listRows(key).length; },
      pageCount(key) {
        var size = Number((this.listSize && this.listSize[key]) || 20);
        return Math.max(1, Math.ceil(this.listTotal(key) / size));
      },
      currentPage(key) {
        var pc = this.pageCount(key);
        var p = Number((this.listPage && this.listPage[key]) || 1);
        return Math.min(Math.max(1, p), pc);
      },
      /** 当前页要渲染的行 */
      pageRows(key) {
        var size = Number((this.listSize && this.listSize[key]) || 20);
        var start = (this.currentPage(key) - 1) * size;
        return this.listRows(key).slice(start, start + size);
      },
      setQuery(key, value) {
        this.listQuery[key] = value;
        this.listPage[key] = 1;
      },
      setPage(key, page) {
        this.listPage[key] = Math.min(Math.max(1, Number(page) || 1), this.pageCount(key));
      },
      jumpPage(key, value) {
        this.setPage(key, value);
      },
      setSize(key, value) {
        this.listSize[key] = Number(value) || 20;
        this.listPage[key] = 1;
      },
      /** 页码按钮：首页、末页、当前页左右各 1 页，其余折叠成省略号 */
      pageNumbers(key) {
        var pc = this.pageCount(key);
        var cur = this.currentPage(key);
        var out = [];
        if (pc <= 7) {
          for (var i = 1; i <= pc; i += 1) out.push(i);
          return out;
        }
        out.push(1);
        var from = Math.max(2, cur - 1);
        var to = Math.min(pc - 1, cur + 1);
        if (from > 2) out.push("…");
        for (var j = from; j <= to; j += 1) out.push(j);
        if (to < pc - 1) out.push("…");
        out.push(pc);
        return out;
      },
      /** 搜索结果为空时的提示语里要用到当前关键词 */
      queryOf(key) { return String((this.listQuery && this.listQuery[key]) || "").trim(); },

      /**
       * 峰会卡片上的议程（2026-11-17）：
       * 案例集锦里的写法两种——「DAY 1：…」「上午：…」，还有一行单独的「03月27日（峰会日）」。
       * 这里统一拆成「日期 / 时段 / 内容」三列，日期按 DAY n 从活动首日往后推，
       * 于是左右两张卡的日期、时段、正文各占同样的三列，左边一律从 0 线起排。
       */
      summitAgenda(event) {
        var list = (event && event.agendaDetail) || [];
        var baseDate = String((event && event.date) || "");
        var fallback = (event && event.dateText) || (baseDate ? this.formatDate(baseDate) : "");
        var out = [];
        var self = this;
        list.forEach(function (item) {
          var text = String((item && item.text) || "").trim();
          if (!text) return;
          // 「03月27日（峰会日）」只是下面时段的日期抬头，不单独占一行
          if (/^\d{1,2}\s*月\s*\d{1,2}\s*日/.test(text) && text.length <= 24) return;
          var m = /^DAY\s*(\d+)\s*[：:]\s*(.*)$/i.exec(text);
          if (m) {
            out.push({ date: self.dayLabel(baseDate, Number(m[1]) - 1), tag: "DAY " + m[1], text: m[2] });
            return;
          }
          m = /^(上午|下午|晚间|全天)\s*[：:]\s*(.*)$/.exec(text);
          if (m) { out.push({ date: fallback, tag: m[1], text: m[2] }); return; }
          out.push({ date: fallback, tag: "", text: text });
        });
        return out;
      },
      /** 活动首日往后 offset 天的「月.日」 */
      dayLabel(iso, offset) {
        if (!iso) return "";
        var d = new Date(iso + "T00:00:00");
        if (isNaN(d.getTime())) return "";
        d.setDate(d.getDate() + (Number(offset) || 0));
        return (d.getMonth() + 1) + "." + d.getDate();
      },
      /**
       * 分享嘉宾人数：以案例集锦「演讲嘉宾」名单的实到人数为准（speakerCount），
       * 没有该字段才退回 site 里的授权嘉宾 id 数量。
       */
      speakerCountOf(event) {
        if (!event) return 0;
        if (typeof event.speakerCount === "number") return event.speakerCount;
        return ((event && event.speakerIds) || []).length;
      },
      /**
       * 从 ?cat=summit 这类链接直接落到对应筛选（首页分类胶囊、外部转发都用它）。
       * 参数只认三类的 key，其余一律回到「全部活动」。
       */
      applyCatFromUrl() {
        var qs = String((global.location && global.location.search) || "");
        var match = qs.match(/[?&]cat=([a-z]+)/);
        var key = match ? match[1] : "";
        if (["summit", "city", "elite"].indexOf(key) !== -1) this.typeFilter = key;        /* 2026-11-25：从详情页返回时，把当时看的月份一起还原。
           原来返回只会落在"全部活动"的当月，用户翻到 8 月点进去，回来却跳到 11 月。 */
        var mm = qs.match(/[?&]m=(\d{4})-(\d{1,2})/);
        if (mm && !key) {
          this.calendarCursor = mm[1] + "-" + String(mm[2]).padStart(2, "0") + "-01";
        }
        /* 2026-11-25：不再强行滚到日历顶部。返回位置交给 site.js 按来路还原，
           否则用户从列表第 6 条点进去，回来会被顶到区块最上面。 */
      },
      /* 2026-12-02：切分类要同步进地址栏。
         原来筛选只是改内存里的 typeFilter，地址栏一直是 events.html，
         点进详情再按浏览器后退，回来的 URL 里没有分类，只能落回「全部活动 + 日历」。 */
      setTypeFilter(key) {
        this.typeFilter = key || "all";
        try {
          var u = new URL(global.location.href);
          if (key && key !== "all") u.searchParams.set("cat", key);
          else u.searchParams.delete("cat");
          global.history.replaceState(null, "", u.toString());
        } catch (err) { /* 隐私模式忽略 */ }
      },
      monthShortLabel(month) {
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        if (!isEn) return month + " 月";
        var names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return names[Number(month) - 1] || String(month);
      },

      /* ---------------------------- 卡片/详情通用小工具 */
      /** 无头像时用的首字头像：中文取首字，英文取首字母 */
      initialOf(text) {
        var s = String(text || "").trim();
        if (!s) return "·";
        var first = s.charAt(0);
        if (/[a-zA-Z]/.test(first)) return first.toUpperCase();
        return first;
      },
      avatarTone(text) {
        var s = String(text || "");
        var h = 0;
        for (var i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 5;
        return "tone-" + (h + 1);
      },
      /** 一行信息：把「主题口号 / 参会人员 / 活动形式」分行加冒号呈现（11-06 明确要求） */
      infoRows(event) {
        if (!event) return [];
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var rows = [];
        var theme = event.theme || "";
        var bare = function (x) { return String(x || "").replace(/[\s——\-—：:，,。、·]/g, ""); };
        // 主题口号与标题几乎一样时不重复第二遍（案例集锦里多处「活动主题」就是标题原文）
        if (theme && bare(theme) === bare(event.title)) theme = "";
        if (theme && bare(event.title).indexOf(bare(theme)) === 0 && bare(theme).length >= bare(event.title).length * 0.8) theme = "";
        if (theme) rows.push({ k: isEn ? "Theme" : "主题口号", v: theme });
        var aud = this.audienceText(event);
        if (aud) rows.push({ k: isEn ? "Who" : "参会人员", v: aud });
        var form = (event.agendaDetail || []).map(function (a) { return a.text; }).filter(Boolean);
        if (form.length && event.category === "summit") rows.push({ k: isEn ? "Format" : "活动形式", v: form.join(isEn ? " / " : "；") });
        return rows;
      },
      agendaRows(event) {
        var list = (event && event.agendaDetail) || [];
        if (list.length) return list;
        return ((event && event.agenda) || []).map(function (t) { return { time: "", text: t }; });
      },
      topicsOf(event) { return (event && event.topics) || []; },
      attendeesOf(event) { return (event && event.attendees) || []; },
      /** 卡片上的嘉宾：优先已授权演讲嘉宾，其次文档里的参会名单 */
      cardSpeakers(event) {
        var ids = (event && event.speakerIds) || [];
        if (!ids.length) return [];
        var self = this;
        return this.speakers.filter(function (s) { return ids.indexOf(s.id) !== -1; })
          .map(function (s) { return { id: s.id, name: self.speakerDisplayName(s), company: s.company || "", jobTitle: s.jobTitle || "" }; });
      },
      /** 适用人群文案：把「50人」「15-20人」这类纯规模串排除，规模另有一行，避免两行重复 */
      audienceText(event) {
        var a = String((event && event.audience) || "").trim();
        if (!a) return "";
        // 对外不写「约 / 左右 / 大概」：模糊前缀一律去掉，规模另有确切数字
        a = a.replace(/[，,、]?\s*(总参会人数|参会人数|规模)?\s*约?\s*\d+\s*人(左右|上下|余)?\s*$/g, "").replace(/约|左右|大概|预计/g, "").trim();
        // 「15-20人」被上面剥掉尾段后会只剩「15-」，这种半截规模串同样不能上卡片
        a = a.replace(/[\-—–~～]\s*$/, "").trim();
        if (!a) return "";
        if (/^(约?\s*\d+\s*(-\s*\d+)?\s*人|规模\s*\d+\s*人|约?\s*\d+\s*[\-—–~～]\s*\d*|\d+)$/.test(a)) return "";
        return a;
      },
      /** 列表行副行：行业 · 人群（没有人群就落到规模），内部口径词不上页面 */
      industryOf(event) {
        var city = String((event && event.city) || "").trim();
        var skip = ["精英六人谈", "城市沙龙", "年度峰会", "峰会", "私董会", "沙龙", "闭门会", "城市站", "案例集锦"];
        var tags = (event && event.tags) || [];
        for (var i = 0; i < tags.length; i++) {
          var t = String(tags[i] || "").trim();
          if (!t || t === city || skip.indexOf(t) !== -1) continue;
          return t;
        }
        return "";
      },
      rowMeta(event) {
        var bits = [];
        var ind = this.industryOf(event);
        if (ind) bits.push(ind);
        var who = this.audienceText(event)
          .replace(/^(DSG\s*)?案例集锦[：:]\s*/, "")
          .replace(/\d+\s*人私董会/g, "")
          .replace(/\d+\s*[-–—~～]\s*\d+\s*人(规模)?/g, "")
          .replace(/\d+\s*人(规模|左右|上下|余)?/g, "")
          .replace(/[·、，,]{2,}/g, "·")
          .replace(/^[·、，,]+|[·、，,]+$/g, "")
          .trim();
        if (ind && who.indexOf(ind) === 0) who = who.slice(ind.length).replace(/^[·、,，\/\s]+/, "").trim();
        if (who.length > 16) {
          var head = who.split(/[\/、，,]/)[0].trim();
          who = (head.length > 12 ? head.slice(0, 12) + "…" : head) + (who.indexOf("/") !== -1 ? " 等" : "");
        }
        if (who) bits.push(who);
        /* 2026-11-25：列表行不再回退显示人数。
           原来 audienceText 被清空时会退回 "15人"，导致精英六人谈有的行带人数、有的不带，
           一列看下来参差不齐。人数只在详情页「活动信息」里出现。 */
        return bits.join(" · ");
      },
      cardPeopleNote(event) {
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var orgs = {};
        (event && event.attendees || []).forEach(function (p) { if (p.org) orgs[p.org] = true; });
        var n = Object.keys(orgs).length;
        if (n) return isEn ? (n + (n === 1 ? " company" : " companies")) : "等 " + n + " 家参会企业";
        var sp = this.cardSpeakers(event).length;
        if (!sp) return "";
        return isEn ? (sp + (sp === 1 ? " speaker" : " speakers")) : sp + " 位分享嘉宾";
      },
      photoWall(event) { return (event && event.gallery) || []; },
      /** 取当前场次的推文正文（content/recap/<id>.html）。没有就留空，页面退回结构化回顾。 */
      async loadRecapHtml() {
        var ev = null;
        try { ev = this.currentEvent; } catch (e) { ev = null; }
        var id = (ev && ev.id) || "";
        if (!id) { this.setRecapHtml(""); return; }
        try {
          var res = await fetch("content/recap/" + encodeURIComponent(id) + ".html", { cache: "no-cache" });
          this.setRecapHtml(res.ok ? await res.text() : "");
        } catch (e) {
          this.setRecapHtml("");
        }
        /* 本地双击（file://）打开时 fetch 被浏览器拦下，正文会是空的；
           assets/recap-data.js 里带着同一份正文，这里直接取它兜底。 */
        if (!this.recapHtml && global.DSG_RECAP && global.DSG_RECAP[id]) {
          this.setRecapHtml(global.DSG_RECAP[id]);
        }
      },

      /* ------------------------------------------------------------------
       * 2026-12-03 第四版：推文正文切成「折叠前 / 折叠后」两段
       * 折叠态只露「大会概括」这一块（标题 + 几段话），点「点击阅读全文」
       * 才把标杆案例、训练营、总结一路展开到文末。
       * 切点找第二个大标题（推文里每个大标题都是 font-size:24px），
       * 再往回剥掉紧贴切点的那几张图——概括末尾常跟一张大图，
       * 带着它折叠态会高过一屏，「折叠」就变成「折叠了个寂寞」。
       * 找不到第二个标题（老推文、别家排版）就整篇直出，不做折叠。
       * ---------------------------------------------------------------- */
      setRecapHtml(html) {
        this.recapHtml = html || "";
        var parts = this.splitRecap(this.recapHtml);
        this.recapHead = parts.head;
        this.recapTail = parts.tail;
        this.articleOpen = false;
      },
      splitRecap(html) {
        if (!html) return { head: "", tail: "" };
        var doc = null;
        try {
          doc = new DOMParser().parseFromString('<div id="__rc">' + html + "</div>", "text/html");
        } catch (e) { return { head: html, tail: "" }; }
        var root = doc && doc.getElementById("__rc");
        if (!root) return { head: html, tail: "" };
        /* 抓回来的推文外面还套着一层 div，真正要切的是它里面的顶层小节 */
        var host = root;
        if (root.children.length === 1 && root.firstElementChild.tagName === "DIV") host = root.firstElementChild;
        var blocks = Array.prototype.slice.call(host.children);
        if (blocks.length < 4) return { head: html, tail: "" };
        var isHead = function (el) { return /font-size:\s*24px/.test(el.innerHTML || ""); };
        var h0 = -1;
        for (var i = 0; i < blocks.length; i += 1) { if (isHead(blocks[i])) { h0 = i; break; } }
        if (h0 < 0) return { head: html, tail: "" };
        /* 从第一个大标题往后走，直到撞上「下一个小标题」或「一张图」为止：
           那一块就是折叠线的位置。概括正段落留在外面，配图和后面的章节收进去，
           折叠态高度才压得住一屏。 */
        var cut = h0 + 1;
        while (cut < blocks.length && !isHead(blocks[cut]) && !blocks[cut].querySelector("img")) cut += 1;
        if (cut < 2 || cut >= blocks.length) return { head: html, tail: "" };
        var head = "", tail = "";
        blocks.slice(0, cut).forEach(function (b) { head += b.outerHTML; });
        blocks.slice(cut).forEach(function (b) { tail += b.outerHTML; });
        return { head: head, tail: tail };
      },
      toggleArticle() {
        this.articleOpen = !this.articleOpen;
        /* 收起时把视口拉回折叠区顶部：全文有近万像素高，
           不收回到头，按完「收起」人还停在半空，看着像没反应。 */
        if (!this.articleOpen) {
          var el = document.getElementById("dt-recap");
          if (el) global.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + global.pageYOffset - 108), behavior: "smooth" });
        }
      },
      /* 2026-12-03 第八版：海报改成右侧抽屉。
         就地展开会把整页顶下去两大屏（海报 1080×2722，铺到栏宽≈1400px 高），
         现在开抽屉、锁页面滚动；抽屉自己滚，关掉解锁。 */
      togglePoster() {
        if (this.posterOpen) this.closePoster();
        else this.openPoster();
      },
      openPoster() {
        if (!this.panePosterOf(this.currentEvent)) return;
        this.posterOpen = true;
        document.documentElement.classList.add("is-poster-open");
        this._posterScrollY = global.pageYOffset || 0;
      },
      closePoster() {
        this.posterOpen = false;
        document.documentElement.classList.remove("is-poster-open");
      },
      /* 2026-11-30：活动回顾（已结束场次）。
         原来详情页只有「报名期」那一套字段（时间/流程/嘉宾/海报/照片），
         一场会开完之后最该看的正文（大会概况、案例拆解、训练营、总结共识）
         在数据里根本没有地方放，只能常年挂着报名页。
         这里给出一套跟公众号推文一一对应的结构，后台「活动回顾」按同样的层级填写：
           recap.lead[]                     大会概况，一段一条
           recap.chapters[].title           章节名（标杆案例拆解 / AI实战训练营 / …）
           recap.chapters[].lead[]          章节导语（可空）
           recap.chapters[].items[]         章节里的条目
             { no, name, org, role, talk, paras[], photos[] }
           recap.summary { title, paras[], points[], photos[] }
         全部字段可缺，缺了就不渲染——不写死任何一场的内容。 */
      recapOf(event) {
        var r = (event && event.recap) || null;
        /* 后台的「在详情页显示」开关写的是 recap.enabled=false：
           关掉只是不显示，内容仍留在数据里，改回来不用重填。 */
        if (!r || r.enabled === false) return { lead: [], chapters: [], summary: null, blocks: [] };
        return {
          lead: Array.isArray(r.lead) ? r.lead : [],
          chapters: Array.isArray(r.chapters) ? r.chapters : [],
          summary: r.summary || null,
          /* 2026-12-02：公众号版式的正文块序列（h/p/img/gallery/hr）。
             有它就走流式排版，没有就退回老的「章节 + 嘉宾条目」结构。 */
          blocks: Array.isArray(r.blocks) ? r.blocks : []
        };
      },
      /** 有没有可显示的回顾内容：用来决定要不要出这一块、要不要收起右侧照片栏 */
      hasRecap(event) {
        if (this.recapHtml) return true;
        var r = this.recapOf(event);
        if (r.blocks.length) return true;
        if (r.lead.length) return true;
        var items = 0;
        r.chapters.forEach(function (c) { items += ((c && c.items) || []).length; });
        if (items) return true;
        if (r.summary) {
          return ((r.summary.paras || []).length + (r.summary.points || []).length) > 0;
        }
        return false;
      },
      /** 章节条目上的小标题行：公司 · 职务，空值不留分隔符 */
      recapWho(item) {
        if (!item) return "";
        return [item.org, item.role].filter(Boolean).join(" · ");
      },
      /** 回顾里的图组：过滤空路径，避免渲染出破图 */
      recapPhotos(list) {
        return (Array.isArray(list) ? list : []).filter(Boolean);
      },
      /** 2026-11-25 详情页三栏：整张活动海报（案例集锦原图，不裁切，点开看大图） */
      posterOf(event) { return (event && event.poster) || ""; },
      /** 2026-12-03：右栏展开用的海报——裁到「会议流程结束」那一段，
       *  末尾的扫码二维码、商务联系人电话与公众号区块不进页面。
       *  字段 posterBrief 由后台填，缺了才退回原图。原图本身不动。 */
      panePosterOf(event) {
        return (event && event.posterBrief) || this.posterOf(event);
      },
      /** 首屏主视觉：从海报顶部裁出的横版/方版 KV，专供 banner 用 */
      kvOf(event) { return (event && event.kvImage) || ""; },
      /**
       * 详情页首屏的背景图变量（2026-12-01）。
       * 首屏改成「整张 KV 完整居中 + 身后铺一层同一张图的模糊放大版」，
       * 模糊层要用的图片地址通过 CSS 变量传给样式，避免再写一套内联背景。
       */
      kvBgVar() {
        var u = this.kvOf(this.currentEvent) || this.posterOf(this.currentEvent) || "";
        if (!u) return "";
        /* 必须转成绝对地址：CSS 变量里的 url() 是相对「声明它的样式表」解析的，
           写相对路径会被算成 assets/assets/... 而 404，首屏背景就变纯黑。 */
        var abs = u;
        try { abs = new URL(u, global.location.href).href; } catch (err) { /* 保持原样 */ }
        return "--kv-bg:url('" + String(abs).replace(/'/g, "%27") + "')";
      },
      /** 2026-11-25 详情页三栏：嘉宾名单，文本原样来自案例集锦 */
      guestsOf(event) { return (event && event.docGuests) || []; },
      /** 2026-11-25 活动流程：优先用案例集锦里那份真实流程，没有再退回 agendaDetail */
      /** 主题口号：只取第一句，避免把参会人员、活动形式一起并进来 */
      themeOf(event) {
        if (!event) return "";
        var t = String(event.theme || "").trim();
        if (!t) t = String(this.summaryText(event) || "").trim();
        t = t.replace(/^(活动)?主题[：:]\s*/, "");
        var cut = t.split("。")[0];
        if (cut.length >= 8) t = cut;
        return t.length > 70 ? t.slice(0, 70) + "…" : t;
      },
      /** 时间行：日期 + 时段，日期重复时只写一次 */
      whenOf(event) {
        if (!event) return "";
        var d = this.eventDateLabel(event) || "";
        var t = String(event.time || "").trim();
        if (!t) return d;
        /* time 自己就带日期区间（如「8.20-8.21」「8月20-21日」）时，不要再拼一遍日期。
           否则会出现「8.20-8.21　8月20-21日」。 */
        if (/\d+\s*[.\/月]\s*\d+/.test(t) && /[-–~至]/.test(t)) return t;
        var digits = function (x) { return String(x).replace(/\D/g, ""); };
        var bd = digits(d), bt = digits(t);
        if (bd && bt && (bt.indexOf(bd) === 0 || bt.slice(0, 4) === bd.slice(-4))) return t;
        return d + "　" + t;
      },
      /** 地点：城市与场馆重复时只写一次（详情页同样只写城市，2026-12-02 统一口径） */
      placeOf(event) {
        if (!event) return "";
        return this.cityTextOf(event);
      },
      /* 已结束页显示的时间口径（2026-12-03）
         日期一律带年份：历史页面被搜到时，只写「11.13」读者分不清是哪一年。
         time 字段自带日期区间时（如「8月20-21日」）不再重复拼一遍，
         否则会出现「2026.08.20　8月20-21日」这种同一件事说两遍。 */
      endedWhen(event) {
        if (!event) return "";
        var d = String(event.date || "").replace(/-/g, ".");
        var t = String(event.time || "").trim();
        if (!t) return d;
        if (/\d+\s*[月.\/]\s*\d+/.test(t)) return d.slice(0, 4) + " · " + t;
        return d + "　" + t;
      },
      flowRows(event) {
        var doc = (event && event.docAgenda) || [];
        if (doc.length) return doc;
        return this.agendaRows(event).map(function (a) { return { time: a.time || "", text: a.text, note: "", head: false }; });
      },
      /** 图位是否有真实素材（现场照或运营给的活动海报），没有就退回排版 KV，绝不放模块插画假装现场 */
      hasMedia(event) { return !!(event && (event.photoCount > 0 || event.poster)); },
      /**
       * KV 卡上的短标题：没有真实现场图时，图片位上放排版 KV。
       * 这里只取主题口号那一段（—— / ：之前），避免和卡正文的完整标题重复两遍。
       */
      kvTitle(event) {
        var t = String((event && event.title) || "");
        var short = t.split(/——|—|：|:/)[0].trim();
        return short || t;
      },
      /** 关键数字（详情页顶部） */
      keyNumbers(event) {
        if (!event) return [];
        // 英文详情页顶部这四组数字也要出英文，否则页面上会冒「活动规模 / 300 人」
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var out = [];
        var exp = event.scale && event.scale.expected && event.scale.expected.value;
        if (exp) out.push({ v: isEn ? exp + " people" : exp + " 人", k: isEn ? "Attendance" : "活动规模" });
        if (event.city) out.push({ v: event.city, k: isEn ? "City" : "举办城市" });
        if ((event.topics || []).length) out.push({ v: isEn ? event.topics.length : event.topics.length + " 个", k: isEn ? "Topics" : "讨论话题" });
        if ((event.attendees || []).length) out.push({ v: isEn ? event.attendees.length : event.attendees.length + " 家", k: isEn ? "Companies" : "参会企业" });
        return out.slice(0, 4);
      },

      get filteredEvents() {
        return this.typeFilter === "all" ? this.events : this.events.filter((e) => e.type === this.typeFilter);
      },
      get upcomingFilteredEvents() {
        return this.filteredEvents.filter((e) => this.isUpcoming(e));
      },
      upcomingEventsByType(type) {
        return this.events
          .filter((e) => e.type === type)
          .filter((e) => this.isUpcoming(e))
          .sort((a, b) => new Date(a.date) - new Date(b.date));
      },
      archivedEventsByType(type, limit) {
        limit = limit || 4;
        return this.events
          .filter((e) => e.type === type)
          .filter((e) => !this.isUpcoming(e))
          .sort((a, b) => new Date(b.date) - new Date(a.date))
          .slice(0, limit);
      },
      get archivedEventGroups() {
        if (this.typeFilter === "all") return [];
        var cutoff = archiveCutoffYear;
        var archived = this.filteredEvents
          .filter((e) => !this.isUpcoming(e))
          .filter((e) => Number((e.date || "").slice(0, 4)) >= cutoff)
          .sort((a, b) => new Date(b.date) - new Date(a.date));
        var groups = [];
        archived.forEach(function (event) {
          var year = (event.date || "").slice(0, 4);
          var group = groups.filter((g) => g.year === year)[0];
          if (!group) { group = { year: year, events: [] }; groups.push(group); }
          group.events.push(event);
        });
        return groups;
      },

      get calendarEvents() {
        return this.events.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
      },
      get upcomingEvents() {
        return this.calendarEvents.filter((e) => this.isUpcoming(e));
      },

      // ------------------------------------------------------ 详情页
      get currentEvent() {
        var params = new URLSearchParams(global.location.search);
        var id = params.get("id");
        return this.events.filter((e) => e.id === id)[0] || this.events[0] || defaultEvent;
      },
      get currentEventSpeakers() {
        var ids = this.currentEvent.speakerIds || [];
        if (!ids.length) return [];
        return this.speakers.filter((s) => ids.indexOf(s.id) !== -1);
      },
      get currentEventOrganizations() {
        var ids = (this.currentEvent.organizationIds || []).concat(this.currentEvent.organizerOrgId ? [this.currentEvent.organizerOrgId] : []);
        if (!ids.length) return [];
        return this.organizations.filter((o) => ids.indexOf(o.id) !== -1);
      },

      // ------------------------------------------------------ 日历
      calendarCursor: parts.year + "-" + parts.month + "-01",
      get calendarTitle() {
        var loc = (document.documentElement.lang || "").toLowerCase() === "en" ? "en-US" : "zh-CN";
        return new Intl.DateTimeFormat(loc, { year: "numeric", month: "long" }).format(new Date(this.calendarCursor));
      },
      get monthDays() {
        var cursor = new Date(this.calendarCursor);
        var year = cursor.getFullYear();
        var month = cursor.getMonth();
        var startOffset = new Date(year, month, 1).getDay();
        var daysInMonth = new Date(year, month + 1, 0).getDate();
        var cells = [];
        for (var i = 0; i < startOffset; i += 1) cells.push({ blank: true, key: "blank-" + i });
        for (var day = 1; day <= daysInMonth; day += 1) {
          var iso = this.toISODate(new Date(year, month, day));
          cells.push({
            blank: false, key: iso, day: day, iso: iso,
            events: this.events.filter((e) => e.date === iso)
          });
        }
        return cells;
      },
      toISODate(date) {
        return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
      },
      changeMonth(direction) {
        var cursor = new Date(this.calendarCursor);
        cursor.setMonth(cursor.getMonth() + direction);
        cursor.setDate(1);
        this.calendarCursor = this.toISODate(cursor);
      },

      /**
       * 活动详情页注入 Event 结构化数据，便于搜索引擎理解活动时间地点。
       * 只输出 publishStatus=published 且日期完整的数据。
       */
      injectStructuredData() {
        if (this.page !== "detail" || !global.document) return;
        var event = this.currentEvent;
        if (!event || !event.id || !event.date) return;
        var org = (this.organizations || []).filter((o) => o.id === event.organizerOrgId)[0];
        var data = {
          "@context": "https://schema.org",
          "@type": "Event",
          name: event.title,
          startDate: event.date,
          eventStatus: !this.isUpcoming(event)
            ? "https://schema.org/EventScheduled"
            : "https://schema.org/EventScheduled",
          location: {
            "@type": "Place",
            name: event.venue || event.city,
            address: { "@type": "PostalAddress", addressLocality: event.city || "" }
          },
          description: event.summary || "",
          organizer: {
            "@type": "Organization",
            name: org ? org.name : "数创时代 DSG",
            url: global.location.origin
          }
        };
        var scale = event.scale || {};
        if (scale.expected && scale.expected.value != null && scale.expected.status !== "pending") {
          data.maximumAttendeeCapacity = scale.expected.value;
        }
        var script = document.createElement("script");
        script.type = "application/ld+json";
        script.text = JSON.stringify(data);
        document.head.appendChild(script);
      },

      // ------------------------------------------------------ 展示辅助
      formatDate(date) {
        var loc = (document.documentElement.lang || "").toLowerCase() === "en" ? "en-US" : "zh-CN";
        return new Intl.DateTimeFormat(loc, { month: "long", day: "numeric", weekday: "short" }).format(new Date(date));
      },
      eventDateLabel(event) { return event.dateText || this.formatDate(event.date); },
      eventDetailUrl(event) {
        var isEn = document.documentElement.lang === "en";
        var page = isEn ? "activity-en.html" : "activity.html";
        /* 2026-11-25：带上"从哪来"，详情页的返回箭头才能原路回去。
           原来箭头写死 href="events.html"，从年度峰会/城市沙龙/精英六人谈点进去再返回，
           一律掉回"全部活动"的日历视图，日期和月份也丢了。 */
        var from = (this.page ? String(this.page) : "");
        var q = "?id=" + encodeURIComponent(event.id);
        if (from) q += "&from=" + encodeURIComponent(from);
        if (from === "events" && this.typeFilter && this.typeFilter !== "all") {
          q += "&cat=" + encodeURIComponent(this.typeFilter);
        }
        if (!isEn && from === "events" && (!this.typeFilter || this.typeFilter === "all") && this.calendarCursor) {
          q += "&m=" + encodeURIComponent(String(this.calendarCursor).slice(0, 7));
        }
        /* 2026-11-25：再补一个 back=整页地址。详情页优先用它原路返回，
           比 from+cat+m 三个参数拼出来的更准（含滚动之外的任何查询串）。 */
        var here = (global.location.pathname.split("/").pop() || "index.html") + (global.location.search || "");
        if (from === "events") {
          /* 活动页的 cat / m 都是脚本里的状态，不在地址栏上，必须按当前状态拼回去。
             否则 back 会退化成裸 events.html，返回时分类和月份都丢。 */
          var evPage = isEn ? "events-en.html" : "events.html";
          if (this.typeFilter && this.typeFilter !== "all") {
            here = evPage + "?cat=" + encodeURIComponent(this.typeFilter);
          } else if (this.calendarCursor) {
            here = evPage + "?m=" + encodeURIComponent(String(this.calendarCursor).slice(0, 7));
          } else {
            here = evPage;
          }
        }
        q += "&back=" + encodeURIComponent(here);
        return page + q;
      },
      /**
       * 标题断行（2026-11-12 需求）：按语义断句，不在词中间腰断。
       * 一级断点（一定断）：冒号留在上行末；破折号「——」、「暨」随下行开头。
       * 二级断点（一行太长时才断）：「·」「与」「和」「及」「、」，
       *   连接词随下行，避免出现"…供应链创 / 新与可持续…"这种把词拆开的折行。
       *   第四届 DSG 金融领袖峰会暨苏州农商行社区金融游学研讨会
       *   → 第四届 DSG 金融领袖峰会 / 暨苏州农商行社区金融游学研讨会
       *   第三届 DSG 全球供应链创新与可持续发展高峰论坛
       *   → 第三届 DSG 全球供应链创新 / 与可持续发展高峰论坛
       */
      titleLines(title, maxLines) {
        var text = String(title == null ? "" : title).trim();
        if (!text) return [];
        var limit = maxLines || 3;
        var lines = [];
        var buf = "";
        var push = function () {
          if (buf.trim()) lines.push(buf.trim());
          buf = "";
        };
        for (var i = 0; i < text.length; i += 1) {
          var ch = text.charAt(i);
          if (ch === "：" || ch === ":") {
            buf += ch;
            push();
            continue;
          }
          if (ch === "—" && text.charAt(i + 1) === "—") {
            push();
            buf = "——";
            i += 1;
            continue;
          }
          if (ch === "暨" && buf.trim().length >= 4) {
            push();
            buf = "暨";
            continue;
          }
          buf += ch;
        }
        push();

        // 二级断点：某一行仍然过长（>16 字）时，在并列连词处再断一次
        // 英文不适用：这几类连词是中文的，英文标题里只有「·」会被切，
        // 切完第二行就以「· All Industries …」起头，看着像排版事故（2026-11-19）
        var secondary = ["·", "与", "和", "及", "、"];
        if ((document.documentElement.lang || "").toLowerCase() === "en") secondary = [];
        var refined = [];
        lines.forEach(function (line, idx) {
          // 副标行（「暨」「——」开头）不做二次切分：它已经是小字说明，
          // 再按并列连词切只会碎成三段，反而更乱。
          if (idx > 0 && /^(暨|——)/.test(line)) { refined.push(line); return; }
          if (line.length <= 16) { refined.push(line); return; }
          var best = -1;
          var bestScore = Infinity;
          for (var c = 0; c < secondary.length; c += 1) {
            var key = secondary[c];
            for (var p = line.indexOf(key, 6); p !== -1; p = line.indexOf(key, p + 1)) {
              var right = line.length - p;
              if (right < 5) continue;
              var score = Math.abs(p - line.length / 2);
              if (score < bestScore) { bestScore = score; best = p; }
            }
          }
          if (best > 0) {
            refined.push(line.slice(0, best).trim());
            refined.push(line.slice(best).trim());
          } else {
            refined.push(line);
          }
        });
        lines = refined;
        // 超出上限的碎行并回最后一行，避免卡片里冒出第四行
        if (lines.length > limit) {
          lines = lines.slice(0, limit - 1).concat([lines.slice(limit - 1).join("")]);
        }
        return lines;
      },
      titleHtml(title, maxLines) {
        var escape = function (s) {
          return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        };
        var lines = this.titleLines(title, maxLines);
        // 副标判定（2026-11-12 晚，D 方案）：标题被「暨 / —— / 冒号」切出来的那一段
        // 是协办说明或说明句，不是标题续文，降一号转黑体；被并列连词切出来的续行不算。
        // 关键：一旦第二行是副标，后面所有行都跟着是副标 —— 否则同一句说明会被
        // 拆成「前一半灰小字、后一半黑大字」，比不拆更乱。
        var subFrom = -1;
        if (lines.length > 1) {
          var isSub = /^(暨|——)/.test(lines[1]) || /[：:]\s*$/.test(lines[0]);
          if (isSub) subFrom = 1;
        }
        return lines.map(function (line, i) {
          var cls = "title-line";
          var text = line;
          if (subFrom > 0 && i >= subFrom) {
            cls += " title-sub";
            // 副标不要带着破折号起头：断行后「——2026 …」看着像正文，不像副标
            text = line.replace(/^[—\-]{1,2}\s*/, "");
          }
          return '<span class="' + cls + '">' + escape(text) + "</span>";
        }).join("");
      },
      /**
       * 卡片事实行（2026-11-12 晚）：
       * 起因是首页三张卡里第一张写「主题口号：」、第二张写「主题：」、第三张什么都不写，
       * 同一行位置三种说法，读者不知道这行到底是什么；而且它是自由文本，三张卡左边怎么也对不齐。
       * 现在统一由数据拼出「主题 / 参会 / 形式」三行，标签永远相同，值永远从同一列起步。
       * 取值只用已有字段，不编造：
       *   主题 → summary 里自带的「主题口号：/主题：」＞标题「——」前的口号＞summary 首句
       *   参会 → summary 里的「参会人员…」句＞规模字段「预计 N 人」
       *   形式 → agenda 数组（全天峰会 / 闭门思想会 / 实地游学）
       */
      /**
       * 详情页导语（2026-11-12 晚）：
       * 段首的「主题口号：」「活动主题：」是录入时手写的标签，卡片里已经拆成标签列，
       * 详情页作为一段导语不该再带这个前缀——读者不需要被告知"这段是主题口号"。
       * 只剥前缀，正文一字不改。
       */
      summaryText(event) {
        var s0 = String((event && event.summary) || "").trim();
        if (!s0) return "";
        var stripped = s0.replace(/^(?:主题口号|活动主题|主题|Theme|Topic)\s*[：:]\s*/, "").trim();
        return stripped || s0;
      },
      eventFacts(event) {
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var summary = String((event && event.summary) || "").trim();
        var title = String((event && event.title) || "").trim();
        var cut = function (s, n) {
          s = String(s || "").trim().replace(/^[，,、。；;：:\s]+/, "");
          if (s.length <= n) return s;
          return s.slice(0, n).replace(/[、，,\s]+$/, "") + "…";
        };

        // 主题
        var theme = "";
        var m = summary.match(/^(?:主题口号|活动主题|主题)\s*[：:]\s*([^。；;]+)/);
        if (m) theme = m[1];
        if (!theme && title.indexOf("——") > 0) theme = title.split("——")[0];
        if (!theme) theme = summary.split(/[。；;]/)[0];

        // 参会
        var audience = "";
        var a = summary.match(/参会(?:人员|嘉宾|代表)?\s*(?:覆盖|包括|为)?\s*[：:]?\s*([^。；;]+)/);
        if (a) audience = a[1];
        var scaleValue = event && event.scale && event.scale.expected && event.scale.expected.value;

        // 形式
        var agenda = Array.isArray(event && event.agenda) ? event.agenda.filter(Boolean) : [];

        var facts = [
          { k: isEn ? "Theme" : "主题", v: cut(theme, isEn ? 90 : 34) },
          { k: isEn ? "Who" : "参会", v: audience ? cut(audience, isEn ? 90 : 30) : (scaleValue ? (isEn ? "~" + scaleValue + " attendees" : "预计 " + scaleValue + " 人") : "") },
          { k: isEn ? "Format" : "形式", v: agenda.length ? cut(agenda.join(" / "), isEn ? 90 : 34) : "" }
        ];
        return facts.filter(function (f) { return f.v; });
      },
      isUpcoming(event) {
        return !((event.date || "") < chinaToday);
      },
      eventPhaseLabel(event) {
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var ended = (event.date || "") < chinaToday;
        return isEn ? (ended ? "Archived" : "Upcoming") : (ended ? "已结束" : "未开始");
      },

      /* ------------------------------------------------------------------
       * 活动条目（2026-12-01 改版，左图右文统一卡片）
       * 结构固定在 events.html，内容全部来自数据层，后台可改：
       *   cardImage     左图（缺省回落到主图）—— 只给卡片用，不动详情页 heroImage
       *   titleLines    标题分行，一行一句；没有就按破折号自动断
       *   ctaLabel      报名按钮文字，缺省「立即报名」
       * ---------------------------------------------------------------- */
      cardEvents() {
        if (this.typeFilter === "summit") return this.eventsOfCategorySorted("summit");
        // 2026-12-01：城市沙龙按需求只展示最近 5 场（其余场次仍在活动日历/分类页里）
        if (this.typeFilter === "city") return this.recentRows("city", 5);
        return this.recentRows(this.typeFilter, 6);
      },
      /**
       * 日历里点一场活动：不直接进详情，先落到这一类的条目区。
       * 2026-12-01 按需求改：日历只负责"指路"，真正进详情必须再点一次条目。
       *   · typeFilter 切到该活动所属的类型（峰会是 summit、城市沙龙是 city…）
       *   · 滚到条目区，并把对应的那张卡片高亮两秒
       *   · 该场不在当前展示的几场里（比如城市沙龙只放最近 5 场）时，
       *     仍然把用户带到这一类的条目区，不把他扔回日历
       */
      openCardFromCalendar(e) {
        var key = String((e && (e.type || e.category)) || "");
        if (["summit", "city", "elite"].indexOf(key) !== -1) {
          this.typeFilter = key;
        }
        var self = this;
        var id = e && e.id;
        this.$nextTick(function () {
          var box = document.querySelector(".ev-cat-view");
          if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
          self.flashCard(id);
        });
      },
      /** 点亮某一类里的某张卡片，告诉用户"刚才点的就是这条" */
      flashCard(id) {
        if (!id) return;
        var el = document.querySelector('.ev2[data-id="' + String(id).replace(/"/g, "") + '"]');
        if (!el) return;
        el.classList.add("is-flash");
        global.setTimeout(function () { el.classList.remove("is-flash"); }, 2400);
      },
      /**
       * 首页日历里点一场活动 → 去活动页的对应分类条目，而不是直接进详情。
       * 2026-12-01：和活动页日历保持同一套逻辑（先到条目，再点才进详情）。
       */
      calendarCardUrl(e) {
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var page = isEn ? "events-en.html" : "events.html";
        var key = String((e && (e.type || e.category)) || "");
        if (["summit", "city", "elite"].indexOf(key) === -1) return page;
        return page + "?cat=" + encodeURIComponent(key);
      },
      /**
       * 详情页首屏是否「只放主KV、铺满整屏」。
       * 2026-12-01：只针对年度峰会与城市沙龙；精英六人谈保持原来的图文双栏。
       * 没有 KV 的场次也不启用，避免出现一块空黑屏。
       */
      isKvFull(event) {
        var t = String((event && (event.type || event.category)) || "");
        if (t !== "summit" && t !== "city") return false;
        return !!this.kvOf(event);
      },
      cardImage(event) {
        // 优先用后台为卡片单独指定的主KV（cardImage）。
        var own = String((event && event.cardImage) || "").trim();
        if (own) return own;
        // 城市沙龙里还没给KV的场次（北京站、深圳站）先拿主图顶上，避免整块空着看着像坏了；
        // 峰会 / 精英六人谈按 2026-12-01 要求「先留图位，等新指令」，这里保持空位。
        var type = String((event && (event.type || event.category)) || "");
        if (type === "city") return String((event && (event.heroImage || event.image)) || "").trim();
        return "";
      },
      /** 标题分行：优先用后台写好的 titleLines；否则在「——」「·」处断一次，最多两行 */
      cardTitleLines(event) {
        var lines = (event && Array.isArray(event.titleLines)) ? event.titleLines.filter(function (x) {
          return x != null && String(x).trim() !== "";
        }) : [];
        if (lines.length) return lines.map(function (x) { return String(x).trim(); });
        var t = String((event && event.title) || "").trim();
        if (!t) return [""];
        var cut = t.split(/——|--/);
        if (cut.length >= 2 && cut[0].trim() && cut.slice(1).join("").trim()) {
          return [cut[0].trim(), cut.slice(1).join("——").trim()];
        }
        return [t];
      },
      /** 日期 + 时段：2026-11-13 13:30-16:30（只有日期就只显示日期） */
      cardWhen(event) {
        var d = String((event && event.date) || "").trim();
        // time 字段历史上混进过日期（"10月30日（周五） 14:00-17:00"），
        // 这里先剥掉日期与周几，只留时段，避免「2026-10-30 10月30日（周五）14:00」这种重复。
        var raw = String((event && event.time) || "").trim();
        var stripped = raw
          .replace(/^\s*\d{4}[-./]\d{1,2}[-./]\d{1,2}\s*/, "")
          .replace(/^\s*\d{1,2}月\d{1,2}日?\s*/, "")
          .replace(/^\s*[（(]\s*周[一二三四五六日天]\s*[)）]\s*/, "");
        var hasClock = /\d{1,2}:\d{2}/.test(stripped);
        // 时段统一成「13:30 - 17:00」，跟版式模板一致
        var t = hasClock ? stripped.replace(/\s*[-–~～]\s*/g, " - ").replace(/\s+/g, " ").trim() : "";
        if (!d) return hasClock ? t : raw;
        if (t) return d + " " + t;
        // 没有具体钟点：两天以上的场次显示成「2026-08-20 至 08-21」，别把 8月20-21日 硬拼在日期后面
        var range = raw.match(/^\s*\d{1,2}月(\d{1,2})\s*[-–~～]\s*(\d{1,2})日?/);
        if (range && d.length === 10 && Number(range[1]) === Number(d.slice(8, 10))) {
          return d + " 至 " + d.slice(0, 8) + ("0" + range[2]).slice(-2);
        }
        return d;
      },
      /** 地点：只写城市。多个城市一律用「、」连接，
          不带括号备注（DAY2游学之类）、不写酒店场馆名。
          2026-12-02 定：这一栏只认 city；venue 里的场地信息不再进列表。 */
      cardWhere(event) {
        return this.cityTextOf(event);
      },
      /** 城市文案的唯一出口：有 city 用 city，没有才从 venue 里剥（去括号、分隔符统一成「、」） */
      cityTextOf(event) {
        var city = String((event && event.city) || "").trim();
        if (city) return city;
        return String((event && event.venue) || "").trim()
          .replace(/[（(][^）)]*[）)]/g, "")
          .replace(/\s*[·・]\s*/g, "、")
          .replace(/\s*[,，/]\s*/g, "、")
          .replace(/、+/g, "、")
          .replace(/^、|、$/g, "")
          .trim();
      },
      isEventEnded(event) {
        return String((event && event.date) || "") < chinaToday;
      },
      ctaLabelOf(event) {
        var v = String((event && event.ctaLabel) || "").trim();
        if (v) return v;
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        return isEn ? "Register" : "立即报名";
      },
      /* ------------------------------------------------------------------
       * 详情页右栏那颗按钮（2026-12-02）
       * 与活动条目同一套外衣：已结束＝实心灰「活动已结束」不可点；
       * 未开始＝金底「立即报名」，点开报名表。
       * 后台「报名按钮」三档（ctaMode）：
       *   auto  按活动日期自动判断（缺省，没存过这个字段的场次都走这里）
       *   open  强制显示「立即报名」，即使日期已经过了（补录、长期开放）
       *   ended 强制显示「活动已结束」（提前截止）
       * ---------------------------------------------------------------- */
      entryCta(event) {
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var mode = String((event && event.ctaMode) || "auto").toLowerCase();
        var ended = (mode === "ended") || (mode !== "open" && this.isEventEnded(event));
        if (ended) return { label: isEn ? "Event ended" : "活动已结束", disabled: true, open: false, state: "ended" };
        return { label: this.ctaLabelOf(event), disabled: false, open: true, state: "open" };
      },
      detailCta(event) { return this.entryCta(event); },

      /* ------------------------------------------------------------------
       * 2026-12-03 第四版：详情页右栏「时间 + 出口」窗格
       * 照 Eventbrite 的右侧价格盒：先日期、再时段，然后一颗主按钮。
       * 主按钮只有两种形态，跟后台「上线状态」联动：
       *   open  → 立即报名（弹出报名表，不跳「联系我们」）
       *   ended → 查看同类活动（进这一类的活动条目页）
       * 地点 / 规模 / 主办不再单列——KV 上已经写了，再排一遍是重复信息。
       * ---------------------------------------------------------------- */
      paneCta(event) {
        var c = this.entryCta(event);
        if (c.open) return { kind: "register", label: c.label };
        return { kind: "similar", label: "查看同类活动" };
      },
      /** 同类活动页：按本场类型落到对应的筛选结果（城市沙龙 → 活动页城市沙龙页签） */
      /* 2026-12-03：去活动中心要直接落在「活动日历」这一块，不能停在首屏。
         带 #calendar 锚点；cat 只决定进来时预先选中的筛选类型。 */
      similarUrl(event) {
        var t = String((event && (event.type || event.category)) || "").toLowerCase();
        if (t === "summit" || t === "city" || t === "elite") return "events.html?cat=" + t + "#calendar";
        return "events.html#calendar";
      },
      /** 右栏状态（2026-12-03）：活动已结束 / 报名中——与那颗按钮同一判断口径 */
      paneStatus(event) {
        return this.entryCta(event).open ? "报名中" : "活动已结束";
      },
      /* 右栏日期：11.13（周五）· 13:30
       *  2026-12-03 用户口径：「第二行不要年份，就日期 + 开始时间」，并给了紧凑写法 11.13(周五)·13:30，
       *  所以这里输出「月.日（星期）· 开始时刻」，结束时间不放进这一行。 */
      paneWhen(event) {
        if (!event) return "";
        var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(event.date || ""));
        var head;
        if (m) {
          var wd = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
          var dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
          head = Number(m[2]) + "." + Number(m[3]) + "（" + wd[dt.getDay()] + "）";
        } else {
          head = String(event.date || "");
        }
        var t = this.paneTime(event);
        var start = t ? t.split("–")[0].trim() : "";
        return start ? head + "·" + start : head;
      },
      /** 右栏时段：只留「13:30 – 17:00」，time 字段里混进来的日期一律丢掉 */
      paneTime(event) {
        var t = String((event && event.time) || "");
        var r = /(\d{1,2}:\d{2})\s*[-–~至]\s*(\d{1,2}:\d{2})/.exec(t);
        if (r) return r[1] + " – " + r[2];
        var one = /(\d{1,2}:\d{2})/.exec(t);
        return one ? one[1] : "";
      },
      /* 2026-12-03 第六版：详情页「谁在这个房间里」三格带用的三个取值口。
         数据全部来自后台（vipCount / audienceTags / attendeeCompanies），
         缺哪个，页面上就不出哪一格——不编数字、不凑名单。 */
      vipOf(event) { return Number((event && event.vipCount) || 0) || ""; },
      tagsOf(event) { return ((event && event.audienceTags) || []).filter(Boolean); },
      /* 参与企业：后台可以只填名字，也可以填 { name, logo }。
         归一化成对象数组；没有 logo 的条目不参与 logo 墙（不显示破图占位）。 */
      orgsOf(event) {
        return ((event && event.attendeeCompanies) || []).map(function (c) {
          if (typeof c === "string") return { name: c, logo: "" };
          return { name: (c && c.name) || "", logo: (c && c.logo) || "" };
        }).filter(function (c) { return c.name && c.logo; });
      },
      /* 2026-12-03 第七版：dtFacts 已由三格直排取代，函数删掉，避免以后有人再拿它拼一段文字。 */
      /* 主 KV 铺满版心的方式（2026-12-03 第四版）：
         宽图（≥1.55）直接按比例铺满整条版心，左右自然齐版心线，不打镜像；
         方图 / 竖图铺满就会高出两屏，改成限高居中，两侧用同一张图的镜像补满，
         中间用一层由实到虚的渐变接到页面上——接缝处不留硬边。 */
      /* 主 KV 与版心的关系（2026-12-03 第五版）：
         KV 原图 1080 宽、版心 1280，按版心铺满就等于把图放大 1.19 倍，字会发虚——
         用户明确要求「要清晰」，所以图片按视口高度定尺寸、最大到原生 1080 不放大；
         比版心窄出来的那两条，用同一张图的镜像补满，再用一层米色薄雾把接缝化掉。
         判断「窄不窄」要在图片真正排出尺寸之后，所以 load + 下一帧 + resize 各量一次。 */
      fitHero(e) {
        try {
          var img = (e && e.target) || e;
          if (!img || !img.getAttribute) return;
          var fig = img.closest ? img.closest(".dth-kv") : null;
          if (!fig) return;
          /* 2026-12-03 第十版：两侧不再取边缘色带（用户否掉了，说还是像空着），
             改由 CSS 里那张铺满容器的模糊底图去接边——见 .dth-kv-bg。 */
          var mark = function () {
            if (!img.naturalWidth) return;
            var fw = fig.getBoundingClientRect().width;
            if (!fw) return;
            var ratio = img.naturalWidth / img.naturalHeight;
            /* 两个上限取小：① 宽度不超过版心；② 高度不超过「视口可用高」与
               「版心宽对应的自然高」里更小的那个。由此反推尺寸，容器高度交给图片撑。 */
            var maxH = Math.min(global.innerHeight - 118, 719);
            var h = Math.min(fw / ratio, maxH);
            var w = Math.round(h * ratio);
            img.style.width = w + "px";
            img.style.height = "auto";
            fig.style.setProperty("--kv-w", w + "px");
            fig.classList.toggle("is-narrow", w < fw - 2);
          };
          if (img.naturalWidth) mark();
          else img.addEventListener("load", mark, { once: true });
          requestAnimationFrame(mark);
          if (!global.__dsgKvResize) {
            global.__dsgKvResize = true;
            global.addEventListener("resize", function () {
              var f = document.querySelector(".dth-kv");
              /* 必须取清晰那张：容器里现在还有一张 .dth-kv-bg 模糊底图 */
              var i = f && f.querySelector(".dth-kv-fg");
              if (!f || !i || !i.naturalWidth) return;
              var fw = f.getBoundingClientRect().width;
              if (!fw) return;
              var ratio = i.naturalWidth / i.naturalHeight;
              var maxH = Math.min(global.innerHeight - 118, 719);
              var h = Math.min(fw / ratio, maxH);
              var w = Math.round(h * ratio);
              i.style.width = w + "px";
              i.style.height = "auto";
              f.style.setProperty("--kv-w", w + "px");
              f.classList.toggle("is-narrow", w < fw - 2);
            });
          }
        } catch (err) {}
      },
      /* ------------------------------------------------------------------
       * 转发到微信（2026-12-02 第四次，定稿）
       * 点条目右下角「分享至：微信」＝ 立刻把这条活动的分享页地址复制到剪贴板，
       * 同时唤起微信；粘到聊天框发出去，微信把它渲染成卡片：
       * 标题 + 摘要 + 缩略图 + 来源，对方点开就是这条活动的内容页。
       * 不弹任何中转面板，也不复制图片。
       * 地址永远是公网地址 —— 本机双击（file://）打开时也改用线上域名，
       * 绝不会把 file:///D:/... 发出去。
       * ---------------------------------------------------------------- */

      /** 分享页地址：e/<活动ID>.html（页面带完整 og 标签，微信据此生成卡片） */
      shareUrlOf(event) {
        var id = String((event && event.id) || "").trim();
        if (!id) return "";
        return this.shareBase() + "e/" + encodeURIComponent(id) + ".html";
      },
      /** 站点公网基址：线上用当前域名；本机双击打开则固定用线上地址 */
      shareBase() {
        var loc = global.location;
        if (/^https?:$/.test(loc.protocol)) {
          return loc.origin + loc.pathname.replace(/[^/]*$/, "");
        }
        return "https://assiduous-insidious11.github.io/dsg-website/";
      },
      /** 点「分享至：微信」：复制分享页地址，随即唤起微信 */
      openShare(event) {
        var url = this.shareUrlOf(event);
        if (!url) return;
        var self = this;
        var after = function () {
          global.__dsgToast("链接已复制，正在打开微信 —— 粘贴发送即为卡片");
          global.setTimeout(function () { self.openWeChat(); }, 260);
        };
        if (global.navigator.clipboard && global.navigator.clipboard.writeText) {
          global.navigator.clipboard.writeText(url).then(after).catch(function () {
            self.legacyCopy(url); after();
          });
        } else {
          self.legacyCopy(url);
          after();
        }
      },
      legacyCopy(text) {
        try {
          var ta = global.document.createElement("textarea");
          ta.value = text;
          ta.style.cssText = "position:fixed;left:-9999px;top:0";
          global.document.body.appendChild(ta);
          ta.select();
          global.document.execCommand("copy");
          global.document.body.removeChild(ta);
        } catch (e) {}
      },
      /** 唤起微信。微信内打开时不唤起（自己就是微信），改成提示走右上角；
          手机浏览器走 location.href（a 标签点击在 iOS/安卓常被忽略），
          桌面用隐藏 iframe，不会把当前页导航走。 */
      openWeChat() {
        var ua = global.navigator.userAgent || "";
        if (/MicroMessenger/i.test(ua)) {
          global.__dsgToast("链接已复制：点右上角「···」→ 发送给朋友，或直接粘贴到聊天框");
          return;
        }
        var isMobile = /Android|iPhone|iPad|iPod|Windows Phone|Mobile/i.test(ua);
        try {
          if (isMobile) {
            global.location.href = "weixin://";
          } else {
            var f = global.document.createElement("iframe");
            f.style.cssText = "display:none;width:0;height:0";
            f.src = "weixin://";
            global.document.body.appendChild(f);
            global.setTimeout(function () {
              if (f && f.parentNode) f.parentNode.removeChild(f);
            }, 1500);
          }
        } catch (e) {}
      },
      zoomImage(src) {
        if (!src) return;
        this.zoomSrc = src;
      },
      closeZoom() { this.zoomSrc = ""; },

      /** 规模文案：只显示有口径的数字，pending 返回空串 */
      scaleText(event) {
        var scale = (event && event.scale) || {};
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var unit = isEn ? "people" : "人";
        var expected = metricText(scale.expected, unit);
        // 已报名只在核过后才显示：早期把估算值当已报名写上去，读起来像真实签到数，会误导
        var registered = ((scale.registered || {}).status === "verified") ? metricText(scale.registered, unit) : "";
        if (!expected) return "";
        return registered ? expected + (isEn ? " · registered " : " · 已报名 ") + registered : expected;
      },
      /** 剩余席位文案，无口径时返回空串（避免渲染 "剩余 null 席"） */
      seatsText(event) {
        var scale = (event && event.scale) || {};
        var expected = (scale.expected || {}).value;
        var registered = (scale.registered || {}).value;
        if (expected == null || registered == null) return "";
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        var left = Math.max(expected - registered, 0);
        return isEn ? (left + (left === 1 ? " seat left" : " seats left")) : "剩余 " + left + " 席";
      },
      metricText(metric, unit) { return metricText(metric, unit); },
      /** 未授权嘉宾只显示姓氏 + 公司，不显示实名与头像 */
      speakerDisplayName(speaker) {
        if (!speaker) return "";
        var lic = (speaker.license || {}).status;
        if (lic === "owned" || lic === "licensed") return speaker.name;
        var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
        if (isEn) {
          // 英文页不能拼出「张先生/女士」：只留姓（首词）+ 职位空缺
          var parts = String(speaker.name || "").trim().split(/\s+/);
          return parts[0] || "";
        }
        return (speaker.name || "").slice(0, 1) + "先生/女士";
      },
      speakerPortrait(speaker) {
        if (!speaker) return null;
        var lic = (speaker.license || {}).status;
        return (lic === "owned" || lic === "licensed") ? speaker.portrait : null;
      },
      /** 无真人头像时取姓名首字做色块占位，不伪造人脸照片 */
      avatarInitial(speaker) {
        var name = this.speakerDisplayName(speaker) || (speaker && speaker.name) || "";
        return (String(name).trim().charAt(0) || "?").toUpperCase();
      },

      // ------------------------------------------------------ 表单
      openRegistration(event) {
        this.selectedEvent = event;
        this.formState = { submitting: false, errors: {}, message: "", ok: false };
        document.body.classList.add("modal-open");
      },
      closeRegistration() {
        this.selectedEvent = null;
        document.body.classList.remove("modal-open");
      },
      openVideo(label) {
        this.selectedVideo = label;
        document.body.classList.add("modal-open");
      },
      closeVideo() {
        this.selectedVideo = null;
        document.body.classList.remove("modal-open");
      },
      /**
       * 统一提交入口：调用 DSGForms 做验证 / 防垃圾 / 保存 / 通知。
       * 模板里写成 @submit.prevent="submitRegistration($event)"。
       */
      submitRegistration(submitEvent) {
        var form = submitEvent && submitEvent.target ? submitEvent.target : null;
        var event = this.selectedEvent || this.currentEvent;
        if (!form || !global.DSGForms) return;
        this.formState.submitting = true;
        this.formState.errors = {};
        this.formState.message = "";
        global.DSGForms.submitForm(form, { eventId: event && event.id }).then((result) => {
          this.formState.submitting = false;
          if (!result.ok && result.errors) {
            this.formState.errors = result.errors;
            return;
          }
          this.formState.ok = true;
          var isEn = (document.documentElement.lang || "").toLowerCase() === "en";
          this.formState.message = isEn
            ? "Received — we will get back to you within one business day."
            : "已收到，我们会在 1 个工作日内与你联系。";
          form.reset();
          setTimeout(() => this.closeRegistration(), 1200);
        });
      }
    };
  };

/* ==================================================================
 * 手机端导航抽屉（2026-11-18）
 * 只做一件事：点 .nav-burger 给 .site-header 加/去 .nav-open。
 * 用事件委托挂在 document 上，27 个页面共用一份，不必逐页写脚本；
 * 点菜单项或点页面空白处都会收起。
 * ================================================================== */
(function (global) {
  function close(header, btn) {
    header.classList.remove("nav-open");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest(".nav-burger") : null;
    var header = document.querySelector(".site-header");
    if (!header) return;
    if (btn) {
      var open = header.classList.toggle("nav-open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      return;
    }
    // 「活动」下拉触发器：电脑端悬停展开、点击不跳转；手机端点击展开二级菜单
    var ddLink = e.target.closest ? e.target.closest(".nav-item > a") : null;
    if (ddLink && ddLink.getAttribute("href") === "#") {
      e.preventDefault();
      var ddItem = ddLink.closest(".nav-item");
      if (ddItem && window.matchMedia && window.matchMedia("(min-width: 681px) and (max-width: 920px)").matches) {
        var wasOpen = ddItem.classList.contains("dropdown-open");
        Array.prototype.forEach.call(document.querySelectorAll(".nav-item.dropdown-open"), function (n) { n.classList.remove("dropdown-open"); });
        if (!wasOpen) ddItem.classList.add("dropdown-open");
      }
    }
    if (e.target.closest && e.target.closest(".dropdown a")) {
      Array.prototype.forEach.call(document.querySelectorAll(".nav-item.dropdown-open"), function (n) { n.classList.remove("dropdown-open"); });
    } else if (!e.target.closest || !e.target.closest(".nav-item")) {
      Array.prototype.forEach.call(document.querySelectorAll(".nav-item.dropdown-open"), function (n) { n.classList.remove("dropdown-open"); });
    }
    if (!header.classList.contains("nav-open")) return;
    // 点了抽屉里的链接就收起
    if (e.target.closest && e.target.closest(".nav-links a")) { close(header, header.querySelector(".nav-burger")); return; }
    // 点外面也收起
    if (!e.target.closest(".nav")) close(header, header.querySelector(".nav-burger"));
  });
})(window);
})(window);

/* =====================================================================
   活动详情页左上角「返回」：从哪来回哪去（2026-11-25）
   这段逻辑原来写在 event-detail.html 末尾的内联 <script> 里。
   问题：HTML 会被浏览器缓存，旧 HTML + 新 site.js 时内联脚本根本不执行，
        箭头就退回写死的 events.html，表现为"永远回到全部活动的日历"。
   所以挪进 site.js —— 同址文件每次都是最新的，旧 HTML 也能拿到正确行为。
   优先级：本次会话记录的来路 > URL 参数 from/cat/m > referrer > 活动中心
   ===================================================================== */
(function (global) {
  var doc = global.document;
  var BACK = "dsg:eventBack";
  var Y = "dsg:restoreY";
  var isDetail = /(event-detail|activity)(-en)?\.html$/.test(global.location.pathname);
  var isEn = (doc.documentElement.lang || "").toLowerCase().indexOf("en") === 0;

  function file(base) { return isEn ? base + "-en.html" : base + ".html"; }

  /* 1) 在活动页/首页点「活动详情」时，记住当前地址与滚动位置 */
  doc.addEventListener("click", function (e) {
    if (isDetail) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href*="activity"], a[href*="event-detail"]') : null;
    if (!a) return;
    /* 2026-12-02：分类是纯前端状态，不进地址栏，所以浏览器后退时只能看到
       "全部活动 + 日历"。点进详情前先把它写进当前历史条目的 URL，
       后退回来才是原来那一类的条目列表。 */
    var url = global.location.pathname + global.location.search;
    try {
      var card = a.closest(".ev2, .ev-row, [data-cat]");
      var m = card ? String(card.className || "").match(/ev2-(summit|city|elite)/) : null;
      var cat = m ? m[1] : (card && card.getAttribute ? card.getAttribute("data-cat") : "");
      if (cat && !/[?&]cat=/.test(url)) {
        url += (url.indexOf("?") === -1 ? "?" : "&") + "cat=" + cat;
        global.history.replaceState(null, "", url + (global.location.hash || ""));
      }
    } catch (err) { /* 隐私模式忽略 */ }
    try {
      global.sessionStorage.setItem(BACK, JSON.stringify({
        url: url,
        y: global.pageYOffset || 0,
        t: Date.now()
      }));
    } catch (err) { /* 隐私模式忽略 */ }
  }, true);

  /* 2) 回到列表页后还原滚动位置 */
  function restoreScroll() {
    var y = 0;
    try {
      y = parseInt(global.sessionStorage.getItem(Y) || "0", 10);
      global.sessionStorage.removeItem(Y);
    } catch (err) { return; }
    if (!y || isDetail) return;
    var tries = 0;
    var timer = global.setInterval(function () {
      var tall = doc.body && doc.body.scrollHeight >= y + global.innerHeight;
      if (tall || ++tries > 40) {
        global.scrollTo(0, tall ? y : y);
        global.clearInterval(timer);
      }
    }, 60);
  }

  /* 3) 详情页：把箭头指回来路 */
  function fixBack() {
    var back = doc.querySelector(".dt-back");
    if (!back || back.dataset.dtBackFixed === "1") return;
    var target = "";
    var backY = 0;
    var savedUrl = "";

    try {
      var saved = JSON.parse(global.sessionStorage.getItem(BACK) || "null");
      if (saved && saved.url && !/(event-detail|activity)/.test(saved.url) && Date.now() - (saved.t || 0) < 7200000) {
        savedUrl = saved.url;
        backY = saved.y || 0;
      }
    } catch (err) { /* ignore */ }

    /* 先把 URL 参数翻成目标地址：参数比“上次点进来时的地址”更具体——
       日历翻到 5 月点进去时，列表页地址本身不带 ?m=，只有这条链接带。 */
    {
      var bp = new URLSearchParams(global.location.search);
      var direct = bp.get("back") || "";
      if (direct) {
        try {
          var dec = decodeURIComponent(direct);
          if (dec && !/(event-detail|activity)/.test(dec) && !/^https?:/i.test(dec)) target = dec;
        } catch (err) { /* 坏参数忽略 */ }
      }
    }

    if (!target) {
      var p = new URLSearchParams(global.location.search);
      var from = p.get("from") || "";
      var cat = p.get("cat") || "";
      var m = p.get("m") || "";
      var map = {
        home: "index", events: "events", calendar: "events",
        summits: "events-summits", city: "events-city", elite: "events-elite-talks",
        insights: "insights", ai: "supply-chain-ai", about: "about", contact: "contact"
      };
      var base = map[from] || "";
      if (base === "index") target = file("index");
      else if (base === "events") {
        var q = [];
        if (from !== "calendar") {
          if (cat) q.push("cat=" + encodeURIComponent(cat));
          else if (m) q.push("m=" + encodeURIComponent(m));
        }
        target = file("events") + (from === "calendar" ? "#calendar" : (q.length ? "?" + q.join("&") : ""));
      } else if (base) target = file(base);
    }

    if (!target) target = savedUrl;

    if (!target) {
      var ref = doc.referrer || "";
      if (ref && ref.indexOf(global.location.origin) === 0 && !/(event-detail|activity)/.test(ref)) {
        target = ref.replace(global.location.origin, "");
      }
    }

    if (!target) target = file("events");
    back.setAttribute("href", target);

    back.addEventListener("click", function (ev) {
      if (!target) return;
      ev.preventDefault();
      try { if (backY) global.sessionStorage.setItem(Y, String(backY)); } catch (err) {}
      global.location.href = target;
    });
  }

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", function () { fixBack(); restoreScroll(); });
  } else {
    fixBack(); restoreScroll();
  }
})(window);

/* 2026-11-26：首屏数字带「逐条浮入 + 数字递增」（会议需求 ⑧，附带 A）。
   三条硬约束：
   1) 系统开了「减少动效」就整套不启用，直接显示终值；
   2) 动画只改 textContent，源码里的真实数值始终是最终值——脚本没跑、跑一半断掉，数字都不会错；
   3) 只在进入视口后触发，且对 Alpine 后渲染出来的格子同样生效（否则模板一换节点，动画就丢了）。 */
(function (global) {
  var doc = global.document;
  if (!doc) return;

  function reduceMotion() {
    try { return global.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }

  // 从 "10000+" / "120" / "1,200" 里拆出数字，前后缀原样保留
  function parseNum(raw) {
    var m = String(raw == null ? "" : raw).trim().match(/^(\D*?)([\d][\d,\.]*)(.*)$/);
    if (!m) return null;
    var body = m[2];
    var v = parseFloat(body.replace(/,/g, ""));
    if (!isFinite(v)) return null;
    return { value: v, post: m[3], commas: body.indexOf(",") !== -1, dec: body.indexOf(".") !== -1 ? 1 : 0 };
  }

  function fmt(n, commas, dec) {
    var s = dec ? n.toFixed(dec) : String(Math.round(n));
    return commas ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : s;
  }

  function countUp(el, target, dur) {
    if (!el || el.getAttribute("data-counting") === "done") return;
    var p = parseNum(el.textContent);
    if (!p || p.value <= 0) return;
    el.setAttribute("data-counting", "done");
    var start = 0;
    function step(ts) {
      if (!start) start = ts;
      var q = Math.min((ts - start) / dur, 1);
      var eased = 1 - Math.pow(1 - q, 3);
      el.textContent = fmt(p.value * eased, p.commas, p.dec) + p.post;
      if (q < 1) global.requestAnimationFrame(step);
      else el.textContent = fmt(p.value, p.commas, p.dec) + p.post;  // 收尾写回精确终值
    }
    global.requestAnimationFrame(step);
  }

  function armBand(band) {
    if (band.getAttribute("data-st-armed") === "1") return;
    band.setAttribute("data-st-armed", "1");

    function startItems(scope, baseDelay) {
      var items = scope.querySelectorAll(".st-item");
      Array.prototype.forEach.call(items, function (item, i) {
        var n = item.querySelector(".st-num > span");
        if (!n || n.getAttribute("data-counting") === "done") return;
        global.setTimeout(function () { countUp(n, 900); }, baseDelay + i * 120 + 120);
      });
    }

    startItems(band, 0);

    // Alpine 拿数据后会整块替换格子：新节点补上同一套动效，不能让它们停在那里不涨
    if (global.MutationObserver) {
      var mo = new global.MutationObserver(function (list) {
        var added = false;
        list.forEach(function (rec) {
          if (rec.addedNodes && rec.addedNodes.length) added = true;
        });
        if (added) startItems(band, 0);
      });
      mo.observe(band, { childList: true, subtree: true });
      global.setTimeout(function () { mo.disconnect(); }, 6000);
    }
  }

  function boot() {
    var bands = doc.querySelectorAll(".ev-hero-band");
    if (!bands.length || reduceMotion()) return;
    Array.prototype.forEach.call(bands, function (b) {
      b.classList.add("st-anim");
      Array.prototype.forEach.call(b.querySelectorAll(".st-item"), function (item, i) {
        item.style.animationDelay = (i * 120) + "ms";
      });
    });
    if (!("IntersectionObserver" in global)) {
      Array.prototype.forEach.call(bands, armBand);
      return;
    }
    var io = new global.IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { armBand(en.target); io.unobserve(en.target); }
      });
    }, { threshold: 0.15 });
    Array.prototype.forEach.call(bands, function (b) { io.observe(b); });
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window);
