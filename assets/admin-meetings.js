(function () {
  var origDsgAdmin = window.dsgAdmin;
  if (typeof origDsgAdmin !== "function") return;

  var TYPE_LABELS = { summit: "年度峰会", city: "城市会议", elite: "精英六人谈" };
  var STATUS_LABELS = { published: "已发布", draft: "草稿", review: "待审核", unlisted: "已下架" };
  var ANIM_OPTIONS = [
    { value: "default", label: "原版动效" },
    { value: "fade-up", label: "淡入上浮" },
    { value: "zoom", label: "缩放浮现" },
    { value: "direct", label: "直接显示" },
    { value: "none", label: "静态切换" }
  ];
  var STORAGE_KEY = "dsg-admin-drafts-v1";

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function pad2(n) { return String(n).padStart(2, "0"); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function apiPost(url, payload) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(payload || {})
    }).then(function (r) { return r.json().then(function (j) { j._http = r.status; return j; }); });
  }
  function animLabel(v) {
    for (var i = 0; i < ANIM_OPTIONS.length; i++) if (ANIM_OPTIONS[i].value === v) return ANIM_OPTIONS[i].label;
    return ANIM_OPTIONS[0].label;
  }

  function blankSpeaker() {
    return {
      city: "", photo: "dsg-speaker-portraits/speaker-01.png", alt: "", name: "",
      role: "", company: "", tag: "", question: "", intro: "", session: "", topic: "",
      colorAccent: "#fcff34", colorTagBg: "#751c04", colorBioBg: "#050505", anim: "default"
    };
  }

  function blankSummitDetail() {
    return {
      version: 1,
      hero: {
        eyebrow: "数创时代", headline1: "", headline2: "", desc: "",
        date1: "", theme1: "", date2: "", theme2: "",
        buttonText: "立即报名", buttonHref: "#",
        videoSrc: "dsg-summit-hero-web-audio.mp4", poster: "dsg-summit-hero-poster.jpg"
      },
      section: {
        banner: "SpeakerBanner_warm.png", heading: "", subheading: "",
        overview1: "", overview2: ""
      },
      speakers: [],
      stats: { backgroundTitle: "参会对象", items: [{ value: "100", suffix: "+", label: "参会嘉宾" }] },
      logos: { heading: "参会企业", subheading: "Participating Enterprises", row1: [], row2: [] }
    };
  }

  function ensureShape(ev) {
    ev = ev && typeof ev === "object" ? ev : {};
    if (!ev.type || !TYPE_LABELS[ev.type]) ev.type = "city";
    var label = TYPE_LABELS[ev.type];
    if (!ev.typeLabel) ev.typeLabel = label;
    if (!ev.category) ev.category = ev.type;
    if (!ev.categoryLabel) ev.categoryLabel = label;
    if (!ev.eyebrow) ev.eyebrow = label;
    if (typeof ev.title !== "string") ev.title = "";
    if (!ev.date) ev.date = todayStr();
    if (typeof ev.dateText !== "string") ev.dateText = "";
    if (typeof ev.time !== "string") ev.time = "";
    if (typeof ev.city !== "string") ev.city = "";
    if (typeof ev.venue !== "string") ev.venue = "";
    if (typeof ev.status !== "string") ev.status = "报名中";
    if (typeof ev.summary !== "string") ev.summary = "";
    if (typeof ev.theme !== "string") ev.theme = "";
    if (typeof ev.audience !== "string") ev.audience = "";
    if (typeof ev.ctaLabel !== "string") ev.ctaLabel = "";
    if (!ev.ctaMode) ev.ctaMode = "auto";
    if (["published", "draft", "review", "unlisted"].indexOf(ev.publishStatus) < 0) ev.publishStatus = "published";
    if (ev.capacity === undefined || ev.capacity === null) {
      ev.capacity = (ev.scale && ev.scale.expected && ev.scale.expected.value) || "";
    }
    if (!Array.isArray(ev.audienceTags)) ev.audienceTags = Array.isArray(ev.tags) ? ev.tags.slice() : [];
    if (!Array.isArray(ev.docGuests)) ev.docGuests = [];
    if (!Array.isArray(ev.attendeeCompanies)) ev.attendeeCompanies = [];
    ev.attendeeCompanies = ev.attendeeCompanies.map(function (c) {
      if (typeof c === "string") return { name: c, logo: "" };
      return { name: (c && c.name) || "", logo: (c && c.logo) || "" };
    });
    if (!Array.isArray(ev.docAgenda)) {
      var rawAg = Array.isArray(ev.agendaDetail) && ev.agendaDetail.length ? ev.agendaDetail : (ev.agenda || []);
      ev.docAgenda = rawAg.map(function (a) {
        if (typeof a === "string") return { time: "", text: a, note: "", head: false };
        return { time: (a && a.time) || "", text: (a && a.text) || "", note: (a && a.note) || "", head: !!(a && a.head) };
      });
    }
    ev.docAgenda = ev.docAgenda.map(function (r) {
      return { time: (r && r.time) || "", text: (r && r.text) || "", note: (r && r.note) || "", head: !!(r && r.head) };
    });
    var sd = (ev.summitDetail && typeof ev.summitDetail === "object") ? ev.summitDetail : blankSummitDetail();
    var def = blankSummitDetail();
    sd.version = 1;
    ["hero", "section", "stats", "logos"].forEach(function (k) {
      if (!sd[k] || typeof sd[k] !== "object") sd[k] = clone(def[k]);
      for (var key in def[k]) {
        if (sd[k][key] === undefined || sd[k][key] === null) sd[k][key] = clone(def[k][key]);
      }
    });
    sd.stats.items = (Array.isArray(sd.stats.items) ? sd.stats.items : []).filter(function (it) { return it && typeof it === "object"; });
    if (!sd.stats.items.length) sd.stats.items = clone(def.stats.items);
    sd.speakers = (Array.isArray(sd.speakers) ? sd.speakers : []).map(function (s) {
      var base = blankSpeaker();
      s = s || {};
      if (s.intro == null && Array.isArray(s.descriptions)) s.intro = s.descriptions[0] || "";
      if (s.topic == null && Array.isArray(s.descriptions)) s.topic = s.descriptions[1] || "";
      if (s.question == null && Array.isArray(s.questions)) s.question = s.questions[0] || "";
      if (s.session == null && Array.isArray(s.questions)) s.session = s.questions[1] || "";
      for (var k in base) if (s[k] === undefined || s[k] === null) s[k] = base[k];
      if (ANIM_OPTIONS.map(function (o) { return o.value; }).indexOf(s.anim) < 0) s.anim = "default";
      return s;
    });
    sd.logos.row1 = (Array.isArray(sd.logos.row1) ? sd.logos.row1 : []).map(function (x) { return { name: (x && (x.name || x.alt)) || "", alt: (x && (x.alt || x.name)) || "", src: (x && x.src) || "" }; });
    sd.logos.row2 = (Array.isArray(sd.logos.row2) ? sd.logos.row2 : []).map(function (x) { return { name: (x && (x.name || x.alt)) || "", alt: (x && (x.alt || x.name)) || "", src: (x && x.src) || "" }; });
    ev.summitDetail = sd;
    return ev;
  }

  function blankEvent(evtType) {
    var t = TYPE_LABELS[evtType] ? evtType : "summit";
    var lbl = TYPE_LABELS[t];
    var cover = t === "summit" ? "assets/module-summit-v2.png" : (t === "city" ? "assets/module-city-v2.png" : "assets/module-elite-v2.png");
    return ensureShape({
      id: "EVT-LOCAL-" + Date.now(),
      urlName: "evt-local-" + Date.now(),
      type: t,
      typeLabel: lbl,
      category: t,
      categoryLabel: lbl,
      eyebrow: lbl,
      title: "",
      date: todayStr(),
      dateText: "",
      time: "14:00-17:00",
      city: "上海",
      venue: "",
      status: "报名中",
      heroImage: cover,
      image: cover,
      cardImage: cover,
      kvImage: cover,
      summary: "",
      theme: "",
      audience: "",
      ctaLabel: "",
      ctaMode: "auto",
      publishStatus: "draft",
      audienceTags: [],
      tags: [],
      docGuests: [],
      docAgenda: [],
      attendeeCompanies: [],
      summitDetail: blankSummitDetail()
    });
  }

  window.dsgAdmin = function () {
    var base = origDsgAdmin.apply(this, arguments);
    base.saveState = "";

    var titleDesc = Object.getOwnPropertyDescriptor(base, "moduleTitle");
    if (titleDesc && titleDesc.get) {
      Object.defineProperty(base, "moduleTitle", {
        get: function () {
          if (this.activeModule === "events") return "会议活动";
          return titleDesc.get.call(this);
        }
      });
    }

    base.ml = {
      loaded: false,
      loading: false,
      saving: false,
      feedback: "",
      error: "",
      errors: [],
      published: [],
      drafts: [],
      rows: [],
      masterDetail: null,
      query: "",
      cat: "all",
      statusFilter: "all",
      page: 1,
      pageSize: 10,

      modalOpen: false,
      isNew: false,
      tab: "base",
      draft: blankEvent("summit"),

      spQuery: "",
      spPage: 1,
      spPageSize: 6,
      spModalOpen: false,
      spIndex: -1,
      spDraft: blankSpeaker(),
      spError: "",
      animOptions: ANIM_OPTIONS,

      logoQuery: "",
      logoOnline: false,
      logoSearching: false,
      logoResults: [],
      logoFullName: "",
      logoShortName: "",

      revisions: [],
      revLoading: false,

      previewOpen: false,
      previewHtml: "",
      previewLoading: false,

      uploadTarget: "",
      uploading: false
    };

    base.pub = {
      aiBusy: false, aiMsg: "", aiError: "", aiHasDraft: false,
      insBusy: false, insMsg: "", insError: "", insHasDraft: false
    };

    base.mlStatusLabel = function (s) { return STATUS_LABELS[s] || STATUS_LABELS.draft; };
    base.mlAnimLabel = function (a) { return animLabel(a); };

    base.mlLoad = async function (quiet) {
      var ml = this.ml;
      if (!quiet) ml.loading = true;
      try {
        var res = await fetch("/api/local/events?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); });
        if (!res.ok) throw new Error("load failed");
        ml.published = (Array.isArray(res.events) ? res.events : []).slice();
        ml.drafts = (Array.isArray(res.drafts) ? res.drafts : []).slice();
        ml.masterDetail = res.masterDetail || null;
        ml.loaded = true;
        var draftMap = {};
        ml.drafts.forEach(function (d) { if (d && d.id) draftMap[d.id] = d; });
        var seen = {};
        var rows = [];
        ml.published.forEach(function (p) {
          if (!p || !p.id) return;
          seen[p.id] = true;
          var item = clone(p);
          item._published = true;
          item._hasDraft = !!draftMap[p.id];
          var st = p.publishStatus || "published";
          item._statusKey = STATUS_LABELS[st] ? st : "published";
          rows.push(item);
        });
        ml.drafts.forEach(function (d) {
          if (!d || !d.id || seen[d.id]) return;
          var item = clone(d);
          item._published = false;
          item._hasDraft = true;
          item._statusKey = "draft";
          rows.unshift(item);
        });
        ml.rows = rows;
        this.source.events = clone(ml.published);
        this.draft.events = clone(ml.published);
      } catch (e) {
        ml.feedback = "读取失败";
      } finally {
        ml.loading = false;
      }
    };

    base.mlCatRows = function (cat) {
      var ml = this.ml;
      var c = cat || ml.cat;
      return ml.rows.filter(function (e) { return c === "all" || e.type === c; });
    };
    base.mlCatCount = function (c) { return this.mlCatRows(c).length; };
    base.mlStatusCount = function (st) {
      return this.mlCatRows().filter(function (e) { return st === "all" || e._statusKey === st; }).length;
    };

    base.mlFiltered = function () {
      var ml = this.ml;
      var q = (ml.query || "").trim().toLowerCase();
      return ml.rows.filter(function (e) {
        if (ml.cat !== "all" && e.type !== ml.cat) return false;
        if (ml.statusFilter !== "all" && e._statusKey !== ml.statusFilter) return false;
        if (!q) return true;
        var hay = [e.title, e.city, e.venue, e.id, e.summary, (e.tags || []).join(" ")].join(" ").toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    };

    base.mlTotalPages = function () {
      return Math.max(1, Math.ceil(this.mlFiltered().length / (this.ml.pageSize || 10)));
    };
    base.mlPaged = function () {
      var ml = this.ml;
      var pages = this.mlTotalPages();
      if (ml.page > pages) ml.page = pages;
      if (ml.page < 1) ml.page = 1;
      var start = (ml.page - 1) * ml.pageSize;
      return this.mlFiltered().slice(start, start + ml.pageSize);
    };
    base.mlPageNumbers = function () {
      var total = this.mlTotalPages();
      var cur = this.ml.page;
      var out = [];
      var from = Math.max(1, cur - 2);
      var to = Math.min(total, from + 4);
      from = Math.max(1, to - 4);
      for (var i = from; i <= to; i++) out.push(i);
      return out;
    };
    base.mlGoPage = function (n) {
      var total = this.mlTotalPages();
      if (n < 1 || n > total) return;
      this.ml.page = n;
    };
    base.mlSetCat = function (c) {
      this.ml.cat = c;
      this.ml.statusFilter = "all";
      this.ml.page = 1;
      this.ml.feedback = "";
    };
    base.mlSetStatusFilter = function (st) {
      this.ml.statusFilter = st;
      this.ml.page = 1;
    };
    base.mlCatTitle = function () {
      return { all: "全部活动", summit: "年度峰会", city: "城市会议", elite: "精英六人谈" }[this.ml.cat] || "全部活动";
    };
    base.mlTypeLabel = function (t) { return TYPE_LABELS[t] || t || ""; };
    base.mlTypeBadge = function (t) {
      return t === "summit" ? "bg-primary-subtle" : (t === "city" ? "bg-warning-subtle" : "bg-success-subtle");
    };
    base.mlStatusBadge = function (s) {
      return s === "published" ? "bg-success-subtle" : (s === "unlisted" ? "bg-secondary-subtle" : "bg-warning-subtle");
    };
    base.mlCoverSrc = function (src) { return src && String(src).trim() ? src : "assets/module-events-v2.png"; };
    base.mlPreviewUrl = function (e) { return "activity.html?id=" + encodeURIComponent(e.id); };

    base.mlStripInternal = function (obj) {
      var d = clone(obj);
      Object.keys(d).forEach(function (k) { if (k.charAt(0) === "_") delete d[k]; });
      return ensureShape(d);
    };

    base.mlBuildDraftFromRow = function (row) {
      var draftRec = null;
      for (var i = 0; i < this.ml.drafts.length; i++) {
        if (this.ml.drafts[i] && this.ml.drafts[i].id === row.id) { draftRec = this.ml.drafts[i]; break; }
      }
      var hadDetail = !!(row.summitDetail && typeof row.summitDetail === "object");
      var src = draftRec || row;
      var d = this.mlStripInternal(src);
      if (d.type === "summit") {
        if (!hadDetail && !draftRec && this.ml.masterDetail) {
          d.summitDetail = clone(this.ml.masterDetail);
        }
        ensureShape(d);
        if (!d.summitDetail.hero.headline1) d.summitDetail.hero.headline1 = d.title || "";
        if (!d.summitDetail.section.heading) d.summitDetail.section.heading = d.title || "";
        if (!d.summitDetail.hero.date1) d.summitDetail.hero.date1 = d.date || "";
      }
      return d;
    };

    base.mlOnTypeChange = function () {
      var ml = this.ml;
      var label = TYPE_LABELS[ml.draft.type] || "";
      ml.draft.typeLabel = label;
      ml.draft.category = ml.draft.type;
      ml.draft.categoryLabel = label;
      ml.draft.eyebrow = label;
      ensureShape(ml.draft);
      if (ml.draft.type !== "summit" && ["sHero", "sSpeakers", "sStats", "sLogos"].indexOf(ml.tab) >= 0) ml.tab = "agenda";
      if (ml.draft.type === "summit" && ml.tab === "agenda") ml.tab = "base";
    };

    base.mlOnTitleBlur = function () {
      var ml = this.ml;
      if (ml.draft.type !== "summit") return;
      var h = ml.draft.summitDetail.hero;
      if (!h.headline1 || h.headline1 === ml._lastSyncedTitle) h.headline1 = ml.draft.title || "";
      if (!ml.draft.summitDetail.section.heading) ml.draft.summitDetail.section.heading = ml.draft.title || "";
      ml._lastSyncedTitle = ml.draft.title || "";
    };

    base.mlSyncHeroFromBase = function () {
      var d = this.ml.draft;
      var sd = d.summitDetail;
      sd.hero.headline1 = d.title || "";
      sd.section.heading = sd.section.heading || d.title || "";
      if (d.date) sd.hero.date1 = d.date;
      if (d.city && !sd.hero.theme1) sd.hero.theme1 = d.city;
      this.ml._lastSyncedTitle = d.title || "";
    };

    base.mlPrepareDraft = function () {
      var d = this.mlStripInternal(this.ml.draft);
      if (!TYPE_LABELS[d.type]) d.type = "summit";
      d.category = d.type;
      var tLabel = TYPE_LABELS[d.type];
      if (!d.typeLabel) d.typeLabel = tLabel;
      if (!d.categoryLabel) d.categoryLabel = tLabel;
      if (!d.eyebrow) d.eyebrow = tLabel;
      if (!d.heroImage && d.image) d.heroImage = d.image;
      if (d.heroImage) {
        d.image = d.heroImage;
        if (!d.cardImage) d.cardImage = d.heroImage;
        if (!d.kvImage) d.kvImage = d.heroImage;
      }
      d.tags = (d.audienceTags || []).slice();
      d.docAgenda = d.docAgenda.filter(function (r) { return (r.text || "").trim() || (r.time || "").trim(); });
      return d;
    };

    base.mlPrepareRowPayload = function (row) {
      var d = this.mlBuildDraftFromRow(row);
      d.publishStatus = "published";
      return d;
    };

    base.mlSetTab = function (t) {
      this.ml.tab = t;
      if (t === "history") this.mlLoadRevisions();
    };

    base.mlResetEditorState = function () {
      var ml = this.ml;
      ml.error = "";
      ml.errors = [];
      ml.feedback = "";
      ml.spQuery = "";
      ml.spPage = 1;
      ml.spError = "";
    };

    base.mlOpenNew = function () {
      var ml = this.ml;
      var t = ml.cat === "all" ? "summit" : ml.cat;
      var d = blankEvent(t);
      if (t === "summit" && ml.masterDetail) {
        d.summitDetail = clone(ml.masterDetail);
      }
      d = ensureShape(d);
      if (t === "summit") {
        d.summitDetail.hero.headline1 = "";
        d.summitDetail.hero.date1 = d.date || "";
        d.summitDetail.section.heading = d.summitDetail.section.heading || "演讲嘉宾";
      }
      ml.draft = d;
      ml._lastSyncedTitle = "";
      ml.isNew = true;
      ml.tab = "base";
      this.mlResetEditorState();
      ml.modalOpen = true;
      this.mlLoadDefaultLogos();
    };

    base.mlOpenEdit = function (row) {
      var ml = this.ml;
      ml.draft = this.mlBuildDraftFromRow(row);
      ml.isNew = !row._published;
      ml.tab = "base";
      this.mlResetEditorState();
      ml.modalOpen = true;
      this.mlLoadDefaultLogos();
    };

    base.mlCloseModal = function () {
      this.ml.modalOpen = false;
      this.ml.spModalOpen = false;
      this.ml.error = "";
      this.ml.errors = [];
      this.ml.spError = "";
    };

    base.mlDuplicate = function (row) {
      var d = this.mlBuildDraftFromRow(row);
      d.id = "EVT-LOCAL-" + Date.now();
      d.urlName = d.id.toLowerCase();
      d.title = (d.title || "") + "（副本）";
      d.publishStatus = "draft";
      if (d.summitDetail && d.summitDetail.hero) d.summitDetail.hero.headline1 = d.title;
      ensureShape(d);
      this.ml.draft = d;
      this.ml.isNew = true;
      this.ml.tab = "base";
      this.mlResetEditorState();
      this.ml.modalOpen = true;
      this.mlLoadDefaultLogos();
    };

    base.mlDelete = async function (row) {
      if (!confirm("确认删除「" + (row.title || row.id) + "」？")) return;
      var res = await apiPost("/api/local/events/delete", { id: row.id, scope: row._published ? "all" : "draft" });
      if (res && res.ok) {
        this.ml.feedback = "已删除";
        await this.mlLoad(true);
      } else {
        this.ml.feedback = (res && res.error) || "删除失败";
      }
    };

    base.mlFocusPublishErrors = function (errs) {
      var ml = this.ml;
      ml.errors = (errs && errs.length) ? errs : [ml.error || "发布失败"];
      ml.error = "";
      var first = ml.errors[0] || "";
      if (first.indexOf("首屏") === 0) ml.tab = ml.draft.type === "summit" ? "sHero" : "base";
      else if (first.indexOf("演讲嘉宾") === 0) ml.tab = ml.draft.type === "summit" ? "sSpeakers" : "base";
      else ml.tab = "base";
    };

    base.mlSaveDraft = async function () {
      var ml = this.ml;
      ml.error = ""; ml.errors = [];
      if (!String(ml.draft.title || "").trim()) { ml.error = "请填写活动标题"; ml.tab = "base"; return; }
      var payload = this.mlPrepareDraft();
      ml.saving = true;
      try {
        var res = await apiPost("/api/local/events/draft", { event: payload });
        if (!res || !res.ok) { ml.error = (res && res.error) || "保存失败"; return; }
        ml.modalOpen = false;
        ml.feedback = "草稿已保存";
        await this.mlLoad(true);
      } catch (e) {
        ml.error = "保存失败";
      } finally {
        ml.saving = false;
      }
    };

    base.mlSavePublish = async function () {
      var ml = this.ml;
      ml.error = ""; ml.errors = [];
      var payload = this.mlPrepareDraft();
      payload.publishStatus = "published";
      ml.saving = true;
      try {
        var res = await apiPost("/api/local/events/publish", { event: payload });
        if (!res || !res.ok) { this.mlFocusPublishErrors((res && res.errors) || []); if (res && res.error && !ml.errors.length) ml.errors = [res.error]; return; }
        ml.modalOpen = false;
        ml.spModalOpen = false;
        ml.feedback = "已发布上线";
        ml.statusFilter = "all";
        await this.mlLoad(true);
      } catch (e) {
        ml.errors = ["发布失败，请检查网络或服务状态"];
      } finally {
        ml.saving = false;
      }
    };

    base.mlPublishRow = async function (row) {
      var ml = this.ml;
      ml.feedback = "";
      var payload = this.mlPrepareRowPayload(row);
      try {
        var res = await apiPost("/api/local/events/publish", { event: payload });
        if (!res || !res.ok) {
          ml.error = (res && res.error) || "发布未通过";
          this.mlOpenEdit(row);
          ml.draft = this.mlBuildDraftFromRow(row);
          ml.isNew = !row._published;
          this.mlFocusPublishErrors((res && res.errors) || [ml.error]);
          return;
        }
        ml.feedback = "已发布上线";
        ml.statusFilter = "all";
        await this.mlLoad(true);
      } catch (e) {
        ml.feedback = "发布失败";
      }
    };

    base.mlSetRowStatus = async function (row, st) {
      var ml = this.ml;
      try {
        var res = await apiPost("/api/local/events/status", { id: row.id, status: st });
        if (!res || !res.ok) { ml.feedback = (res && res.error) || "操作失败"; return; }
        ml.feedback = st === "unlisted" ? "已下架" : (st === "published" ? "已恢复上架" : "状态已更新");
        await this.mlLoad(true);
      } catch (e) {
        ml.feedback = "操作失败";
      }
    };

    base.mlOffShelfCurrent = async function () {
      var ml = this.ml;
      if (ml.isNew || !ml.draft.id) return;
      try {
        var res = await apiPost("/api/local/events/status", { id: ml.draft.id, status: "unlisted" });
        if (!res || !res.ok) { ml.error = (res && res.error) || "下架失败"; return; }
        ml.modalOpen = false;
        ml.feedback = "已下架";
        await this.mlLoad(true);
      } catch (e) {
        ml.error = "下架失败";
      }
    };

    base.mlAddAgenda = function () { this.ml.draft.docAgenda.push({ time: "", text: "", note: "", head: false }); };
    base.mlRemoveAgenda = function (i) { this.ml.draft.docAgenda.splice(i, 1); };
    base.mlMoveAgenda = function (i, dir) {
      var arr = this.ml.draft.docAgenda;
      var j = i + dir;
      if (j < 0 || j >= arr.length) return;
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    };
    base.mlGuestsText = function () { return (this.ml.draft.docGuests || []).join("\n"); };
    base.mlSetGuestsText = function (val) {
      this.ml.draft.docGuests = String(val || "").split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    };
    base.mlAddCompany = function () { this.ml.draft.attendeeCompanies.push({ name: "", logo: "" }); };
    base.mlRemoveCompany = function (i) { this.ml.draft.attendeeCompanies.splice(i, 1); };

    base.mlSpFiltered = function () {
      var q = (this.ml.spQuery || "").trim().toLowerCase();
      var list = this.ml.draft.summitDetail.speakers || [];
      if (!q) return list;
      return list.filter(function (s) {
        return [s.name, s.company, s.role, s.tag, s.topic].join(" ").toLowerCase().indexOf(q) !== -1;
      });
    };
    base.mlSpTotalPages = function () {
      return Math.max(1, Math.ceil(this.mlSpFiltered().length / (this.ml.spPageSize || 6)));
    };
    base.mlSpPaged = function () {
      var ml = this.ml;
      var pages = this.mlSpTotalPages();
      if (ml.spPage > pages) ml.spPage = pages;
      if (ml.spPage < 1) ml.spPage = 1;
      var start = (ml.spPage - 1) * ml.spPageSize;
      return this.mlSpFiltered().slice(start, start + ml.spPageSize);
    };
    base.mlSpPageNumbers = function () {
      var total = this.mlSpTotalPages();
      var cur = this.ml.spPage;
      var out = [];
      var from = Math.max(1, cur - 2);
      var to = Math.min(total, from + 4);
      from = Math.max(1, to - 4);
      for (var i = from; i <= to; i++) out.push(i);
      return out;
    };
    base.mlSpGoPage = function (n) {
      if (n < 1 || n > this.mlSpTotalPages()) return;
      this.ml.spPage = n;
    };

    base.mlAddSpeaker = function () {
      this.ml.spIndex = -1;
      this.ml.spDraft = blankSpeaker();
      this.ml.spError = "";
      this.ml.spModalOpen = true;
    };
    base.mlFindSpIndex = function (sp) {
      var arr = this.ml.draft.summitDetail.speakers;
      var idx = arr.indexOf(sp);
      if (idx >= 0) return idx;
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].name === sp.name && arr[i].photo === sp.photo && arr[i].role === sp.role) return i;
      }
      return -1;
    };
    base.mlEditSpeaker = function (sp) {
      this.ml.spIndex = this.mlFindSpIndex(sp);
      this.ml.spDraft = clone(sp);
      this.ml.spError = "";
      this.ml.spModalOpen = true;
    };
    base.mlDupSpeaker = function (sp) {
      var arr = this.ml.draft.summitDetail.speakers;
      var idx = this.mlFindSpIndex(sp);
      var copy = clone(sp);
      var pos = idx >= 0 ? idx + 1 : arr.length;
      arr.splice(pos, 0, copy);
      this.ml.spPage = Math.floor(pos / (this.ml.spPageSize || 6)) + 1;
    };
    base.mlMoveSpeaker = function (sp, dir) {
      var ml = this.ml;
      var arr = ml.draft.summitDetail.speakers;
      var idx = this.mlFindSpIndex(sp);
      var j = idx + dir;
      if (idx < 0 || j < 0 || j >= arr.length) return;
      var tmp = arr[idx]; arr[idx] = arr[j]; arr[j] = tmp;
      ml.spPage = Math.floor(j / (ml.spPageSize || 6)) + 1;
    };
    base.mlRemoveSpeaker = function (sp) {
      if (!confirm("删除嘉宾「" + (sp.name || "") + "」？")) return;
      var arr = this.ml.draft.summitDetail.speakers;
      var idx = this.mlFindSpIndex(sp);
      if (idx >= 0) arr.splice(idx, 1);
      var pages = this.mlSpTotalPages();
      if (this.ml.spPage > pages) this.ml.spPage = pages;
    };
    base.mlSaveSpeaker = function () {
      var ml = this.ml;
      var name = String(ml.spDraft.name || "").trim();
      var role = String(ml.spDraft.role || "").trim();
      if (!name) { ml.spError = "请填写嘉宾姓名"; return; }
      if (!role) { ml.spError = "请填写嘉宾职务"; return; }
      if (!String(ml.spDraft.photo || "").trim()) { ml.spError = "请上传嘉宾照片"; return; }
      var s = clone(ml.spDraft);
      s.name = name;
      s.role = role;
      s.alt = name;
      if (!s.tag) s.tag = s.company || "";
      s.questions = [s.question || "", s.session || ""];
      s.descriptions = [s.intro || "", s.topic || ""];
      var arr = ml.draft.summitDetail.speakers;
      if (ml.spIndex >= 0 && ml.spIndex < arr.length) arr.splice(ml.spIndex, 1, s);
      else {
        arr.push(s);
        ml.spPage = Math.ceil(arr.length / (ml.spPageSize || 6));
      }
      ml.spModalOpen = false;
      ml.spError = "";
    };
    base.mlResetSpeakerColors = function () {
      this.ml.spDraft.colorAccent = "#fcff34";
      this.ml.spDraft.colorTagBg = "#751c04";
      this.ml.spDraft.colorBioBg = "#050505";
    };

    base.mlAddStat = function () {
      var items = this.ml.draft.summitDetail.stats.items;
      if (items.length >= 12) return;
      items.push({ value: "50", suffix: "+", label: "" });
    };
    base.mlRemoveStat = function (i) {
      var items = this.ml.draft.summitDetail.stats.items;
      if (items.length <= 1) return;
      items.splice(i, 1);
    };
    base.mlMoveStat = function (i, dir) {
      var arr = this.ml.draft.summitDetail.stats.items;
      var j = i + dir;
      if (j < 0 || j >= arr.length) return;
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    };
    base.mlSplitStat = function (it) {
      var s = String(it.value == null ? "" : it.value).trim();
      var m = s.match(/^([0-9]+(?:\.[0-9]+)?)\s*(\D+)$/);
      if (m) {
        it.value = m[1];
        it.suffix = m[2].trim();
      }
    };
    base.mlStatDisplay = function (it) {
      return String(it && it.value != null ? it.value : "") + String((it && it.suffix) || "");
    };

    base.mlLoadDefaultLogos = async function () {
      if (this.ml.logoResults.length) return;
      try {
        var res = await fetch("/api/local/logos/local", { cache: "no-store" }).then(function (r) { return r.json(); });
        if (res && res.ok && Array.isArray(res.results)) {
          this.ml.logoResults = res.results.slice(0, 24);
        }
      } catch (e) { }
    };

    base.mlSearchLogos = async function (forceOnline) {
      var ml = this.ml;
      if (ml.logoSearching) return;
      ml.logoSearching = true;
      var q = ml.logoQuery || "";
      try {
        var localRes = await apiPost("/api/local/logos/search", { query: q, online: false });
        var localList = (localRes && localRes.results) || [];
        ml.logoResults = localList;
        if ((forceOnline || ml.logoOnline || (String(q).trim() && localList.length < 8))) {
          var netRes = await apiPost("/api/local/logos/search", { query: q, online: true });
          if (netRes && netRes.ok && Array.isArray(netRes.results)) ml.logoResults = netRes.results;
        }
      } catch (e) { }
      ml.logoSearching = false;
    };

    base.mlAddLogoToRow = function (lg, rowNum) {
      var logos = this.ml.draft.summitDetail.logos;
      var target = rowNum === 1 ? logos.row1 : logos.row2;
      target.push({ name: lg.name || lg.fullName || "", alt: lg.name || lg.fullName || "", src: lg.src || "" });
    };
    base.mlRemoveLogoFromRow = function (rowNum, i) {
      var logos = this.ml.draft.summitDetail.logos;
      (rowNum === 1 ? logos.row1 : logos.row2).splice(i, 1);
    };
    base.mlMoveLogo = function (rowNum, i, dir) {
      var logos = this.ml.draft.summitDetail.logos;
      var arr = rowNum === 1 ? logos.row1 : logos.row2;
      var j = i + dir;
      if (j < 0 || j >= arr.length) return;
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    };
    base.mlMoveLogoOtherRow = function (rowNum, i) {
      var logos = this.ml.draft.summitDetail.logos;
      var from = rowNum === 1 ? logos.row1 : logos.row2;
      var to = rowNum === 1 ? logos.row2 : logos.row1;
      var item = from.splice(i, 1)[0];
      if (item) to.push(item);
    };
    base.mlClearLogoRow = function (rowNum) {
      var logos = this.ml.draft.summitDetail.logos;
      if (rowNum === 1) logos.row1 = []; else logos.row2 = [];
    };

    base.mlLoadRevisions = async function () {
      var ml = this.ml;
      if (!ml.draft || !ml.draft.id || ml.isNew) { ml.revisions = []; return; }
      ml.revLoading = true;
      try {
        var res = await fetch("/api/local/events/revisions?id=" + encodeURIComponent(ml.draft.id) + "&t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); });
        ml.revisions = (res && Array.isArray(res.revisions)) ? res.revisions : [];
      } catch (e) { ml.revisions = []; }
      ml.revLoading = false;
    };

    base.mlRollback = async function (rev) {
      var ml = this.ml;
      if (!confirm("确认回退到 " + (rev.createdAt || rev.revisionId) + " 的版本？")) return;
      ml.saving = true;
      try {
        var res = await apiPost("/api/local/events/rollback", { id: ml.draft.id, revisionId: rev.revisionId });
        if (!res || !res.ok) { ml.error = (res && res.error) || "回退失败"; return; }
        ml.draft = this.mlStripInternal(res.event);
        ml.isNew = false;
        ml.feedback = "已回退并发布上线";
        await this.mlLoad(true);
        await this.mlLoadRevisions();
      } catch (e) {
        ml.error = "回退失败";
      } finally {
        ml.saving = false;
      }
    };

    base.mlEnsureRenderAssets = async function () {
      if (!window.__dsgRawFinTpl) {
        var html = await fetch("activity.html?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.text(); });
        var m = html.match(/<script[^>]*id="finTpl"[^>]*>([\s\S]*?)<\/script>/);
        if (!m) throw new Error("模板读取失败");
        window.__dsgRawFinTpl = m[1];
      }
      if (!window.DSGSummitRender) {
        await new Promise(function (resolve, reject) {
          var sc = document.createElement("script");
          sc.src = "assets/summit-detail-render.js";
          sc.onload = resolve;
          sc.onerror = reject;
          document.head.appendChild(sc);
        });
      }
    };

    base.mlOpenPreview = async function (row) {
      var ml = this.ml;
      ml.previewOpen = true;
      ml.previewLoading = true;
      ml.previewHtml = "";
      try {
        await this.mlEnsureRenderAssets();
        var sd = row ? this.mlPrepareRowPayload(row).summitDetail : this.mlPrepareDraft().summitDetail;
        ml.previewHtml = window.DSGSummitRender.buildSrcdoc(window.__dsgRawFinTpl, sd, { guardLinks: true, neutralizeLocalHero: true });
      } catch (e) {
        ml.previewHtml = "";
      } finally {
        ml.previewLoading = false;
      }
    };

    base.mlClosePreview = function () {
      this.ml.previewOpen = false;
      this.ml.previewHtml = "";
    };

    base.mlPreviewGo = function (target) {
      var frame = document.getElementById("mlPreviewFrame");
      if (!frame || !frame.contentDocument) return;
      var doc = frame.contentDocument;
      if (target === "hero") { frame.contentWindow.scrollTo({ top: 0, behavior: "smooth" }); return; }
      var sel = target === "speakers" ? "#speakerZone" : (target === "stats" ? ".dsg-stats-block" : ".dsg-worlds-biggest");
      var el = doc.querySelector(sel);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    base.mlTriggerUpload = function (target) {
      this.ml.uploadTarget = target;
      var input = document.getElementById("mlFileInput");
      if (input) {
        input.accept = target === "heroVideo" ? "video/mp4,video/webm,video/*" : "image/*";
        input.click();
      }
    };

    base.mlOnFileChange = async function (evt) {
      var ml = this.ml;
      var file = evt.target && evt.target.files && evt.target.files[0];
      if (!file) return;
      var target = ml.uploadTarget;
      ml.uploading = true;
      ml.error = "";
      try {
        var dataUrl = await new Promise(function (resolve, reject) {
          var fr = new FileReader();
          fr.onload = function () { resolve(fr.result); };
          fr.onerror = reject;
          fr.readAsDataURL(file);
        });
        var kind = target === "heroVideo" ? "video" : ((target === "logo" || target.indexOf("companyLogo:") === 0) ? "logo" : "image");
        var body = { filename: file.name, data: dataUrl, kind: kind };
        if (kind === "logo" && target === "logo") {
          body.fullName = ml.logoFullName || "";
          body.shortName = ml.logoShortName || ml.logoFullName || "";
        }
        var res = await apiPost("/api/local/upload", body);
        if (!res || !res.ok) { ml.error = (res && res.error) || "上传失败"; return; }
        var path = res.path;
        if (target === "cover") {
          ml.draft.heroImage = path;
          ml.draft.image = path;
          ml.draft.cardImage = path;
          ml.draft.kvImage = path;
        } else if (target === "spPhoto") {
          ml.spDraft.photo = path;
        } else if (target === "banner") {
          ml.draft.summitDetail.section.banner = path;
        } else if (target === "poster") {
          ml.draft.summitDetail.hero.poster = path;
        } else if (target === "heroVideo") {
          ml.draft.summitDetail.hero.videoSrc = path;
        } else if (target === "logo") {
          var lg = res.logo || { name: ml.logoShortName || ml.logoFullName || file.name.replace(/\.[^.]+$/, ""), src: path };
          ml.logoResults.unshift(lg);
          ml.logoFullName = "";
          ml.logoShortName = "";
        } else if (target.indexOf("companyLogo:") === 0) {
          var idx = parseInt(target.split(":")[1], 10);
          if (ml.draft.attendeeCompanies[idx]) ml.draft.attendeeCompanies[idx].logo = path;
        }
      } catch (e) {
        ml.error = "上传失败";
      } finally {
        ml.uploading = false;
        if (evt.target) evt.target.value = "";
      }
    };

    // ---------- AI 案例与行业洞察：草稿与发布上线分离 ----------
    function cleanForCompare(list, keys) {
      return JSON.stringify((list || []).map(function (it) {
        var o = {};
        keys.forEach(function (k) { if (it && it[k] !== undefined) o[k] = it[k]; });
        return o;
      }));
    }
    var AI_CMP_KEYS = ["id", "title", "industry", "pain", "product", "value", "video", "image"];
    var INS_CMP_KEYS = ["id", "title", "type", "date", "summary"];

    base.pubLoadModules = async function () {
      try {
        var res = await fetch("/api/local/modules/status?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); });
        if (!res || !res.ok) return;
        var protoAi = clone(this.source.aiCases || []);
        var origDraftAi = clone(this.draft.aiCases || []);
        var protoIns = clone(this.source.insights || []);
        var origDraftIns = clone(this.draft.insights || []);

        var aiPub = Array.isArray(res.ai && res.ai.published) ? res.ai.published : [];
        var insPub = Array.isArray(res.insights && res.insights.published) ? res.insights.published : [];
        this.source.aiCases = clone(aiPub);
        this.source.insights = clone(insPub);

        var aiDraft = res.ai && Array.isArray(res.ai.draft) ? res.ai.draft : null;
        if (aiDraft) {
          this.draft.aiCases = clone(aiDraft);
          this.pub.aiHasDraft = true;
        } else if (cleanForCompare(origDraftAi, AI_CMP_KEYS) !== cleanForCompare(protoAi, AI_CMP_KEYS)) {
          this.draft.aiCases = clone(origDraftAi);
          this.pub.aiHasDraft = true;
          await apiPost("/api/local/modules/draft", { module: "ai", items: this.draft.aiCases });
        } else {
          this.draft.aiCases = clone(aiPub);
          this.pub.aiHasDraft = false;
        }

        var insDraft = res.insights && Array.isArray(res.insights.draft) ? res.insights.draft : null;
        if (insDraft) {
          this.draft.insights = clone(insDraft);
          this.pub.insHasDraft = true;
        } else if (cleanForCompare(origDraftIns, INS_CMP_KEYS) !== cleanForCompare(protoIns, INS_CMP_KEYS)) {
          this.draft.insights = clone(origDraftIns);
          this.pub.insHasDraft = true;
          await apiPost("/api/local/modules/draft", { module: "insights", items: this.draft.insights });
        } else {
          this.draft.insights = clone(insPub);
          this.pub.insHasDraft = false;
        }

        this.selected.ai = null;
        this.selected.insights = null;
        this.persist();
        this.saveState = "";
      } catch (e) { }
    };

    base.pubSaveDraft = async function (mod) {
      var items = mod === "ai" ? this.draft.aiCases : this.draft.insights;
      var res = await apiPost("/api/local/modules/draft", { module: mod, items: items || [] });
      return !!(res && res.ok);
    };

    base.pubPublishModule = async function (mod) {
      var pub = this.pub;
      var isAi = mod === "ai";
      var busyKey = isAi ? "aiBusy" : "insBusy";
      var msgKey = isAi ? "aiMsg" : "insMsg";
      var errKey = isAi ? "aiError" : "insError";
      var hasDraftKey = isAi ? "aiHasDraft" : "insHasDraft";
      pub[busyKey] = true;
      pub[msgKey] = "";
      pub[errKey] = "";
      var items = isAi ? this.draft.aiCases : this.draft.insights;
      try {
        var res = await apiPost("/api/local/modules/publish", { module: mod, items: items || [] });
        if (!res || !res.ok) {
          pub[errKey] = (res && res.errors && res.errors.length) ? res.errors.join("；") : ((res && res.error) || "发布失败");
          return;
        }
        var norm = res.items || items || [];
        if (isAi) {
          this.draft.aiCases = clone(norm);
          this.source.aiCases = clone(norm);
          this.selected.ai = null;
        } else {
          this.draft.insights = clone(norm);
          this.source.insights = clone(norm);
          this.selected.insights = null;
        }
        pub[hasDraftKey] = false;
        pub[msgKey] = "已发布上线";
        this.persist();
        this.saveState = "";
      } catch (e) {
        pub[errKey] = "发布失败，请检查网络或服务状态";
      } finally {
        pub[busyKey] = false;
      }
    };
    base.pubPublishAi = function () { return this.pubPublishModule("ai"); };
    base.pubPublishInsights = function () { return this.pubPublishModule("insights"); };

    var origInit = base.init.bind(base);
    base.init = async function () {
      this.saveState = "";
      await origInit();
      this.saveState = "";
      await this.mlLoad(true);
      await this.pubLoadModules();
    };

    var origSaveAiCase = base.saveAiCase;
    base.saveAiCase = function () {
      var r = origSaveAiCase.apply(this, arguments);
      this.pub.aiHasDraft = true;
      this.pub.aiMsg = "草稿已保存";
      this.pub.aiError = "";
      this.saveState = "";
      this.pubSaveDraft("ai");
      return r;
    };
    var origSaveInsight = base.saveInsight;
    base.saveInsight = function () {
      var r = origSaveInsight.apply(this, arguments);
      this.pub.insHasDraft = true;
      this.pub.insMsg = "草稿已保存";
      this.pub.insError = "";
      this.saveState = "";
      this.pubSaveDraft("insights");
      return r;
    };
    ["newAiCase", "deleteAiCase", "newInsight", "deleteInsight"].forEach(function (fnName) {
      var orig = base[fnName];
      if (typeof orig !== "function") return;
      base[fnName] = function () {
        var r = orig.apply(this, arguments);
        this.persist();
        this.saveState = "";
        if (fnName.indexOf("AiCase") >= 0) {
          this.pub.aiHasDraft = true;
          this.pub.aiMsg = "";
          this.pub.aiError = "";
          this.pubSaveDraft("ai");
        } else {
          this.pub.insHasDraft = true;
          this.pub.insMsg = "";
          this.pub.insError = "";
          this.pubSaveDraft("insights");
        }
        return r;
      };
    });

    return base;
  };
})();
