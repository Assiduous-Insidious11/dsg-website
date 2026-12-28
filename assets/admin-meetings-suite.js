/* 共享「会议活动」模块：8890 排版骨架 + 8899 全量原生会议/峰会功能
 * 8899 与 8890 同时加载本文件。原生峰会逻辑全部来自 window.dsgSummitAdminMixin（admin-summit.js 原文件未改），
 * 普通会议字段处理方法逐字取自 8899 原版 assets/admin.js（未改 8899 的 admin.js 文件）。
 */
(function () {
  "use strict";
  function deepClone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

  function eventMethodsFactory() {
    return {
  newEvent() {
        const today = new Date();
        const iso = today.toISOString().slice(0, 10);
        const year = iso.slice(0, 4);
        const event = {
          id: `EVT-${year}-${String(Date.now()).slice(-4)}`,
          urlName: `evt-${year}-${String(Date.now()).slice(-4)}`,
          type: "city",
          typeLabel: "城市沙龙",
          category: "city",
          categoryLabel: "城市沙龙",
          eyebrow: "城市沙龙",
          title: "新会议活动",
          date: iso,
          dateText: "",
          time: "14:00-17:00",
          city: "上海",
          venue: "活动场地待确认",
          status: "报名中",
          organizerRole: "主办",
          scale: {
            expected: this.emptyMetric(100),
            registered: this.emptyMetric(null),
            checkedIn: this.emptyMetric(null),
            onlineViews: this.emptyMetric(null),
            reach: this.emptyMetric(null)
          },
          heroImage: "assets/module-city-v2.png",
          image: "assets/module-city-v2.png",
          cardImage: "",   // 活动条目左侧主KV，留空则城市沙龙回落到主图
          titleLines: [],  // 标题分行，一行一句
          ctaLabel: "",    // 报名按钮文字，留空=立即报名
          // 转发到微信：只认公众号已发布的推文。wechatUrl 为空时前台不出现分享按钮
          wechatUrl: "",
          wechatTitle: "",
          wechatCover: "",
          summary: "请填写活动摘要。",
          tags: ["城市沙龙"],
          agenda: ["主题分享", "案例拆解", "圆桌交流"],
          language: "zh-CN",
          translationStatus: "missing",
          registrationOpen: true,
          gallery: [],
          // 新建即发布：会议团队"填完就在日历上看到"，不用再找发布状态那一栏
          publishStatus: "published",
          contentQuality: "edited",
          approvedBy: null,
          seo: { title: "新会议活动 | DSG 数创时代", description: "", keywords: [] }
        };
        this.draft.events.unshift(event);
        this.selected.events = event;
        this.persist();
      },
  editEvent(event) {
        this.selected.events = event;
      },
  saveEvent() {
        this.quickLog("保存会议", this.selected.events ? this.selected.events.title : "", "在会议管理里修改了活动字段");
        this.persist();
      },
  deleteEvent() {
        if (!this.selected.events || !confirm("确认删除该会议草稿？")) return;
        const title = this.selected.events.title;
        this.draft.events = this.draft.events.filter((event) => event !== this.selected.events);
        this.selected.events = null;
        this.logOp("删除会议", title, "从活动列表移除（可用撤销找回）");
        this.persist();
      },
  syncEventType(event) {
        if (!event) return;
        const meta = this.EVENT_TYPE_META[event.type] || this.EVENT_TYPE_META.city;
        // type 与前台归栏（category）在数据层永远保持一致，避免"类型写城市沙龙、归栏却写精英六人谈"这类打架
        event.category = event.type;
        event.typeLabel = meta.typeLabel;
        event.categoryLabel = event.categoryLabel || meta.categoryLabel;
        if (!event.eyebrow) event.eyebrow = meta.eyebrow;
        this.persist();
      },
  syncCategoryLabel(event) {
        if (!event) return;
        const meta = this.EVENT_TYPE_META[event.category] || this.EVENT_TYPE_META.city;
        event.categoryLabel = meta.categoryLabel;
        if (!event.typeLabel) event.typeLabel = meta.typeLabel;
        this.persist();
      },
  emptyMetric(value) {
        return {
          value,
          status: value == null ? "pending" : "estimated",
          note: "",
          provenance: { sourceFile: null, verifiedBy: null, verifiedOn: null }
        };
      },
  pickImage(kind) {
        const event = this.selected.events;
        if (!event) return;
        if (this.publish.mode === "readonly" || this.publish.mode === "unknown") {
          this.loginOpen = true;
          this.saveState = "请先登录发布账号，再上传图片";
          return;
        }
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.onchange = async () => {
          const file = input.files && input.files[0];
          if (!file) return;
          this.saveState = "正在上传图片…";
          try {
            const path = await this.uploadImage(file, event.id || "misc");
            if (kind === "gallery") {
              event.gallery = (event.gallery || []).concat([path]);
            } else if (kind === "poster") {
              event.poster = path;
            } else if (kind === "card") {
              // 只换卡片左图，不动详情页主图
              event.cardImage = path;
            } else if (kind === "wechat") {
              // 推文封面只给转发面板用，不影响卡片和详情页
              event.wechatCover = path;
            } else {
              event.image = path;
              event.heroImage = path;
            }
            this.persist();
            this.saveState = "图片已上传：" + path;
          } catch (err) {
            this.saveState = "上传失败：" + (err && err.message ? err.message : "未知错误");
          }
        };
        input.click();
      },
  async uploadImage(file, bucket) {
        const folder = String(bucket || "misc").replace(/[^A-Za-z0-9_\-\u4e00-\u9fa5]+/g, "-");
        const dataUrl = await this.readAsDataUrl(file);
        if (this.publish.mode === "local") {
          const res = await fetch("/api/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: file.name, dataUrl: dataUrl, bucket: folder })
          });
          const d = await res.json();
          if (!d.ok) throw new Error(d.error || "本机上传失败");
          return d.path;
        }
        if (this.publish.mode !== "github") {
          this.loginOpen = true;
          throw new Error("还没登录发布账号");
        }
        const base64 = String(dataUrl).split(",")[1] || "";
        if (!base64) throw new Error("图片读取失败");
        const path = "assets/photos/" + folder + "/" + this.safeFileName(file.name);
        await this.ghJson("PUT", "/contents/" + path, {
          message: "上传图片 " + path + (this.ghLogin ? " · " + this.ghLogin : ""),
          content: base64,
          branch: this.publish.branch
        }, "上传图片");
        return path;
      },
  readAsDataUrl(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error("读取本地文件失败"));
          reader.readAsDataURL(file);
        });
      },
  safeFileName(name) {
        const base = String(name || "image.png").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-");
        const m = base.match(/\.([A-Za-z0-9]{2,5})$/);
        const ext = m ? "." + m[1].toLowerCase() : ".png";
        const stem = base.replace(/\.[A-Za-z0-9]{2,5}$/, "").slice(0, 40) || "image";
        const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" +
          Date.now().toString(36);
        return stamp + "-" + stem + ext;
      },
  addChapter() {
        const ev = this.selected.events;
        if (!ev) return;
        if (!ev.recap) ev.recap = this.emptyRecap();
        ev.recap.chapters.push({ title: "", lead: [], items: [this.emptyRecapItem()], note: "" });
      },
  removeChapter(i) {
        const ev = this.selected.events;
        if (!ev || !ev.recap) return;
        if (!confirm("删除这一章及其下所有条目？")) return;
        ev.recap.chapters.splice(i, 1);
      },
  addRecapItem(ch) {
        if (!ch) return;
        if (!Array.isArray(ch.items)) ch.items = [];
        ch.items.push(this.emptyRecapItem());
      },
  removeRecapItem(ch, i) {
        if (!ch || !Array.isArray(ch.items)) return;
        ch.items.splice(i, 1);
      },
  moveInList(list, i, dir) {
        if (!Array.isArray(list)) return;
        const j = i + dir;
        if (j < 0 || j >= list.length) return;
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      },
  useGalleryPhotos(it) {
        const ev = this.selected.events;
        if (!ev || !it) return;
        const pool = (ev.gallery || []).filter(Boolean);
        if (!pool.length) { alert("这场还没有上传现场照片，先在下面「现场照片」里上传。"); return; }
        const cur = Array.isArray(it.photos) ? it.photos.slice() : [];
        pool.forEach((p) => { if (cur.indexOf(p) === -1) cur.push(p); });
        it.photos = cur;
      },
  emptyRecap() {
        return {
          enabled: true,
          lead: [],
          note: "",
          chapters: [{ title: "", lead: [], items: [this.emptyRecapItem()], note: "" }],
          summary: { title: "大会总结", paras: [], points: [], photos: [] }
        };
      },
  emptyRecapItem() {
        return { no: "", name: "", org: "", role: "", talk: "", paras: [], photos: [] };
      },
  toggleRecap(ev) {
        if (!ev) return;
        if (!ev.recap) ev.recap = this.emptyRecap();
        ev.recap.enabled = !(ev.recap.enabled !== false);
      },
  setLines(obj, key, text) {
        if (!obj) return;
        var lines = String(text || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        var old = Array.isArray(obj[key]) ? obj[key] : [];
        var asObj = old.some(function (x) { return x && typeof x === "object"; });
        if (!asObj) { obj[key] = lines; return; }
        var logoOf = {};
        old.forEach(function (x) { if (x && typeof x === "object" && x.name) logoOf[x.name] = x.logo || ""; });
        /* 行内可以写「公司名|logo 路径」，路径优先，没写就沿用同名旧记录，避免改字把图弄丢 */
        obj[key] = lines.map(function (n) {
          var parts = String(n).split("|");
          var name = (parts[0] || "").trim();
          var logo = (parts[1] || "").trim() || logoOf[name] || "";
          return { name: name, logo: logo };
        }).filter(function (x) { return x.name; });
      },
  setAttendees(event, text) {
        if (!event) return;
        event.attendees = String(text || "").split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
          const parts = line.split("|").map((s) => s.trim());
          return { name: "", org: parts[0] || "", role: parts[1] || "" };
        });
        this.persist();
      },
  setFlow(ev, text) {
        ev.docAgenda = String(text || "").split("\n").map((line) => {
          const p = line.split("|").map((x) => x.trim());
          return { time: p[0] || "", text: p[1] || p[0] || "", note: p[2] || "", head: false };
        }).filter((a) => a.text);
      },
  setGuests(ev, text) {
        ev.docGuests = String(text || "").split("\n").map((x) => x.trim()).filter(Boolean);
      },
  splitList(value) {
        return value.split(/[，,]/).map((item) => item.trim()).filter(Boolean);
      },
