function dsgApp(page) {
  const chinaDateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date()).reduce((parts, item) => {
    parts[item.type] = item.value;
    return parts;
  }, {});
  const chinaToday = `${chinaDateParts.year}-${chinaDateParts.month}-${chinaDateParts.day}`;
  const archiveCutoffYear = Number(chinaDateParts.year) - 2;
  const defaultEvent = {
    id: "",
    type: "",
    title: "",
    eyebrow: "",
    date: chinaToday,
    time: "",
    city: "",
    venue: "",
    capacity: 0,
    seatsLeft: 0,
    status: "",
    image: "assets/module-events-v2.png",
    summary: "",
    tags: [],
    agenda: []
  };

  return {
    page,
    menuOpen: false,
    typeFilter: "all",
    selectedEvent: null,
    selectedVideo: null,
    dataReady: false,
    dataError: false,
    content: {
      events: [],
      aiCases: [],
      insights: [],
      historicalCases: []
    },
    calendarCursor: `${chinaDateParts.year}-${chinaDateParts.month}-01`,
    form: {
      name: "",
      company: "",
      title: "",
      phone: "",
      email: "",
      interest: ""
    },
    async init() {
      await this.loadContent();
    },
    async loadContent() {
      try {
        const [events, aiCases, insights, historicalCases] = await Promise.all([
          this.fetchJson("data/events.json"),
          this.fetchJson("data/ai-cases.json"),
          this.fetchJson("data/insights.json"),
          this.fetchJson("data/historical-cases.json")
        ]);
        this.content = { events, aiCases, insights, historicalCases };
        this.dataReady = true;
      } catch (error) {
        console.error("DSG content load failed", error);
        this.content = {
          events: window.DSG_DATA?.events || [],
          aiCases: window.DSG_DATA?.aiCases || [],
          insights: window.DSG_DATA?.insights || [],
          historicalCases: []
        };
        this.dataReady = true;
        this.dataError = true;
      }
    },
    async fetchJson(url) {
      const response = await fetch(`${url}?v=20260601-history3`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Failed to load ${url}`);
      return response.json();
    },
    get events() {
      return this.content.events;
    },
    get aiCases() {
      return this.content.aiCases;
    },
    get insights() {
      return this.content.insights;
    },
    get historicalCases() {
      return this.content.historicalCases;
    },
    get summitCases() {
      return this.historicalCases.filter((item) => item.category === "峰会" || item.category === "年度峰会");
    },
    get cityCases() {
      return this.historicalCases.filter((item) => item.category === "城市沙龙");
    },
    get eliteCases() {
      return this.historicalCases.filter((item) => item.category === "精英六人谈");
    },
    get visitCases() {
      return this.historicalCases.filter((item) => item.category === "走进企业");
    },
    recentCasesByCategory(category, limit = 6) {
      return this.historicalCases
        .filter((item) => item.category === category)
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, limit);
    },
    upcomingEventsByType(type) {
      return this.events
        .filter((event) => event.type === type)
        .filter((event) => this.eventPhaseLabel(event) === "未开始")
        .sort((a, b) => new Date(a.date) - new Date(b.date));
    },
    archivedEventsByType(type, limit = 4) {
      return this.events
        .filter((event) => event.type === type)
        .filter((event) => this.eventPhaseLabel(event) === "已存档")
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, limit);
    },
    get filteredEvents() {
      if (this.typeFilter === "all") return this.events;
      return this.events.filter((event) => event.type === this.typeFilter);
    },
    get upcomingFilteredEvents() {
      return this.filteredEvents.filter((event) => this.eventPhaseLabel(event) === "未开始");
    },
    get archivedEventGroups() {
      if (this.typeFilter === "all") return [];
      const archived = this.filteredEvents
        .filter((event) => this.eventPhaseLabel(event) === "已存档")
        .filter((event) => Number(event.date.slice(0, 4)) >= archiveCutoffYear)
        .sort((a, b) => new Date(b.date) - new Date(a.date));
      const groups = archived.reduce((list, event) => {
        const year = event.date.slice(0, 4);
        let group = list.find((item) => item.year === year);
        if (!group) {
          group = { year, events: [] };
          list.push(group);
        }
        group.events.push(event);
        return list;
      }, []);
      return groups;
    },
    get summits() {
      return this.events.filter((event) => event.type === "summit");
    },
    get cityEvents() {
      return this.events.filter((event) => event.type === "city");
    },
    get eliteEvents() {
      return this.events.filter((event) => event.type === "elite");
    },
    get calendarEvents() {
      return [...this.events].sort((a, b) => new Date(a.date) - new Date(b.date));
    },
    get upcomingEvents() {
      return this.calendarEvents.filter((event) => this.eventPhaseLabel(event) === "未开始");
    },
    get currentEvent() {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("id");
      return this.events.find((event) => event.id === id) || this.events[0] || defaultEvent;
    },
    get calendarTitle() {
      return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long" }).format(new Date(this.calendarCursor));
    },
    get monthDays() {
      const cursor = new Date(this.calendarCursor);
      const year = cursor.getFullYear();
      const month = cursor.getMonth();
      const firstDay = new Date(year, month, 1);
      const startOffset = firstDay.getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const cells = [];

      for (let i = 0; i < startOffset; i += 1) {
        cells.push({ blank: true, key: `blank-${i}` });
      }

      for (let day = 1; day <= daysInMonth; day += 1) {
        const date = new Date(year, month, day);
        const iso = this.toISODate(date);
        cells.push({
          blank: false,
          key: iso,
          day,
          iso,
          events: this.events.filter((event) => event.date === iso)
        });
      }

      return cells;
    },
    toISODate(date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    },
    changeMonth(direction) {
      const cursor = new Date(this.calendarCursor);
      cursor.setMonth(cursor.getMonth() + direction);
      cursor.setDate(1);
      this.calendarCursor = this.toISODate(cursor);
    },
    formatDate(date) {
      return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" }).format(new Date(date));
    },
    eventDateLabel(event) {
      return event.dateText || this.formatDate(event.date);
    },
    eventDetailUrl(event) {
      const page = document.documentElement.lang === "en" ? "event-detail-en.html" : "event-detail.html";
      return `${page}?id=${encodeURIComponent(event.id)}`;
    },
    eventPhaseLabel(event) {
      return event.date < chinaToday ? "已存档" : "未开始";
    },
    openRegistration(event) {
      this.selectedEvent = event;
      document.body.classList.add("modal-open");
    },
    closeRegistration() {
      this.selectedEvent = null;
      document.body.classList.remove("modal-open");
    },
    submitRegistration() {
      alert("样板已记录报名意向。正式版本会将报名信息写入后台数据库。");
      this.closeRegistration();
    },
    openVideo(label) {
      this.selectedVideo = label;
      document.body.classList.add("modal-open");
    },
    closeVideo() {
      this.selectedVideo = null;
      document.body.classList.remove("modal-open");
    }
  };
}

document.addEventListener("click", function (event) {
  var link = event.target.closest && event.target.closest(".nav-item > a");
  if (link && link.getAttribute("href") === "#") event.preventDefault();
});
