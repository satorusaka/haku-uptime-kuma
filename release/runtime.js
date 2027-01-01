var __module = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/module.ts
  var module_exports = {};
  __export(module_exports, {
    catalog: () => catalog,
    follow: () => follow,
    history: () => history,
    identify: () => identify,
    message: () => message,
    refresh: () => refresh
  });

  // node_modules/haku-sdk/lib/chunk-M73TU4LD.js
  var sandboxUnavailableModules = [
    "assert",
    "async_hooks",
    "buffer",
    "child_process",
    "cluster",
    "crypto",
    "dgram",
    "diagnostics_channel",
    "dns",
    "domain",
    "events",
    "fs",
    "fs/promises",
    "http",
    "http2",
    "https",
    "inspector",
    "module",
    "net",
    "os",
    "path",
    "perf_hooks",
    "process",
    "querystring",
    "readline",
    "repl",
    "stream",
    "string_decoder",
    "sys",
    "timers",
    "tls",
    "trace_events",
    "tty",
    "url",
    "util",
    "v8",
    "vm",
    "wasi",
    "worker_threads",
    "zlib"
  ];
  var builtins = new RegExp(`^(node:.*|${sandboxUnavailableModules.map((name) => name.replace("/", "\\/")).join("|")})(\\/.*)?$`);
  function defineRuntimeModule(module) {
    return module;
  }

  // node_modules/haku-sdk/lib/extension.js
  function defineCapability(definition) {
    return definition;
  }

  // src/capabilities.ts
  var count = { type: "integer", minimum: 0 };
  var flag = { type: "boolean" };
  var words = (maxLength) => ({ type: "string", maxLength });
  var time = { type: "string", maxLength: 32, nullable: true };
  var reading = { type: "number", nullable: true };
  var object = (properties) => ({ type: "object", required: Object.keys(properties), properties });
  var numbered = (names, maximum) => object(Object.fromEntries(names.map((name) => [name, { type: "integer", minimum: 0, maximum }])));
  var rows = 36;
  var incidentRows = 20;
  var pinned = { small: 2, wide: 3, large: 8 };
  var listChecks = 20;
  var serviceChecks = 30;
  var bars = 40;
  var points = 72;
  var state = { type: "string", maxLength: 12, enum: ["up", "slow", "down", "maintenance", "paused"] };
  var runKinds = { w: 3, d: 6, m: 1 };
  var runNames = Object.entries(runKinds).flatMap(([kind, most]) => Array.from({ length: most }, (_, n) => [`${kind}${n}a`, `${kind}${n}b`]).flat());
  var checkNames = Array.from({ length: serviceChecks }, (_, n) => `b${n}`);
  var overview = defineCapability({
    name: "satorusaka.kuma.overview.v1",
    report: object({
      state,
      up: count,
      down: count,
      total: count,
      words: words(80),
      short: words(80),
      reason: words(80),
      since: time,
      month: words(8),
      // Headline's bars, one for each service, those in trouble first. Over 40 services, a bar stands for more than one.
      bars: object({ down: count, slow: count, all: count }),
      services: { type: "array", maxItems: rows, items: object({
        id: words(16),
        name: words(64),
        state,
        day: words(8),
        since: time,
        checks: numbered(["from", ...runNames], listChecks),
        pinSmall: flag,
        pinWide: flag,
        pinLarge: flag
      }) }
    }),
    actions: {}
  });
  var service = defineCapability({
    name: "satorusaka.kuma.service.v1",
    report: object({
      name: words(64),
      state,
      words: words(16),
      reason: words(80),
      since: time,
      ping: reading,
      day: words(8),
      month: words(8),
      // 0 no check, 1 up, 2 retrying, 3 down, 4 maintenance. The newest is last.
      checks: numbered(checkNames, 4),
      pings: { type: "array", maxItems: points, items: object({ at: words(32), value: reading }) }
    }),
    actions: {}
  });
  var incidents = defineCapability({
    name: "satorusaka.kuma.incidents.v1",
    report: object({
      down: count,
      up: count,
      total: count,
      items: { type: "array", maxItems: incidentRows, items: object({ id: words(32), name: words(64), ongoing: flag, recent: flag, at: words(32), lasted: words(24), reason: words(80) }) }
    }),
    actions: {}
  });

  // src/reports.ts
  var minute = 6e4;
  var iso = (at) => new Date(at).toISOString();
  var zeroes = (names) => Object.fromEntries(names.map((name) => [name, 0]));
  var percent = (share) => typeof share === "number" ? `${Math.floor(share * 1e3 + 1e-6) / 10}%` : "\u2014";
  var httpWords = {
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    408: "Request Timeout",
    429: "Too Many Requests",
    500: "Internal Server Error",
    502: "Bad Gateway",
    503: "Service Unavailable",
    504: "Gateway Timeout"
  };
  var reasons = [
    [/ECONNREFUSED|connection refused/i, "Connection refused"],
    [/certificate has expired|CERT_HAS_EXPIRED/i, "Certificate expired"],
    [/certificate|self.signed|CERT_|ERR_TLS/i, "Certificate problem"],
    [/ENOTFOUND|EAI_AGAIN|ENODATA|unknown host|name or service not known/i, "Address not found"],
    [/EHOSTUNREACH|ENETUNREACH|unreachable/i, "Can\u2019t be reached"],
    [/ECONNRESET|socket hang up|EPIPE/i, "Connection dropped"],
    [/ETIMEDOUT|ESOCKETTIMEDOUT|ECONNABORTED|time[d ]?-?out|AbortSignal/i, "Connection timed out"],
    [/packet loss|bytes of data|^ping /i, "No answer to ping"],
    [/no heartbeat/i, "No heartbeat received"],
    [/keyword/i, "Keyword not found"]
  ];
  function reasonOf(message2) {
    const code = /status code (\d{3})\b/.exec(message2)?.[1];
    if (code) return httpWords[code] ? `${code} ${httpWords[code]}` : `Error ${code}`;
    const known = reasons.find(([pattern]) => pattern.test(message2));
    return known?.[1] ?? (message2.split("\n")[0].trim().slice(0, 80) || "No reason given");
  }
  function active(known, monitor) {
    const seen = /* @__PURE__ */ new Set();
    for (let at = monitor; at && !seen.has(at.id); at = at.parent === null ? void 0 : known.monitors.get(at.parent)) {
      if (!at.active) return false;
      seen.add(at.id);
    }
    return true;
  }
  function inside(known, monitor, group) {
    const seen = /* @__PURE__ */ new Set();
    for (let parent = monitor.parent; parent !== null && !seen.has(parent); parent = known.monitors.get(parent)?.parent ?? null) {
      if (parent === group) return true;
      seen.add(parent);
    }
    return false;
  }
  var lastCheck = (known, id) => known.checks.get(id)?.at(-1);
  function stateOf(known, monitor) {
    if (!active(known, monitor)) return "paused";
    return ["down", "up", "slow", "maintenance"][lastCheck(known, monitor.id)?.status ?? 1] ?? "up";
  }
  function servicesIn(known, group) {
    return [...known.monitors.values()].filter((monitor) => !monitor.group && active(known, monitor) && lastCheck(known, monitor.id) && (group === null || inside(known, monitor, group))).sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  }
  var changeOf = (known, id) => known.changes.findLast((change) => change.id === id) ?? known.lastChange.get(id);
  function sinceOf(known, id, state2) {
    if (state2 === "paused") return null;
    const checks = known.checks.get(id) ?? [];
    if (state2 === "slow") {
      const start = checks.findLastIndex(({ status }) => status !== 2) + 1;
      return checks[start] ? iso(checks[start].at) : null;
    }
    const change = changeOf(known, id);
    return change && change.status === lastCheck(known, id)?.status ? iso(change.at) : null;
  }
  function whyOf(known, id, state2) {
    if (state2 !== "down" && state2 !== "slow") return "";
    const change = state2 === "down" ? changeOf(known, id) : void 0;
    return change?.status === 0 ? change.reason : lastCheck(known, id)?.reason ?? "";
  }
  function runsOf(checks) {
    const last = checks.slice(-listChecks);
    const from = listChecks - last.length;
    const out = { from, ...zeroes(runNames) };
    for (const [kind, status] of [["w", 2], ["d", 0], ["m", 3]]) {
      const found = [];
      last.forEach((check, index) => {
        if (check.status !== status) return;
        const run = found.at(-1);
        if (run?.[1] === from + index) run[1]++;
        else found.push([from + index, from + index + 1]);
      });
      found.slice(-runKinds[kind]).forEach(([start, end], n) => {
        out[`${kind}${n}a`] = start;
        out[`${kind}${n}b`] = end;
      });
    }
    return out;
  }
  var rank = { down: 0, slow: 1, maintenance: 2, up: 3, paused: 4 };
  var average = (shares) => {
    const read = shares.filter((share) => typeof share === "number");
    return read.length ? read.reduce((sum, share) => sum + share, 0) / read.length : null;
  };
  function overviewReport(known, group) {
    const all = servicesIn(known, group).map((monitor) => ({ monitor, state: stateOf(known, monitor) }));
    const inOrder = [...all].sort((a, b) => rank[a.state] - rank[b.state]);
    const count2 = (state3) => all.filter((service2) => service2.state === state3).length;
    const [down, slow] = [count2("down"), count2("slow")];
    const first = inOrder[0];
    const state2 = down ? "down" : slow ? "slow" : "up";
    const [many, word] = down ? [down, "down"] : [slow, "retrying"];
    const name = first?.monitor.name.slice(0, 64) ?? "";
    const scale = Math.min(1, bars / Math.max(1, all.length));
    const [downBars, slowBars] = [Math.ceil(down * scale), Math.ceil(slow * scale)];
    return {
      state: state2,
      up: count2("up"),
      down,
      total: all.length,
      words: !all.length ? "No services" : state2 === "up" ? "All up" : many === 1 ? `${name} is ${word}` : `${many} services ${word}`,
      short: !all.length ? "No services" : state2 === "up" ? "All up" : many === 1 ? `${name} is ${word}` : `${many} ${word}`,
      reason: first && state2 !== "up" ? many === 1 ? whyOf(known, first.monitor.id, first.state) : inOrder.slice(0, many).map(({ monitor }) => monitor.name).join(", ").slice(0, 80) : "",
      since: first && state2 !== "up" && many === 1 ? sinceOf(known, first.monitor.id, first.state) : null,
      month: percent(average(all.map(({ monitor }) => known.uptime.get(monitor.id)?.month))),
      bars: { down: downBars, slow: slowBars, all: Math.min(bars, all.length) },
      services: inOrder.slice(0, rows).map(({ monitor, state: state3 }, index) => {
        const trouble = state3 === "down" || state3 === "slow";
        return {
          id: monitor.id.slice(0, 16),
          name: monitor.name.slice(0, 64),
          state: state3,
          day: percent(known.uptime.get(monitor.id)?.day),
          since: trouble ? sinceOf(known, monitor.id, state3) : null,
          checks: runsOf(known.checks.get(monitor.id) ?? []),
          pinSmall: trouble && index < pinned.small,
          pinWide: trouble && index < pinned.wide,
          pinLarge: trouble && index < pinned.large
        };
      })
    };
  }
  var stateWords = { up: "Up", slow: "Retrying", down: "Down", maintenance: "Maintenance", paused: "Paused" };
  function serviceReport(known, monitor) {
    const state2 = stateOf(known, monitor);
    const checks = known.checks.get(monitor.id) ?? [];
    if (!checks.length && state2 !== "paused") return null;
    const uptime = known.uptime.get(monitor.id);
    const shown = checks.slice(-serviceChecks);
    return {
      name: monitor.name.slice(0, 64),
      state: state2,
      words: stateWords[state2],
      reason: whyOf(known, monitor.id, state2),
      since: sinceOf(known, monitor.id, state2),
      ping: state2 === "up" ? checks.at(-1)?.ping ?? null : null,
      day: percent(uptime?.day),
      month: percent(uptime?.month),
      checks: { ...zeroes(checkNames), ...Object.fromEntries(shown.map(({ status }, index) => [`b${serviceChecks - shown.length + index}`, [3, 1, 2, 4][status] ?? 0])) },
      pings: (known.charts.get(monitor.id)?.points ?? []).map(({ at, ping }) => ({ at: iso(at), value: ping }))
    };
  }
  function sensorReports(known, monitor) {
    const state2 = stateOf(known, monitor);
    const check = lastCheck(known, monitor.id);
    return {
      state: check || state2 === "paused" ? { state: state2, label: stateWords[state2], active: state2 === "paused" ? null : state2 === "up" } : null,
      number: state2 === "up" && typeof check?.ping === "number" ? { value: check.ping, unit: "ms", digits: 0 } : null
    };
  }
  function stepped(raw, start, end, step) {
    const sums = Array.from({ length: Math.ceil((end - start) / step) }, () => ({ total: 0, up: 0, seen: false }));
    for (const { up, avgPing, timestamp } of raw) {
      const sum = sums[Math.floor((timestamp * 1e3 - start) / step)];
      if (!sum) continue;
      sum.seen = true;
      if (up > 0 && typeof avgPing === "number") {
        sum.up += up;
        sum.total += avgPing * up;
      }
    }
    const [first, last] = [sums.findIndex(({ seen }) => seen), sums.findLastIndex(({ seen }) => seen)];
    if (first < 0) return [];
    return sums.map(({ total, up }, index) => ({ at: start + index * step, ping: up ? Math.round(total / up * 10) / 10 : null })).slice(first, last + 1);
  }
  function chartPoints(raw, now) {
    const step = 24 * 60 * minute / points;
    const end = Math.ceil(now / step) * step;
    return stepped(raw, end - points * step, end, step);
  }
  var lasted = (time3) => {
    const minutes = Math.floor(time3 / minute);
    if (minutes < 1) return `${Math.max(1, Math.round(time3 / 1e3))} sec`;
    const [days, hours] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24];
    if (days) return hours ? `${days} d ${hours} h` : `${days} d`;
    return hours ? minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h` : `${minutes} min`;
  };
  function incidentsReport(known, group, now) {
    const services = new Map(servicesIn(known, group).map((monitor) => [monitor.id, monitor]));
    const open = /* @__PURE__ */ new Map();
    const found = [];
    for (const change of known.changes) {
      if (!services.has(change.id)) continue;
      const start = open.get(change.id);
      if (change.status === 0) {
        if (!start) open.set(change.id, change);
      } else if (start) {
        found.push({ change: start, end: change.at });
        open.delete(change.id);
      }
    }
    for (const id of services.keys()) {
      const change = open.get(id) ?? known.lastChange.get(id);
      if (change?.status === 0 && lastCheck(known, id)?.status === 0) found.push({ change, end: null });
    }
    const states = [...services.values()].map((monitor) => stateOf(known, monitor));
    return {
      down: states.filter((state2) => state2 === "down").length,
      up: states.filter((state2) => state2 === "up").length,
      total: services.size,
      items: found.sort((a, b) => b.change.at - a.change.at).slice(0, incidentRows).map(({ change, end }) => ({
        id: `${change.id}-${change.at}`.slice(0, 32),
        name: services.get(change.id).name.slice(0, 64),
        ongoing: end === null,
        recent: now - change.at < 6 * 24 * 60 * minute,
        at: iso(change.at),
        lasted: end === null ? "" : lasted(end - change.at),
        reason: change.reason
      }))
    };
  }

  // src/kuma.ts
  var connection = "kuma";
  var path = "/socket.io/?EIO=4&transport=";
  var keptChecks = 30;
  var server = (ctx) => new URL(ctx.settings.address.includes("://") ? ctx.settings.address : `http://${ctx.settings.address}`).origin;
  var headers = (ctx, takesKey) => takesKey ? { authorization: `Bearer ${ctx.secret(ctx.settings.version ? "key" : "password")}` } : {};
  async function takesApiKey(ctx) {
    const answer = await ctx.fetch(`${server(ctx)}/api/monitors`);
    const takesKey = answer.status === 401 && (await answer.text()).startsWith('{"ok":false');
    const { version } = ctx.settings;
    if (version === "2" && takesKey) throw new Error("This is Uptime Kuma 3. Choose version 3, which signs in with an API key.");
    if (version === "3" && !takesKey) throw new Error("Uptime Kuma didn\u2019t ask for an API key. Turn on API and MCP in its General settings, or choose version 2.");
    return takesKey;
  }
  var login = (ctx) => `["login",{"username":${JSON.stringify(ctx.settings.username)},"password":"${ctx.secret("password")}","token":""}]`;
  function refusal({ msg, tokenRequired }) {
    if (tokenRequired) return "This account uses two-factor sign-in, which Haku can\u2019t do. Use an account without it.";
    if (msg === "authIncorrectCreds") return "Uptime Kuma didn\u2019t accept this user name and password.";
    if (msg?.startsWith("Too frequently")) return "Uptime Kuma is limiting sign-ins. Try again in a minute.";
    return "Uptime Kuma refused the sign-in.";
  }
  var keyRefused = "Uptime Kuma 3 didn\u2019t accept this API key. Check the key, and that API and MCP is on in its General settings.";
  var time2 = (text) => Date.parse(/[TZ]/.test(text) ? text : `${text.replace(" ", "T")}Z`);
  var checkOf = (raw) => ({ status: Number(raw.status), ping: typeof raw.ping === "number" ? raw.ping : null, reason: Number(raw.status) === 1 ? "" : reasonOf(String(raw.msg ?? "")), at: time2(raw.time) });
  var changeOf2 = (id, raw) => ({ id: String(id), status: Number(raw.status), reason: Number(raw.status) === 0 ? reasonOf(String(raw.msg ?? "")) : "", at: time2(raw.time) });
  var monitorOf = (id, raw) => ({ id, name: String(raw.name ?? "").trim() || `Monitor ${id}`, parent: raw.parent == null ? null : String(raw.parent), group: raw.type === "group", active: Boolean(raw.active), weight: Number(raw.weight) || 0 });
  var monitorsOf = (list) => new Map(Object.entries(list).map(([id, raw]) => [id, monitorOf(id, raw)]));
  async function readMonitors(ctx) {
    const url = `${server(ctx)}${path}polling`;
    const takesKey = await takesApiKey(ctx);
    const sent2 = headers(ctx, takesKey);
    const hello = await ctx.fetch(url, { headers: sent2 });
    const location = hello.headers.location;
    if (hello.status >= 300 && hello.status < 400 && location) throw new Error(`This address forwards to another. Use ${new URL(location, server(ctx)).origin} instead.`);
    const sid = /^0(\{.*\})$/s.exec(hello.ok ? await hello.text() : "")?.[1];
    if (!sid) throw new Error("There\u2019s no Uptime Kuma at this address.");
    const session = `${url}&sid=${encodeURIComponent(JSON.parse(sid).sid)}`;
    const post = (body) => ctx.fetch(session, { method: "POST", headers: { ...sent2, "content-type": "text/plain;charset=UTF-8" }, body });
    await post("40");
    let signingIn = false;
    try {
      const until = ctx.now() + 1e4;
      for (let polls = 0; polls < 100 && ctx.now() < until; polls++) {
        const poll = ctx.fetch(session, { headers: sent2 });
        const answer = await (signingIn ? Promise.race([poll, new Promise((resolve) => {
          setTimeout(resolve, 7e3);
        })]) : poll);
        if (!answer) throw new Error("Uptime Kuma 3 needs an API key. Turn on API and MCP in its General settings, then add a key.");
        if (!answer.ok) throw new Error(signingIn ? 'Uptime Kuma couldn\u2019t read the sign-in. A password with " or \\ in it doesn\u2019t work yet.' : `Uptime Kuma answered ${answer.status}.`);
        for (const packet of (await answer.text()).split("")) {
          if (packet === "2") await post("3");
          else if (packet.startsWith("430")) {
            const [result] = JSON.parse(packet.slice(3));
            if (!result.ok) throw new Error(refusal(result));
          } else if (packet.startsWith("42")) {
            const [name, value] = JSON.parse(packet.slice(2));
            if (name === "monitorList") return monitorsOf(value);
            if (name === "loginRequired") {
              if (takesKey) throw new Error(keyRefused);
              signingIn = true;
              await post(`420${login(ctx)}`);
            }
          }
        }
        if (signingIn) await new Promise((resolve) => {
          setTimeout(resolve, 100);
        });
      }
    } finally {
      void post("41").catch(() => {
      });
    }
    throw new Error("Uptime Kuma didn\u2019t send its monitors.");
  }
  function createFollower() {
    const fresh = () => ({ monitors: /* @__PURE__ */ new Map(), checks: /* @__PURE__ */ new Map(), uptime: /* @__PURE__ */ new Map(), changes: [], lastChange: /* @__PURE__ */ new Map(), charts: /* @__PURE__ */ new Map() });
    let known = fresh();
    let ready = false;
    let opened = false;
    let reconnected = false;
    let listed2 = false;
    let sendsLatestOnly = false;
    let latest = false;
    let stats = false;
    let takesKey = false;
    let next = 0;
    let answers = /* @__PURE__ */ new Map();
    let waiting = [];
    const send = (ctx, text) => ctx.connections.send(connection, text);
    function forget() {
      reconnected = true;
      const { monitors, charts, lastChange } = known;
      known = { ...fresh(), monitors, charts, lastChange };
      ready = listed2 = latest = stats = false;
      giveUp();
    }
    function giveUp() {
      for (const answer of answers.values()) answer({ ok: false });
      answers = /* @__PURE__ */ new Map();
    }
    function ask(ctx, name, ...args) {
      return new Promise((resolve) => {
        const id = next++;
        answers.set(id, resolve);
        Promise.resolve(send(ctx, `42${id}${JSON.stringify([name, ...args])}`)).catch(() => {
          answers.delete(id);
          resolve({ ok: false });
        });
      });
    }
    function becomeReady(changed) {
      if (ready) return;
      ready = changed.ready = true;
      for (const resolve of waiting.splice(0)) resolve();
    }
    function hear(ctx, name, args, changed) {
      const [first] = args;
      switch (name) {
        case "loginRequired":
          if (takesKey) return void ctx.log("error", keyRefused);
          answers.set(next, (answer) => {
            if (answer.ok) becomeReady(changed);
            else ctx.log("error", refusal(answer));
          });
          void send(ctx, `42${next++}${login(ctx)}`);
          return;
        case "monitorList":
          known.monitors = monitorsOf(first);
          listed2 = changed.list = true;
          return;
        case "updateMonitorIntoList":
          for (const [id, monitor] of monitorsOf(first)) {
            known.monitors.set(id, monitor);
            changed.services.add(id);
          }
          changed.list = true;
          return;
        case "deleteMonitorFromList":
          known.monitors.delete(String(first));
          known.checks.delete(String(first));
          changed.services.add(String(first));
          changed.list = true;
          return;
        // Version 3 sends the rest a few seconds later, unless it hears that the list is on screen.
        case "statusPageList":
          if (!ready) void send(ctx, '42["dashboardRendered"]');
          return;
        case "heartbeatList": {
          const [, list, whole2] = args;
          const id = String(first);
          known.checks.set(id, [...whole2 ? [] : known.checks.get(id) ?? [], ...list.slice(-keptChecks).map(checkOf)].slice(-keptChecks));
          changed.services.add(id);
          return;
        }
        case "heartbeatLists":
          sendsLatestOnly = latest = true;
          for (const [id, list] of Object.entries(first)) known.checks.set(id, list.map(checkOf));
          if (stats) becomeReady(changed);
          return;
        case "stats":
          for (const [id, numbers] of Object.entries(first)) {
            known.uptime.set(id, { day: numbers.uptime24, month: numbers.uptime720 });
            changed.services.add(id);
          }
          stats = true;
          if (latest) becomeReady(changed);
          return;
        case "uptime": {
          const [, period, share] = args;
          const uptime = known.uptime.get(String(first)) ?? {};
          if (Number(period) === 24) uptime.day = share;
          if (Number(period) === 720) uptime.month = share;
          known.uptime.set(String(first), uptime);
          return;
        }
        case "heartbeat": {
          const id = String(first.monitorID);
          known.checks.set(id, [...known.checks.get(id) ?? [], checkOf(first)].slice(-keptChecks));
          if (first.important) known.changes.push(changeOf2(id, first));
          if (first.stats) known.uptime.set(id, { day: first.stats.uptime24, month: first.stats.uptime720 });
          changed.services.add(id);
          return;
        }
      }
    }
    return {
      get known() {
        return known;
      },
      get ready() {
        return ready;
      },
      /** Whether the monitors came over the connection, so they are current. */
      get listed() {
        return listed2;
      },
      get reconnected() {
        return reconnected;
      },
      /** Version 3 sends only each service's latest check, and has the ones before for the asking. */
      get sendsLatestOnly() {
        return sendsLatestOnly;
      },
      async open(ctx) {
        if (opened) return;
        takesKey = await takesApiKey(ctx);
        await ctx.connections.open(connection, `${server(ctx).replace(/^http/, "ws")}${path}websocket`, { headers: headers(ctx, takesKey), skipLarge: true });
        opened = true;
      },
      /** Keeps the list read over plain requests until the connection sends its own. */
      setMonitors(monitors) {
        if (!listed2) known.monitors = monitors;
      },
      ask,
      /** Waits until everything Uptime Kuma sends after signing in is here. */
      async untilReady() {
        if (ready) return;
        await Promise.race([new Promise((resolve) => {
          waiting.push(resolve);
        }), new Promise((resolve) => {
          setTimeout(resolve, 9e3);
        })]);
        if (!ready) throw new Error("Still waiting for Uptime Kuma.");
      },
      async hearAll(ctx, events) {
        const changed = { services: /* @__PURE__ */ new Set(), list: false, ready: false };
        for (const event of events) {
          if (event.type === "closed") forget();
          else if (event.type === "skipped") {
            if (ready) giveUp();
          } else if (event.type === "dropped") {
            forget();
            await ctx.connections.close(connection);
            opened = false;
            await this.open(ctx);
          } else if (event.type === "message") {
            const text = String(event.data);
            if (text === "2") void send(ctx, "3");
            else if (text.startsWith("0")) void send(ctx, "40");
            else if (text.startsWith("43")) {
              const [, id, body] = /^43(\d+)(.*)$/s.exec(text) ?? [];
              const answer = answers.get(Number(id));
              answers.delete(Number(id));
              answer?.(JSON.parse(body)[0]);
            } else if (text.startsWith("42")) {
              const [name, ...args] = JSON.parse(text.slice(2));
              hear(ctx, name, args, changed);
            }
          }
        }
        if (!ready && known.monitors.size && [...known.monitors.keys()].every((id) => known.checks.has(id)) && known.uptime.size) becomeReady(changed);
        return changed;
      }
    };
  }

  // src/module.ts
  var whole = "server";
  var changesRead = 200;
  var quietMs = 5e3;
  var chartMs = 10 * 6e4;
  var kuma = createFollower();
  var used = /* @__PURE__ */ new Set();
  var listed = "";
  var asked = /* @__PURE__ */ new Map();
  var sent = /* @__PURE__ */ new Map();
  var late = /* @__PURE__ */ new Set();
  var signature = () => JSON.stringify([...kuma.known.monitors.values()].map(({ id, name, parent, group }) => [id, name, parent, group]));
  var groupOf = (key) => key === whole ? null : key;
  var isList = (key) => key === whole || kuma.known.monitors.get(key)?.group === true;
  var answered = 0;
  function once(name, work) {
    const running = asked.get(name);
    if (running) return running;
    const from = asked;
    const started = work().then((kept) => {
      if (kept) answered++;
      else from.delete(name);
    });
    asked.set(name, started);
    return started;
  }
  var busy = 0;
  var queue = [];
  async function inTurn(work) {
    if (busy >= 4) await new Promise((resolve) => {
      queue.push(resolve);
    });
    busy++;
    try {
      return await work();
    } finally {
      busy--;
      queue.shift()?.();
    }
  }
  var readChanges = (ctx) => once("changes", async () => {
    const { known } = kuma;
    const answer = await kuma.ask(ctx, "monitorImportantHeartbeatListPaged", null, 0, changesRead);
    if (!answer.ok) return false;
    const read = answer.data.map((raw) => changeOf2(raw.monitorID, raw)).reverse();
    const has = new Set(read.map(({ id, at }) => `${id} ${at}`));
    known.changes = [...read, ...known.changes.filter(({ id, at }) => !has.has(`${id} ${at}`))];
    return true;
  });
  var readLastChange = async (ctx, id) => {
    const { known } = kuma;
    if (known.lastChange.has(id) || known.changes.some((change) => change.id === id)) return;
    await once(`change ${id}`, async () => {
      const answer = await kuma.ask(ctx, "monitorImportantHeartbeatListPaged", Number(id), 0, 1);
      if (answer.ok && answer.data[0]) known.lastChange.set(id, changeOf2(id, answer.data[0]));
      return answer.ok;
    });
  };
  var readChecks = async (ctx, id) => {
    if (!kuma.sendsLatestOnly) return;
    const { known } = kuma;
    await once(`checks ${id}`, async () => {
      const answer = await inTurn(() => kuma.ask(ctx, "getHeartbeatHistory", Number(id)));
      if (!answer.ok) return false;
      const read = answer.data.map(checkOf);
      const newest = read.at(-1)?.at ?? 0;
      known.checks.set(id, [...read, ...(known.checks.get(id) ?? []).filter(({ at }) => at > newest)].slice(-30));
      return true;
    });
  };
  async function readChart(ctx, id) {
    const { known } = kuma;
    const chart = known.charts.get(id);
    if (chart && ctx.now() - chart.at < chartMs) return;
    const name = `chart ${id}`;
    await once(name, async () => {
      const answer = await inTurn(() => kuma.ask(ctx, "getMonitorChartData", Number(id), 24));
      if (answer.ok) known.charts.set(id, { at: ctx.now(), points: chartPoints(answer.data, ctx.now()) });
      return answer.ok;
    });
    asked.delete(name);
  }
  async function complete(ctx, key) {
    await readChanges(ctx);
    if (!isList(key)) return void await Promise.all([readChecks(ctx, key), readLastChange(ctx, key), readChart(ctx, key)]);
    const services = servicesIn(kuma.known, groupOf(key));
    const trouble = services.filter(({ id }) => lastCheck(kuma.known, id)?.status !== 1);
    await Promise.all([.../* @__PURE__ */ new Set([...trouble, ...services])].slice(0, rows).map(({ id }) => readChecks(ctx, id)));
    await Promise.all(trouble.slice(0, rows).map(({ id }) => readLastChange(ctx, id)));
  }
  var completeLater = async (ctx, key) => {
    const before = answered;
    await complete(ctx, key);
    if (answered !== before) late.add(key);
  };
  var statesOf = (key) => servicesIn(kuma.known, groupOf(key)).map((monitor) => `${monitor.id}${stateOf(kuma.known, monitor)}`).join(" ");
  function reportsFor(ctx, key) {
    const { known } = kuma;
    if (isList(key)) {
      sent.set(key, { at: ctx.now(), states: statesOf(key) });
      return [
        { key, capability: overview.name, value: overviewReport(known, groupOf(key)) },
        { key, capability: incidents.name, value: incidentsReport(known, groupOf(key), ctx.now()) }
      ];
    }
    const monitor = known.monitors.get(key);
    const sensors = monitor ? sensorReports(known, monitor) : void 0;
    return [
      { key, capability: service.name, value: monitor ? serviceReport(known, monitor) : null },
      { key, capability: "sensor.state.v1", value: sensors?.state ?? null },
      { key, capability: "sensor.number.v1", value: sensors?.number ?? null }
    ];
  }
  var { identify, catalog, follow, refresh, message, history } = defineRuntimeModule({
    async identify(ctx) {
      const { type } = await (await ctx.fetch(`${server(ctx)}/api/entry-page`)).json();
      if (type === "setup-database") throw new Error("Finish setting up Uptime Kuma first.");
      return type === "entryPage" || type === "statusPageMatchedDomain" ? "Uptime Kuma" : null;
    },
    async catalog(ctx) {
      if (!kuma.ready || !kuma.listed) kuma.setMonitors(await readMonitors(ctx));
      await kuma.open(ctx);
      listed = signature();
      const listCapabilities = [overview.name, incidents.name];
      const monitors = [...kuma.known.monitors.values()].sort((a, b) => Number(b.group) - Number(a.group) || b.weight - a.weight || a.name.localeCompare(b.name));
      return [
        { key: whole, label: "Uptime Kuma", icon: "monitor_heart", order: 0, capabilities: listCapabilities },
        ...monitors.map(({ id, name, group }, index) => ({
          key: id,
          label: name.slice(0, 120),
          icon: group ? "folder" : "language",
          order: index + 1,
          partOf: whole,
          capabilities: group ? listCapabilities : [service.name, "sensor.state.v1", "sensor.number.v1"]
        }))
      ];
    },
    follow(_ctx, keys) {
      used = new Set(keys);
    },
    async refresh(ctx, keys) {
      await kuma.untilReady();
      const work = keys.map((key) => completeLater(ctx, key));
      await Promise.race([Promise.all(work), new Promise((resolve) => {
        setTimeout(resolve, 5e3);
      })]);
      for (const key of keys) late.delete(key);
      return keys.flatMap((key) => reportsFor(ctx, key));
    },
    async message(ctx, events) {
      const before = kuma.known;
      const changed = await kuma.hearAll(ctx, events);
      if (kuma.known !== before) {
        asked = /* @__PURE__ */ new Map();
        sent = /* @__PURE__ */ new Map();
        late.clear();
      }
      for (let turn = 0; turn < 5; turn++) await void 0;
      if (!kuma.ready) return [];
      if (changed.ready ? !kuma.listed && kuma.reconnected || signature() !== listed : changed.list && signature() !== listed) await ctx.resources.reload();
      const due = [...used].filter((key) => {
        if (late.delete(key)) return true;
        if (!isList(key)) return changed.services.has(key);
        const last = sent.get(key);
        return last && (ctx.now() - last.at >= quietMs || changed.services.size > 0 && statesOf(key) !== last.states);
      });
      for (const key of due) void completeLater(ctx, key);
      return due.flatMap((key) => reportsFor(ctx, key));
    },
    async history(ctx, { key, window, resolution, maxItems }) {
      if (isList(key)) return null;
      await kuma.untilReady();
      const [start, end] = [Date.parse(window.start), Date.parse(window.end)];
      const hours = Math.ceil((end - start) / 36e5);
      const answer = await kuma.ask(ctx, "getMonitorChartData", Number(key), hours);
      if (!answer.ok) throw new Error("Uptime Kuma didn\u2019t send the response times.");
      const minutes = resolution === "hour" || hours > 24 ? 60 : Math.max(1, Math.ceil((end - start) / 6e4 / maxItems));
      const samples = stepped(answer.data, start, end, minutes * 6e4).slice(-maxItems).map(({ at, ping }) => ({ at: new Date(at).toISOString(), value: ping }));
      const now = new Date(ctx.now()).toISOString();
      return { unit: "ms", samples, coverage: samples.length ? [{ start: samples[0].at, end: window.end < now ? window.end : now }] : [], asOf: now, freshUntil: new Date(ctx.now() + 6e4).toISOString() };
    }
  });
  return __toCommonJS(module_exports);
})();