linesOf(list) {
      return (Array.isArray(list) ? list : []).map(function (x) {
        return typeof x === "string" ? x : (x && x.name) || "";
      }).filter(Boolean).join("\n");
    },

guestText(ev) {
      return Array.isArray(ev.docGuests) ? ev.docGuests.join("\n") : "";
    },

flowText(ev) {
      return (ev.docAgenda || []).map((a) => [a.time || "", a.text || "", a.note || ""].join(" | ")).join("\n");
    },

attendeeText(event) {
      if (!event) return "";
      return (event.attendees || []).map((a) => [a.org || "", a.role || ""].join(" | ")).join("\n");
    }

    };
  }

  function makeMsState() {
    return {
      inited: false,
      loading: false,
      cat: "all",
      statusFilter: "all",
      keyword: "",
      statusDrop: "all",
      page: 1,
      pageSize: 12,
      isLocalPort: location.port === "8890",
      metaById: {},
      globalMsg: "",
      summitModalOpen: false,
      summitTab: "base",
      editModalOpen: false,
      editTab: "base",
      nonSummitMsg: "",
      nonSummitErr: "",
      previewOpen: false,
      previewUrl: "",
      previewTitle: ""
    };
  }

  function makeMsMethods() {
    return {
      msInit: async function () {
        if (this.ms.inited) return;
        this.ms.inited = true;
        try { if (this._msBaseReady) await this._msBaseReady; } catch (e) {}
        await this.msLoad(false);
        this.$watch("activeModule", (val) => {
          if (val === "events") this.msLoad(false);
        });
      },

      msCatOf: function (ev) {
        if (!ev) return "city";
        if (ev.type === "summit" || ev.category === "summit") return "summit";
        if (ev.type === "elite" || ev.category === "elite") return "elite";
        return "city";
      },

      msTypeLabel: function (ev) {
        return { summit: "年度峰会", city: "城市会议", elite: "精英六人谈" }[this.msCatOf(ev)];
      },

      msCoverSrc: function (ev) {
        return (ev && (ev.cardImage || ev.image || ev.heroImage)) || "assets/module-city-v2.png";
      },

      msStatusKey: function (ev) {
        if (!ev || !ev.id) return "draft";
        const m = this.ms.metaById[ev.id];
        return (m && m.statusKey) || "draft";
      },

      msStatusLabel: function (ev) {
        return { published: "已发布", draft: "草稿", review: "待审核", unlisted: "已下架" }[this.msStatusKey(ev)] || "草稿";
      },

      msIsInLedger: function (ev) {
        if (!ev || !ev.id) return false;
        if (this._msFormalMap && Object.prototype.hasOwnProperty.call(this._msFormalMap, ev.id)) return true;
        const m = this.ms.metaById[ev.id];
        return !!(m && m.inLedger);
      },

      msHasDraft: function (ev) {
        if (!ev || !ev.id) return false;
        const m = this.ms.metaById[ev.id];
        return !!(m && m.inLedger && m.hasDraft);
      },

      _msNormCompare: function (ev, refFormal) {
        const c = deepClone(ev) || {};
        c.image = c.image || c.heroImage || "";
        delete c.publishStatus;
        if (refFormal && (refFormal.summitDetail === null || refFormal.summitDetail === undefined)) {
          delete c.summitDetail;
        }
        const canon = function (v) {
          if (Array.isArray(v)) return v.map(canon);
          if (v && typeof v === "object") {
            const o = {};
            Object.keys(v).sort().forEach((k) => { o[k] = canon(v[k]); });
            return o;
          }
          return v === undefined ? null : v;
        };
        return JSON.stringify(canon(c));
      },

      msRecomputeMeta: function (formalList, draftOverride) {
        const formalMap = {};
        (formalList || this._msFormalArr || []).forEach((f) => { if (f && f.id) formalMap[f.id] = f; });
        this._msFormalArr = Object.keys(formalMap).length ? Object.values(formalMap) : (this._msFormalArr || []);
        this._msFormalMap = formalMap;
        const meta = {};
        (this.draft.events || []).forEach((it) => {
          if (!it || !it.id) return;
          const f = formalMap[it.id];
          if (!f) {
            meta[it.id] = { inLedger: false, statusKey: "draft", hasDraft: true };
          } else {
            const st = String(f.publishStatus || "published");
            const stKey = st === "unlisted" ? "unlisted" : (st === "review" ? "review" : (st === "draft" ? "draft" : "published"));
            meta[it.id] = { inLedger: true, statusKey: stKey, hasDraft: this._msNormCompare(it, f) !== this._msNormCompare(f, f) };
          }
        });
        this.ms.metaById = meta;
      },

      msLoad: async function (force) {
        if (this._msLoadInflight) return this._msLoadInflight;
        const self = this;
        this.ms.loading = true;
        this._msLoadInflight = (async function () {
          try {
            const fRes = await fetch("content/events.json?t=" + Date.now(), { cache: "no-store" });
            const formal = fRes.ok ? await fRes.json() : [];
            const formalArr = Array.isArray(formal) ? formal : [];
            formalArr.forEach((e) => { if (e && !e.image) e.image = e.heroImage || ""; });

            let draftEvents = [];
            try {
              const dRes = await fetch("/api/drafts", { cache: "no-store" });
              const dj = await dRes.json();
              if (dj && dj.data && Array.isArray(dj.data.events)) draftEvents = dj.data.events;
            } catch (e) {}
            if (!draftEvents.length && Array.isArray(self.draft.events)) draftEvents = self.draft.events;

            const draftMap = {};
            draftEvents.forEach((d) => { if (d && d.id) draftMap[d.id] = d; });
            const formalIds = {};
            const formalMerged = formalArr.map((f) => {
              formalIds[f.id] = true;
              const use = draftMap[f.id] ? deepClone(draftMap[f.id]) : deepClone(f);
              if (!use.image) use.image = use.heroImage || "";
              return use;
            });
            const seenDraftOnly = {};
            const draftOnly = draftEvents
              .filter((d) => {
                if (!d || !d.id || formalIds[d.id] || seenDraftOnly[d.id]) return false;
                seenDraftOnly[d.id] = true;
                return true;
              })
              .map((d) => deepClone(d))
              .reverse();

            const merged = draftOnly.concat(formalMerged);
            self.draft.events = merged;
            self.source.events = formalArr.map((x) => deepClone(x));
            self.msRecomputeMeta(formalArr);

            // 调用 8899 原生峰会加载（填充 master / publishedMap / videos / 历史版本列表等）
            if (self.loadSummitAdmin) {
              try { await self.loadSummitAdmin(); } catch (e) {}
            }
            self.msRecomputeMeta(formalArr);
            self.ms.page = 1;
            self.ms.globalMsg = force ? "列表已刷新" : "";
            if (force) {
              setTimeout(() => { self.ms.globalMsg = ""; }, 1800);
            }
          } catch (err) {
            self.ms.globalMsg = "读取会议数据失败：" + (err && err.message ? err.message : String(err));
          } finally {
            self.ms.loading = false;
            self._msLoadInflight = null;
          }
        })();
        return this._msLoadInflight;
      },

      msCountCat: function (c) {
        return (this.draft.events || []).filter((e) => c === "all" || this.msCatOf(e) === c).length;
      },

      msCatItems: function () {
        return (this.draft.events || []).filter((e) => this.ms.cat === "all" || this.msCatOf(e) === this.ms.cat);
      },

      msCountStatus: function (s) {
        const list = this.msCatItems();
        if (s === "all") return list.length;
        const self = this;
        return list.filter((e) => self.msStatusKey(e) === s).length;
      },

      get msFilteredItems() {
        const kw = String(this.ms.keyword || "").trim().toLowerCase();
        const stDrop = this.ms.statusDrop;
        const stPill = this.ms.statusFilter;
        const self = this;
        return this.msCatItems().filter((e) => {
          const sk = self.msStatusKey(e);
          if (stPill !== "all" && sk !== stPill) return false;
          if (stDrop !== "all" && sk !== stDrop) return false;
          if (kw) {
            const hay = [e.title, e.id, e.city, e.venue, e.eyebrow, e.summary, e.categoryLabel].map((x) => String(x || "").toLowerCase()).join(" ");
            if (hay.indexOf(kw) === -1) return false;
          }
          return true;
        });
      },

      get msPagedItems() {
        const total = this.msTotalPages();
        const p = Math.min(Math.max(1, this.ms.page || 1), total);
        const size = this.ms.pageSize || 12;
        return this.msFilteredItems.slice((p - 1) * size, p * size);
      },

      msTotalPages: function () {
        return Math.max(1, Math.ceil(this.msFilteredItems.length / (this.ms.pageSize || 12)));
      },

      msGoPage: function (n) {
        this.ms.page = Math.min(Math.max(1, n), this.msTotalPages());
      },

      msSetCat: function (c) {
        this.ms.cat = c;
        this.ms.page = 1;
        this.ms.statusFilter = "all";
        this.ms.statusDrop = "all";
      },

      msSetStatus: function (s) {
        this.ms.statusFilter = s;
        this.ms.page = 1;
      },

      msPathGet: function (obj, path) {
        if (!obj) return "";
        const parts = String(path || "").split(".");
        let cur = obj;
        for (let i = 0; i < parts.length; i++) {
          if (cur === null || cur === undefined) return "";
          cur = cur[parts[i]];
        }
        return cur === null || cur === undefined ? "" : cur;
      },

      msPathSet: function (obj, path, val) {
        if (!obj) return;
        const parts = String(path || "").split(".");
        let cur = obj;
        for (let i = 0; i < parts.length - 1; i++) {
          const k = parts[i];
          if (cur[k] === null || typeof cur[k] !== "object") cur[k] = {};
          cur = cur[k];
        }
        cur[parts[parts.length - 1]] = val;
      },

      msEnsureScaleStub: function (ev) {
        if (!ev || typeof ev !== "object" || ev.scale) return ev;
        const mkMetric = function () {
          return { value: null, status: "pending", note: "", provenance: { sourceFile: null, verifiedBy: null, verifiedOn: null } };
        };
        const sc = { expected: mkMetric(), registered: mkMetric(), checkedIn: mkMetric(), onlineViews: mkMetric(), reach: mkMetric() };
        try {
          // 非枚举属性：仅供弹窗关闭瞬间 Alpine 排队的 getter 安全取值，绝不写入 JSON / 草稿 / 发布数据
          Object.defineProperty(ev, "scale", { value: sc, writable: true, configurable: true, enumerable: false });
        } catch (e) {
          ev.scale = sc;
        }
        return ev;
      },

      msEnsureNonSummit: function (ev) {
        if (!ev) return ev;
        if (!ev.scale || typeof ev.scale !== "object") ev.scale = {};
        const self = this;
        ["expected", "registered", "checkedIn", "onlineViews", "reach"].forEach((k) => {
          if (!ev.scale[k]) ev.scale[k] = self.emptyMetric(null);
          if (!ev.scale[k].provenance) ev.scale[k].provenance = { sourceFile: null, verifiedBy: null, verifiedOn: null };
        });
        if (!Array.isArray(ev.titleLines)) ev.titleLines = [];
        if (!Array.isArray(ev.gallery)) ev.gallery = [];
        if (!Array.isArray(ev.tags)) ev.tags = [];
        if (!Array.isArray(ev.agenda)) ev.agenda = [];
        if (ev.scale.expected && typeof ev.scale.expected.note !== "string") ev.scale.expected.note = "";
        return ev;
      },

      msSyncDraftArray: function () {
        if (!Array.isArray(this.draft.events)) this.draft.events = [];
      },

      msFlushMeetingDraft: async function () {
        if (this._flushSummitDraftToServer) {
          await this._flushSummitDraftToServer();
        } else {
          const res = await fetch("/api/drafts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data: this.draft })
          });
          const d = await res.json();
          if (!d || !d.ok) throw new Error((d && d.error) || "草稿保存失败");
        }
      },

      msEditRow: async function (ev) {
        if (!ev) return;
        this.ms.globalMsg = "";
        if (this.msCatOf(ev) === "summit") {
          this.selectSummit(ev.id);
          this.ms.summitTab = "base";
          this.ms.summitModalOpen = true;
          try { this.searchLogoLibrary(false); } catch (e) {}
        } else {
          this.msEnsureNonSummit(ev);
          this.editEvent(ev);
          this.ms.editTab = "base";
          this.ms.nonSummitMsg = "";
          this.ms.nonSummitErr = "";
          this.ms.editModalOpen = true;
        }
      },

      msCloseSummitModal: function () {
        this.ms.summitModalOpen = false;
      },

      msCloseEditModal: function () {
        this.ms.editModalOpen = false;
      },

      msNewItem: async function () {
        this.ms.globalMsg = "";
        if (this.ms.cat === "summit") {
          await this.createSummit();
          this.activeModule = "events";
          this.ms.cat = "summit";
          this.ms.statusFilter = "all";
          this.ms.keyword = "";
          this.ms.page = 1;
          this.msRecomputeMeta();
          this.ms.summitTab = "base";
          this.ms.summitModalOpen = true;
          try { this.searchLogoLibrary(false); } catch (e) {}
          return;
        }
        this.newEvent();
        const ev = this.selected.events;
        if (this.ms.cat === "elite" && ev) {
          ev.type = "elite";
          ev.typeLabel = "精英六人谈";
          ev.categoryLabel = "精英六人谈";
          ev.eyebrow = "精英六人谈";
          ev.category = "elite";
          ev.tags = ["精英六人谈"];
        } else if (this.ms.cat === "city" && ev) {
          ev.type = "city";
          ev.typeLabel = "城市会议";
          ev.categoryLabel = "城市会议";
          ev.eyebrow = "城市会议";
          ev.category = "city";
        }
        this.msEnsureNonSummit(ev);
        this.msRecomputeMeta();
        try { await this.msFlushMeetingDraft(); } catch (e) {}
        this.ms.editTab = "base";
        this.ms.nonSummitMsg = "";
        this.ms.nonSummitErr = "";
        this.ms.editModalOpen = true;
      },

      msCopyRow: async function (ev) {
        if (!ev) return;
        this.ms.globalMsg = "";
        if (this.msCatOf(ev) === "summit") {
          await this.createSummit(ev);
          this.activeModule = "events";
          this.ms.statusFilter = "all";
          this.ms.statusDrop = "all";
          this.ms.keyword = "";
          this.ms.page = 1;
          this.msRecomputeMeta();
          this.ms.summitTab = "base";
          this.ms.summitModalOpen = true;
          return;
        }
        const copy = deepClone(ev);
        const year = String(copy.date || new Date().toISOString().slice(0, 10)).slice(0, 4);
        const ids = {};
        (this.draft.events || []).forEach((x) => { ids[x.id] = true; });
        (this._msFormalArr || []).forEach((x) => { ids[x.id] = true; });
        let seq = Date.now() % 9000 + 1000;
        let nid = "EVT-" + year + "-" + seq;
        while (ids[nid]) { seq = (seq % 8999) + 1000; nid = "EVT-" + year + "-" + seq; }
        copy.id = nid;
        copy.urlName = "evt-" + year + "-" + String(seq);
        copy.title = (ev.title || "活动") + "（副本）";
        copy.publishStatus = "draft";
        this.draft.events.unshift(copy);
        this.msEnsureNonSummit(copy);
        this.msRecomputeMeta();
        try { await this.msFlushMeetingDraft(); } catch (e) {}
        this.ms.statusFilter = "all";
        this.ms.cat = "all";
        this.ms.page = 1;
        this.ms.globalMsg = "已复制为草稿（未发布）：" + copy.title;
        this.msEditRow(copy);
      },

      msSaveNonSummitDraft: async function () {
        const ev = this.selected.events;
        if (!ev) return;
        this.msEnsureNonSummit(ev);
        this.ms.nonSummitErr = "";
        this.ms.nonSummitMsg = "";
        this.saveEvent();
        try {
          await this.msFlushMeetingDraft();
          this.msRecomputeMeta();
          this.ms.nonSummitMsg = "草稿已保存（已写入共享草稿库，正式前台数据未改动）";
          this.saveState = "草稿已保存 · " + new Date().toLocaleTimeString("zh-CN", { hour12: false });
        } catch (err) {
          this.ms.nonSummitErr = "保存草稿失败：" + (err && err.message ? err.message : String(err));
        }
      },

      _msSyncHeroArrays: function (form) {
        if (!form) return;
        form.hero = form.hero || {};
        const dr = Array.isArray(form.hero.dateRows) ? form.hero.dateRows : [];
        form.hero.date1 = dr[0] ? (dr[0].date || "") : "";
        form.hero.theme1 = dr[0] ? (dr[0].theme || "") : "";
        form.hero.date2 = dr[1] ? (dr[1].date || "") : "";
        form.hero.theme2 = dr[1] ? (dr[1].theme || "") : "";
        form.section = form.section || {};
        const ov = Array.isArray(form.section.overviewList) ? form.section.overviewList : [];
        form.section.overview1 = ov.length > 0 ? (ov[0] || "") : "";
        form.section.overview2 = ov.length > 1 ? (ov[1] || "") : "";
      },

      msAddDateRow: function () {
        if (!this.summit || !this.summit.form) return;
        this.summit.form.hero = this.summit.form.hero || {};
        if (!Array.isArray(this.summit.form.hero.dateRows)) this.summit.form.hero.dateRows = [];
        this.summit.form.hero.dateRows.push({ date: "", theme: "" });
        this._msSyncHeroArrays(this.summit.form);
      },

      msRemoveDateRow: function (idx) {
        if (!this.summit || !this.summit.form || !Array.isArray(this.summit.form.hero.dateRows)) return;
        if (idx >= 0 && idx < this.summit.form.hero.dateRows.length) {
          this.summit.form.hero.dateRows.splice(idx, 1);
          this._msSyncHeroArrays(this.summit.form);
        }
      },

      msAddOverview: function () {
        if (!this.summit || !this.summit.form) return;
        this.summit.form.section = this.summit.form.section || {};
        if (!Array.isArray(this.summit.form.section.overviewList)) this.summit.form.section.overviewList = [];
        this.summit.form.section.overviewList.push("");
        this._msSyncHeroArrays(this.summit.form);
      },

      msRemoveOverview: function (idx) {
        if (!this.summit || !this.summit.form || !Array.isArray(this.summit.form.section.overviewList)) return;
        if (idx >= 0 && idx < this.summit.form.section.overviewList.length) {
          this.summit.form.section.overviewList.splice(idx, 1);
          this._msSyncHeroArrays(this.summit.form);
        }
      },

      msCollectNonSummitMissing: function (target) {
        const missing = [];
        if (!String((target && target.title) || "").trim()) missing.push("活动基础信息：标题（标题为必填项）");
        if (!String((target && target.date) || "").trim()) missing.push("活动基础信息：活动日期（活动日期为必填项）");
        if (!String((target && target.city) || "").trim()) missing.push("活动基础信息：所在城市（所在城市为必填项）");
        if (!String((target && target.venue) || "").trim()) missing.push("活动基础信息：活动场地（活动场地为必填项）");
        return missing;
      },

      msAskPublishConfirm: function (info) {
        info = info || {};
        this.msPubConfirm = {
          open: true,
          kind: info.kind || "",
          missing: Array.isArray(info.missing) ? info.missing : [],
          title: info.title || "",
          date: info.date || "",
          city: info.city || "",
          venue: info.venue || "",
          isLocalPort: !!(this.ms && this.ms.isLocalPort)
        };
        const self = this;
        return new Promise((resolve) => {
          self._msPubResolve = resolve;
        });
      },

      msCancelPublishConfirm: function () {
        this.msPubConfirm.open = false;
        const fn = this._msPubResolve;
        this._msPubResolve = null;
        if (fn) fn(false);
      },

      msConfirmPublishNow: function () {
        this.msPubConfirm.open = false;
        const fn = this._msPubResolve;
        this._msPubResolve = null;
        if (fn) fn(true);
      },

      msPublishNonSummit: async function (ev) {
        const target = ev || this.selected.events;
        if (!target) return;
        this.msEnsureNonSummit(target);
        this.ms.nonSummitErr = "";
        this.ms.nonSummitMsg = "";
        const missing = this.msCollectNonSummitMissing(target);
        const okConfirm = await this.msAskPublishConfirm({
          kind: "nonSummit",
          missing: missing,
          title: target.title || "",
          date: target.date || target.dateText || "",
          city: target.city || "",
          venue: target.venue || ""
        });
        if (!okConfirm) return;
        try {
          await this.msFlushMeetingDraft();
        } catch (e) {}

        if (this.ms.isLocalPort) {
          // 8890 私域：只写本地 content/events.json，绝不推公网
          try {
            const res = await fetch("/api/local/events/publish", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ event: target, status: "published" })
            });
            const d = await res.json();
            if (!d || !d.ok) {
              this.ms.nonSummitErr = "发布失败：" + ((d && (d.errors || []).join("；")) || (d && d.error) || "校验未通过");
              this.ms.editModalOpen = true;
              return;
            }
            if (d.event) {
              this.msEnsureNonSummit(d.event);
              const idx = (this.draft.events || []).findIndex((x) => x && x.id === target.id);
              if (idx >= 0) this.draft.events.splice(idx, 1, d.event);
              this.selected.events = (idx >= 0 && this.draft.events[idx]) || d.event;
            }
            await this.msLoad(false);
            const selAfter = (this.draft.events || []).find((x) => x && x.id === target.id) || this.selected.events || target;
            this.msEnsureNonSummit(selAfter);
            this.selected.events = selAfter;
            this.ms.nonSummitMsg = "已发布上线（本地私域前台已更新，未推送公网）";
            this.ms.globalMsg = "「" + (target.title || target.id) + "」已发布到本地私域前台";
            this.saveState = this.ms.nonSummitMsg;
          } catch (err) {
            this.ms.nonSummitErr = "发布异常：" + (err && err.message ? err.message : String(err));
          }
        } else {
          // 8899 上线版：走原版 publishToFrontend（草稿写库 → publish.py 发布上线）
          this.selected.events = target;
          this.ms.editModalOpen = false;
          this.publishToFrontend();
        }
      },

      msSetRowStatus: async function (ev, target) {
        if (!ev) return;
        if (this.msCatOf(ev) === "summit") {
          await this.setSummitStatus(ev, target);
          const m = this.ms.metaById[ev.id] || { inLedger: true, hasDraft: false };
          const next = Object.assign({}, this.ms.metaById);
          next[ev.id] = Object.assign({}, m, { statusKey: target });
          this.ms.metaById = next;
          this.ms.globalMsg = target === "unlisted" ? ("已下架「" + (ev.title || ev.id) + "」") : ("已恢复上架「" + (ev.title || ev.id) + "」");
          return;
        }
        if (this.ms.isLocalPort) {
          const res = await fetch("/api/local/events/status", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: ev.id, status: target })
          });
          const d = await res.json();
          if (!d || !d.ok) {
            this.ms.globalMsg = (d && d.error) || "状态修改失败";
            return;
          }
          ev.publishStatus = target;
          await this.msLoad(false);
          this.ms.globalMsg = target === "unlisted" ? ("已下架「" + (ev.title || ev.id) + "」（本地私域前台已隐藏）") : ("已恢复上架「" + (ev.title || ev.id) + "」");
          return;
        }
        ev.publishStatus = target;
        await this.msFlushMeetingDraft();
        const m2 = this.ms.metaById[ev.id] || { inLedger: true };
        const next2 = Object.assign({}, this.ms.metaById);
        next2[ev.id] = Object.assign({}, m2, { statusKey: target });
        this.ms.metaById = next2;
        this.ms.globalMsg = "已写入草稿状态（在 8899 点顶部「发布上线」后同步到线上前台）";
      },

      msPreviewRow: function (ev) {
        if (!ev) return;
        if (this.msCatOf(ev) === "summit") {
          this.selectSummit(ev.id);
          this.openSummitPreview();
          return;
        }
        this.ms.previewUrl = "/activity.html?id=" + encodeURIComponent(ev.id) + "&t=" + Date.now();
        this.ms.previewTitle = ev.title || ev.id;
        this.ms.previewOpen = true;
      },

      msDeleteRow: async function (ev) {
        if (!ev) return;
        const id = ev.id;
        if (this.msCatOf(ev) === "summit") {
          await this.deleteSummitDraft(ev);
          if (!this.draft.events.some((x) => x && x.id === id)) {
            if (this.ms.summitModalOpen && this.summit.current && this.summit.current.id === id) {
              this.ms.summitModalOpen = false;
            }
            await this.msLoad(false);
            this.ms.globalMsg = "已删除未发布峰会草稿 " + id;
          } else if (this.msIsInLedger(ev)) {
            this.ms.globalMsg = "已发布活动请使用「下架」，不能直接删除台账记录";
          }
          return;
        }
        if (this.msIsInLedger(ev)) {
          alert("该活动已在正式活动台账中，如需从前台隐藏请点击「下架」，不能直接删除已收录记录。");
          return;
        }
        if (!confirm("确认删除这条未发布的活动草稿「" + (ev.title || id) + "」？")) return;
        this.draft.events = (this.draft.events || []).filter((x) => x !== ev && (!x || x.id !== id));
        if (this.selected.events && this.selected.events.id === id) {
          this.selected.events = null;
          this.ms.editModalOpen = false;
        }
        await this.msFlushMeetingDraft();
        this.msRecomputeMeta();
        this.ms.globalMsg = "已删除未发布草稿 " + id;
      }
    };
  }

  function installSuite() {
    if (typeof window.dsgAdmin !== "function") return false;
    if (window.dsgAdmin.__meetingsSuiteWrapped) return true;
    const origAdmin = window.dsgAdmin;
    const em = eventMethodsFactory();

    const wrapped = function () {
      const base = origAdmin.apply(this, arguments);
      function mergeDescriptors(target, srcObj, skipKeys) {
        Object.getOwnPropertyNames(srcObj).forEach((k) => {
          if (skipKeys && skipKeys.indexOf(k) !== -1) return;
          Object.defineProperty(target, k, Object.getOwnPropertyDescriptor(srcObj, k));
        });
      }
      if (window.dsgSummitAdminMixin) {
        const sm = window.dsgSummitAdminMixin();
        mergeDescriptors(base, sm, base.summit ? ["summit"] : []);
      }
      mergeDescriptors(base, em, []);

      if (!base.EVENT_TYPE_META) {
        base.EVENT_TYPE_META = {
          summit: { typeLabel: "年度峰会", categoryLabel: "年度峰会", eyebrow: "年度峰会" },
          city: { typeLabel: "城市会议", categoryLabel: "城市会议", eyebrow: "城市会议" },
          elite: { typeLabel: "精英六人谈", categoryLabel: "精英六人谈", eyebrow: "精英六人谈" }
        };
      }
      if (!base.publish) base.publish = { mode: "local", busy: false, error: "", branch: "main" };
      else if (!base.publish.mode) base.publish.mode = "local";
      if (!base.filters) base.filters = { events: "" };
      if (!base.selected) base.selected = {};
      if (base.selected.events === undefined) base.selected.events = null;
      if (!base.draft) base.draft = { events: [] };
      if (!Array.isArray(base.draft.events)) base.draft.events = [];
      if (!base.source) base.source = { events: [] };
      if (!base.quickLog) base.quickLog = function (action, target) { this.saveState = action + (target ? " · " + target : ""); };
      if (!base.logOp) base.logOp = function () { return null; };

      base.ms = makeMsState();
      mergeDescriptors(base, makeMsMethods(), []);
      const origSelectSummitForSuite = base.selectSummit;
      if (origSelectSummitForSuite && !origSelectSummitForSuite.__msScaleStubWrapped) {
        const selectSummitWrapped = function () {
          const ret = origSelectSummitForSuite.apply(this, arguments);
          try { if (this.selected) this.msEnsureScaleStub(this.selected.events); } catch (e) {}
          return ret;
        };
        selectSummitWrapped.__msScaleStubWrapped = true;
        base.selectSummit = selectSummitWrapped;
      }
      base.msPubConfirm = { open: false, kind: "", missing: [], title: "", date: "", city: "", venue: "", isLocalPort: false };

      // 兼容合并：原「打开峰会后台」统一落到 会议活动 → 年度峰会
      base.openSummitAdmin = async function () {
        this.activeModule = "events";
        this.navOpen = false;
        this.ms.cat = "summit";
        await this.msLoad(false);
      };
      // 预览弹窗「打开前台」打开当前后台端口对应的本地前台页面（8899→8899 前台，8890→8890 前台）
      base.openRealSummitFrontend = function () {
        if (!this.summit.current || !this.summit.current.id) return;
        window.open(location.origin + "/activity.html?id=" + encodeURIComponent(this.summit.current.id), "_blank");
      };

      // 归一化时平滑初始化 dateRows / overviewList（兼容旧草稿），保证前后端与预览用同一数组
      const origNormSummit = base._normalizeSummitForm;
      if (origNormSummit) {
        base._normalizeSummitForm = function (src) {
          const c = origNormSummit.call(this, src) || {};
          c.hero = c.hero || {};
          let dr;
          if (src && src.hero && Array.isArray(src.hero.dateRows)) {
            dr = src.hero.dateRows.map((x) => ({
              date: String((x && x.date != null) ? x.date : ""),
              theme: String((x && x.theme != null) ? x.theme : "")
            }));
          } else {
            dr = [];
            if (c.hero.date1 || c.hero.theme1) dr.push({ date: c.hero.date1 || "", theme: c.hero.theme1 || "" });
            if (c.hero.date2 || c.hero.theme2) dr.push({ date: c.hero.date2 || "", theme: c.hero.theme2 || "" });
          }
          c.hero.dateRows = dr;
          c.section = c.section || {};
          const decRich = (v) => {
            try {
              const ta = document.createElement("textarea");
              ta.innerHTML = v == null ? "" : String(v);
              return ta.value;
            } catch (e) {
              return v == null ? "" : String(v);
            }
          };
          let ov;
          if (src && src.section && Array.isArray(src.section.overviewList)) {
            ov = src.section.overviewList.map((v) => decRich(v));
          } else {
            ov = [];
            if (c.section.overview1) ov.push(c.section.overview1);
            if (c.section.overview2) ov.push(c.section.overview2);
          }
          c.section.overviewList = ov;
          this._msSyncHeroArrays(c);
          return c;
        };
      }

      // Logo 搜索框：输入时先本地秒出结果，并对 2 字以上关键词自动防抖触发全网搜索（不再只搜本地导致“0 结果”）
      base.onLogoQueryInput = function () {
        if (this._logoSearchTimer) clearTimeout(this._logoSearchTimer);
        if (this._logoOnlineAutoTimer) clearTimeout(this._logoOnlineAutoTimer);
        const q = String((this.summit && this.summit.logoQuery) || "").trim();
        this._logoSearchTimer = setTimeout(() => { this.searchLogoLibrary(false); }, 160);
        if (q.length >= 2) {
          this._logoOnlineAutoTimer = setTimeout(() => {
            if (String((this.summit && this.summit.logoQuery) || "").trim() !== q) return;
            if (this.summit.logoOnlineLoading) return;
            this.searchOnlineLogoLibrary();
          }, 950);
        } else {
          if (this.summit) {
            this.summit.logoOnlineResults = [];
            this.summit.logoOnlineQuery = "";
          }
        }
      };

      const origSaveDraft = base.saveSummitDraft;
      if (origSaveDraft) {
        base.saveSummitDraft = async function () {
          this._msSyncHeroArrays(this.summit.form);
          await origSaveDraft.apply(this, arguments);
          this.msRecomputeMeta();
        };
      }

      const origPublishSummit = base.publishSummit;
      const origValidateSummit = base.validateSummitClient;
      if (origPublishSummit) {
        base.publishSummit = async function (isAutoRetry) {
          const is8890 = this.ms.isLocalPort;
          this._msSyncHeroArrays(this.summit.form);
          if (!isAutoRetry) {
            const missing = origValidateSummit ? origValidateSummit.call(this) : [];
            const cur = this.summit.current || {};
            const f = this.summit.form || {};
            const okConfirm = await this.msAskPublishConfirm({
              kind: "summit",
              missing: missing || [],
              title: cur.title || (f.hero && f.hero.headline1) || "",
              date: cur.date || cur.dateText || "",
              city: cur.city || "",
              venue: cur.venue || ""
            });
            if (!okConfirm) return;
          }
          this.summit.errors = [];
          const savedValidate = this.validateSummitClient;
          this.validateSummitClient = function () { return []; };
          try {
            await origPublishSummit.apply(this, arguments);
          } finally {
            this.validateSummitClient = savedValidate;
          }
          if (is8890) {
            this.msRecomputeMeta();
            if (this.summit.statusType === "ok") {
              this.summit.statusText = "已发布到本地私域前台（已写入本地 content/events.json，版本 " + (this.summit.revisions[0] ? this.summit.revisions[0].id : "") + "；未推送公网）";
            }
            // 同步刷新列表正式数据状态
            try { await this.msRefreshFormalMeta(); } catch (e) {}
          } else {
            this.msRecomputeMeta();
          }
        };
      }

      base.msRefreshFormalMeta = async function () {
        try {
          const r = await fetch("content/events.json?t=" + Date.now(), { cache: "no-store" });
          if (r.ok) {
            const arr = await r.json();
            if (Array.isArray(arr)) { this._msFormalArr = arr; this.msRecomputeMeta(arr); }
          }
        } catch (e) {}
      };

      const origInit = base.init;
      if (origInit) {
        base.init = function () {
          const ctx = this;
          ctx._msBaseReady = Promise.resolve().then(() => origInit.apply(ctx, arguments));
          return ctx._msBaseReady;
        };
      }
      return base;
    };
    wrapped.__meetingsSuiteWrapped = true;
    window.dsgAdmin = wrapped;
    return true;
  }

  window.dsgMeetingsSuiteInstall = installSuite;
  if (!installSuite()) {
    document.addEventListener("DOMContentLoaded", installSuite);
  }
})();
