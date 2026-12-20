"use strict";
(() => {
  // src/rehearsal.ts
  var topic = "saygo.invoice-demo.v1";
  var threshold = 8e3;
  var catalog = {
    enter: ["用户", "打开电子发票", 1, "开票资料"],
    period: ["用户", "切换账期", 1, "开票资料"],
    kind: ["用户", "切换抬头类型", 1, "开票资料"],
    profile: ["用户", "更新预填资料", 1, "开票资料"],
    focusTitle: ["用户", "定位发票抬头", 1, "发票抬头"],
    focusTax: ["用户", "定位纳税人识别号", 1, "纳税人识别号"],
    focusEmail: ["用户", "定位接收邮箱", 1, "接收邮箱"],
    title: ["用户", "编辑发票抬头", 1, "发票抬头"],
    tax: ["用户", "编辑识别号", 1, "纳税人识别号"],
    email: ["用户", "编辑接收邮箱", 1, "接收邮箱"],
    help: ["用户", "在账单页启动帮办", 0, "选择账期"],
    assist: ["用户", "请求帮办填表", 1, "开票资料"],
    aiOpen: ["AI", "进入电子发票", 0, "选择账期"],
    aiMonth: ["AI", "选定账期", 1, "开票资料"],
    aiTitle: ["AI", "填写企业抬头", 1, "发票抬头"],
    aiName: ["AI", "填写个人抬头", 1, "发票抬头"],
    aiTax: ["AI", "填写纳税人识别号", 1, "纳税人识别号"],
    aiEmail: ["AI", "填写接收邮箱", 1, "接收邮箱"],
    retained: ["系统", "保留已填写的内容", 1, "开票资料"],
    scoped: ["系统", "已核对指定项，其余由本人填写", 1, "开票资料"],
    missing: ["系统", "指定项缺少预填资料", 1, "开票资料"],
    stopped: ["用户", "停止帮办，保留已填项", 1, "开票资料"],
    badTitle: ["系统", "发票抬头未填", 1, "发票抬头"],
    badTax: ["系统", "识别号缺失或格式有误", 1, "纳税人识别号"],
    badEmail: ["系统", "接收邮箱缺失或格式有误", 1, "接收邮箱"],
    review: ["系统", "资料就绪，等待本人确认", 2, "本人确认"],
    submit: ["用户", "本人确认模拟开票", 2, "本人确认"],
    done: ["系统", "收到模拟开票成功回执", 3, "开票结果"],
    exit: ["用户", "离开开票流程", 3, "离开"]
  };
  var lastCode = (run) => run.marks.at(-1)[0];
  var finished = (r) => ["done", "exit"].includes(lastCode(r));
  var invalid = (code) => code.startsWith("bad");
  var isCode = (v) => typeof v === "string" && Object.hasOwn(catalog, v);
  var maxRuns = 20;
  var maxMarks = 160;
  var Recorder = class {
    runs = [];
    since;
    visible;
    constructor(now, visible) {
      this.since = now;
      this.visible = visible;
    }
    advance(now, visible = this.visible) {
      const current = this.runs[0];
      if (this.visible && current && !finished(current)) current.ms += Math.max(0, now - this.since);
      this.since = now;
      this.visible = visible;
    }
    record(code, now, at) {
      if (!isCode(code)) return;
      this.advance(now);
      let run = this.runs[0];
      if (code === "period" && run && !finished(run) && run.marks.some(([key]) => key !== "enter" && key !== "period")) {
        this.record("exit", now, at);
        this.record("enter", now, at);
        run = this.runs[0];
      }
      if (!run || finished(run)) {
        if (code !== "enter" && code !== "help" && code !== "assist") return;
        run = { at, ms: 0, marks: [] };
        this.runs.unshift(run);
        if (this.runs.length > maxRuns) this.runs.pop();
      }
      if (run.marks.length && lastCode(run) === code) {
        if (!["title", "tax", "email"].includes(code)) return;
        const last = run.marks.at(-1);
        if (run.ms - (last[2] ?? last[1]) < threshold) {
          last[2] = run.ms;
          return;
        }
      }
      if (code === "done" && lastCode(run) !== "submit") return;
      if (code.startsWith("focus") && invalid(lastCode(run))) return;
      if (run.marks.length >= maxMarks) run.marks.splice(1, 1);
      run.marks.push([code, run.ms]);
    }
  };

  // src/demo-bridge.ts
  var currentTime = () => Math.floor(performance.now());
  var clock = new Recorder(currentTime(), !document.hidden);
  var instance = Date.now();
  var seq = 0;
  var updated = instance;
  var screen = null;
  var peer = location.hash === "#from-board" ? window.opener : null;
  var direct = location.protocol === "file:" ? "*" : location.origin;
  var request = topic + ".read";
  var channel;
  try {
    channel = new BroadcastChannel(topic);
  } catch {
  }
  function send(closed = false) {
    clock.advance(currentTime(), !document.hidden && !closed);
    const snapshot = {
      type: topic,
      instance,
      seq: ++seq,
      updated,
      visible: clock.visible,
      closed,
      runs: clock.runs
    };
    channel?.postMessage(snapshot);
    if (peer && !peer.closed) peer.postMessage(snapshot, direct);
    screen?.contentWindow?.postMessage(snapshot, direct);
  }
  channel?.addEventListener("message", (e) => {
    if (e.data === request) send();
  });
  window.addEventListener("message", (e) => {
    if (!e.source || e.origin !== (location.protocol === "file:" ? "null" : location.origin)) return;
    if (e.data === request && (e.source === peer || e.source === screen?.contentWindow)) send();
  });
  Object.assign(window, {
    invoiceDemo: {
      mark(code) {
        updated = Date.now();
        const repeat = clock.runs[0] && lastCode(clock.runs[0]) === code;
        clock.record(code, currentTime(), updated);
        if (!repeat) send();
      },
      reset() {
        updated = Date.now();
        clock.runs = [];
        send();
      }
    }
  });
  document.addEventListener("visibilitychange", () => send());
  window.addEventListener("pagehide", () => send(true));
  window.addEventListener("pageshow", () => send());
  setInterval(() => {
    const r = clock.runs[0];
    if (clock.visible && r && !finished(r)) send();
  }, 500);
  for (const link of document.querySelectorAll('a[href$="insights.html#live"]')) {
    link.href = "insights.html#live";
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.button) return;
      if (peer && !peer.closed) {
        peer.postMessage(topic + ".show", direct);
        peer.focus();
        send();
        e.preventDefault();
        return;
      }
      peer = window.open(link.href, "_blank");
      if (peer) e.preventDefault();
    });
  }
  var toggle = document.querySelector("#stage-link");
  var wide = matchMedia("(min-width: 1024px)");
  function stage() {
    const show = location.hash === "#stage" && wide.matches;
    if (show === !!screen) return;
    document.body.classList.toggle("stage", show);
    if (show) {
      screen = document.createElement("iframe");
      screen.id = "live-screen";
      screen.title = "企业中台 · 实时开票";
      screen.src = "insights.html#screen";
      screen.addEventListener("load", () => send());
      document.body.append(screen);
    } else {
      screen?.remove();
      screen = null;
    }
    const label = show ? "退出同屏" : "同屏演示";
    toggle.querySelector("span").textContent = label;
    toggle.title = label;
    toggle.setAttribute("aria-label", label);
    document.dispatchEvent(new Event("stage-change"));
  }
  toggle.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (!wide.matches) {
      document.getElementById("live-link").click();
      return;
    }
    location.hash = screen ? "" : "stage";
  });
  wide.addEventListener("change", stage);
  window.addEventListener("hashchange", stage);
  stage();
})();
