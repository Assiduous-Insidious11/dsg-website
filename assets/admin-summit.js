/* 年度峰会发布与维护 —— 后台专用扩展模块（仅 admin.html 加载，前台页面不引用） */
(function () {
  function deepClone(v) {
    return v == null ? v : JSON.parse(JSON.stringify(v));
  }
  function decodeRich(s) {
    const t = document.createElement("textarea");
    t.innerHTML = s == null ? "" : String(s);
    return t.value;
  }
  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  window.dsgSummitAdminMixin = function () {
    return {
      summit: {
        loaded: false,
        loading: false,
        busy: false,
        statusText: "",
        statusType: "",
        errors: [],
        master: null,
        current: null,
        form: null,
        publishedMap: {},
        ledgerUpdated: "",
        draftSavedAt: "",
        revisions: [],
        videos: [],
        filterStatus: "all",
        keyword: "",
        activeSpeaker: 0,
        speakerPage: 1,
        speakerPageSize: 5,
        speakerKeyword: "",
        speakerEditorOpen: false,
        speakerEditorIndex: -1,
        speakerDraft: null,
        speakerDraftIsNew: true,
        speakerModalError: "",
        previewOpen: false,
        previewHtml: "",
        previewWidth: 1440,
        logoQuery: "",
        logoResults: [],
        logoTotal: 0,
        logoLibraryTotal: 0,
        logoLoading: false,
        logoTargetRow: 1,
        logoShowCustom: false,
        logoAutoOnline: true,
        logoOnlineResults: [],
        logoOnlineQuery: "",
        logoOnlineLoading: false,
        logoLibPage: 1,
        logoLibPageSize: 12,
        logoPreviewItem: null,
        logoPreviewOpen: false,
        logoCustom: { fullName: "", shortName: "", aliases: "", fileDataUrl: "", fileName: "", targetRow: 1 }
      },

      // ---------------- 列表与同源关系（直接操作 draft.events 里 type=summit 的记录） ----------------
      summitAllList() {
        const evs = (this.draft && Array.isArray(this.draft.events)) ? this.draft.events : [];
        return evs
          .filter((e) => e && (e.type === "summit" || e.category === "summit"))
          .slice()
          .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
      },

      summitFilteredList() {
        const kw = String(this.summit.keyword || "").trim().toLowerCase();
        const st = this.summit.filterStatus || "all";
        return this.summitAllList().filter((e) => {
          const s = e.publishStatus || "draft";
          if (st !== "all" && s !== st) return false;
          if (!kw) return true;
          return [e.title, e.city, e.venue, e.id, e.summary].join(" ").toLowerCase().indexOf(kw) !== -1;
        });
      },

      summitCountByStatus(key) {
        const list = this.summitAllList();
        if (key === "all") return list.length;
        return list.filter((e) => (e.publishStatus || "draft") === key).length;
      },

      summitStatusLabel(st) {
        return { published: "已发布", draft: "草稿", review: "待审核", unlisted: "已下架" }[st] || (st || "草稿");
      },

      summitIsInLedger(ev) {
        return !!(ev && this.summit.publishedMap[ev.id]);
      },

      summitDetailTag(ev) {
        if (!ev) return "";
        const pub = this.summit.publishedMap[ev.id];
        if (pub && pub.summitDetail) return "已发布专属详情";
        if (ev.summitDetail) return "草稿四区已配置";
        return "默认版式母版";
      },

      _canonical(v) {
        if (v === null || typeof v !== "object") return JSON.stringify(v);
        if (Array.isArray(v)) return "[" + v.map((x) => this._canonical(x)).join(",") + "]";
        return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + this._canonical(v[k])).join(",") + "}";
      },

      _pickSummitBase(ev) {
        if (!ev) return null;
        const keys = ["title", "date", "dateText", "time", "city", "venue", "eyebrow", "summary",
          "status", "publishStatus", "registrationOpen", "cardImage", "businessLine"];
        const o = {};
        keys.forEach((k) => { o[k] = ev[k] == null ? (typeof ev[k] === "boolean" ? ev[k] : "") : ev[k]; });
        return o;
      },

      summitIsDirty() {
        const cur = this.summit.current;
        if (!cur) return false;
        const pub = this.summit.publishedMap[cur.id];
        if (!pub) return true;
        const baseDetail = pub.summitDetail || this._defaultDetailForEvent(pub);
        return this._canonical(this._pickSummitBase(cur)) !== this._canonical(this._pickSummitBase(pub))
          || this._canonical(this.summit.form || cur.summitDetail) !== this._canonical(baseDetail);
      },

      summitStatusBadge() {
        if (this.summit.busy) return { text: "处理中…", cls: "busy" };
        const cur = this.summit.current;
        if (!cur) return { text: "未选择峰会", cls: "warn" };
        if (!this.summitIsInLedger(cur)) return { text: "未发布的峰会草稿", cls: "warn" };
        if (this.summitIsDirty()) return { text: "有未发布到正式台账的改动", cls: "warn" };
        if (!this.summit.publishedMap[cur.id].summitDetail) return { text: "基础信息已发布 · 详情当前用默认版式母版", cls: "ok" };
        return { text: "与正式台账该条已发布记录一致", cls: "ok" };
      },

      async openSummitAdmin(forceReload) {
        this.activeModule = "summit";
        this.navOpen = false;
        if (!this.summit.loaded || forceReload) {
          await this.loadSummitAdmin();
        } else if (!this.summit.current && this.summitAllList().length) {
          this.selectSummit(this.summitAllList()[0].id);
        }
      },

      async loadSummitAdmin() {
        this.summit.loading = true;
        try {
          const res = await fetch("/api/summit-events", { cache: "no-store" });
          const d = await res.json();
          if (!d || !d.ok) throw new Error((d && d.error) || "后台服务接口返回异常");
          this.summit.master = this._normalizeSummitForm(d.master || {});
          const pmap = {};
          (d.publishedEvents || []).forEach((e) => { if (e && e.id) pmap[e.id] = e; });
          this.summit.publishedMap = pmap;
          this.summit.videos = d.videos || [];
          this.summit.ledgerUpdated = d.ledgerUpdated || "";

          if (!Array.isArray(this.draft.events)) this.draft.events = [];
          // 若正式台账里有峰会、当前草稿列表还没有（例如别处录入的），补进草稿列表，保证两边看到的是同一批峰会
          (d.publishedEvents || []).forEach((pe) => {
            if (!pe || !pe.id) return;
            if (!this.draft.events.some((x) => x && x.id === pe.id)) {
              const copy = deepClone(pe);
              if (!copy.image) copy.image = copy.heroImage || copy.cardImage || "";
              this.draft.events.push(copy);
            }
          });
          // source.events 是正式台账基线，同步刷新其中的峰会条目（不覆盖 draft.events 的草稿改动）
          if (this.source && Array.isArray(this.source.events)) {
            (d.publishedEvents || []).forEach((pe) => {
              const idx = this.source.events.findIndex((x) => x && x.id === pe.id);
              const copy = deepClone(pe);
              if (!copy.image) copy.image = copy.heroImage || copy.cardImage || "";
              if (idx >= 0) this.source.events.splice(idx, 1, copy);
              else this.source.events.push(copy);
            });
          }

          this.summit.errors = [];
          this.summit.statusType = "";
          this.summit.statusText = "已读取活动台账中的年度峰会（type= summit），共 " + this.summitAllList().length + " 场；与「会议活动列表」共用同一份草稿记录。";
          this.summit.loaded = true;
          const prevId = this.summit.current && this.summit.current.id;
          const first = this.summitAllList()[0];
          const targetId = (prevId && this.summitAllList().some((x) => x.id === prevId)) ? prevId : (first ? first.id : null);
          if (targetId) this.selectSummit(targetId);
          else { this.summit.current = null; this.summit.form = null; }
          await this.searchLogoLibrary();
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "加载失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.loading = false;
        }
      },

      _normalizeSummitForm(src) {
        const c = deepClone(src) || {};
        c.hero = Object.assign({
          eyebrow: "", headline1: "", headline2: "", desc: "", date1: "", theme1: "",
          date2: "", theme2: "", buttonText: "立即报名", buttonHref: "#",
          videoSrc: "dsg-summit-hero-web-audio.mp4", poster: "dsg-summit-hero-poster.jpg"
        }, c.hero || {});
        c.section = Object.assign({
          banner: "SpeakerBanner_warm.png", heading: "", subheading: "", overview1: "", overview2: ""
        }, c.section || {});
        c.section.overview1 = decodeRich(c.section.overview1);
        c.section.overview2 = decodeRich(c.section.overview2);
        c.speakers = (Array.isArray(c.speakers) ? c.speakers : []).map((sp) => {
          const s = sp || {};
          const name = s.name || "";
          return Object.assign({
            city: "", photo: "", tag: s.company || "",
            question: "› 谁是" + name + "？", intro: "", session: "", topic: "",
            colorAccent: "#fcff34", colorTagBg: "#751c04", colorBioBg: "#050505", anim: "default"
          }, s, {
            tag: s.tag || s.company || "",
            question: s.question || ("› 谁是" + name + "？"),
            intro: s.intro != null ? s.intro : ((s.descriptions && s.descriptions[0]) || ""),
            session: s.session != null ? s.session : ((s.questions && s.questions[1]) || ""),
            topic: s.topic != null ? s.topic : ((s.descriptions && s.descriptions[1]) || ""),
            colorAccent: s.colorAccent || "#fcff34",
            colorTagBg: s.colorTagBg || "#751c04",
            colorBioBg: s.colorBioBg || "#050505",
            anim: s.anim || "default"
          });
        });
        c.stats = Object.assign({ backgroundTitle: "参会对象", items: [] }, c.stats || {});
        c.stats.items = (Array.isArray(c.stats.items) ? c.stats.items : []).map((it) => {
          const raw = String((it && it.value) || "0");
          const m = raw.match(/^(\d+)(.*)$/);
          return {
            value: m ? m[1] : raw,
            suffix: (it && it.suffix != null) ? String(it.suffix) : (m && m[2] ? m[2] : "+"),
            label: (it && it.label) || ""
          };
        });
        c.logos = Object.assign({ heading: "参会企业", subheading: "金融科技的引领者", row1: [], row2: [] }, c.logos || {});
        c.logos.row1 = Array.isArray(c.logos.row1) ? c.logos.row1 : [];
        c.logos.row2 = Array.isArray(c.logos.row2) ? c.logos.row2 : [];
        return c;
      },

      _defaultDetailForEvent(ev) {
        const f = this._normalizeSummitForm(this.summit.master || {});
        const isFinMaster = ev && ev.id === "EVT-2026-FIN";
        if (ev && !isFinMaster) {
          f.hero.eyebrow = ev.eyebrow || "年度峰会";
          f.hero.headline1 = ev.title || "年度峰会";
          f.hero.headline2 = "";
          f.hero.desc = "";
          f.hero.date1 = ev.dateText || ev.date || "";
          f.hero.theme1 = "";
          f.hero.date2 = "";
          f.hero.theme2 = "";
        }
        return f;
      },

      selectSummit(id) {
        const ev = (this.draft.events || []).find((x) => x && x.id === id);
        if (!ev) return;
        ev.type = "summit";
        if (ev.category !== "summit") ev.category = "summit";
        if (!ev.typeLabel) ev.typeLabel = "年度峰会";
        if (!ev.summitDetail) ev.summitDetail = this._defaultDetailForEvent(ev);
        else ev.summitDetail = this._normalizeSummitForm(ev.summitDetail);
        this.summit.current = ev;
        this.summit.form = ev.summitDetail;
        this.summit.activeSpeaker = 0;
        this.summit.speakerPage = 1;
        this.summit.speakerKeyword = "";
        this.summit.speakerEditorOpen = false;
        this.summit.errors = [];
        if (this.selected && this.selected.events !== undefined) {
          this.selected.events = ev;
        }
        this.loadSummitRevisions();
      },

      onSummitStatInput(item, ev) {
        const raw = String(ev.target.value || "").trim();
        const m = raw.match(/^(\d+)\s*([^\d]*)$/);
        if (m) {
          item.value = m[1];
          if (m[2]) item.suffix = m[2].slice(0, 6);
          ev.target.value = item.value;
        } else {
          item.value = raw.replace(/[^0-9]/g, "") || "";
        }
      },

      syncHeroFromBase() {
        const cur = this.summit.current;
        const f = this.summit.form;
        if (!cur || !f) return;
        f.hero.headline1 = cur.title || "";
        f.hero.eyebrow = cur.eyebrow || "年度峰会";
        f.hero.date1 = cur.dateText || cur.date || f.hero.date1;
        if (!f.hero.date1 && cur.date) f.hero.date1 = cur.date;
        this.summit.statusType = "info";
        this.summit.statusText = "已将活动标题、眉标与日期填入首屏左侧对应固定槽位（其余字段不变）。";
      },

      _summitActor() {
        return (this.currentRole && this.currentRole.name) || "后台维护";
      },

      async _flushSummitDraftToServer() {
        if (this._draftTimer) { clearTimeout(this._draftTimer); this._draftTimer = null; }
        const now = Date.now();
        try {
          localStorage.setItem("dsg-admin-drafts-v1", JSON.stringify(this.draft));
          localStorage.setItem("dsg-admin-draft-at", String(now));
        } catch (e) { /* 忽略隐私模式异常 */ }
        this.saveState = "已保存草稿 " + new Date(now).toLocaleTimeString("zh-CN", { hour12: false });
        if (this.publish && this.publish.mode === "local") {
          const res = await fetch("/api/drafts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data: this.draft })
          });
          const d = await res.json();
          if (!d || !d.ok) throw new Error((d && d.error) || "服务端共享草稿写入失败");
          this.summit.draftSavedAt = d.updated || "";
          this.saveState = "草稿已存入共享稿库 · " + (d.updated || "");
          return d;
        }
        return { ok: true, localOnly: true };
      },

      async saveSummitDraft() {
        if (this.summit.busy || !this.summit.current) return;
        this.summit.busy = true;
        this.summit.errors = [];
        this.summit.statusType = "";
        this.summit.statusText = "正在保存草稿到共享草稿库…";
        try {
          await this._flushSummitDraftToServer();
          this.summit.statusType = "ok";
          this.summit.statusText = "草稿已保存（活动 ID：" + this.summit.current.id + "）。与「会议活动列表」是同一条草稿记录，切回「活动列表（全部）」立即可见；正式台账未改动。";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "保存草稿失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.busy = false;
        }
      },

      _newSummitId(year) {
        let seq = String(Date.now()).slice(-4);
        let id = "EVT-" + year + "-" + seq;
        let guard = 0;
        while (guard < 2000 && ((this.draft.events || []).some((e) => e && e.id === id) || this.summit.publishedMap[id])) {
          seq = String((parseInt(seq, 10) + 1) % 10000).padStart(4, "0");
          id = "EVT-" + year + "-" + seq;
          guard++;
        }
        return id;
      },

      async createSummit(copyFrom) {
        if (this.summit.busy) return;
        const src = copyFrom || null;
        const today = new Date();
        const iso = today.toISOString().slice(0, 10);
        const year = iso.slice(0, 4);
        const id = this._newSummitId(year);
        const metric = (v) => (this.emptyMetric ? this.emptyMetric(v) : {
          value: v, status: v == null ? "pending" : "estimated", note: "",
          provenance: { sourceFile: null, verifiedBy: null, verifiedOn: null }
        });
        const base = src ? deepClone(src) : {
          eyebrow: "年度峰会",
          date: iso,
          dateText: "",
          time: "09:00-17:00",
          city: "上海",
          venue: "",
          status: "报名中",
          organizerRole: "主办",
          heroImage: "assets/module-city-v2.png",
          cardImage: "",
          titleLines: [],
          ctaLabel: "立即报名",
          summary: "",
          tags: ["年度峰会"],
          agenda: [],
          language: "zh-CN",
          translationStatus: "missing",
          registrationOpen: true,
          gallery: []
        };
        base.id = id;
        base.urlName = "dsg-summit-" + year + "-" + String(Date.now()).slice(-5);
        base.type = "summit";
        base.typeLabel = "年度峰会";
        base.category = "summit";
        base.categoryLabel = "年度峰会";
        base.title = src ? ((src.title || "年度峰会") + "（副本）") : "新年度峰会";
        base.date = src ? src.date : iso;
        base.publishStatus = "draft";
        base.heroImage = base.heroImage || "assets/module-city-v2.png";
        base.image = base.image || base.heroImage;
        if (!base.scale) {
          base.scale = { expected: metric(300), registered: metric(null), checkedIn: metric(null), onlineViews: metric(null), reach: metric(null) };
        }
        delete base.summitDetail;

        base.summitDetail = src && src.summitDetail
          ? this._normalizeSummitForm(src.summitDetail)
          : this._defaultDetailForEvent(base);
        if (src && src.summitDetail) {
          base.summitDetail.hero.headline1 = base.title;
        }

        this.summit.filterStatus = "all";
        this.summit.keyword = "";
        this.draft.events.unshift(base);
        this.selectSummit(base.id);
        this.summit.current.summitDetail = base.summitDetail;
        this.summit.form = this.summit.current.summitDetail;
        try {
          await this._flushSummitDraftToServer();
          this.summit.statusType = "ok";
          this.summit.statusText = (src ? "已按现有峰会复制新建草稿" : "已新建年度峰会草稿") + "：ID " + id + "。它与「会议活动列表」是同一条记录（当前为草稿状态，未发布）；填好右侧内容后点「保存并发布」。";
        } catch (err) {
          this.summit.statusType = "warn";
          this.summit.statusText = "已新建本地草稿（ID " + id + "），但写入服务端共享草稿库失败：" + (err && err.message ? err.message : String(err));
        }
      },

      async deleteSummitDraft(ev) {
        const target = ev || this.summit.current;
        if (!target || this.summit.busy) return;
        if (this.summitIsInLedger(target)) {
          this.summit.statusType = "info";
          this.summit.statusText = "该峰会已存在于正式活动台账，不能直接删除草稿移除；如需从前台下架，请点击「下架」将其状态改为已下架。";
          return;
        }
        if (!confirm("确认删除未发布的峰会草稿「" + (target.title || target.id) + "」（" + target.id + "）？\n只会从后台活动草稿中移除，正式台账未受影响。")) return;
        this.summit.busy = true;
        try {
          const removingId = target.id;
          this.draft.events = (this.draft.events || []).filter((e) => e && e.id !== removingId);
          if (this.selected && this.selected.events && this.selected.events.id === removingId) {
            this.selected.events = null;
          }
          await this._flushSummitDraftToServer();
          const first = this.summitAllList()[0];
          this.summit.current = null;
          this.summit.form = null;
          if (first) this.selectSummit(first.id);
          this.summit.statusType = "ok";
          this.summit.statusText = "已删除未发布草稿 " + removingId + "（草稿库与会议活动列表已同步移除）。";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "删除草稿失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.busy = false;
        }
      },

      _applyPublishedEventToCollections(ev) {
        if (!ev || !ev.id) return;
        const pubCopy = deepClone(ev);
        this.summit.publishedMap = Object.assign({}, this.summit.publishedMap, { [ev.id]: pubCopy });
        const cleanCopy = () => {
          const c = deepClone(ev);
          if (!c.image) c.image = c.heroImage || c.cardImage || "";
          return c;
        };
        const dIdx = (this.draft.events || []).findIndex((x) => x && x.id === ev.id);
        if (dIdx >= 0) this.draft.events.splice(dIdx, 1, cleanCopy());
        else this.draft.events.unshift(cleanCopy());
        if (this.source && Array.isArray(this.source.events)) {
          const sIdx = this.source.events.findIndex((x) => x && x.id === ev.id);
          if (sIdx >= 0) this.source.events.splice(sIdx, 1, cleanCopy());
          else this.source.events.push(cleanCopy());
        }
        const newCur = this.draft.events.find((x) => x && x.id === ev.id);
        this.summit.current = newCur || null;
        if (newCur) {
          this.summit.form = newCur.summitDetail || null;
          if (this.selected && this.selected.events !== undefined) this.selected.events = newCur;
        }
      },

      async discardSummitChanges() {
        const cur = this.summit.current;
        if (!cur || !this.summitIsInLedger(cur)) return;
        if (!confirm("放弃当前未发布的改动，将「" + cur.title + "」恢复为正式台账中已发布的内容？\n（只改后台草稿，不改动正式台账）")) return;
        this.summit.busy = true;
        try {
          this._applyPublishedEventToCollections(this.summit.publishedMap[cur.id]);
          await this._flushSummitDraftToServer();
          this.summit.errors = [];
          this.summit.statusType = "ok";
          this.summit.statusText = "已将草稿恢复为该峰会正式台账已发布内容（ID：" + cur.id + "）。";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "恢复失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.busy = false;
        }
      },

      validateSummitClient() {
        const f = this.summit.form;
        const cur = this.summit.current;
        const errs = [];
        if (!cur) return ["请先选择或新建一场年度峰会"];
        if (!cur.title || !String(cur.title).trim()) errs.push("活动基础信息：峰会标题为必填项");
        if (!cur.date || !String(cur.date).trim()) errs.push("活动基础信息：活动日期为必填项");
        if (!cur.city || !String(cur.city).trim()) errs.push("活动基础信息：所在城市为必填项");
        if (!cur.venue || !String(cur.venue).trim()) errs.push("活动基础信息：活动场地为必填项");
        if (!f) { errs.push("缺少四区详情配置"); return errs; }
        if (!f.hero.headline1 || !f.hero.headline1.trim()) errs.push("首屏：主标题第一行为必填项");
        if (!f.hero.videoSrc || !f.hero.videoSrc.trim()) errs.push("首屏：背景视频为必选项");
        if (!f.section.heading || !f.section.heading.trim()) errs.push("嘉宾板块：主标题为必填项");
        if (!f.section.subheading || !f.section.subheading.trim()) errs.push("嘉宾板块：橙色条带副标题为必填项");
        if (!f.speakers.length) errs.push("嘉宾板块：至少需要保留 1 位嘉宾");
        f.speakers.forEach((sp, i) => {
          const tag = "第 " + (i + 1) + " 位嘉宾" + (sp.name ? "（" + sp.name + "）" : "");
          if (!sp.name || !sp.name.trim()) errs.push(tag + "：姓名为必填项");
          if (!sp.role || !sp.role.trim()) errs.push(tag + "：职务为必填项");
          if (!sp.photo || !sp.photo.trim()) errs.push(tag + "：头像图片为必选项");
        });
        if (f.stats.items.length < 1 || f.stats.items.length > 12) {
          errs.push("数字带：数量可在 1–12 个间自由增减（如 3 个、4 个、5 个均可），当前为 " + f.stats.items.length + " 个");
        }
        f.stats.items.forEach((it, i) => {
          if (!String(it.value || "").trim() || !/^\d+$/.test(String(it.value).trim())) {
            errs.push("数字带第 " + (i + 1) + " 位：上方数字需为非负整数（如 95 或 95+）");
          }
          if (!it.label || !it.label.trim()) errs.push("数字带第 " + (i + 1) + " 位：对应指标文字为必填项");
        });
        if (!f.logos.heading || !f.logos.heading.trim()) errs.push("参会企业：标题为必填项");
        if (!f.logos.subheading || !f.logos.subheading.trim()) errs.push("参会企业：橙色条带标题为必填项");
        if (!f.logos.row1.length) errs.push("参会企业：第一行至少需要保留 1 个 Logo");
        if (!f.logos.row2.length) errs.push("参会企业：第二行至少需要保留 1 个 Logo");
        return errs;
      },

      async publishSummit(isAutoRetry) {
        if (this.summit.busy || !this.summit.current) return;
        const errs = this.validateSummitClient();
        this.summit.errors = errs;
        if (errs.length) {
          this.summit.statusType = "error";
          this.summit.statusText = "发布被拦截：请先修正下列 " + errs.length + " 项必填/格式问题（当前草稿仍已保留，不影响已发布内容）";
          const box = this.$refs.summitErrorBox;
          if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
        const cur = this.summit.current;
        const insertIndex = (this.draft.events || []).findIndex((x) => x && x.id === cur.id);
        this.summit.busy = true;
        this.summit.statusType = "";
        this.summit.statusText = "正在写入台账并推送上线（同步站点文件 → git 推送 → 线上构建与上线前台数据核验，约 30–120 秒）…";
        try {
          const res = await fetch("/api/summit-events/publish", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: cur.id,
              event: cur,
              publishStatus: "published",
              insertIndex: insertIndex < 0 ? 0 : insertIndex,
              actor: this._summitActor(),
              message: "年度峰会栏目发布：" + (cur.title || cur.id)
            })
          });
          const d = await res.json();
          if (!d.ok && d.restarting && !isAutoRetry) {
            this.summit.statusText = "发布进程被系统安全策略打断，后台正在自动重启并自动重发本次上线（约 15–40 秒）…";
            for (let i = 0; i < 20; i++) {
              await new Promise((r) => setTimeout(r, 1500));
              try {
                const hr = await fetch("/api/status?t=" + Date.now(), { cache: "no-store" });
                if (hr.ok) break;
              } catch (_) {}
            }
            await new Promise((r) => setTimeout(r, 2000));
            this.summit.busy = false;
            return this.publishSummit(true);
          }
          if (!d.ok) {
            this.summit.errors = d.errors || [];
            this.summit.statusType = "error";
            if (d.errors && d.errors.length) {
              this.summit.statusText = d.error || "发布未通过服务端校验";
            } else {
              this.summit.statusText = "发布未上线（线上前台未变更）：" + (d.error || "推送或线上构建失败");
            }
            const box = this.$refs.summitErrorBox;
            if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
          }
          this._applyPublishedEventToCollections(d.event);
          if (d.updated) this.summit.ledgerUpdated = d.updated;
          this.summit.errors = [];
          await this._flushSummitDraftToServer();
          await this.loadSummitRevisions();
          this.summit.statusType = "ok";
          this.summit.statusText = "已发布上线（版本 " + (d.revision || "") + "）· 已核验上线版数据与本次发布一致，刷新线上前台即可看到（可点上方「打开真实前台」直接打开上线版页面）。";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "发布失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.busy = false;
        }
      },

      async setSummitStatus(ev, status) {
        const target = ev || this.summit.current;
        if (!target || this.summit.busy) return;
        const label = this.summitStatusLabel(status);
        if (status === "unlisted" && !confirm("确认将「" + (target.title || target.id) + "」设为已下架？\n会将正式活动台账（content/events.json）中该 ID 记录的发布状态改为 unlisted，其余活动与前台页面文件不动。")) return;
        this.summit.busy = true;
        try {
          const res = await fetch("/api/summit-events/status", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: target.id, status: status, actor: this._summitActor() })
          });
          const d = await res.json();
          if (!d.ok) throw new Error(d.error || "状态更新失败");
          if (d.event) {
            this.summit.publishedMap = Object.assign({}, this.summit.publishedMap, { [d.event.id]: d.event });
            const dIdx = (this.draft.events || []).findIndex((x) => x && x.id === d.event.id);
            if (dIdx >= 0) {
              this.draft.events[dIdx].publishStatus = d.event.publishStatus;
              if (this.summit.current && this.summit.current.id === d.event.id) this.summit.current.publishStatus = d.event.publishStatus;
            }
            const sIdx = (this.source && Array.isArray(this.source.events)) ? this.source.events.findIndex((x) => x && x.id === d.event.id) : -1;
            if (sIdx >= 0) this.source.events[sIdx].publishStatus = d.event.publishStatus;
          }
          await this._flushSummitDraftToServer();
          if (this.summit.current && this.summit.current.id === target.id) await this.loadSummitRevisions();
          this.summit.statusType = "ok";
          this.summit.statusText = "已将「" + (target.title || target.id) + "」在正式活动台账中的状态改为「" + label + "」。";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "状态更新失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.busy = false;
        }
      },

      async loadSummitRevisions() {
        const cur = this.summit.current;
        if (!cur || !cur.id) { this.summit.revisions = []; return; }
        try {
          const res = await fetch("/api/summit-events/revisions?id=" + encodeURIComponent(cur.id), { cache: "no-store" });
          const d = await res.json();
          if (d && d.ok) this.summit.revisions = d.items || [];
        } catch (e) { this.summit.revisions = []; }
      },

      async rollbackSummitRev(rev) {
        const cur = this.summit.current;
        if (!cur || !rev || !rev.id) return;
        if (!confirm("确认将「" + (cur.title || cur.id) + "」回退到 " + rev.ts + " 的版本？\n（只覆盖正式台账中该 ID 这一条记录，其他活动不动）")) return;
        this.summit.busy = true;
        try {
          const res = await fetch("/api/summit-events/rollback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ eventId: cur.id, revisionId: rev.id, actor: this._summitActor() })
          });
          const d = await res.json();
          if (!d.ok) throw new Error(d.error || "回退失败");
          this._applyPublishedEventToCollections(d.event);
          await this._flushSummitDraftToServer();
          this.summit.errors = [];
          await this.loadSummitRevisions();
          this.summit.statusType = "ok";
          this.summit.statusText = d.message || "已回退该峰会记录";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "回退失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.busy = false;
        }
      },

      openPublishedSummitInList(ev) {
        if (!ev) return;
        this.eventTypeFilter = "all";
        if (this.filters) this.filters.events = "";
        this.selected.events = ev;
        this.activeModule = "events";
      },

      uploadSummitCardImage() {
        if (!this.summit.current) return;
        this.uploadSummitAsset("poster", (d) => {
          this.summit.current.cardImage = d.path;
          this.summit.statusType = "ok";
          this.summit.statusText = "卡片主KV已上传：" + d.path + "（保存草稿或发布后同步到会议活动列表）";
        });
      },

      // ---------------- 上传（后台服务落盘 data/ 目录） ----------------
      uploadSummitAsset(kind, onDone, extraFields) {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = kind === "video" ? "video/mp4,video/webm,.mp4,.webm" : "image/*";
        input.onchange = () => {
          const file = input.files && input.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onerror = () => {
            this.summit.statusType = "error";
            this.summit.statusText = "读取本地文件失败";
          };
          reader.onload = async () => {
            this.summit.busy = true;
            this.summit.statusType = "";
            this.summit.statusText = "正在上传 " + file.name + " …";
            try {
              const body = Object.assign({
                kind: kind, name: file.name, dataUrl: reader.result
              }, extraFields || {});
              const res = await fetch("/api/summit/upload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body)
              });
              const d = await res.json();
              if (!d.ok) throw new Error(d.error || "上传失败");
              onDone(d, file);
            } catch (err) {
              this.summit.statusType = "error";
              this.summit.statusText = "上传失败：" + (err && err.message ? err.message : String(err));
            } finally {
              this.summit.busy = false;
            }
          };
          reader.readAsDataURL(file);
        };
        input.click();
      },

      uploadSummitVideo() {
        this.uploadSummitAsset("video", (d, file) => {
          this.summit.form.hero.videoSrc = d.path;
          this.summit.videos.unshift({ label: file.name + "（本次上传）", src: d.path });
          this.summit.statusType = "ok";
          this.summit.statusText = "背景视频已上传并填入首屏：" + d.path + "（保存草稿或发布后才写入配置）";
        });
      },

      uploadSummitPoster() {
        this.uploadSummitAsset("poster", (d) => {
          this.summit.form.hero.poster = d.path;
          this.summit.statusType = "ok";
          this.summit.statusText = "封面图已上传：" + d.path;
        });
      },

      uploadSummitSpeakerPhoto(sp) {
        if (!sp) return;
        this.uploadSummitAsset("speaker", (d) => {
          sp.photo = d.path;
          this.summit.statusType = "ok";
          this.summit.statusText = "嘉宾头像已上传（建议正方形，前台卡片已按固定尺寸裁剪对齐）";
        });
      },

      // ---------------- 嘉宾分页与弹窗编辑（复刻 DashQ Recent Events 表 + DataTables 分页 + Create_event_Modal） ----------------
      _defaultSpeakerObj() {
        return {
          city: "", photo: "dsg-speaker-portraits/speaker-01.png", alt: "",
          name: "", role: "", company: "", tag: "",
          question: "", intro: "", session: "", topic: "",
          colorAccent: "#fcff34", colorTagBg: "#751c04", colorBioBg: "#050505", anim: "default"
        };
      },

      speakerFilteredList() {
        const arr = (this.summit.form && Array.isArray(this.summit.form.speakers)) ? this.summit.form.speakers : [];
        const kw = String(this.summit.speakerKeyword || "").trim().toLowerCase();
        const out = [];
        arr.forEach((sp, idx) => {
          if (kw && [sp.name, sp.company, sp.role, sp.tag].join(" ").toLowerCase().indexOf(kw) === -1) return;
          out.push({ sp: sp, idx: idx });
        });
        return out;
      },

      speakerFilteredCount() {
        return this.speakerFilteredList().length;
      },

      speakerTotalPages() {
        const ps = Math.max(1, Number(this.summit.speakerPageSize) || 5);
        return Math.max(1, Math.ceil(this.speakerFilteredCount() / ps));
      },

      speakerPageRange() {
        const list = this.speakerFilteredList();
        const ps = Math.max(1, Number(this.summit.speakerPageSize) || 5);
        const totalPages = Math.max(1, Math.ceil(list.length / ps));
        let cur = Math.min(Math.max(1, Number(this.summit.speakerPage) || 1), totalPages);
        const start = list.length ? (cur - 1) * ps + 1 : 0;
        const end = Math.min(cur * ps, list.length);
        return { start: start, end: end, total: list.length, page: cur, totalPages: totalPages };
      },

      speakerPageItems() {
        const list = this.speakerFilteredList();
        const ps = Math.max(1, Number(this.summit.speakerPageSize) || 5);
        const totalPages = Math.max(1, Math.ceil(list.length / ps));
        let cur = Math.min(Math.max(1, Number(this.summit.speakerPage) || 1), totalPages);
        this.summit.speakerPage = cur;
        return list.slice((cur - 1) * ps, cur * ps);
      },

      _pageNumberList(cur, totalPages) {
        const out = [];
        if (totalPages <= 7) {
          for (let i = 1; i <= totalPages; i++) out.push(i);
          return out;
        }
        out.push(1);
        if (cur > 3) out.push("…a");
        for (let i = Math.max(2, cur - 1); i <= Math.min(totalPages - 1, cur + 1); i++) out.push(i);
        if (cur < totalPages - 2) out.push("…b");
        out.push(totalPages);
        return out;
      },

      speakerPageNumbers() {
        const r = this.speakerPageRange();
        return this._pageNumberList(r.page, r.totalPages);
      },

      goSpeakerPage(p) {
        const n = Number(p);
        if (!isFinite(n)) return;
        const totalPages = this.speakerTotalPages();
        this.summit.speakerPage = Math.min(Math.max(1, Math.round(n)), totalPages);
      },

      onSpeakerFilterInput() {
        this.summit.speakerPage = 1;
      },

      _speakerAnimLabel(anim) {
        return ({ default: "原版动效", "fade-up": "淡入上浮", zoom: "缩放浮现", direct: "直接显示", none: "静态切换" })[anim] || "原版动效";
      },

      _speakerPageOfIndex(idx) {
        const ps = Math.max(1, Number(this.summit.speakerPageSize) || 5);
        const filtered = this.speakerFilteredList();
        const pos = filtered.findIndex((x) => x.idx === idx);
        if (pos !== -1) return Math.floor(pos / ps) + 1;
        return Math.max(1, Math.ceil((idx + 1) / ps));
      },

      openSpeakerModalNew() {
        this.summit.speakerDraft = this._defaultSpeakerObj();
        this.summit.speakerEditorIndex = -1;
        this.summit.speakerDraftIsNew = true;
        this.summit.speakerModalError = "";
        this.summit.speakerEditorOpen = true;
      },

      openSpeakerModalEdit(idx) {
        const sp = this.summit.form && this.summit.form.speakers[idx];
        if (!sp) return;
        this.summit.speakerDraft = deepClone(sp);
        this.summit.speakerEditorIndex = idx;
        this.summit.speakerDraftIsNew = false;
        this.summit.speakerModalError = "";
        this.summit.speakerEditorOpen = true;
      },

      closeSpeakerModal() {
        this.summit.speakerEditorOpen = false;
        this.summit.speakerModalError = "";
      },

      saveSpeakerModal() {
        const d = this.summit.speakerDraft;
        if (!d) return;
        const missing = [];
        if (!String(d.name || "").trim()) missing.push("姓名");
        if (!String(d.role || "").trim()) missing.push("职务");
        if (!String(d.photo || "").trim()) missing.push("头像图片");
        if (missing.length) {
          this.summit.speakerModalError = "请填写必填项（带 * 号）：" + missing.join("、");
          return;
        }
        d.tag = d.tag || d.company || "";
        if (!d.question) d.question = "› 谁是" + d.name.trim() + "？";
        let savedIdx = 0;
        if (this.summit.speakerDraftIsNew) {
          this.summit.form.speakers.push(deepClone(d));
          savedIdx = this.summit.form.speakers.length - 1;
        } else {
          savedIdx = this.summit.speakerEditorIndex;
          if (savedIdx < 0 || savedIdx >= this.summit.form.speakers.length) savedIdx = this.summit.form.speakers.length - 1;
          else this.summit.form.speakers.splice(savedIdx, 1, deepClone(d));
        }
        this.summit.activeSpeaker = savedIdx;
        // 跳转到刚保存嘉宾所在页，保证新增/修改立即可见
        this.summit.speakerKeyword = "";
        const ps = Math.max(1, Number(this.summit.speakerPageSize) || 5);
        this.summit.speakerPage = Math.floor(savedIdx / ps) + 1;
        this.closeSpeakerModal();
        this.summit.statusType = "ok";
        this.summit.statusText = "嘉宾「" + d.name + "」已写入当前草稿列表第 " + (savedIdx + 1) + " 位（点「保存草稿」或「保存并发布」后生效）";
      },

      addSummitSpeaker() {
        this.openSpeakerModalNew();
      },

      duplicateSummitSpeaker(idx) {
        const src = this.summit.form.speakers[idx];
        if (!src) return;
        const copy = deepClone(src);
        copy.name = (src.name || "嘉宾") + "（副本）";
        this.summit.form.speakers.splice(idx + 1, 0, copy);
        const newIdx = idx + 1;
        this.summit.speakerPage = this._speakerPageOfIndex(newIdx);
        this.openSpeakerModalEdit(newIdx);
      },

      removeSummitSpeaker(idx) {
        const sp = this.summit.form.speakers[idx];
        if (!sp) return;
        if (!confirm("确认移除第 " + (idx + 1) + " 位嘉宾" + (sp.name ? "（" + sp.name + "）" : "") + "？删除后点「保存并发布」才会写入正式台账。")) return;
        this.summit.form.speakers.splice(idx, 1);
        const totalPages = this.speakerTotalPages();
        if (this.summit.speakerPage > totalPages) this.summit.speakerPage = totalPages;
        if (this.summit.speakerEditorOpen && this.summit.speakerEditorIndex === idx) this.closeSpeakerModal();
      },

      moveSummitSpeaker(idx, dir) {
        const arr = this.summit.form.speakers;
        const to = idx + dir;
        if (to < 0 || to >= arr.length) return;
        const tmp = arr[idx]; arr[idx] = arr[to]; arr[to] = tmp;
        this.summit.activeSpeaker = to;
        this.summit.speakerPage = this._speakerPageOfIndex(to);
      },

      resetSpeakerColors(sp) {
        sp.colorAccent = "#fcff34";
        sp.colorTagBg = "#751c04";
        sp.colorBioBg = "#050505";
      },

      speakerPortraitOptions() {
        const arr = [];
        for (let i = 1; i <= 13; i++) {
          const n = String(i).padStart(2, "0");
          arr.push({ label: "内置头像模板 speaker-" + n, src: "dsg-speaker-portraits/speaker-" + n + ".png" });
        }
        return arr;
      },

      // ---------------- 数字带自由增删与调序（1–12 个，居中对称排列） ----------------
      addSummitStat() {
        if (!this.summit.form) return;
        if (this.summit.form.stats.items.length >= 12) {
          this.summit.statusType = "error";
          this.summit.statusText = "数字带最多支持 12 个指标（一行或两行居中排列），已达到上限";
          return;
        }
        this.summit.form.stats.items.push({ value: "100", suffix: "+", label: "新指标" });
        this.summit.statusType = "ok";
        this.summit.statusText = "已新增 1 个数字指标（当前 " + this.summit.form.stats.items.length + " 个，预览将自动居中对称排列）";
      },

      removeSummitStat(i) {
        if (!this.summit.form) return;
        this.summit.form.stats.items.splice(i, 1);
      },

      moveSummitStat(i, dir) {
        const arr = this.summit.form.stats.items;
        const to = i + dir;
        if (to < 0 || to >= arr.length) return;
        const t = arr[i]; arr[i] = arr[to]; arr[to] = t;
      },

      summitStatPosLabel(i) {
        const n = this.summit.form && this.summit.form.stats ? this.summit.form.stats.items.length : 0;
        if (n <= 1) return n === 1 ? "正中轴槽位" : "";
        if (n % 2 === 1) {
          const mid = (n - 1) / 2;
          return i === mid ? "正中轴槽位" : (i < mid ? "左侧槽位" : "右侧槽位");
        }
        return "居中对称槽位";
      },

      statBandWidthPct() {
        const n = this.summit.form && this.summit.form.stats ? this.summit.form.stats.items.length : 0;
        const perRow = n <= 5 ? Math.max(1, n) : 5;
        return (100 / perRow).toFixed(4) + "%";
      },

      // ---------------- Logo 库检索（本地库 + 全国在线检索）与两行自由编排 ----------------
      async searchLogoLibrary(withOnline) {
        if (!this.summit.form) return;
        const q = String(this.summit.logoQuery || "").trim();
        this.summit.logoLoading = true;
        this.summit.logoLibPage = 1;
        try {
          const res = await fetch("/api/logo-library?q=" + encodeURIComponent(q), { cache: "no-store" });
          const d = await res.json();
          if (d && d.ok) {
            this.summit.logoResults = d.items || [];
            this.summit.logoTotal = d.total || 0;
            if (!q) this.summit.logoLibraryTotal = (d.items || []).length;
          }
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "本地 Logo 库检索失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.logoLoading = false;
        }
        const runOnline = withOnline === true || (withOnline !== false && this.summit.logoAutoOnline && q);
        if (runOnline && q) await this.searchOnlineLogoLibrary();
        else if (!q) { this.summit.logoOnlineResults = []; this.summit.logoOnlineQuery = ""; }
      },

      onLogoQueryInput() {
        if (this._logoSearchTimer) clearTimeout(this._logoSearchTimer);
        this._logoSearchTimer = setTimeout(() => { this.searchLogoLibrary(false); }, 180);
      },

      async searchOnlineLogoLibrary() {
        const q = String(this.summit.logoQuery || "").trim();
        if (!q || this.summit.logoOnlineLoading) return;
        this.summit.logoOnlineLoading = true;
        try {
          const res = await fetch("/api/logo-library/online", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ q: q })
          });
          const d = await res.json();
          if (!d || !d.ok) throw new Error((d && d.error) || "在线检索失败");
          if (String(this.summit.logoQuery || "").trim() === q) {
            this.summit.logoOnlineResults = (d.official || []).concat(d.candidates || []);
            this.summit.logoOnlineQuery = q;
            if (!this.summit.logoOnlineResults.length) {
              this.summit.statusType = "info";
              this.summit.statusText = "在线未直接抓到「" + q + "」清晰 Logo，可换公司全称/英文名再搜，或点「上传 Logo 入库」手动传一次永久可搜";
            } else {
              this.summit.statusType = "ok";
              this.summit.statusText = "「" + q + "」在线检索完成：返回 " + this.summit.logoOnlineResults.length + " 个候选（含官网原图 " + (d.official || []).length + " 个），已统一为 350×150，挑准的点击「+ 第一行 / + 第二行」即可入列并永久入库";
            }
          }
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "全网 Logo 检索失败：" + (err && err.message ? err.message : String(err)) + "（可换关键词重试或手动上传入库）";
        } finally {
          this.summit.logoOnlineLoading = false;
        }
      },

      logoLocalPageItems() {
        const list = this.summit.logoResults || [];
        const ps = Math.max(1, Number(this.summit.logoLibPageSize) || 12);
        const totalPages = Math.max(1, Math.ceil(list.length / ps));
        let cur = Math.min(Math.max(1, Number(this.summit.logoLibPage) || 1), totalPages);
        this.summit.logoLibPage = cur;
        return list.slice((cur - 1) * ps, cur * ps);
      },

      logoLocalTotalPages() {
        return Math.max(1, Math.ceil((this.summit.logoResults || []).length / (Number(this.summit.logoLibPageSize) || 12)));
      },

      logoLocalPageNumbers() {
        return this._pageNumberList(this.summit.logoLibPage, this.logoLocalTotalPages());
      },

      goLogoLibPage(p) {
        const n = Number(p);
        if (!isFinite(n)) return;
        this.summit.logoLibPage = Math.min(Math.max(1, Math.round(n)), this.logoLocalTotalPages());
      },

      logoImgSrc(src) {
        if (!src) return "";
        if (/^(https?:)?\/\//i.test(src) || src.startsWith("data:") || src.startsWith("/")) return src;
        return "/" + src;
      },

      logoRowList(rowNum) {
        return Number(rowNum) === 2 ? this.summit.form.logos.row2 : this.summit.form.logos.row1;
      },

      async addLogoToRow(logo, rowNum) {
        if (!logo || !this.summit.form) return;
        const target = Number(rowNum || this.summit.logoTargetRow || 1);
        const arr = this.logoRowList(target);
        const dup = arr.some((x) => x.src === logo.src || (x.name === (logo.shortName || logo.name) && x.src === logo.src));
        if (dup) {
          this.summit.statusType = "info";
          this.summit.statusText = "「" + (logo.shortName || logo.name) + "」已在第 " + target + " 行中（可左右移动调整位置）";
          return;
        }
        const item = { name: logo.shortName || logo.name, alt: logo.name || logo.fullName || logo.shortName, src: logo.src };
        arr.push(item);
        const addedIdx = arr.length - 1;
        this.summit.statusType = "ok";
        this.summit.statusText = "已将「" + item.name + "」加入第 " + target + " 行（第 " + target + " 行现有 " + arr.length + " 个，点上方「预览详情」可查看双行滚动效果）";

        // 在线候选一经选用入列，自动沉淀到本地永久 Logo 库并把搜索词记为别名，下次本地秒搜
        if (logo.originType === "official" || logo.originType === "web" || String(logo.src || "").indexOf("data/logo-online/") === 0) {
          try {
            const res = await fetch("/api/logo-library/import", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                src: logo.src, name: item.name, fullName: logo.fullName || item.name,
                shortName: logo.shortName || item.name, query: this.summit.logoQuery || item.name
              })
            });
            const d = await res.json();
            if (d && d.ok && d.logo && d.logo.src) {
              this.logoRowList(target)[addedIdx] = Object.assign({}, item, { src: d.logo.src, alt: item.name });
            }
          } catch (e) {
            // 已用缓存路径加入行，缓存文件保留在本地，不影响本次使用
          }
        }
      },

      removeLogoFromRow(rowNum, idx) {
        this.logoRowList(rowNum).splice(idx, 1);
      },

      moveLogoInRow(rowNum, idx, dir) {
        const arr = this.logoRowList(rowNum);
        const to = idx + dir;
        if (to < 0 || to >= arr.length) return;
        const t = arr[idx]; arr[idx] = arr[to]; arr[to] = t;
      },

      moveLogoToOtherRow(fromRow, idx) {
        const fromArr = this.logoRowList(fromRow);
        if (!fromArr[idx]) return;
        const item = fromArr.splice(idx, 1)[0];
        this.logoRowList(Number(fromRow) === 1 ? 2 : 1).push(item);
      },

      clearLogoRow(rowNum) {
        const arr = this.logoRowList(rowNum);
        if (!arr.length) return;
        if (!confirm("确认清空第 " + rowNum + " 行全部 " + arr.length + " 个 Logo？（保存草稿或发布前不会写入正式台账）")) return;
        arr.splice(0, arr.length);
      },

      focusLogoSearchForRow(rowNum) {
        this.summit.logoTargetRow = Number(rowNum) === 2 ? 2 : 1;
        this.$nextTick(() => {
          const el = document.getElementById("summitLogoSearchInput");
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            setTimeout(() => el.focus(), 250);
          }
        });
      },

      logoTotalCountLabel() {
        return this.summit.logoLibraryTotal || this.summit.logoTotal || 0;
      },

      openLogoPreview(lg) {
        this.summit.logoPreviewItem = lg;
        this.summit.logoPreviewOpen = true;
      },

      closeLogoPreview() {
        this.summit.logoPreviewOpen = false;
      },

      chooseLogoFile() {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.onchange = () => {
          const file = input.files && input.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            this.summit.logoCustom.fileDataUrl = reader.result;
            this.summit.logoCustom.fileName = file.name;
          };
          reader.readAsDataURL(file);
        };
        input.click();
      },

      async uploadLogoToLibrary() {
        const c = this.summit.logoCustom;
        if (!c.fullName.trim() && !c.shortName.trim()) {
          this.summit.statusType = "error";
          this.summit.statusText = "上传 Logo 入库请至少填写公司全称或简称";
          return;
        }
        if (!c.fileDataUrl) {
          this.summit.statusType = "error";
          this.summit.statusText = "请先选择一张清晰的 Logo 图片";
          return;
        }
        this.summit.busy = true;
        this.summit.statusText = "正在统一 Logo 尺寸并入库…";
        try {
          const res = await fetch("/api/summit/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              kind: "logo", name: c.fileName || "logo.png", dataUrl: c.fileDataUrl,
              fullName: c.fullName, shortName: c.shortName, aliases: c.aliases
            })
          });
          const d = await res.json();
          if (!d.ok) throw new Error(d.error || "Logo 入库失败");
          this.summit.logoCustom = { fullName: "", shortName: "", aliases: "", fileDataUrl: "", fileName: "", targetRow: c.targetRow };
          this.summit.logoShowCustom = false;
          await this.searchLogoLibrary();
          this.addLogoToRow(d.logo, c.targetRow);
          this.summit.statusType = "ok";
          this.summit.statusText = "新 Logo 已统一为 350×150 并永久入 Logo 库，且已加入第 " + c.targetRow + " 行";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "Logo 入库失败：" + (err && err.message ? err.message : String(err));
        } finally {
          this.summit.busy = false;
        }
      },

      // ---------------- 后台内实时预览（内存中套用 finTpl，不修改任何前台文件） ----------------
      async openSummitPreview() {
        if (!this.summit.form) return;
        this.summit.statusText = "正在生成预览画面…";
        try {
          const html = await this._buildSummitPreviewHtml();
          this.summit.previewHtml = html;
          this.summit.previewOpen = true;
          this.summit.statusText = "预览已生成（与真实前台共用同一渲染逻辑；点「保存并发布」后刷新前台页面即生效）";
          this.summit.statusType = "ok";
        } catch (err) {
          this.summit.statusType = "error";
          this.summit.statusText = "生成预览失败：" + (err && err.message ? err.message : String(err));
        }
      },

      closeSummitPreview() {
        this.summit.previewOpen = false;
        this.summit.previewHtml = "";
      },

      async refreshSummitPreview() {
        if (!this.summit.form) return;
        this.summit.previewHtml = await this._buildSummitPreviewHtml();
      },

      jumpSummitPreview(secKey) {
        const map = { hero: ".hero", speaker: "#speakerZone", stats: ".dsg-stats-block", logos: ".dsg-worlds-biggest" };
        const sel = map[secKey] || ".hero";
        const frame = this.$refs.summitPreviewFrame;
        if (!frame || !frame.contentWindow || !frame.contentDocument) return;
        const el = frame.contentDocument.querySelector(sel);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      },

      openRealSummitFrontend() {
        if (!this.summit.current || !this.summit.current.id) return;
        window.open("https://assiduous-insidious11.github.io/dsg-website/activity.html?id=" + encodeURIComponent(this.summit.current.id), "_blank");
      },

      async _buildSummitPreviewHtml() {
        if (window.DSGSummitRender) {
          const res0 = await fetch("activity.html", { cache: "no-store" });
          const pageText0 = await res0.text();
          const m0 = pageText0.match(/<script type="text\/plain" id="finTpl">([\s\S]*?)<\/script>/);
          if (!m0) throw new Error("未能在模板页中找到 finTpl 年度峰会模板");
          return window.DSGSummitRender.buildSrcdoc(m0[1], this.summit.form, { guardLinks: true, neutralizeLocalHero: true });
        }
        const res = await fetch("activity.html", { cache: "no-store" });
        const pageText = await res.text();
        const m = pageText.match(/<script type="text\/plain" id="finTpl">([\s\S]*?)<\/script>/);
        if (!m) throw new Error("未能在模板页中找到 finTpl 年度峰会模板");
        let tpl = m[1];

        const f = this.summit.form;
        const origMatch = tpl.match(/window\.DSG_DATA = (\{[\s\S]*?\});/);
        const origD = origMatch ? JSON.parse(origMatch[1]) : {};

        const speakers = f.speakers.map((sp) => {
          const name = sp.name || "";
          const tag = sp.tag || sp.company || "";
          const q0 = sp.question || ("› 谁是" + name + "？");
          const q1 = sp.session || "";
          const d0 = sp.intro || "";
          const d1 = sp.topic || "";
          return Object.assign({}, sp, {
            name: name, alt: sp.alt || name, tag: tag,
            questions: [q0, q1],
            descriptions: [d0, d1],
            tagsHtml: "<span></span><span>" + escHtml(tag) + "</span>"
          });
        });

        const mergedD = Object.assign({}, origD, {
          hero: Object.assign({}, origD.hero || {}, f.hero),
          section: Object.assign({}, origD.section || {}, f.section),
          speakers: speakers,
          stats: { backgroundTitle: "参会对象", items: f.stats.items },
          logos: f.logos
        });
        const jsonStr = JSON.stringify(mergedD).replace(/</g, "\\u003c");

        const prepScript = `
(function(){
  window.__dsgSkipLegacySpeakerBind = true;
  var D = window.DSG_DATA;
  var PREP = window.__DSG_PREVIEW_PREP;
  function q(s, r){ return (r || document).querySelector(s); }
  function qa(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function setText(el, v){ if(el) el.textContent = v == null ? '' : String(v); }
  function setAttr(el, k, v){ if(el && v != null) el.setAttribute(k, String(v)); }

  // 嘉宾卡片：克隆原模板完整双槽位卡片，只填字段内容/图片/配色变量/动效标记，DOM 结构与顺序完全固定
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

  // 数字带：按用户实际数量 N 重建等宽槽位并严格居中（中轴对称），字号/间距/odometer 动效全部保留原版
  var statRow = q('.dsg-stats-block .StastMainContianer .row');
  if(statRow && D.stats && D.stats.items){
    var items = D.stats.items.slice(0, 12);
    var tplCol = statRow.children[0];
    if(tplCol && items.length){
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

  // 参会企业两行 Logo：克隆原 .item 结构重建，保留 FiveLogoCarousel / FiveLogoCarousel_II 与反向滚动类名
  function rebuildLogoBox(box, arr){
    if(!box) return;
    if(!arr || !arr.length){ box.innerHTML = ''; return; }
    var first = q('.item', box);
    if(!first) return;
    var frag = document.createDocumentFragment();
    arr.forEach(function(lg){
      var it = first.cloneNode(true);
      var img = q('img', it);
      if(img){ setAttr(img, 'src', lg.src); setAttr(img, 'alt', lg.alt || lg.name || ''); img.removeAttribute('srcset'); }
      frag.appendChild(it);
    });
    box.innerHTML = '';
    box.appendChild(frag);
  }
  rebuildLogoBox(q('.FiveLogoCarousel'), D.logos && D.logos.row1);
  rebuildLogoBox(q('.FiveLogoCarousel_II'), D.logos && D.logos.row2);
})();
`;

        const customCss = `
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
.dsg-logos-carousel .dsg-logo-box{display:flex;align-items:center;justify-content:center}
.dsg-logos-carousel .dsg-logo-box img{width:100%;height:auto;aspect-ratio:7/3;object-fit:contain}
.dsg-stats-block .StastMainContianer .row{display:flex!important;flex-wrap:wrap!important;justify-content:center!important;align-items:stretch;margin-left:0!important;margin-right:0!important}
.dsg-stats-block .StastMainContianer .row > .dsg-stat-col{display:flex;flex-direction:column;justify-content:center}
@media (max-width: 767px){.dsg-stats-block .StastMainContianer .row > .dsg-stat-col{flex:0 0 50%!important;max-width:50%!important}}
</style>`;

        tpl = tpl.replace(/window\.DSG_DATA = \{[\s\S]*?\};/, "window.DSG_DATA = " + jsonStr + ";");
        tpl = tpl.replace('<base target="_top">', '<base href="/" target="_top">');
        tpl = tpl.replace('var KEY = "dsg-hero-data-v1";', 'var KEY = "dsg-hero-preview-ephemeral";');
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

        // 在 window.DSG_DATA 赋值后、原绑定脚本前插入 DOM 预构建脚本
        const closeToken = "@@DSG_CLOSE_SCRIPT@@";
        const injectBlock =
          closeToken + ">\n<script>\nwindow.__DSG_PREVIEW_PREP = " +
          JSON.stringify({ speakers: speakers }).replace(/</g, "\\u003c") +
          ";\n</" + "script>\n<script>\n" + prepScript + "\n</" + "script>\n";

        const dataScriptCloseIdx = tpl.indexOf(closeToken, tpl.indexOf("window.DSG_DATA = "));
        if (dataScriptCloseIdx !== -1) {
          tpl = tpl.slice(0, dataScriptCloseIdx) + injectBlock + tpl.slice(dataScriptCloseIdx + closeToken.length + 1);
        }
        tpl = tpl.replace("</head>", customCss + "\n</head>");

        // 防止预览内点击链接跳走后台页面；拦截按钮默认跳转
        const guardScript = `<script>
document.addEventListener('click', function(e){
  var t = e.target && e.target.closest ? e.target.closest('a') : null;
  if(t && t.getAttribute('href') && t.getAttribute('href') !== '#'){ e.preventDefault(); }
}, true);
</` + "script>";
        tpl = tpl.replace("</body>", guardScript + "\n</body>");

        return tpl.split("@@DSG_CLOSE_SCRIPT@@").join("</" + "script");
      }
    };
  };
})();
