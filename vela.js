"use strict";
/* ---------- connection ---------- */
const link = JSON.parse(document.getElementById("link").textContent) || {};
document.getElementById("link").remove();
const key = link.key || "",
  server = `http://127.0.0.1:${new URL(link.url || "http://127.0.0.1:49374").port}`;

// On Windows OpenCode takes C:/a/b and answers C:\a\b. The page uses only the first form.
const WINDOWS = /^[A-Z]:/i.test(link.here || "");
const slashes = (k, v) =>
  WINDOWS &&
  typeof v === "string" &&
  /^(path|file|directory|canonical)$/.test(k)
    ? v.replaceAll("\\", "/")
    : v;

const $ = (id) => document.getElementById(id);
$("skips").hidden = !link.skip;
const view = $("view");
const state = {
  folder: "",
  task: "",
  agents: [],
  models: [],
  gemini: [],
  home: "",
  running: false,
  timer: 0,
  tick: 0,
  acc: { claude: {}, openai: {}, google: {} },
  used: {},
  cost: {},
  limits: {},
  services: [],
  runs: [],
  ways: [],
  saved: {},
  how: "",
  look: "lead",
  tab: "",
  plan: null,
  kin: {},
  tabs: {},
  folders: [],
  last: {},
  drafts: {},
  pics: {},
  notes: {},
  cards: {},
  alive: new Map(),
  picking: null,
  list: null,
  talks: {},
  rang: new Set(),
  worked: new Map(),
  halted: new Set(),
  conf: {
    researcher: "gemini-4-neon-medium",
    reviewer: "gemini-4-neon-high",
    coder: "other",
    "coder-backup": "other",
    helper: "other",
  },
};
// Everything shown goes through here as plain text, never as HTML.
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" || k.includes("-") || k === "for" || k === "role")
      el.setAttribute(k, v);
    else el[k === "class" ? "className" : k] = v;
  }
  el.append(
    ...kids.flat().filter((x) => x !== null && x !== undefined && x !== false),
  );
  return el;
}

const auth = () => ({
  Authorization: "Basic " + btoa("opencode:" + key),
});
async function api(method, path, { query, body, raw, dir, plain, whole } = {}) {
  const q = new URLSearchParams(query);
  if (dir) q.set("location[directory]", dir);
  let r;
  try {
    r = await fetch(`${server}/api${path}${q.size ? "?" + q : ""}`, {
      method,
      headers: {
        ...auth(),
        ...(body
          ? { "Content-Type": "application/json" }
          : raw !== undefined
            ? { "Content-Type": "application/octet-stream" }
            : {}),
      },
      body: raw ?? (body && JSON.stringify(body)),
    });
  } catch {
    throw new Error(
      "OpenCode is not answering. Double-click “Vela” to start it again.",
    );
  }
  if (r.status === 401)
    throw new Error(
      "The key is no longer valid. Close this page and double-click “Vela”.",
    );
  const text = await r.text();
  if (plain && r.ok) return text;
  let data;
  try {
    data = text ? JSON.parse(text, slashes) : null;
  } catch {
    data = null;
  }
  if (!r.ok)
    throw Object.assign(
      new Error(
        data?.message ||
          data?.data?.message ||
          `OpenCode refused this (${r.status}).`,
      ),
      { reason: data?.reason },
    );
  return data && !whole && !Array.isArray(data) && "data" in data
    ? data.data
    : data;
}
function alertUser(message) {
  $("alert").hidden = !message;
  $("alert").firstElementChild.textContent = message || "";
}
$("alert").lastElementChild.onclick = () => alertUser("");
// Runs an action, blocks double clicks, and shows any problem.
const act = (fn) => async (e) => {
  const b = e?.currentTarget;
  if (b) b.disabled = true;
  try {
    alertUser("");
    await fn(e);
  } catch (x) {
    alertUser(x.message);
  } finally {
    if (b?.isConnected) b.disabled = false;
  }
};

/* ---------- words ---------- */
const ROLES = {
  lead: {
    name: "Lead",
    c: "--lead",
    job: "Asks you questions, plans, and hands out the work.",
  },
  researcher: {
    name: "Researcher",
    c: "--researcher",
    job: "Finds current facts on the web, with sources.",
  },
  "researcher-backup": { name: "Researcher", c: "--researcher" },
  coder: {
    name: "Coder",
    c: "--coder",
    job: "Writes and fixes the code.",
  },
  "coder-backup": { name: "Backup coder", c: "--coder" },
  reviewer: {
    name: "Reviewer",
    c: "--reviewer",
    job: "Checks the code and cannot change files.",
  },
  "reviewer-backup": { name: "Reviewer", c: "--reviewer" },
  helper: {
    name: "Helper",
    c: "--helper",
    job: "Finds files and writes documentation.",
  },
};
const LANES = [
  ["lead", ["lead"]],
  ["researcher", ["researcher", "researcher-backup"]],
  ["coder", ["coder", "coder-backup"]],
  ["reviewer", ["reviewer", "reviewer-backup"]],
  ["helper", ["helper"]],
];
const role = (id) =>
  ROLES[id] || {
    name: id ? id[0].toUpperCase() + id.slice(1) : "Agent",
    c: "--soft",
  };
const base = (p) => p.replace(/\/+$/, "").split("/").pop() || p;
// Gemini works through a command that the lead runs. This tells which job such a command does.
const outside = (t) => {
  const m =
    t.name === "shell" &&
    (t.state?.input?.command || "").match(
      /gemini-(?:(review|research)\b|work\s+(coder-backup|coder|helper)\b)/,
    );
  return m ? m[2] || m[1] + "er" : "";
};
const cut = (s, n) =>
  (s = String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()).length > n
    ? s.slice(0, n - 1) + "…"
    : s;
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
function step(t, now) {
  const i = t.state?.input || {},
    file = base(i.path || i.filePath || "");
  if (outside(t))
    return outside(t) === "reviewer"
      ? "Asked for a review"
      : outside(t) === "researcher"
        ? cut(
            "Asked for research: " +
              ((i.command || "").match(
                /gemini-research\s+['"]?([^'"]+)/,
              )?.[1] || ""),
            160,
          )
        : `Handed over to the ${role(outside(t)).name.toLowerCase()} (Gemini)`;
  const words = {
    read: ["reading", "Read", file || "a file"],
    write: ["writing", "Wrote", file || "a file"],
    edit: ["changing", "Changed", file || "a file"],
    patch: ["changing files", "Changed files", ""],
    shell: ["running", "Ran", cut(i.command, 90) || "a command"],
    glob: ["looking for files", "Looked for files", i.pattern],
    grep: ["searching for", "Searched for", i.pattern],
    question: ["waiting for your answer", "Asked you", ""],
    subagent: [
      "handing over to the",
      "Handed over to the",
      role(i.agent).name.toLowerCase(),
    ],
    execute: [
      "checking details with a small script",
      "Checked details with a small script",
      "",
    ],
    webfetch: ["reading a web page", "Read a web page", ""],
    websearch: ["searching the web for", "Searched the web for", i.query],
  }[t.name] || ["using " + t.name, "Used " + t.name, ""];
  return cut(`${words[now ? 0 : 1]} ${words[2] || ""}`, 120);
}

// What the lead told Gemini in such a command.
const told = (t) => {
  const c = t.state?.input?.command || "";
  return (
    c.match(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n([\s\S]*?)\n\s*\1\b/)?.[2] ||
    c.match(/gemini-research\s+(['"])([\s\S]*?)\1/)?.[2] ||
    (outside(t) === "reviewer"
      ? "Check everything that changed since the start of this task."
      : c)
  ).trim();
};
const isOn = (t) =>
  ["running", "pending", "streaming"].includes(t.state?.status);
const didNotWork = (t) =>
  t.state?.status === "error" || !!t.state?.metadata?.exit;
// agents/lead.md asks for the heading. Older tasks have only the sentence.
const isPlan = (text) =>
  /^(#{1,6}\s+(the\s+)?plan(\s*:|\s*$|\s+for\b)|here is the plan\b)/im.test(
    text,
  );

/* What every role does right now, how far the task is, and the plan. It only reads,
   so test/team.mjs can check it without a page. Teammates work in the background:
   the lead can be finished with its own turn while the coder still works. */
function teamNow(parts, conf, now) {
  const lead = parts[0],
    segs = [],
    you = [],
    doing = {},
    last = {},
    roles = {},
    went = [];
  const laneOf = (agent) => LANES.find(([, ids]) => ids.includes(agent))?.[0];
  const kind = {
    coder: "code",
    reviewer: "review",
    researcher: "research",
  };
  let plan = null,
    asked = false; // you wrote something, and nothing came of it yet
  const saw = (k) => {
    went.push(k);
    asked = false;
  };

  for (const p of parts) {
    const who = p.s.agent;
    for (const m of p.msgs) {
      if (m.type === "user" && p === lead) asked = true;
      if (m.type !== "assistant") continue;
      const running = p.live && !m.time.completed,
        end =
          m.time.completed ||
          (running ? now : m.time.streamed || m.time.created);
      let from = m.time.created;
      if (running) doing[who] = "thinking";
      for (const t of m.content || []) {
        if (p === lead && t.type === "text" && isPlan(t.text)) {
          plan = { text: t.text, answer: "" };
          saw("plan");
        }
        if (t.type === "tool") {
          const by = outside(t),
            on = running && isOn(t);
          if (on) doing[who] = by ? "" : step(t, true);
          if (p === lead && t.name === "question") {
            const all = t.state?.input?.questions || [],
              n = all.findIndex((q) => /\bplan\b/i.test(q.header || ""));
            if (n >= 0) {
              if (!plan || plan.answer)
                plan = { text: all[n].question || "", answer: "" };
              plan.answer = (t.state.metadata?.answers?.[n] || []).join(", ");
              saw("plan");
            } else saw("ask");
          }
          const to = by || (t.name === "subagent" && t.state?.input?.agent),
            lane = p === lead && to && laneOf(to);
          if (lane) {
            last[lane] = {
              agent: to,
              gemini: !!by,
              id: t.state?.metadata?.sessionID,
              job: by
                ? by === "researcher"
                  ? told(t)
                  : ""
                : t.state?.input?.description || "",
              on: !!by && on,
              bad: didNotWork(t),
            };
            if (kind[lane] && !didNotWork(t)) saw(kind[lane]);
          }
          if (t.time && (t.name === "question" || by)) {
            const a = t.time.ran || t.time.created,
              b = t.time.completed || (running ? now : a),
              open = running && !t.time.completed;
            segs.push([who, from, a, false]);
            if (t.name === "question") you.push([a, b, open]);
            else segs.push([by, a, b, open]);
            from = b;
          }
        }
      }
      if (end > from) segs.push([who, from, end, running]);
    }
  }

  const wants = (p) => p.forms.length || p.asks.length,
    waiting = parts.some(wants);
  for (const [id, ids] of LANES) {
    const mine = parts.filter((p) => ids.includes(p.s.agent)),
      job = last[id],
      // The lead gives a teammate a second job in the same session, so the last handover counts.
      p =
        mine.find((p) => wants(p)) ||
        mine.find((p) => p.live) ||
        (job?.gemini ? null : mine.find((p) => p.s.id === job?.id)) ||
        (job?.gemini ? null : mine.at(-1));
    const r = (roles[id] = {
      agent: p?.s.agent || job?.agent || "",
      model: p?.s.model,
      gemini: !p && !!job?.gemini,
      job: id === "lead" ? "" : job?.job || p?.s.title || "",
      doing: "",
      state: "idle",
    });
    if (p && wants(p)) r.state = "you";
    else if (p?.live || job?.on) {
      r.state = "work";
      r.doing = job?.on
        ? {
            reviewer: "checking the code",
            researcher: "searching the web",
            helper: "looking through the files",
          }[id] || "writing code"
        : doing[p.s.agent] || "thinking";
    } else if (p || job)
      r.state = p
        ? { failed: "failed", interrupted: "stopped" }[p.s.outcome] || "done"
        : job.bad
          ? "failed"
          : "done";
    else if (conf[id] === "off") r.state = "off";
  }
  const busy = LANES.map(([id]) => id).filter(
    (id) => id !== "lead" && /work|you/.test(roles[id].state),
  );
  if (
    busy.length &&
    !wants(lead) &&
    (!lead.live || busy.some((id) => roles[id].gemini))
  ) {
    roles.lead.state = "wait";
    roles.lead.doing =
      "waiting for " +
      busy.map((id) => `the ${ROLES[id].name.toLowerCase()}`).join(" and ");
  }

  // How far the task is. Questions later in the task do not take it back to the start.
  const built = went.some((k) => ["plan", "code", "review"].includes(k)),
    broken = /failed|interrupted/.test(lead.s.outcome),
    over = !waiting && !parts.some((p) => p.live),
    seen = new Set(went);
  let line, at;
  if (built) {
    const first = went.findIndex((k) => k !== "ask" && k !== "research"),
      real = went.filter(
        (k, i) => k !== "research" && (k !== "ask" || i < first),
      );
    line = ["ask", "plan", "code", "review", "report"];
    at = line.indexOf(real.at(-1));
    // Finished only after a review, or when reviews are turned off. Else the lead just stopped to talk.
    if (
      over &&
      at > 1 &&
      (seen.has("review") || conf.reviewer === "off") &&
      !broken
    )
      at = 5;
    if (!real.includes("ask")) seen.delete("ask");
  } else {
    line = ["ask", "research"].filter((k) => seen.has(k));
    if (over && line.length) line.push("answer");
    at = over ? line.length : line.indexOf(went.at(-1));
  }
  const stages = line.map((id, i) => [
    id,
    i > at
      ? ""
      : i < at
        ? seen.has(id) || i === line.length - 1
          ? "done"
          : "skipped"
        : asked
          ? "done"
          : over &&
              (broken || (id === "code" && roles.coder.state === "failed"))
            ? "stopped"
            : !over || id === "plan"
              ? "now"
              : "done",
  ]);
  return { segs, you, roles, stages, plan, waiting };
}

// All messages of a session, oldest first. "ask" gets one page, newest first. What the page already had is
// asked for only as far as the newest page goes, because older messages do not change any more.
async function history(ask, had = []) {
  const got = [];
  let next;
  do {
    const page = await ask(next);
    got.push(...page.data);
    next = page.data.length && page.cursor?.next;
    const known = had.findIndex((m) => m.id === got.at(-1)?.id);
    if (known >= 0) return [...had.slice(0, known), ...got.reverse()];
  } while (next);
  return got.reverse();
}
// The branch that the lead made for a task, from its own command. Empty when there is none.
const branchOf = (msgs) =>
  msgs
    .flatMap((m) => (m.type === "assistant" && m.content) || [])
    .filter((t) => t.name === "shell" && !outside(t) && !didNotWork(t))
    .map(
      (t) =>
        (t.state?.input?.command || "").match(
          /\bgit (?:switch -c|checkout -b)\s+(['"]?)([\w./-]+)\1/,
        )?.[2],
    )
    .filter(Boolean)
    .pop() || "";
// Is this task at work on code now, or just before it, with a plan that you answered?
function writesCode(parts, conf) {
  const { plan, stages } = teamNow(parts, conf, Date.now());
  return (
    parts.some((p) => p.live) &&
    (!!plan?.answer ||
      stages.some(([id, is]) => id === "code" && /now|done/.test(is)))
  );
}

// Which tasks ended since the last look. "worked" keeps when each one went quiet, or 0 while it works.
// Between a teammate and the lead a task is quiet for a moment, so it ends only after 3 seconds.
function ended(worked, busy, now) {
  const out = [];
  for (const id of busy) worked.set(id, 0);
  for (const [id, since] of worked) {
    if (busy.has(id)) continue;
    if (!since) worked.set(id, now);
    else if (now - since >= 3000) {
      worked.delete(id);
      out.push(id);
    }
  }
  return out;
}

// Tasks also run in folders without a tab, for example after a new start of the page or from the terminal.
// Each of these folders gets one, and a folder you did not look at yet opens with the task that runs there.
function background(work, folders, last) {
  for (const s of work) {
    const dir = s.location?.directory;
    if (!dir) continue;
    if (!folders.includes(dir)) folders.push(dir);
    last[dir] ??= s.parentID || s.id;
  }
}

// The lines of a patch: what kind each one is, its number and its text. A deleted line has the number it had before.
function patchLines(patch) {
  const out = [];
  let old, now;
  for (const l of patch.replace(/\n$/, "").split("\n")) {
    const m = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (m) {
      [old, now] = [+m[1], +m[2]];
      out.push(["h", 0, l]);
    } else if (now === undefined) {
      if (
        !/^(diff |index |(new|deleted) file mode |--- |\+\+\+ |Index: |={5,})/.test(
          l,
        )
      )
        out.push(["", 0, l]);
    } else if (l[0] === "-") out.push(["d", old++, l]);
    else if (l[0] === "\\") out.push(["", 0, l]); // "No newline at end of file"
    else {
      out.push([l[0] === "+" ? "a" : "", now++, l]);
      if (l[0] !== "+") old++;
    }
  }
  return out;
}
const noteAt = (n) =>
  `${n.file}, ${n.kind === "d" ? "deleted line" : "line"} ${n.line}`;
// Your notes about changed lines, as one message to the lead.
const notesText = (notes) =>
  "I looked at the changes. Please take care of these notes:\n\n" +
  notes
    .map(
      (n, i) =>
        `${i + 1}. ${noteAt(n)}\n   ${cut(n.code.slice(1), 160)}\n   Note: ${n.text.trim()}`,
    )
    .join("\n\n");

// The words of a document that is made for GitHub: without its HTML tags, and with the names of badges and pictures.
const readable = (text) =>
  text
    .split(/(^[ \t]*```[\s\S]*?^[ \t]*```)/m)
    .map((part, i) =>
      i % 2 // a piece of code
        ? part
        : part
            .replace(/<!-{2}[\s\S]*?-{2}>/g, "")
            .replace(
              /^[ \t]*<\/?(p|div|picture|source|img|br|a|h[1-6])\b.*$/gim,
              (line) => line.replace(/<[^>]+>/g, "").trim(),
            )
            .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
            .replace(
              /^(\s*>\s*)\[!(\w)(\w+)\][ \t]*$/gm,
              (_, quote, a, rest) => `${quote}**${a}${rest.toLowerCase()}:**`,
            ),
    )
    .join("");

/* ---------- small Markdown reader: builds elements, never HTML ---------- */
function inline(text) {
  const out = [],
    re =
      /`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]*)\)|(https?:\/\/[^\s<>()"'`*]*[^\s<>()"'`*.,;:!?])/g;
  let last = 0,
    m;
  while ((m = re.exec(text))) {
    out.push(text.slice(last, m.index));
    const to = m[4] ?? m[5];
    out.push(
      m[1]
        ? h("code", {}, m[1])
        : m[2]
          ? h("strong", {}, ...inline(m[2]))
          : /^https?:\/\//.test(to)
            ? h(
                "a",
                {
                  href: to,
                  title: to,
                  target: "_blank",
                  rel: "noopener noreferrer",
                },
                m[3] || cut(to.replace(/^https?:\/\/(www\.)?/, ""), 34),
              )
            : m[3],
    );
    last = re.lastIndex;
  }
  return [...out, text.slice(last)];
}
function md(text, top = 2) {
  const box = h("div", { class: "md" }),
    lines = String(text).split("\n");
  let para = [],
    list = null;
  const flush = () => {
    if (para.length) box.append(h("p", {}, inline(para.join(" "))));
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if (/^\s*```/.test(l)) {
      flush();
      list = null;
      const code = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i]))
        code.push(lines[i]);
      const pre = h("pre", {}, code.join("\n"));
      box.append(h("div", { class: "copy" }, pre, copyButton(pre)));
    } else if (
      /^\s*\|/.test(l) &&
      /^\s*\|?[\s:|-]+$/.test(lines[i + 1] || "")
    ) {
      flush();
      list = null;
      const cells = (r) =>
        r
          .trim()
          .replace(/^\||\|$/g, "")
          .split(/(?<!\\)\|/)
          .map((c) => inline(c.trim().replace(/\\\|/g, "|")));
      const head = cells(l),
        rows = [];
      i++;
      while (/^\s*\|/.test(lines[i + 1] || "")) rows.push(cells(lines[++i]));
      box.append(
        h(
          "div",
          { class: "table" },
          h(
            "table",
            {},
            h(
              "tr",
              {},
              head.map((c) => h("th", {}, c)),
            ),
            rows.map((r) =>
              h(
                "tr",
                {},
                r.map((c) => h("td", {}, c)),
              ),
            ),
          ),
        ),
      );
    } else if ((m = l.match(/^(#{1,6})\s+(.*)/))) {
      flush();
      list = null;
      box.append(h("h" + Math.min(6, m[1].length + top - 1), {}, inline(m[2])));
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      flush();
      list = null;
      box.append(h("hr"));
    } else if ((m = l.match(/^\s*>\s?(.*)/))) {
      flush();
      list = null;
      const said = [m[1]];
      while ((m = (lines[i + 1] || "").match(/^\s*>\s?(.*)/))) {
        said.push(m[1]);
        i++;
      }
      box.append(h("blockquote", {}, md(said.join("\n"), top)));
    } else if ((m = l.match(/^\s*(?:([-*•])|\d+[.)])\s+(.*)/))) {
      flush();
      const tag = m[1] ? "UL" : "OL";
      if (list?.tagName !== tag) box.append((list = h(tag)));
      list.append(h("li", {}, inline(m[2])));
    } else if (!l.trim()) {
      flush();
      if (!/^\s*([-*•]|\d+[.)])\s/.test(lines[i + 1] || "")) list = null;
    } else if (list && /^\s+/.test(l))
      list.lastChild.append(" ", ...inline(l.trim()));
    else {
      list = null;
      para.push(l.trim());
    }
  }
  flush();
  return box;
}

/* ---------- screens ---------- */
function leave() {
  // Text that you did not send stays with its folder or its task.
  if ($("task")) state.drafts[state.folder] = $("task").value;
  if ($("message")) state.drafts[state.task] = $("message").value;
  state.picking?.stop();
  state.picking = null;
  clearTimeout(state.timer);
  state.task = "";
  state.parts = state.aside = state.plan = state.now = null;
  state.talks = {};
  state.look = "lead";
  state.tab = "";
  state.running = state.waiting = false;
  document.title = "Vela";
}
function page(name) {
  const dir = state.folder;
  $("new").hidden = $("go-docs").hidden = !dir;
  for (const [id, on] of [
    ["add", name === "work" && !dir],
    ["new", name === "work" && dir && !state.task],
    ["go-docs", name === "docs"],
    ["go-team", name === "team"],
    ["go-guide", name === "guide"],
  ])
    if (on) $(id).setAttribute("aria-current", "page");
    else $(id).removeAttribute("aria-current");
  drawTabs();
}

function showConnect(message) {
  leave();
  page("");
  $("pages").hidden = $("add").hidden = true;
  const el = guide(false);
  el.prepend(
    h(
      "section",
      { class: "panel pane" },
      $("logo").content.cloneNode(true),
      h("h1", {}, "Open this with “Vela”"),
      h(
        "p",
        {},
        message ||
          "This page needs a key from OpenCode. Close it, then double-click “Vela” in the same folder. It starts OpenCode and opens this page with the key.",
      ),
      h(
        "p",
        { class: "soft" },
        "The key is never saved, so do the same after you reload or close the page.",
      ),
      h("p", {}, "Is this a new computer? Then follow these steps first."),
    ),
  );
  view.replaceChildren(el);
}

function copyButton(code) {
  const button = h(
    "button",
    {
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(
            code.tagName === "PRE"
              ? code.textContent.replace(/^\s*\n|\s+$/g, "")
              : code.textContent.replace(/\s+/g, " ").trim(),
          );
          button.textContent = "Copied";
          setTimeout(() => (button.textContent = "Copy"), 1500);
        } catch {
          getSelection().selectAllChildren(code); // then ⌘C works
        }
      },
    },
    "Copy",
  );
  return button;
}

/* ---------- guide ---------- */
function guide(live) {
  const el = h(
    "div",
    { class: "narrow", id: "guide-page" },
    $("guide").content.cloneNode(true),
  );
  for (const box of el.querySelectorAll(".copy"))
    box.append(copyButton(box.firstElementChild));
  if (!live) el.querySelectorAll(".live").forEach((x) => x.remove());
  // Opened as a file: then the download is done, and the folder is known.
  if (location.protocol === "file:")
    el.querySelector("[data-files]").textContent =
      `The files are already in ${decodeURI(location.pathname).replace(/\/[^/]*$/, "")}`;
  return el;
}
async function showGuide() {
  leave();
  page("guide");
  const el = guide(true);
  view.replaceChildren(el);
  scrollTo(0, 0);
  const out = $("checked");
  $("check").onclick = act(async () => {
    out.hidden = false;
    out.textContent = "Checking…";
    try {
      const r = await result("./setup.sh --check", link.here);
      out.textContent = r.output.trim() || "The check gave no answer.";
    } catch (e) {
      out.hidden = true;
      throw e;
    }
  });
  if (!/["$`\\]/.test(link.here || '"'))
    el.querySelector("[data-here]").textContent = `"${link.here}"`;
  // The real address of this copy. A name or key inside the address is never shown.
  const r = await result("git remote get-url origin", link.here),
    url = r.output.trim().replace(/\/\/[^/@]*@/, "//");
  if (r.exit === 0 && /^\S+$/.test(url))
    el.querySelectorAll("[data-repo]").forEach((x) => (x.textContent = url));
}

async function showFolders() {
  leave();
  state.folder = "";
  page("work");
  const all = await api("GET", "/project");
  const known = all
    .map((p) => ({ path: p.canonical, at: p.time.active }))
    .filter(
      (p) =>
        p.path !== "/" &&
        p.path !== state.home &&
        !/\/\.|^\/(private\/)?(tmp|var)\//.test(p.path),
    )
    .sort((a, b) => b.at - a.at)
    .filter((p, i, list) => list.findIndex((q) => q.path === p.path) === i);
  view.replaceChildren(
    h(
      "div",
      { class: "narrow" },
      h("h1", {}, "Which folder should the team work in?"),
      h(
        "p",
        { class: "intro" },
        "The team can read and change files in the folder you choose.",
      ),
      h(
        "button",
        { class: "main", onclick: act(pickFolder) },
        "Choose a folder…",
      ),
      h(
        "p",
        { id: "picking", role: "status", hidden: true },
        "Choose the folder in the window that opened. If you do not see it, look behind this one. ",
        h(
          "button",
          {
            onclick: act(() => {
              stopPicking();
              return browse(state.home);
            }),
          },
          "Show the folders here instead",
        ),
      ),
      known.length
        ? h(
            "section",
            { class: "panel pane way" },
            h("h2", {}, "Recent folders"),
            h(
              "ul",
              { class: "list" },
              known.map((p) =>
                h(
                  "li",
                  {},
                  h(
                    "button",
                    { onclick: act(() => openFolder(p.path)) },
                    h("span", {}, base(p.path)),
                    h(
                      "span",
                      { class: "path" },
                      p.path.replace(state.home, "~"),
                    ),
                  ),
                ),
              ),
            ),
          )
        : null,
    ),
  );
  peek(0);
}

function stopPicking() {
  state.picking?.stop();
  state.picking = null;
  if ($("picking")) $("picking").hidden = true;
}
// The window of the Finder or of Windows. Leaving this screen closes it.
async function pickFolder() {
  stopPicking();
  const note = $("picking"),
    job = await run("bash bin/pick-folder 2>/dev/null", 10, link.here);
  if (!note?.isConnected) return job.stop();
  state.picking = job;
  note.hidden = false;
  const r = await job.done.catch(() => null);
  if (state.picking !== job) return;
  stopPicking();
  if (r?.exit !== 0) return browse(state.home); // this computer has no such window
  if (r.output) await openFolder(r.output);
}
async function addFolder() {
  await showFolders();
  await pickFolder();
}

// The page's own list of folders, for when that window does not open.
let at = "";
async function browse(dir) {
  const items = await api("GET", "/fs/list", { dir });
  at = dir;
  $("at").textContent = dir;
  $("up").disabled = dir.endsWith("/");
  const names = items
    .filter((i) => i.type === "directory")
    .map((i) => i.path.replace(/\/$/, ""))
    .filter((n) => !n.startsWith("."))
    .sort((a, b) => a.localeCompare(b));
  $("dirs").replaceChildren(
    ...(names.length
      ? names.map((n) =>
          h(
            "li",
            {},
            h(
              "button",
              {
                onclick: act(() => browse(`${dir.replace(/\/$/, "")}/${n}`)),
              },
              n,
            ),
          ),
        )
      : [
          h(
            "li",
            { style: "padding:.7rem .4rem" },
            "There are no folders inside this one.",
          ),
        ]),
  );
  $("dirs").scrollTop = 0;
  if (!$("browse").open) $("browse").showModal();
}
$("up").onclick = act(() =>
  browse(at.replace(/\/[^/]*$/, "").replace(/^([A-Z]:)?$/i, "$&/")),
);
$("use").onclick = act(async () => {
  $("browse").close();
  await openFolder(at);
});
document
  .querySelectorAll(".shut")
  .forEach((b) => (b.onclick = () => b.closest("dialog").close()));

async function loadTeam(dir = state.folder) {
  // OpenCode needs a moment the first time it opens a folder.
  for (let i = 0; i < 12; i++) {
    state.agents = await api("GET", "/agent", { dir });
    // A saved model alone makes a "lead" without instructions or safety rules. Only the real one counts.
    if (state.agents.some((a) => a.id === "lead" && a.system)) return true;
    await sleep(400);
  }
  return false;
}
async function loadModels(dir) {
  state.models = (await api("GET", "/model", { dir })).filter(
    (m) => m.capabilities?.tools !== false && (!m.type || m.type === "chat"),
  );
}

async function startTask(text) {
  const pics = [...picsHere()];
  const lead = state.agents.find((a) => a.id === "lead" && a.system);
  if (!lead)
    throw new Error(
      "Vela is not set up for this folder. Run setup.sh, then open the folder again.",
    );
  checkPics(pics, lead.model);
  const dir = state.folder;
  const s = await api("POST", "/session", {
    body: {
      agent: "lead",
      ...(lead.model ? { model: lead.model } : {}),
      location: { directory: dir },
    },
  });
  await deliver(s.id, text, pics);
  delete state.drafts[dir];
  dropPics(dir, pics);
  // You may have gone to another folder meanwhile. The task then waits in a tab of its own folder.
  if (state.folder !== dir) return void tabs(dir).add(s.id);
  if ($("task")) $("task").value = "";
  await showTask(s.id);
}

/* ---------- the "/" menu ---------- */
// What the terminal offers after "/", as far as it makes sense in a page.
// "task": only inside a task. "ask": the command needs these words after its name.
const lastText = () =>
  (state.parts?.[0].msgs || [])
    .filter((m) => m.type === "assistant")
    .map(words)
    .filter(Boolean)
    .pop();
const words = (m) =>
  m.text ||
  (m.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text.trim())
    .filter(Boolean)
    .join("\n\n");
const note = (text) => ($("doing").textContent = text);
const ACTIONS = {
  agents: { info: "See who does which job", run: () => showTeam() },
  btw: {
    info: "Ask a quick question. The answer is not kept in the task",
    task: true,
    ask: "your question",
    run: async (q) => {
      state.look = "lead";
      state.aside = { q, a: "Thinking…" };
      await load(true);
      const id = state.task,
        r = await api("POST", `/session/${id}/generate`, {
          body: { prompt: q },
        }).catch((e) => ({ text: e.message }));
      if (state.task !== id) return;
      state.aside = { q, a: r.text || "No answer came back. Try again." };
      await load(true);
    },
  },
  cd: { info: "Choose another folder", run: () => addFolder() },
  clear: {
    info: "Start again with a new task. This one is kept",
    task: true,
    run: () => showFolder(state.folder),
  },
  compact: {
    info: "Sum up the older messages, to use less of your plan",
    task: true,
    run: async () => {
      await api("POST", `/session/${state.task}/compact`, { body: {} });
      refresh(0);
    },
  },
  connect: { info: "Sign in to a plan", run: () => showTeam() },
  copy: {
    info: "Copy the last answer",
    task: true,
    run: async () => {
      const text = lastText();
      if (!text) throw new Error("There is no answer to copy yet.");
      await navigator.clipboard.writeText(text);
      note("Copied the last answer.");
    },
  },
  diff: {
    info: "Go to the changed files",
    task: true,
    run: () => {
      showTab("changes");
      const first = $("files").querySelector("details");
      if (first) first.open = true;
      $("changes").scrollIntoView({ block: "nearest" });
    },
  },
  export: {
    info: "Save this conversation as a file",
    task: true,
    run: async () => {
      const { info, messages } = await api(
          "GET",
          `/experimental/session/${state.task}/export`,
        ),
        title = info.title || "Task";
      const text = messages
        .filter((m) => m.type === "user" || m.type === "assistant")
        .map((m) => [m.type === "user" ? "You" : "Lead", words(m)])
        .filter((m) => m[1])
        .map((m) => `## ${m[0]}\n\n${m[1]}\n`);
      const url = URL.createObjectURL(
        new Blob([`# ${title}\n\n${text.join("\n")}`], {
          type: "text/markdown",
        }),
      );
      h("a", {
        href: url,
        download: title.replace(/[^\p{L}\p{N}]+/gu, "-") + ".md",
      }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      note("Saved to your downloads.");
    },
  },
  fork: {
    info: "Copy this task and go on in the copy",
    task: true,
    run: async () =>
      showTask(
        (await api("POST", `/session/${state.task}/fork`, { body: {} })).id,
      ),
  },
  help: {
    info: "Read how to set up and use this",
    run: () => showGuide(),
  },
  models: {
    info: "Choose the model for each job",
    run: () => showTeam(),
  },
  new: {
    info: "Start a new task",
    task: true,
    run: () => showFolder(state.folder),
  },
  open: { info: "Open another folder", run: () => addFolder() },
  redo: {
    info: "Bring back what /undo took away",
    task: true,
    run: async () => {
      const back = state.parts.filter((p) => p.s.revert);
      if (!back.length) throw new Error("There is nothing to bring back.");
      for (const p of back) await api("DELETE", `/session/${p.s.id}/revert`);
      refresh(0);
    },
  },
  reload: {
    info: "Read the team's settings again",
    run: async () => {
      if (Object.keys(await api("GET", "/session/active")).length)
        throw new Error("Wait until the team is finished, then try again.");
      // OpenCode complains about a folder that was deleted since it started, but reads the others again all the same.
      await api("POST", "/location/reload").catch((e) => {
        if (!e.message.includes("Directory not found")) throw e;
      });
      await (state.task ? showTask(state.task) : showFolder(state.folder));
    },
  },
  rename: {
    info: "Give this task another name",
    task: true,
    ask: "the new name",
    run: async (title) => {
      await api("PATCH", `/session/${state.task}`, { body: { title } });
      refresh(0);
    },
  },
  sessions: {
    info: "Go to your earlier tasks",
    run: async () => {
      await loadTabs();
      if ($("earlier").hidden)
        throw new Error("There are no earlier tasks in this folder.");
      $("old").showPopover();
      $("old").querySelector("button").focus();
    },
  },
  stats: { info: "See what each model used", run: () => showTeam() },
  undo: {
    info: "Take back your last message and the file changes after it",
    task: true,
    run: undo,
  },
  usage: { info: "See what is left of each plan", run: () => showTeam() },
  variants: {
    info: "Choose how hard each model thinks",
    run: () => showTeam(),
  },
};
// OpenCode's own words for these are written for programmers.
const PLAIN = {
  "guided AGENTS.md setup":
    "Write AGENTS.md, a short guide to this project for the team",
  "review changes [commit|branch|pr], defaults to uncommitted":
    "Check the changes for mistakes. You can add a commit, a branch or a pull request",
  "keep working until an objective is met [pause|resume|clear]":
    "Keep working until your goal is reached. You can add pause, resume or clear",
  "create an automation, or list, update, pause, resume and delete this project's automations":
    "Plan work that repeats, or change such a plan",
};

// The terminal takes back only the lead's own changes. Here teammates write the code, so their work goes too:
// newest teammate first, the lead last. /redo goes the other way round.
// ponytail: Gemini writes inside the lead's session, so if it and a teammate changed the same file, part of it can stay
async function undo(_, box) {
  if (state.running)
    throw new Error("Press Stop first. Then you can take it back.");
  const [lead, ...kids] = state.parts,
    end = lead.msgs.findIndex((m) => m.id === lead.s.revert?.messageID),
    mine = (end < 0 ? lead.msgs : lead.msgs.slice(0, end)).filter(
      (m) => m.type === "user",
    ),
    last = mine.pop();
  if (!last) throw new Error("There is nothing to take back.");
  const stage = (s, m) =>
    api("POST", `/session/${s.id}/revert/stage`, {
      body: { messageID: m.id, files: true },
    });
  for (const p of kids.reverse()) {
    const m = p.msgs.find(
      (m) => m.type === "user" && m.time.created >= last.time.created,
    );
    if (m && p.s.revert?.messageID !== m.id) await stage(p.s, m);
  }
  await stage(lead.s, last);
  if (!box.value && last.text.length < 400) box.value = last.text;
  refresh(0);
}

// Everything for the menu of this folder, in the order it is shown.
async function loadSlash() {
  const dir = state.folder;
  const [commands, skills] = await Promise.all([
    api("GET", "/command", { dir }).catch(() => []),
    api("GET", "/skill", { dir }).catch(() => []),
  ]);
  const first = (c) => !c.name.startsWith("ponytail"),
    names = new Set(commands.map((c) => c.name));
  return [
    ...commands
      .sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name))
      .map((c) => ({
        group: "Commands for the team",
        name: c.name,
        info: PLAIN[c.description] || c.description || "",
      })),
    ...Object.entries(ACTIONS).map(([name, a]) => ({
      group: "This page",
      name,
      ...a,
    })),
    ...skills
      .filter((s) => !names.has(s.id) && !ACTIONS[s.id])
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((s) => ({
        group: "Skills",
        name: s.id,
        info: cut(s.description || "", 130),
        skill: true,
      })),
  ];
}
// Finds the command at the start of a message.
async function command(text) {
  const [, name, rest] = text.match(/^\/(\S+)\s*([\s\S]*)$/) || [];
  if (!name) return;
  const c = (await loadSlash()).find((c) => c.name === name);
  if (c) return { ...c, rest: rest.trim() };
  // A path like /Users/me/file is a normal message. One short word is a typing mistake.
  if (/^\/[\w:-]+$/.test(text))
    throw new Error(`There is no “${text}”. Type / to see them all.`);
}
// Runs something that the page does itself. Says false when the text is for the team.
async function ranHere(box) {
  const c = await command(box.value.trim());
  if (!c?.run) return false;
  if (c.task && !state.task)
    throw new Error(`/${c.name} works only inside a task.`);
  if (c.ask && !c.rest) throw new Error(`Write ${c.ask} after /${c.name}.`);
  box.value = c.ask ? "" : c.rest; // a half-written message stays
  await c.run(c.rest, box);
  return true;
}
// Sends a message, a command or a skill to the lead.
async function deliver(id, text, files = []) {
  const c = await command(text),
    post = (what, body) =>
      api("POST", `/session/${id}/${what}`, {
        body: files.length ? { ...body, files } : body,
      });
  if (c?.skill)
    return post("prompt", {
      text: c.rest || `Use the skill ${c.name}.`,
      skills: [{ id: c.name }],
    });
  if (c && !c.run) return post("command", { name: c.name, text: c.rest });
  return post("prompt", { text });
}

/* ---------- pictures ---------- */
// The ones you added and did not send yet. Like text, they stay with their folder or their task.
const PICTURE = /^image\/(png|jpeg|gif|webp)$/;
const picsHere = () => (state.pics[state.task || state.folder] ||= []);
const dropPics = (where, gone) => {
  state.pics[where] = (state.pics[where] || []).filter(
    (p) => !gone.includes(p),
  );
  drawPics();
};
async function addPics(files) {
  const list = [...files],
    where = state.task || state.folder;
  if (list.some((f) => !PICTURE.test(f.type)))
    throw new Error("Only PNG, JPEG, GIF and WebP pictures can be added.");
  if (list.some((f) => f.size > 20e6))
    throw new Error("This picture is too big. The limit is 20 MB.");
  const added = await Promise.all(
    list.map(
      (f) =>
        new Promise((done, fail) => {
          const r = new FileReader();
          r.onload = () => done({ uri: r.result, name: f.name || "picture" });
          r.onerror = () => fail(new Error(`“${f.name}” could not be read.`));
          r.readAsDataURL(f);
        }),
    ),
  );
  (state.pics[where] ||= []).push(...added);
  drawPics();
}
function drawPics() {
  const box = $("pics");
  if (!box) return;
  const all = picsHere();
  box.hidden = !all.length;
  fill(
    box,
    all.map((p) =>
      h(
        "span",
        { class: "pic" },
        h("img", { src: p.uri, alt: p.name, title: p.name }),
        h(
          "button",
          {
            "aria-label": `Remove ${p.name}`,
            title: "Remove",
            onclick: () => dropPics(state.task || state.folder, [p]),
          },
          "✕",
        ),
      ),
    ),
  );
}
// Says so before sending, because the model itself would only fail or ignore the picture.
function checkPics(files, model) {
  const m =
    files.length &&
    state.models.find(
      (x) => x.id === model?.id && x.providerID === model?.providerID,
    );
  if (m && m.capabilities?.input && !m.capabilities.input.includes("image"))
    throw new Error(
      `${m.name} cannot see pictures. Remove them, or choose another model for the lead on the Team page.`,
    );
}
// The button for pictures, and the row that shows them.
function pictures(box) {
  const file = h("input", {
    type: "file",
    accept: "image/png,image/jpeg,image/gif,image/webp",
    multiple: true,
    hidden: true,
    onchange: act(async () => {
      const files = [...file.files];
      file.value = ""; // so the same picture can be chosen again
      await addPics(files);
      box.focus();
    }),
  });
  box.addEventListener("paste", (e) => {
    const { files } = e.clipboardData;
    // Office programs copy text together with a picture of it. Then the text counts.
    if (!files.length || e.clipboardData.getData("text/plain")) return;
    e.preventDefault();
    addPics(files).catch((x) => alertUser(x.message));
  });
  return [
    h("div", { id: "pics", hidden: true }),
    h(
      "button",
      {
        class: "add-pic",
        "aria-label": "Add a picture",
        title: "Add a picture. You can also paste one or drop it on the page",
        onclick: () => file.click(),
      },
      svg(
        "svg",
        { viewBox: "0 0 20 16", "aria-hidden": "true" },
        svg("path", { d: "M1 1H19V15H1ZM1 12L7 6L12 11L14.5 8.5L19 13" }),
        svg("circle", { cx: 14, cy: 5, r: 1.3 }),
      ),
    ),
    file,
  ];
}
// Without this, a file that you drop next to the box would open in place of the page, and its key would be lost.
for (const type of ["dragover", "drop"])
  addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    if (type === "drop" && ($("message") || $("task"))?.offsetParent)
      addPics(e.dataTransfer.files).catch((x) => alertUser(x.message));
  });

const sendHint = () =>
  h(
    "small",
    { class: "soft hint" },
    "Enter sends. Shift + Enter makes a new line.",
  );

// The menu above or below a text box, and the button that opens it.
function slashMenu(box, go) {
  const list = h("div", {
    class: "slash",
    id: "slash",
    role: "listbox",
    "aria-label": "Commands",
    hidden: true,
  });
  let every,
    hits = [],
    at = 0;
  const close = () => {
    list.hidden = true;
    box.removeAttribute("aria-activedescendant");
  };
  const mark = (i) => {
    at = (i + hits.length) % hits.length;
    [...list.querySelectorAll("[role=option]")].forEach((el, n) => {
      el.setAttribute("aria-selected", n === at);
      if (n === at) el.scrollIntoView({ block: "nearest" });
    });
    if (!at) list.scrollTop = 0;
    box.setAttribute("aria-activedescendant", "slash-" + at);
  };
  const pick = (c) => {
    const rest = box.value.startsWith("/") ? "" : box.value;
    close();
    box.focus();
    box.value = `/${c.name} ${rest}`;
    if (c.run && !c.ask) go.click();
  };
  const draw = async (all) => {
    const typed = () =>
      all === true ? "" : box.value.match(/^\/(\S*)$/)?.[1].toLowerCase();
    if (typed() === undefined) return close();
    if (list.hidden) every = loadSlash(); // fresh each time, so a new skill shows at once
    const found = await every,
      q = typed();
    if (q === undefined || !box.isConnected) return close();
    hits = found.filter(
      (c) =>
        (!c.task || state.task) &&
        (c.name.toLowerCase().includes(q) ||
          c.group.toLowerCase().startsWith(q)),
    );
    if (!hits.length) return close();
    const groups = new Map();
    hits.forEach((c, i) => {
      if (!groups.has(c.group)) groups.set(c.group, []);
      groups.get(c.group).push(
        h(
          "div",
          {
            role: "option",
            id: "slash-" + i,
            onclick: () => pick(c),
          },
          "/" + c.name,
          h("small", {}, c.info),
        ),
      );
    });
    list.replaceChildren(
      ...[...groups].map(([name, rows]) =>
        h(
          "div",
          { role: "group", "aria-label": name },
          h("b", { "aria-hidden": "true" }, name),
          rows,
        ),
      ),
    );
    list.hidden = false;
    mark(
      Math.max(
        hits.findIndex((c) => c.name.toLowerCase().startsWith(q)),
        0,
      ),
    );
  };
  list.onmousedown = (e) => e.preventDefault(); // the text box keeps the cursor
  box.setAttribute("aria-autocomplete", "list");
  box.setAttribute("aria-controls", "slash");
  box.addEventListener("input", draw);
  box.addEventListener("blur", close);
  box.addEventListener("keydown", (e) => {
    if (list.hidden || e.isComposing) return;
    const does = {
      ArrowDown: () => mark(at + 1),
      ArrowUp: () => mark(at - 1),
      Enter: () => pick(hits[at]),
      Tab: () => pick(hits[at]),
      Escape: close,
    }[e.key];
    if (!does) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    does();
  });
  const open = h(
    "button",
    {
      class: "open-slash",
      "aria-label": "Commands",
      title: "Commands and skills. You can also type /",
      onmousedown: (e) => e.preventDefault(),
      onclick: () => {
        if (!list.hidden) return close();
        box.focus();
        box.value ||= "/"; // so the next letters search in the list
        draw(true);
      },
    },
    "/",
  );
  return [list, open];
}
// The / key opens the menu from anywhere on the page, not only inside the text box.
addEventListener("keydown", (e) => {
  const open = document.querySelector(".open-slash");
  if (
    e.key !== "/" ||
    !open?.offsetParent ||
    e.target.closest("input, textarea, select, dialog")
  )
    return;
  e.preventDefault();
  if ($("slash").hidden) open.click();
});

// Which folders are open, for the next start. One after the other, so an older list never comes last.
function saveFolders() {
  state.saving = Promise.resolve(state.saving)
    .then(() =>
      api("POST", "/experimental/fs/write", {
        dir: state.home,
        query: { path: state.home + "/.config/vela.folders.json" },
        raw: JSON.stringify(
          { open: state.folders, here: state.folder },
          null,
          2,
        ),
      }),
    )
    .catch(() => {});
}
async function savedFolders() {
  try {
    const { open, here } = JSON.parse(
      await readFile(state.home, ".config/vela.folders.json"),
    );
    state.folders = [
      ...new Set(open.filter((d) => typeof d === "string" && d)),
    ];
    return state.folders.includes(here) ? here : "";
  } catch {
    return ""; // the first start
  }
}
// Goes to the tab of a folder, or makes one, and shows what you had open there: a task, or the page for a new one.
async function openFolder(dir, last = state.last[dir]) {
  leave();
  state.folder = dir;
  page("work");
  const wait = h(
    "div",
    { class: "narrow" },
    h("p", { class: "soft" }, "Opening the folder…"),
  );
  view.replaceChildren(wait);
  const there = await api("GET", "/fs/list", { dir }).catch(() => null);
  if (!wait.isConnected) return; // you went somewhere else
  if (!there) {
    await showFolders();
    throw new Error(
      `“${base(dir)}” was moved or deleted. Choose another folder.`,
    );
  }
  if (!state.folders.includes(dir)) state.folders.push(dir);
  drawFolders();
  saveFolders();
  const [ready] = await Promise.all([loadTeam(), loadTabs(), loadModels(dir)]);
  if (!wait.isConnected) return;
  if (last && state.list?.tasks.some((s) => s.id === last))
    return showTask(last);
  state.last[dir] = "";
  if (!ready)
    alertUser(
      "Vela is not set up for this folder. Run setup.sh, then open the folder again.",
    );
  const box = h("textarea", {
    id: "task",
    rows: 4,
    placeholder: "For example: add a dark mode button to the home page",
  });
  box.value = state.drafts[dir] || "";
  const start = h(
    "button",
    {
      class: "main",
      disabled: !ready,
      onclick: act(async () => {
        const text = box.value.trim();
        if (!text) {
          box.focus();
          return;
        }
        if (await ranHere(box)) return;
        await startTask(text);
      }),
    },
    "Start",
  );
  const [menu, open] = slashMenu(box, start),
    [pics, add, file] = pictures(box);
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      start.click();
    }
  });
  const way = h("ol", { class: "route" });
  sync(
    way,
    route(
      ["ask", "plan", "code", "review", "report"].map((id) => [id, "open"]),
    ),
  );
  view.replaceChildren(
    h(
      "div",
      { class: "narrow" },
      projectBar(),
      h("h1", {}, h("label", { for: "task" }, "What should the team do?")),
      h(
        "p",
        { class: "intro" },
        "Ask for code or for research. Before any code is written, the lead asks you a few questions and shows a plan.",
      ),
      box,
      menu,
      pics,
      h(
        "div",
        { class: "row", style: "margin-top:.8rem" },
        start,
        open,
        add,
        file,
        sendHint(),
      ),
      h(
        "section",
        { class: "panel pane way" },
        h("h2", {}, "How a task goes"),
        way,
        h("ul", { class: "crew", id: "crew" }),
      ),
    ),
  );
  drawCrew();
  drawPics();
  box.focus();
  openBar();
  peek(20000);
}

const showFolder = (dir) => openFolder(dir, ""); // the page for a new task

// Who does what now, on the page for a new task. Names of models can arrive a little later.
function drawCrew() {
  if (!$("crew")) return;
  fill(
    $("crew"),
    LANES.map(([id]) =>
      h(
        "li",
        { style: `--c:var(${ROLES[id].c})` },
        h("b", { class: "name" }, ROLES[id].name),
        h("span", {}, ROLES[id].job),
        h("small", {}, modelOf(id)),
      ),
    ),
  );
}

/* The tabs in the bar on top: tasks that need you or work, and the ones you opened.
   A task that finishes keeps its tab until you close it. Closing never deletes the task. */
const tabs = (dir = state.folder) => (state.tabs[dir] ||= new Set());
// A teammate has its own session under the one of the lead. Its role and its task never change, so asking once is enough.
const kin = (id) =>
  (state.kin[id] ||= api("GET", `/session/${id}`).catch(() => {
    delete state.kin[id];
    return { id };
  }));
// A message from the computer when the team waits for you or a task ends, and you look at something else.
// Its text is always one of the three below, because names of tasks come from a model, and those may not go into a command.
const RING = (text) =>
  'osascript -e \'display notification "' + text + '" with title "Vela"\' 2>/dev/null || notify-send Vela "' + text + '" 2>/dev/null || powershell.exe -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms, System.Drawing; \\$n = New-Object Windows.Forms.NotifyIcon; \\$n.Icon = [Drawing.SystemIcons]::Information; \\$n.Visible = 1; \\$n.ShowBalloonTip(5000, \'Vela\', \'' + text + '\', \'Info\'); Start-Sleep 6; \\$n.Dispose()"';
const tellYou = (text) => {
  if (!document.hasFocus()) run(RING(text)).catch(() => {});
};
function ring(ids) {
  const fresh = ids.some((id) => !state.rang.has(id));
  state.rang = new Set(ids);
  if (fresh) tellYou("The team needs your answer.");
}
// You already know about a task that you stopped yourself.
async function ringEnded(working) {
  for (const id of ended(state.worked, working, Date.now())) {
    if (state.halted.delete(id)) continue;
    const s = await api("GET", `/session/${id}`).catch(() => null);
    if (s?.outcome === "failed") tellYou("A task stopped because of an error.");
    else if (s && s.outcome !== "interrupted") tellYou("A task is finished.");
  }
  if ([...state.worked.values()].some(Boolean)) peek(3000);
}
async function findWork() {
  const active = await api("GET", "/session/active");
  background(
    await Promise.all(Object.keys(active).map(kin)),
    state.folders,
    state.last,
  );
  return active;
}
async function loadTabs() {
  const dir = state.folder,
    active = await findWork(),
    dirs = [...new Set([...state.folders, dir])].filter(Boolean);
  if (!dirs.length) return;
  const [tasks, ...waits] = await Promise.all([
    dir
      ? api("GET", "/session", {
          query: {
            directory: dir,
            parentID: "null",
            limit: 40,
            order: "desc",
          },
        })
      : [],
    ...dirs.flatMap((dir) =>
      ["/permission/request", "/form"].map((path) =>
        api("GET", path, { dir }).then(
          (all) => all.map((x) => ({ x, dir })),
          () => [],
        ),
      ),
    ),
  ]);
  const needs = new Set(),
    calls = [],
    alive = new Map(),
    busy = new Map(),
    working = new Set(), // in all open folders
    has = (id) => tasks.some((s) => s.id === id);
  for (const { x, dir: from } of waits.flat()) {
    const s = await kin(x.sessionID),
      root = s.parentID || s.id;
    alive.set(from, "you");
    working.add(root);
    if (from === dir) needs.add(root);
    // With --dangerously-skip-permissions the open task allows its requests by itself.
    if (!(link.skip && x.action && root === state.task)) calls.push(x.id);
  }
  for (const id of Object.keys(active)) {
    const s = await kin(id),
      root = s.parentID || id;
    busy.set(root, [...(busy.get(root) || []), s.agent]);
    const from = s.location?.directory;
    if (dirs.includes(from)) working.add(root);
    if (!alive.has(from)) alive.set(from, "work");
  }
  // Old tasks are not in the list of the newest 40.
  for (const id of new Set([...needs, ...tabs()]))
    if (!has(id)) {
      const s = await api("GET", `/session/${id}`).catch(() => null);
      if (s) tasks.push(s);
    }
  if (state.folder !== dir) return;
  for (const id of [...needs, ...busy.keys()]) if (has(id)) tabs().add(id);
  ring(calls);
  ringEnded(working);
  state.alive = alive;
  state.list = { dir, tasks, needs, busy };
  drawTabs();
}
// What a tab says. The open task is known best: there the page also sees what Gemini does.
function tabState(s, { needs, busy }) {
  const mine = s.id === state.task && state.now,
    lanes = mine
      ? mine.lanes
      : LANES.filter(([, ids]) =>
          busy.get(s.id)?.some((a) => ids.includes(a)),
        ).map(([id]) => id);
  if (mine ? mine.waiting : needs.has(s.id)) return ["you", "Your turn"];
  if (mine ? mine.running : busy.has(s.id)) {
    const who = lanes
      .map((id, i) => (i ? ROLES[id].name.toLowerCase() : ROLES[id].name))
      .join(", ")
      .replace(/, ([^,]*)$/, " and $1");
    return [
      "work",
      who ? `${who} ${lanes.length > 1 ? "work" : "works"}` : "Working",
    ];
  }
  return [
    "done",
    { failed: "Failed", interrupted: "Stopped" }[
      mine ? mine.outcome : s.outcome
    ] || "Finished",
  ];
}
// One tab for each open folder. Closing it deletes nothing, and its tasks and unsent text come back when you open it again.
function drawFolders() {
  sync(
    $("folders"),
    state.folders.map((dir) => {
      const is = state.alive.get(dir) || "",
        here = dir === state.folder,
        twin = state.folders.some((d) => d !== dir && base(d) === base(dir)),
        name = twin ? dir.split("/").slice(-2).join("/") : base(dir);
      return {
        key: dir,
        sig: [is, here, name].join("|"),
        make: () =>
          h(
            "div",
            { class: "folder " + is },
            h(
              "button",
              {
                title: dir,
                "aria-current": here ? "page" : null,
                onclick: act(() => openFolder(dir)),
              },
              h("span", {}, name),
              is
                ? h("small", {}, is === "you" ? "Your turn" : "Working")
                : null,
            ),
            is
              ? null
              : h(
                  "button",
                  {
                    class: "shut",
                    "aria-label": `Close the folder “${name}”`,
                    title: "Close the tab. Nothing is deleted.",
                    onclick: act(() => shutFolder(dir)),
                  },
                  "✕",
                ),
          ),
      };
    }),
  );
  const here = $("folders").querySelector("[aria-current]");
  if (here && state.seen !== state.folder)
    here.scrollIntoView({ block: "nearest", inline: "nearest" });
  state.seen = state.folder;
}
async function shutFolder(dir) {
  const i = state.folders.indexOf(dir);
  state.folders.splice(i, 1);
  if (state.folder !== dir) drawFolders();
  else if (state.folders.length)
    await openFolder(state.folders[Math.max(0, i - 1)]);
  else await showFolders();
  saveFolders();
  ($("folders").querySelector("[aria-current]") || $("add")).focus();
}
function drawTabs() {
  drawFolders();
  const list =
      state.list?.dir === state.folder && state.folder
        ? state.list
        : { tasks: [], needs: new Set(), busy: new Map() },
    open = state.folder ? tabs() : new Set(),
    all = new Map(list.tasks.map((s) => [s.id, s])),
    name = (s) => s.title || "Untitled task";
  sync(
    $("tasks"),
    [...open]
      .filter((id) => all.has(id))
      .map((id) => {
        const s = all.get(id),
          [is, word] = tabState(s, list),
          here = id === state.task;
        return {
          key: id,
          sig: [is, word, here, name(s)].join("|"),
          make: () =>
            h(
              "div",
              { class: "task " + is },
              h(
                "button",
                {
                  title: name(s),
                  "aria-current": here ? "page" : null,
                  onclick: act(() => showTask(id)),
                },
                h("span", {}, name(s)),
                h("small", {}, word),
              ),
              is === "done"
                ? h(
                    "button",
                    {
                      class: "shut",
                      "aria-label": `Close the tab “${name(s)}”`,
                      title: "Close the tab. The task stays under Earlier.",
                      onclick: act(() => shutTab(id)),
                    },
                    "✕",
                  )
                : null,
            ),
        };
      }),
  );
  const old = list.tasks.filter((s) => !open.has(s.id));
  $("earlier").hidden = !old.length;
  sync(
    $("old").firstElementChild,
    old.map((s) => {
      const info = `${tabState(s, list)[1]}, ${ago(s.time.updated)}`;
      return {
        key: s.id,
        sig: name(s) + info,
        make: () =>
          h(
            "li",
            {},
            h(
              "button",
              {
                onclick: act(() => {
                  $("old").hidePopover();
                  return showTask(s.id);
                }),
              },
              h("span", {}, name(s)),
              h("small", {}, info),
            ),
          ),
      };
    }),
  );
  // Brings the tab of a task you just opened into view, and then leaves the row alone.
  const here = $("tasks").querySelector("[aria-current]");
  if (!state.task) state.shown = "";
  else if (here && state.shown !== state.task) {
    state.shown = state.task;
    here.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
async function shutTab(id) {
  const all = [...$("tasks").children].map((n) => n.dataset.key),
    i = all.indexOf(id),
    next = all[i - 1] || all[i + 1];
  tabs().delete(id);
  if (state.task !== id) drawTabs();
  else if (next) await showTask(next);
  else return showFolder(state.folder);
  ($("tasks").querySelector(`[data-key="${next}"] button`) || $("new")).focus();
}
// The list of earlier tasks opens under its button.
$("old").addEventListener("beforetoggle", () => {
  const r = $("earlier").getBoundingClientRect(),
    wide = Math.min(384, innerWidth - 16);
  $("old").style.left =
    Math.max(8, Math.min(r.left, innerWidth - wide - 8)) + "px";
  $("old").style.top = r.bottom + 6 + "px";
});
// Looks again soon after something happened, and every 20 seconds as a safety net.
function peek(wait) {
  const at = Date.now() + wait;
  if (state.peek && state.peekAt <= at) return;
  clearTimeout(state.peek);
  state.peekAt = at;
  state.peek = setTimeout(async () => {
    state.peek = 0;
    await loadTabs().catch(() => {}); // an open task already says when OpenCode is gone
    peek(20000);
  }, wait);
}

// Sends to the lead of the open task, and first does what has to happen before a new message.
async function sendTo(id, text, files = []) {
  // A model or effort chosen on the Team screen counts from the next message.
  const want = agentModel("lead"),
    has = state.crew?.[0]?.model;
  checkPics(files, (!state.running && want) || has);
  // A task with a plan can go on writing code right after your message.
  if (state.plan?.answer) await alone();
  // After /undo, the next message makes it final. OpenCode does that for the lead only.
  for (const p of state.parts?.slice(1) || [])
    if (p.s.revert) await api("POST", `/session/${p.s.id}/revert/commit`);
  if (
    want &&
    !state.running &&
    (want.id !== has?.id ||
      want.providerID !== has?.providerID ||
      (want.variant || "default") !== (has?.variant || "default"))
  )
    await api("POST", `/session/${id}/model`, {
      body: { model: want },
    });
  await deliver(id, text, files);
  state.halted.delete(id);
}

async function showTask(id) {
  leave();
  state.task = state.last[state.folder] = id;
  tabs().add(id);
  page("work");
  const say = h("textarea", {
    id: "message",
    rows: 1,
    "aria-label": "Message to the lead",
    placeholder: "Write to the lead, or type / for commands",
  });
  say.value = state.drafts[id] || "";
  const send = h(
    "button",
    {
      class: "main",
      onclick: act(async () => {
        const text = say.value.trim();
        if (!text) {
          say.focus();
          return;
        }
        if (await ranHere(say)) return;
        const files = [...picsHere()];
        await sendTo(id, text, files);
        dropPics(id, files);
        say.value = "";
        delete state.drafts[id];
        if (state.task !== id) return;
        state.look = "lead";
        state.aside = null;
        refresh(0);
      }),
    },
    "Send",
  );
  const [list, open] = slashMenu(say, send),
    [pics, add, file] = pictures(say);
  say.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send.click();
    }
  });
  const stop = h(
    "button",
    {
      id: "stop",
      hidden: true,
      onclick: act(async () => {
        state.halted.add(id);
        for (const s of state.crew || [])
          await api("POST", `/session/${s.id}/interrupt`).catch(() => {});
        refresh(0);
      }),
    },
    "Stop",
  );
  view.replaceChildren(
    h(
      "section",
      { id: "head", class: "panel", "aria-label": "Task" },
      projectBar(
        h(
          "div",
          { class: "title" },
          h(
            "h1",
            { id: "title" },
            state.list?.tasks.find((s) => s.id === id)?.title || "Task",
          ),
          h(
            "div",
            { id: "status" },
            h("span", { id: "turn", hidden: true }, "Your turn"),
            h("p", { id: "doing", "aria-live": "polite" }),
            h("p", { id: "spent", class: "soft" }),
          ),
        ),
        stop,
      ),
      h("ol", { id: "stages", class: "route", "aria-label": "Progress" }),
    ),
    h(
      "div",
      { id: "work" },
      h(
        "section",
        { id: "team", class: "panel", "aria-label": "Team" },
        LANES.map(([id]) =>
          h(
            "button",
            {
              class: "mate",
              "data-role": id,
              style: `--c:var(${ROLES[id].c})`,
              onclick: () => look(state.look === id ? "lead" : id),
            },
            ["who", "state", "what", "now", "tube", "model", "used"].map((c) =>
              h("span", { class: c }),
            ),
          ),
        ),
      ),
      h(
        "div",
        { id: "tabs", role: "tablist", "aria-label": "Views" },
        [
          ["talk", "Conversation"],
          ["plan", "Plan"],
          ["changes", "Changes"],
        ].map(([id, text]) =>
          h(
            "button",
            {
              id: "tab-" + id,
              role: "tab",
              "aria-controls": id,
              onclick: () => showTab(id),
              onkeydown: (e) => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
                if (!step) return;
                const all = [...$("tabs").children].filter(
                    (b) => b.offsetParent,
                  ),
                  next =
                    all[
                      (all.indexOf(e.currentTarget) + step + all.length) %
                        all.length
                    ];
                next.click();
                next.focus();
              },
            },
            text,
          ),
        ),
      ),
      h(
        "section",
        { id: "talk", class: "panel", "aria-label": "Conversation" },
        h(
          "div",
          { id: "whose", hidden: true },
          h("h2", {}),
          h("button", { onclick: () => look("lead") }, "Back to the lead"),
        ),
        h("div", { id: "feed", tabIndex: 0 }),
        h(
          "button",
          {
            id: "fresh",
            hidden: true,
            onclick: () => {
              $("feed").lastElementChild?.scrollIntoView({ block: "end" });
              $("fresh").hidden = true;
              $("feed").focus({ preventScroll: true });
            },
          },
          "New messages ↓",
        ),
        h("div", { id: "turns" }),
        list,
        h("div", { id: "say" }, pics, say, open, add, file, send, sendHint()),
      ),
      h("section", {
        id: "plan",
        class: "panel side",
        role: "tabpanel",
        "aria-labelledby": "tab-plan",
      }),
      h(
        "section",
        {
          id: "changes",
          class: "panel side",
          role: "tabpanel",
          "aria-labelledby": "tab-changes",
        },
        h("div", { id: "files" }),
        h("div", { id: "notes", hidden: true }),
      ),
    ),
  );
  drawPics();
  drawNotes();
  showTab();
  peek(0);
  openBar();
  await load(true);
}

// On a phone the conversation is a tab too. On a computer it always shows, with the plan or the changes next to it.
const small = matchMedia("(max-width: 860px)");
small.onchange = () => $("work") && showTab();
// Until you choose a tab, the plan shows as soon as there is one.
function showTab(name = state.tab) {
  state.tab = name;
  const now =
    (small.matches || name !== "talk" ? name : "") ||
    (small.matches ? "talk" : state.plan ? "plan" : "changes");
  for (const b of $("tabs").children) {
    const on = b.id === "tab-" + now;
    b.setAttribute("aria-selected", on);
    b.tabIndex = on ? 0 : -1;
  }
  $("talk").hidden = small.matches && now !== "talk";
  $("plan").hidden = now !== "plan";
  $("changes").hidden = now !== "changes";
}
// Do you see the end of the conversation? On a phone the page scrolls, not the conversation.
const atEnd = (feed) =>
  small.matches
    ? feed.getBoundingClientRect().bottom < innerHeight + 80
    : feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
addEventListener(
  "scroll",
  () => {
    if ($("fresh") && atEnd($("feed"))) $("fresh").hidden = true;
  },
  true, // the conversation's own scrolling does not bubble
);
// Shows the work of one role in the middle.
function look(id) {
  state.look = id;
  if (small.matches) showTab("talk");
  if (state.parts) draw(true);
}

/* ---------- live task ---------- */
// All tasks in a folder share its files and its branch, so only one of them writes code at a time.
async function alone() {
  const active = Object.keys(await api("GET", "/session/active")),
    roots = new Set();
  for (const s of await Promise.all(active.map(kin)))
    if (s.location?.directory === state.folder) roots.add(s.parentID || s.id);
  roots.delete(state.task);
  for (const id of roots) {
    const [s, msgs] = await Promise.all([
      api("GET", `/session/${id}`),
      messagesOf(id),
    ]);
    if (writesCode([{ s, msgs, forms: [], asks: [], live: true }], state.conf))
      throw new Error(
        `“${s.title || "Another task"}” is writing code in this folder. Wait until it is finished, or stop it. Then send this again. Two tasks at once would mix their work.`,
      );
  }
}

function refresh(wait = 500) {
  if (!state.task) return;
  clearTimeout(state.timer);
  state.timer = setTimeout(
    () =>
      load().catch((e) => {
        alertUser(e.message);
        refresh(5000);
      }),
    wait,
  );
}

// Reuses what is already on screen, so open details and half-typed answers survive an update.
function sync(box, items) {
  const old = new Map([...box.children].map((n) => [n.dataset.key, n]));
  items.forEach((it, i) => {
    let n = old.get(it.key);
    if (!n || n.dataset.sig !== it.sig) {
      const fresh = it.make(),
        held = n?.contains(document.activeElement);
      fresh.dataset.key = it.key;
      fresh.dataset.sig = it.sig;
      if (n?.tagName === "DETAILS") fresh.open = n.open;
      if (n) n.replaceWith(fresh);
      if (held) fresh.querySelector("button, summary")?.focus();
      n = fresh;
    }
    old.delete(it.key);
    if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
  });
  old.forEach((n) => n.remove());
}

const messagesOf = (id, had) =>
  history(
    (cursor) =>
      api("GET", `/session/${id}/message`, {
        query: { limit: 200, ...(cursor ? { cursor } : { order: "desc" }) },
        whole: true,
      }),
    had,
  );
// What was said in one session of the open task. A teammate that is finished is not asked again until it changes.
async function talk(s, live) {
  const had = state.talks[s.id],
    at = JSON.stringify([s.time, s.revert]);
  if (had && !live && !had.live && had.at === at) return had.msgs;
  const msgs = await messagesOf(s.id, had?.msgs);
  state.talks[s.id] = { live, at, msgs };
  return msgs;
}

async function load(first) {
  const id = state.task,
    mine = ++state.tick;
  const [lead, kids, active] = await Promise.all([
    api("GET", `/session/${id}`),
    api("GET", "/session", {
      query: { parentID: id, limit: 1000, order: "asc" },
    }),
    api("GET", "/session/active"),
  ]);
  const crew = [lead, ...kids],
    dir = lead.location.directory;
  const [forms, asks, ...talks] = await Promise.all([
    api("GET", "/form", { dir }),
    api("GET", "/permission/request", { dir }),
    ...crew.map((s) => talk(s, !!active[s.id])),
  ]);
  const all = crew.map((s, i) => ({
    s,
    msgs: talks[i],
    forms: forms.filter((f) => f.sessionID === s.id),
    asks: asks.filter((a) => a.sessionID === s.id),
    live: !!active[s.id],
  }));
  if (state.task !== id || state.tick !== mine) return;
  // Started with --dangerously-skip-permissions. "once" saves nothing, so a normal start asks again.
  // ponytail: only the open task. Others wait until you open them, and what the terminal runs is not touched.
  if (link.skip)
    await Promise.all(
      all.flatMap((p) =>
        p.asks.splice(0).map((a) =>
          api("POST", `/session/${p.s.id}/permission/${a.id}/reply`, {
            body: { decision: "once" },
          }).catch(() => p.asks.push(a)),
        ),
      ),
    );
  state.crew = crew;
  state.parts = all;
  draw(first);
  await drawChanges(lead);
  // The team commits while it works, so the numbers in the bar follow.
  if (Date.now() - (state.looked || 0) > 10000) readGit().catch(() => {});
  // Live events do most of the work; this is the safety net.
  refresh(state.running ? 4000 : 20000);
}

// Shows what load() found. Choosing a teammate shows it again, without asking OpenCode.
function draw(first) {
  // What /undo took back stays stored until your next message, but it is not shown.
  const parts = state.parts.map((p) => {
    if (!p.s.revert) return p;
    const end = p.msgs.findIndex((m) => m.id === p.s.revert.messageID);
    return { ...p, msgs: p.msgs.slice(0, Math.max(end, 0)) };
  });
  const lead = parts[0].s,
    team = teamNow(parts, state.conf, Date.now()),
    { waiting } = team;
  state.running = parts.some((p) => p.live);
  $("stop").hidden = !state.running;
  $("say").hidden = waiting; // answer the question first; "write your own" covers the rest
  document.title = waiting
    ? "● Your turn · Vela"
    : state.running
      ? "Working · Vela"
      : `${lead.title || "Task"} · Vela`;
  state.now = {
    waiting,
    running: state.running,
    outcome: lead.outcome,
    lanes: LANES.map(([id]) => id).filter(
      (id) => team.roles[id].state === "work",
    ),
  };
  drawTabs();
  $("title").textContent = lead.title || "Untitled task";
  drawStages(team, lead);
  drawTeam(parts, team);
  $("spent").textContent =
    `${short(parts.reduce((n, p) => n + total(p.s.tokens), 0))} tokens used`;
  const mate = state.look !== "lead",
    name = ROLES[state.look].name;
  $("whose").hidden = !mate;
  $("whose").style = `--c:var(${ROLES[state.look].c})`;
  $("whose").firstElementChild.textContent = name;
  $("talk").setAttribute(
    "aria-label",
    mate ? `What the ${name.toLowerCase()} did` : "Conversation",
  );
  const feed = $("feed"),
    low = atEnd(feed),
    had = feed.children.length;
  sync(feed, mate ? mateItems(parts, state.look) : feedItems(parts[0], parts));
  sync($("turns"), turnItems(parts));
  if (first || low) feed.scrollTop = feed.scrollHeight;
  if (first || atEnd(feed)) $("fresh").hidden = true;
  else if (feed.children.length > had) $("fresh").hidden = false;
  state.plan = team.plan;
  drawPlan(waiting);
  showTab();
  // On a phone the page scrolls, so bring a new question into view.
  if (waiting && !state.waiting) {
    if (small.matches) showTab("talk");
    $("turns").firstElementChild?.scrollIntoView({ block: "nearest" });
  }
  state.waiting = waiting;
}

const STAGES = {
  ask: ["Questions", "--lead"],
  research: ["Research", "--researcher"],
  plan: ["Plan", "--lead"],
  code: ["Code", "--coder"],
  review: ["Review", "--reviewer"],
  report: ["Report", "--lead"],
  answer: ["Answer", "--lead"],
};
/* The route: one station for each stage. The lead's stages are on the upper track, those of a teammate on the lower one.
   A stage is done, now, skipped, stopped, "" (still to come), or "open" in the picture on the page for a new task. */
function route(stages, { waiting, running } = {}) {
  const low = (i) => stages[i] && STAGES[stages[i][0]][1] !== "--lead";
  return stages.map(([id, s], i) => {
    const last = i === stages.length - 1,
      bends = !last && low(i) !== low(i + 1),
      yours = s === "now" && waiting,
      cls = [
        s || "next",
        yours && "yours",
        s === "now" && running && !waiting && "rides",
        low(i) && "low",
        bends && "bends",
      ]
        .filter(Boolean)
        .join(" ");
    return {
      key: id,
      sig: cls + last,
      make: () =>
        h(
          "li",
          {
            class: cls,
            style: `--c:var(${STAGES[id][1]})`,
            "aria-current": s === "now" ? "step" : null,
          },
          last ? null : h("span", { class: "rail" }),
          bends
            ? svg(
                "svg",
                {
                  class: "bend",
                  viewBox: "0 0 24.5 38",
                  "aria-hidden": "true",
                },
                svg("path", {
                  d: low(i) ? "M0 27H3L19 11H24.5" : "M0 11H3L19 27H24.5",
                }),
              )
            : null,
          h("span", { class: "stop" }),
          STAGES[id][0],
          h("small", {}, yours ? "your turn" : s === "open" ? "" : s),
        ),
    };
  });
}
function drawStages({ stages, roles, waiting }, lead) {
  $("stages").hidden = !stages.length;
  sync($("stages"), route(stages, { waiting, running: state.running }));
  $("turn").hidden = !waiting;
  const busy = LANES.filter(([id]) => roles[id].state === "work").map(
    ([id]) => `The ${ROLES[id].name.toLowerCase()} is ${roles[id].doing}.`,
  );
  $("doing").textContent = waiting
    ? "The team is waiting for your answer below."
    : state.running
      ? busy.join(" ") || "The team is working."
      : {
          failed: "This task stopped because of an error.",
          interrupted: "You stopped this task. Write to the lead to continue.",
        }[lead.outcome] || "The team is ready for your next message.";
}

const STATES = {
  you: "Needs you",
  work: "Working",
  wait: "Waiting",
  done: "Finished",
  failed: "Failed",
  stopped: "Stopped",
  idle: "Idle",
  off: "Off",
};
// The cards stay on the page and only their words change, so a card you chose with the keyboard keeps its focus.
function drawTeam(parts, { roles, segs, you }) {
  // Short pauses between steps belong to the same stretch of work.
  const last = new Map();
  segs
    .sort((a, b) => a[1] - b[1])
    .forEach((s) => {
      const p = last.get(s[0]);
      if (p && s[1] - p[2] < 2500) {
        p[2] = Math.max(p[2], s[2]);
        p[3] ||= s[3];
        s.gone = true;
      } else last.set(s[0], s);
    });
  segs = segs.filter((s) => !s.gone);
  // Long waits are squeezed, so the strip shows work and not your coffee break.
  const times = [
      ...new Set([
        ...segs.flatMap((s) => [s[1], s[2]]),
        ...you.flatMap((y) => [y[0], y[1]]),
      ]),
    ].sort((a, b) => a - b),
    place = new Map();
  let x = 0;
  times.forEach((t, i) => {
    if (i) {
      const a = times[i - 1],
        busy = segs.some((s) => s[1] <= a && s[2] >= t);
      x += busy ? t - a : Math.min(t - a, 6000);
    }
    place.set(t, x);
  });
  const full = x || 1,
    bar = (a, b, cls) =>
      h("i", {
        class: cls,
        style: `left:${Math.min((place.get(a) / full) * 100, 98.5)}%;width:${((place.get(b) - place.get(a)) / full) * 100}%`,
      });
  for (const card of $("team").children) {
    const id = card.dataset.role,
      ids = LANES.find((l) => l[0] === id)[1],
      r = roles[id],
      part = (c) => card.querySelector("." + c),
      spare =
        r.agent.endsWith("-backup") &&
        (id === "coder" || geminiPick(state.conf[id])),
      used = parts
        .filter((p) => ids.includes(p.s.agent))
        .reduce((n, p) => n + total(p.s.tokens), 0);
    card.setAttribute("aria-pressed", id === state.look);
    part("who").textContent = ROLES[id].name;
    part("state").textContent = STATES[r.state];
    part("state").dataset.is = r.state;
    part("what").textContent = r.job;
    part("now").textContent =
      {
        you: "waiting for your answer",
        off: "turned off on the Team page",
        done: id === "lead" ? "ready for your next message" : "",
      }[r.state] || r.doing;
    part("tube").replaceChildren(
      ...segs
        .filter((s) => ids.includes(s[0]))
        .map((s) => bar(s[1], s[2], s[3] ? "live" : "")),
      // The time that the lead waited for your answer.
      ...(id === "lead" ? you.map((y) => bar(y[0], y[1], "yours")) : []),
    );
    part("model").textContent =
      r.state === "off"
        ? ""
        : (spare ? "Backup: " : "") +
          (r.model ? modelName(r.model) : modelOf(id));
    for (const c of ["what", "now", "model"])
      part(c).title = part(c).textContent;
    part("used").textContent = used ? `${short(used)} tokens` : "";
  }
}

function drawPlan(waiting) {
  const { text, answer } = state.plan || {};
  sync($("plan"), [
    {
      key: "plan",
      sig: `${text}|${answer}|${waiting}`,
      make: () =>
        text
          ? h(
              "div",
              {},
              md(text),
              answer || waiting
                ? h(
                    "p",
                    { class: answer ? "mine" : "soft" },
                    answer
                      ? h("span", { class: "asked" }, "Your answer: ")
                      : null,
                    answer || "The lead waits for your answer.",
                  )
                : null,
            )
          : h(
              "p",
              { class: "soft" },
              "No plan yet. The lead writes one before any code is written, and it stays here while the team works.",
            ),
    },
  ]);
}

// What one teammate was asked, what it did and what it answered.
// Gemini works outside OpenCode, so only the question and the answer are known.
function mateItems(parts, id) {
  const ids = LANES.find((l) => l[0] === id)[1],
    asked = (k, text) => ({
      key: k,
      sig: text,
      make: () =>
        h(
          "details",
          { style: "--c:var(--lead)" },
          h(
            "summary",
            {},
            h("span", { class: "name" }, "Lead"),
            " " + cut(text.replace(/[`*#]/g, ""), 110),
          ),
          md(text),
        ),
    });
  const jobs = parts
    .slice(1)
    .filter((p) => ids.includes(p.s.agent))
    .map((p) => [p.s.time.created, feedItems(p, parts, asked)]);
  for (const m of parts[0].msgs)
    (m.type === "assistant" ? m.content || [] : []).forEach((t, i) => {
      if (t.type !== "tool" || !ids.includes(outside(t))) return;
      const k = `g${m.id}:${i}`,
        text = (t.state.content || [])
          .map((c) => c.text || "")
          .filter((c) => !/^Exit code: \d+$/.test(c))
          .join("\n")
          .trim();
      jobs.push([
        t.time?.created || m.time.created,
        [
          asked(k, told(t)),
          {
            key: k + "a",
            sig: t.state.status + text,
            make: () =>
              didNotWork(t)
                ? h("p", { class: "error" }, text || "This did not work.")
                : text
                  ? h(
                      "div",
                      { style: `--c:var(${ROLES[id].c})` },
                      h(
                        "span",
                        { class: "name" },
                        `${ROLES[id].name} (Gemini)`,
                      ),
                      md(text),
                    )
                  : h(
                      "p",
                      { class: "soft" },
                      isOn(t) && parts[0].live
                        ? "Gemini is working. It shows its answer when it is finished."
                        : "No answer came back.",
                    ),
          },
        ],
      ]);
    });
  const items = jobs.sort((a, b) => a[0] - b[0]).flatMap((j) => j[1]);
  return items.length
    ? items
    : [
        {
          key: "none",
          sig: id,
          make: () =>
            h(
              "p",
              { class: "soft" },
              `The ${ROLES[id].name.toLowerCase()} has not worked in this task yet. ${ROLES[id].job}`,
            ),
        },
      ];
}

// The work changes lines: the lead hands it over, or a teammate gives it back.
const over = (from, to, ...text) =>
  h(
    "div",
    { class: "over", style: `--from:var(${from});--to:var(${to})` },
    h("span", {}, ...text),
  );

// One conversation: yours with the lead, or that of a teammate, where "asked" shows what the lead wrote.
function feedItems(part, parts, asked) {
  const names = new Map(parts.map((p) => [p.s.id, p.s.agent])),
    out = [];
  const say = (k, who, text) =>
    out.push({
      key: k,
      sig: text,
      make: () =>
        h(
          "div",
          { style: `--c:var(${role(who).c})` },
          h("span", { class: "name" }, role(who).name),
          md(text),
        ),
    });
  let steps = null;
  for (const m of part.msgs) {
    if (m.type === "user" && asked) {
      steps = null;
      out.push(asked(m.id, m.text));
    } else if (m.type === "user") {
      steps = null;
      const skill = (m.skills || []).map((s) => `/${s.id} `).join(""),
        text = skill + m.text,
        pics = (m.files || []).filter((f) => PICTURE.test(f.mime) && f.data);
      if (pics.length)
        out.push({
          key: m.id + "p",
          sig: String(pics.length),
          make: () =>
            h(
              "div",
              { class: "sent" },
              pics.map((f) =>
                h("img", {
                  src: `data:${f.mime};base64,${f.data}`,
                  alt: f.name || "Your picture",
                  title: f.name || "",
                }),
              ),
            ),
        });
      out.push({
        key: m.id,
        sig: text,
        // A command turns into a long text for the team. Show its start; a click shows the rest.
        make: () =>
          text.length > 600
            ? h(
                "details",
                { class: "mine" },
                h("summary", {}, cut(text.replace(/\s+/g, " "), 110)),
                text,
              )
            : h("div", { class: "mine" }, text),
      });
    } else if (m.type === "compaction") {
      steps = null;
      const t =
        {
          completed: "The older messages are summed up.",
          failed: "Summing up the older messages did not work.",
        }[m.status] || "Summing up the older messages…";
      out.push({
        key: m.id,
        sig: t,
        make: () => h("p", { class: "soft" }, t),
      });
    } else if (m.type === "synthetic") {
      const r = m.text.match(
        /<background-result[^>]*sessionID="(\w+)"[^>]*>([\s\S]*?)(<\/background-result>|$)/,
      );
      if (!r) continue;
      steps = null;
      const who = role(names.get(r[1])),
        body = r[2].trim();
      out.push({
        key: m.id,
        sig: body,
        make: () =>
          h(
            "details",
            { style: `--c:var(${who.c})` },
            h(
              "summary",
              {},
              over(
                who.c,
                "--lead",
                `The ${who.name.toLowerCase()} reported back`,
              ),
            ),
            md(body),
          ),
      });
    } else if (m.type === "assistant") {
      (m.content || []).forEach((c, i) => {
        const k = m.id + ":" + i;
        if (c.type === "text" && c.text.trim()) {
          steps = null;
          say(k, m.agent, c.text);
        }
        if (c.type !== "tool") return;
        if (c.name === "question") {
          const got = c.state.metadata?.answers;
          if (got) {
            steps = null;
            out.push({
              key: k,
              sig: JSON.stringify(got),
              make: () =>
                h(
                  "div",
                  { class: "mine" },
                  (c.state.input.questions || []).map((q, n) =>
                    h(
                      "div",
                      {},
                      h("div", { class: "asked" }, md(q.question || "")),
                      (got[n] || []).join(", ") || "No answer",
                    ),
                  ),
                ),
            });
          }
          return;
        }
        const to =
          outside(c) || (c.name === "subagent" && c.state?.input?.agent);
        if (to && !asked) {
          steps = null;
          const text = step(c, false),
            job = outside(c) ? "" : c.state.input.description || "",
            bad = c.state?.status === "error" ? " (did not work)" : "";
          out.push({
            key: k,
            sig: text + job + bad,
            make: () =>
              over(
                "--lead",
                role(to).c,
                text,
                job ? [": ", h("strong", {}, job)] : null,
                bad,
              ),
          });
          return;
        }
        if (!steps) {
          steps = { key: "s" + k, lines: [] };
          const s = steps;
          out.push({
            key: s.key,
            get sig() {
              return s.lines.join("\n");
            },
            make: () =>
              s.lines.length === 1
                ? h("p", { class: "soft" }, s.lines[0])
                : h(
                    "details",
                    { open: !!asked },
                    h("summary", {}, `${s.lines.length} steps`),
                    h(
                      "ul",
                      {},
                      s.lines.map((l) => h("li", {}, l)),
                    ),
                  ),
          });
        }
        const now = step(c, true);
        steps.lines.push(
          part.live && !m.time.completed && isOn(c)
            ? now[0].toUpperCase() + now.slice(1) + "…"
            : step(c, false) +
                (c.state?.status === "error" ? " (did not work)" : ""),
        );
      });
      if (m.error) {
        steps = null;
        const e = m.error,
          t =
            e.type === "aborted"
              ? "Stopped here."
              : LIMIT.test(e.type)
                ? `${e.type === "provider.free-limit" ? "The free limit of this model is reached." : e.message}${e.retryAfterMs ? ` It works again ${clock(m.time.created + e.retryAfterMs)}.` : ""} To go on now, choose another model on the Team page.`
                : e.message || "Something went wrong.";
        out.push({
          key: m.id + "e",
          sig: t,
          make: () => h("p", { class: "error" }, t),
        });
      } else if (m.retry && !m.time.completed && m.retry.at > Date.now()) {
        const t = `${(m.retry.error.message || "The model is not available").replace(/[.\s]+$/, "")}. The team tries again ${clock(m.retry.at)}.`;
        out.push({
          key: m.id + "r",
          sig: t,
          make: () => h("p", { class: "soft" }, t),
        });
      }
    }
  }
  if (asked) return out;
  if (part.s.revert)
    out.push({
      key: "undone",
      sig: "undone",
      make: () =>
        h(
          "p",
          { class: "soft" },
          "Your last message and its file changes are taken back. Write a new message to go on, or type /redo to bring them back.",
        ),
    });
  if (state.aside) {
    const { q, a } = state.aside;
    out.push({
      key: "aside",
      sig: q + a,
      make: () =>
        h(
          "div",
          { class: "aside" },
          h("p", { class: "soft" }, "Side question, not kept in the task"),
          h("p", {}, h("strong", {}, q)),
          md(a),
        ),
    });
  }
  return out;
}

/* ---------- your turn ---------- */
function turnItems(parts) {
  return parts.flatMap((p) => [
    ...p.forms.map((f) => ({
      key: f.id,
      sig: f.id,
      // The same card again, so half-given answers survive a look at another task.
      make: () => (state.cards[f.id] ||= questionCard(p.s, f)),
    })),
    ...p.asks.map((a) => ({
      key: a.id,
      sig: a.id,
      make: () => permissionCard(p.s, a),
    })),
  ]);
}

function questionCard(s, f) {
  const answer = {},
    send = h("button", { class: "main", disabled: true }, "Send answers");
  const fields = f.fields.filter((q) => !q.hidden),
    boxes = [];
  const shown = (q) =>
    (q.when || []).every(
      (w) => (answer[w.key] === w.value) === (w.op === "eq"),
    );
  const filled = (v) =>
    v !== undefined &&
    v !== "" &&
    !(Array.isArray(v) && !v.length) &&
    !Number.isNaN(v);
  const check = () => {
    boxes.forEach(([q, el]) => (el.hidden = !shown(q)));
    send.disabled = !fields.every(
      (q) => !shown(q) || q.required === false || filled(answer[q.key]),
    );
  };
  for (const q of fields) {
    const many = q.type === "multiselect",
      group = f.id + q.key,
      picks = [],
      el = h(
        "fieldset",
        {},
        h("legend", {}, md(q.description || q.title || "Question")),
      );
    const opts =
      q.options ||
      (q.type === "boolean"
        ? [
            { label: "Yes", value: true },
            { label: "No", value: false },
          ]
        : []);
    const other = h("input", {
      type: "text",
      placeholder: opts.length ? "Write your own answer" : q.placeholder || "",
      "aria-label": "Your own answer",
    });
    const read = () => {
      const own = other.value.trim(),
        on = picks
          .filter((x) => x.input.checked && x.value !== undefined)
          .map((x) => x.value),
        mineOn =
          !opts.length ||
          picks.some((x) => x.input.checked && x.value === undefined);
      if (many) answer[q.key] = [...on, ...(mineOn && own ? [own] : [])];
      else
        answer[q.key] = on.length
          ? on[0]
          : mineOn && own
            ? q.type === "number" || q.type === "integer"
              ? Number(own)
              : own
            : undefined;
      check();
    };
    const pick = (value, ...text) => {
      const input = h("input", {
        type: many ? "checkbox" : "radio",
        name: group,
        onchange: read,
      });
      picks.push({ input, value });
      return h("label", {}, input, ...text);
    };
    opts.forEach((o) =>
      el.append(
        pick(
          o.value ?? o.label,
          h(
            "span",
            {},
            h("b", {}, o.label),
            o.description !== o.label ? o.description : "",
          ),
        ),
      ),
    );
    if (!opts.length) el.append(other);
    else if (q.custom) {
      el.append(pick(undefined, other));
      other.onfocus = () => {
        picks[picks.length - 1].input.checked = true;
        read();
      };
    }
    other.oninput = other.onfocus || read; // typing chooses your own answer
    boxes.push([q, el]);
  }
  send.onclick = act(async () => {
    // Code follows after the plan, so this is where a second task waits.
    if (fields.some((q) => /\bplan\b/i.test(q.title || ""))) await alone();
    const out = Object.fromEntries(
      fields
        .filter((q) => shown(q) && filled(answer[q.key]))
        .map((q) => [q.key, answer[q.key]]),
    );
    await api("POST", `/session/${s.id}/form/${f.id}/reply`, {
      body: { answer: out },
    });
    refresh(0);
  });
  const skip = h(
    "button",
    {
      class: "plain",
      onclick: act(async () => {
        await api("DELETE", `/session/${s.id}/form/${f.id}`);
        refresh(0);
      }),
    },
    "Skip",
  );
  check();
  return h(
    "section",
    { class: "turn", "aria-label": "Your turn" },
    h(
      "h2",
      {},
      fields.length > 1
        ? "The lead has some questions"
        : "The lead has a question",
    ),
    boxes.map((b) => b[1]),
    h("div", { class: "row send" }, send, skip),
  );
}

function permissionCard(s, a) {
  const who = role(s.agent).name.toLowerCase(),
    what =
      {
        shell: "run a command",
        external_directory: "use a folder outside this project",
        edit: "change a file",
        read: "open a protected file",
        webfetch: "open a web page",
      }[a.action] || `use “${a.action}”`;
  const why = h("input", {
    type: "text",
    placeholder: "Say why, or what to do instead (optional)",
    "aria-label": "Reason",
  });
  const reply = (decision) =>
    act(async () => {
      await api("POST", `/session/${s.id}/permission/${a.id}/reply`, {
        body: {
          decision,
          ...(decision === "reject" && why.value.trim()
            ? { message: why.value.trim() }
            : {}),
        },
      });
      refresh(0);
    });
  const saves = [...new Set(a.save || [])];
  return h(
    "section",
    { class: "turn", "aria-label": "Your turn" },
    h("h2", {}, `The ${who} wants to ${what}`),
    a.message ? h("p", {}, a.message) : null,
    a.resources.map((r) => h("span", { class: "cmd" }, r)),
    saves.length
      ? h(
          "p",
          { class: "soft" },
          `“Always allow here” covers, in this project: ${saves.join(", ")}`,
        )
      : null,
    why,
    h(
      "div",
      { class: "row send" },
      h("button", { class: "main", onclick: reply("once") }, "Allow once"),
      saves.length
        ? h("button", { onclick: reply("always") }, "Always allow here")
        : null,
      h("button", { onclick: reply("reject") }, "No"),
    ),
  );
}

/* ---------- changes ---------- */
// Notes about changed lines wait below the files, so an update of a file never takes away a half-written one.
function addNote(file, [kind, line, code]) {
  const all = (state.notes[state.task] ||= []);
  let n = all.find(
    (n) => n.file === file && n.line === line && (n.kind === "d") === (kind === "d"),
  );
  if (!n) {
    n = { id: crypto.randomUUID(), file, kind, line, code, text: "" };
    all.push(n);
    drawNotes();
  }
  $("notes").querySelector(`[data-key="${n.id}"] input`).focus();
}
function drawNotes() {
  const box = $("notes"),
    id = state.task,
    all = state.notes[id] || [];
  if (!box) return;
  const keep = (list) => {
    state.notes[id] = list;
    drawNotes();
  };
  box.hidden = !all.length;
  sync(box, [
    ...all.map((n) => ({
      key: n.id,
      sig: "",
      make: () =>
        h(
          "div",
          { class: "note" },
          h("b", {}, noteAt(n)),
          h(
            "button",
            {
              class: "plain",
              "aria-label": `Remove the note about ${noteAt(n)}`,
              title: "Remove",
              onclick: () => keep(state.notes[id].filter((x) => x !== n)),
            },
            "✕",
          ),
          h("code", {}, n.code.slice(1).trim() || "(empty line)"),
          h("input", {
            type: "text",
            value: n.text,
            "aria-label": `Note about ${noteAt(n)}`,
            placeholder: "What should change here?",
            oninput: (e) => (n.text = e.target.value),
          }),
        ),
    })),
    ...(all.length
      ? [
          {
            key: "send",
            sig: String(all.length),
            make: () =>
              h(
                "button",
                {
                  class: "main",
                  onclick: act(async () => {
                    const ready = state.notes[id].filter((n) => n.text.trim());
                    if (!ready.length)
                      return $("notes").querySelector("input").focus();
                    if (state.waiting)
                      throw new Error(
                        "Answer the team's question first, then send your notes. They stay here.",
                      );
                    await sendTo(id, notesText(ready));
                    keep(state.notes[id].filter((n) => !ready.includes(n)));
                    if (state.task !== id) return;
                    if (small.matches) showTab("talk");
                    refresh(0);
                  }),
                },
                `Send ${many(all.length, "note")} to the lead`,
              ),
          },
        ]
      : []),
  ]);
}

// The arrow keys go from line to line, and Enter writes a note about one.
function diffKeys(e) {
  if (e.key === "Enter") e.target.click();
  const step = { ArrowDown: "nextElementSibling", ArrowUp: "previousElementSibling" }[
    e.key
  ];
  if (!step && e.key !== "Enter") return;
  e.preventDefault();
  let to = step && e.target[step];
  while (to && !to.hasAttribute("role")) to = to[step];
  to?.focus();
}
// One changed file, with its lines when you open it. With "note", a click on a line writes a note about it.
const changeCard = (f, note) =>
  h(
    "details",
    {},
    h(
      "summary",
      {},
      h("span", {}, f.file),
      h(
        "span",
        { class: "soft" },
        { added: "New", deleted: "Deleted", modified: "Changed" }[f.status] ||
          "",
      ),
      f.additions ? h("span", { class: "plus" }, "+" + f.additions) : null,
      f.deletions ? h("span", { class: "minus" }, "−" + f.deletions) : null,
    ),
    h(
      "pre",
      { class: "diff", onkeydown: note && diffKeys },
      patchLines(f.patch)
        .slice(0, 1500)
        .map((l, i, all) =>
          h(
            "span",
            {
              class: l[0],
              "data-n": l[1] || "",
              ...(note && l[1]
                ? {
                    role: "button",
                    tabIndex: i === all.findIndex((x) => x[1]) ? 0 : -1,
                    // Marking text to copy it is not a click on the line.
                    onclick: () => getSelection().isCollapsed && note(f.file, l),
                  }
                : {}),
            },
            l[2] || " ",
          ),
        ),
    ),
  );
async function drawChanges(lead) {
  const dir = lead.location.directory,
    mine = branchOf(state.parts[0].msgs);
  if (mine && !state.git) await readGit().catch(() => {}); // the task was just opened
  if (state.task !== lead.id || !$("files")) return;
  const now = state.git?.branch;
  // The folder can be on the branch of another task by now, and those changes are not from this one.
  if (mine && now && mine !== now) {
    const here = state.git.here.includes(mine);
    $("tab-changes").replaceChildren("Changes");
    return sync($("files"), [
      {
        key: "else",
        sig: [mine, now, here].join(),
        make: () =>
          h(
            "div",
            {},
            h(
              "p",
              { class: "soft" },
              here
                ? `The work of this task is on ${mine}. The folder is on ${now} now, so its changes are not shown here.`
                : `The work of this task was on ${mine}. This branch is not on this computer any more. It may be merged.`,
            ),
            here
              ? h(
                  "button",
                  { onclick: act(() => switchTo(mine)) },
                  `Switch to ${mine}`,
                )
              : null,
          ),
      },
    ]);
  }
  let files = [];
  // Everything on this branch, or unsaved work when there is no main branch to compare with.
  for (const mode of ["branch", "working"]) {
    files = await api("GET", "/vcs/diff", { dir, query: { mode } }).catch(
      () => [],
    );
    if (files.length) break;
  }
  if (state.task !== lead.id || !$("files")) return;
  $("tab-changes").replaceChildren(
    "Changes",
    files.length ? h("small", {}, String(files.length)) : "",
  );
  const items = files.map((f) => ({
    key: f.file,
    sig:
      f.patch.length +
      ":" +
      f.additions +
      ":" +
      f.deletions +
      f.patch.slice(-80),
    make: () => changeCard(f, addNote),
  }));
  if (items.length)
    items.unshift({
      key: "hint",
      sig: "",
      make: () =>
        h(
          "p",
          { class: "soft" },
          "Open a file and click a line to write a note about it for the lead.",
        ),
    });
  else
    items.push({
      key: "-",
      sig: "-",
      make: () =>
        h(
          "p",
          { class: "soft" },
          "No changes to show. Files appear here when the coder writes them.",
        ),
    });
  sync($("files"), items);
}

/* ---------- run the project, and Git ---------- */
// Turns any text into one harmless word for the shell. Only for what the person typed or chose here,
// and for the names of files, folders and branches.
const word = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

// Run and Git: a row above the box for a new task, or next to the name of an open one.
function projectBar(title, stop) {
  return h(
    "section",
    { id: "bar", "aria-label": "Run and Git" },
    h(
      "div",
      { class: "top" },
      title,
      h(
        "div",
        { class: "row go" },
        stop,
        h("div", { id: "git", class: "row" }),
        h(
          "div",
          { class: "start" },
          h(
            "button",
            {
              id: "go-run",
              class: "main",
              onclick: act(() => startIt()),
            },
            "Run",
          ),
          h("button", {
            id: "run-how",
            class: "plain",
            title: "Change how the project starts",
            onclick: act(() => panel("how", howPanel)),
          }),
        ),
      ),
    ),
    h("p", { id: "told", role: "status", hidden: true }),
    h("div", { id: "bar-panel", hidden: true }),
    h("div", { id: "runs" }),
  );
}
async function openBar() {
  const dir = state.folder;
  state.git = null;
  await Promise.all([
    findWays()
      .then(drawRun)
      .catch(() => {}),
    findRuns()
      .then(watchRuns)
      .catch(() => {}),
    readGit().catch(() => {}),
  ]);
  // Looks once in 5 minutes if GitHub has something new. This changes no files.
  const last = (state.asked ||= {});
  if (
    state.folder === dir &&
    state.git?.url &&
    !(Date.now() - last[dir] < 300000)
  ) {
    last[dir] = Date.now();
    await git("git fetch --prune origin").catch(() => {});
    await readGit().catch(() => {});
  }
}
// One panel at a time. The same button closes it again.
async function panel(name, make) {
  const p = $("bar-panel"),
    close = !p.hidden && p.dataset.name === name;
  p.hidden = true;
  tell("");
  if (close) return;
  fill(p, await make());
  p.dataset.name = name;
  p.hidden = false;
  p.querySelector("input[type=text]")?.focus();
}
function tell(text, ...more) {
  if (!$("told")) return;
  $("told").hidden = !text;
  fill($("told"), text, ...more);
}

/* ----- run ----- */
// How projects usually start. The first one that fits is the suggestion.
const STARTS = [
  [/^(docker-)?compose\.ya?ml$/, "docker compose up"],
  [/^manage\.py$/, "python3 manage.py runserver"],
  [/^(app|main)\.py$/, "python3 $&"],
  [/^Cargo\.toml$/, "cargo run"],
  [/^go\.mod$/, "go run ."],
  [/\.csproj$/, "dotnet run"],
  [/^pubspec\.yaml$/, "flutter run"],
  // Port 0 takes any free port, and only this computer can open the page.
  [/^index\.html$/, "python3 -m http.server 0 --bind 127.0.0.1"],
];
const SKIP = /^(\.|node_modules$|venv$|dist$|build$|graphify-out$)/;
async function findWays() {
  const dir = state.folder,
    list = (path) =>
      api("GET", "/fs/list", { dir, query: path ? { path } : {} }).catch(
        () => [],
      ),
    top = await list(),
    // ponytail: looks one folder deep, in the first 20 folders. Deeper projects need a typed command.
    subs = top
      .filter((i) => i.type === "directory")
      .map((i) => i.path.replace(/\/$/, ""))
      .filter((n) => !SKIP.test(n))
      .slice(0, 20);
  const look = async (sub, items) => {
    const names = items.map((i) => base(i.path)),
      has = (n) => names.includes(n),
      go = sub ? `cd ${/^[\w.-]+$/.test(sub) ? sub : word(sub)} && ` : "",
      out = [];
    if (has("package.json")) {
      let pkg = {};
      try {
        pkg = JSON.parse(
          await readFile(dir, (sub ? sub + "/" : "") + "package.json"),
        );
      } catch {
        /* a broken package.json has no start command to offer */
      }
      const tool = has("pnpm-lock.yaml")
          ? "pnpm"
          : has("yarn.lock")
            ? "yarn"
            : has("bun.lock") || has("bun.lockb")
              ? "bun"
              : "npm",
        needs =
          !has("node_modules") && (pkg.dependencies || pkg.devDependencies);
      for (const s of ["dev", "start", "serve", "preview"])
        if (pkg.scripts?.[s])
          out.push(
            `${go}${needs ? tool + " install && " : ""}${tool} run ${s}`,
          );
    }
    for (const [file, command] of STARTS) {
      const hit = names.find((n) => file.test(n));
      // A web project with its own start command does not need the plain file server.
      if (hit && !(hit === "index.html" && out.length))
        out.push(
          go +
            hit.replace(
              /^.*$/,
              WINDOWS ? command.replace("python3", "python") : command,
            ),
        );
    }
    return out;
  };
  const found = (
    await Promise.all([
      look("", top),
      ...subs.map(async (s) => look(s, await list(s))),
    ])
  ).flat();
  let saved = {};
  try {
    saved = JSON.parse(
      (await result('cat "$HOME/.config/ai-team.runs.json" 2>/dev/null'))
        .output,
    );
  } catch {
    /* nothing saved yet */
  }
  if (state.folder !== dir) return;
  state.saved = saved;
  state.ways = found;
  state.how = saved[dir] || found[0] || "";
}
function howPanel() {
  const box = h("input", {
      type: "text",
      "aria-label": "Start command",
      placeholder: "For example: npm run dev",
      value: state.how,
    }),
    save = h(
      "button",
      {
        class: "main",
        onclick: act(async () => {
          const command = box.value.trim();
          if (!command) return box.focus();
          await api("POST", "/experimental/fs/write", {
            dir: state.home,
            query: { path: state.home + "/.config/ai-team.runs.json" },
            raw: JSON.stringify(
              { ...state.saved, [state.folder]: command },
              null,
              2,
            ),
          });
          state.saved = { ...state.saved, [state.folder]: command };
          state.how = command;
          await startIt(command);
        }),
      },
      "Save and run",
    );
  box.spellcheck = false;
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) save.click();
  });
  return h(
    "div",
    {},
    h("h2", {}, "How does this project start?"),
    h(
      "p",
      { class: "soft" },
      state.ways.length
        ? "Found in this folder. Click one, or type your own command."
        : "No start command was found. Type the one you use in the terminal.",
    ),
    state.ways.length
      ? h(
          "div",
          { class: "row", style: "margin-bottom:.8rem" },
          state.ways.map((w) =>
            h(
              "button",
              {
                onclick: () => {
                  box.value = w;
                  box.focus();
                },
              },
              w,
            ),
          ),
        )
      : null,
    h("div", { class: "line" }, box, save),
  );
}

const mine = () => state.runs.filter((r) => r.dir === state.folder);
// node_modules must never end up in a commit, also when the project forgot to say so. This note stays on this computer.
const PREPARE =
  'if ex=$(git rev-parse --git-path info/exclude 2>/dev/null) && ! git check-ignore -q node_modules/x; then mkdir -p "$(dirname "$ex")"; echo node_modules/ >> "$ex"; fi; ';
async function startIt(command) {
  if (!command) {
    await findWays();
    command = state.how;
  }
  if (!command) return panel("how", howPanel);
  const old = mine().find((r) => r.command === command);
  if (old) await stopIt(old);
  const { id } = await api("POST", "/shell", {
    dir: state.folder,
    body: {
      command:
        TOOLS +
        "export PYTHONUNBUFFERED=1; " +
        (/\binstall\b/.test(command) ? PREPARE : "") +
        command,
      metadata: { aiTeam: command },
    },
  });
  $("bar-panel").hidden = true;
  state.runs.push({
    id,
    dir: state.folder,
    command,
    ...FRESH,
    open: !$("work"),
  });
  watchRuns();
}
const FRESH = { text: "", at: 0, live: true, open: true };
async function stopIt(r) {
  await api("DELETE", `/shell/${r.id}`, { dir: r.dir }).catch(() => {});
  state.runs = state.runs.filter((x) => x !== r);
  drawRun();
}
// Programs keep running when the page is closed. This finds them again.
async function findRuns() {
  const dir = state.folder;
  for (const s of await api("GET", "/shell", { dir }))
    if (s.metadata?.aiTeam && !state.runs.some((r) => r.id === s.id))
      state.runs.push({
        id: s.id,
        dir,
        command: String(s.metadata.aiTeam),
        ...FRESH,
        open: false,
      });
}
// The address that the program tells. Only an address on this computer becomes a link.
function addressIn(text) {
  const m = text.match(
    /https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(:\d+)?(\/[^\s"'<>)\]]*)?/,
  );
  if (m)
    return m[0].split("://")[0] + "://localhost" + (m[2] || "") + (m[3] || "/");
  const port = text.match(
    /(?:listening|running|started|serving|ready)\D{0,30}(?:port|on|:)\s*(\d{4,5})\b(?![-/.:]\d)/i,
  );
  return port ? `http://localhost:${port[1]}/` : "";
}
async function watchRuns() {
  clearTimeout(state.watch);
  if (!$("runs")) return;
  await Promise.all(
    mine()
      .filter((r) => r.live && !r.busy)
      .map(async (r) => {
        r.busy = true;
        try {
          const now = await api("GET", `/shell/${r.id}`, { dir: r.dir });
          for (let more = true; more; ) {
            const o = await api("GET", `/shell/${r.id}/output`, {
              dir: r.dir,
              query: { cursor: r.at },
            });
            more = o.cursor > r.at && o.cursor < o.size;
            r.at = o.cursor;
            r.text = (r.text + o.output)
              .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
              .replace(/[^\n]*\r(?!\n)/g, "")
              .slice(-30000);
          }
          const url = r.url || addressIn(r.text);
          r.url = URL.canParse(url) ? url : "";
          if (now.status !== "running") {
            r.live = false;
            r.exit = now.exit ?? 1;
            r.open ||= r.exit !== 0;
          }
        } catch {
          r.live = false; // OpenCode was restarted, and the program ended with it
        }
        r.busy = false;
      }),
  );
  drawRun();
  if (mine().some((r) => r.live)) state.watch = setTimeout(watchRuns, 1200);
}
function drawRun() {
  if (!$("runs")) return;
  const now = mine().find((r) => r.live && r.command === state.how);
  $("go-run").textContent = now ? "Restart" : "Run";
  $("run-how").textContent = state.how || "Choose how to start it";
  sync(
    $("runs"),
    mine().map((r) => ({
      key: r.id,
      sig: [r.live, r.url, r.exit].join(),
      make: () => runRow(r),
    })),
  );
  for (const r of mine()) {
    const row = $("runs").querySelector(`[data-key="${r.id}"]`),
      pre = row.querySelector("pre"),
      low = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
    pre.hidden = !r.open;
    row.querySelector(".show").textContent = r.open
      ? "Hide output"
      : "Show output";
    const text = r.text.trim() || (r.live ? "Starting…" : "No output.");
    if (pre.textContent !== text) pre.textContent = text;
    if (low) pre.scrollTop = pre.scrollHeight;
  }
}
function runRow(r) {
  return h(
    "div",
    { class: "run" },
    h(
      "div",
      { class: "row" },
      h("span", {
        class: "dot " + (r.live ? "on" : r.exit === 0 ? "done" : "failed"),
      }),
      h("b", {}, r.command),
      h(
        "span",
        { class: "soft" },
        r.live
          ? "Running"
          : r.exit === 0
            ? "Finished"
            : r.exit === undefined
              ? "Ended"
              : "Stopped with an error",
      ),
      h("span", { class: "gap" }),
      r.live && r.url
        ? h(
            "a",
            {
              class: "button",
              href: r.url,
              target: "_blank",
              rel: "noopener noreferrer",
            },
            `Open ${new URL(r.url).host}`,
          )
        : null,
      !r.live && r.exit
        ? h(
            "button",
            { class: "main", onclick: () => askToFix(r) },
            "Ask the team to fix it",
          )
        : null,
      h("button", {
        class: "show plain",
        onclick: () => {
          r.open = !r.open;
          drawRun();
        },
      }),
      h(
        "button",
        {
          "aria-label": `${r.live ? "Stop" : "Close"} ${r.command}`,
          onclick: act(() => stopIt(r)),
        },
        r.live ? "Stop it" : "Close",
      ),
    ),
    h("pre", { class: "out", tabIndex: 0 }),
  );
}
// Only fills in the text box, so the person sees what goes to the team before it is sent.
function askToFix(r) {
  const box = $("task") || $("say")?.querySelector("textarea");
  if (!box) return;
  box.value = `I start the project with "${r.command}". It stops with the error below. Find the cause and fix it.\n\n${r.text.trim().split("\n").slice(-40).join("\n")}`;
  box.focus();
  box.scrollIntoView({ block: "center" });
}

/* ----- Git ----- */
// Git never waits for a password here. It uses the sign-in that is already on this computer.
const GIT =
  'export GIT_TERMINAL_PROMPT=0 LC_MESSAGES=C GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-$(git config core.sshCommand || echo ssh)} -oBatchMode=yes"; ';
const git = (command) => result(GIT + command, state.folder);
const LOOK =
  'git rev-parse --is-inside-work-tree 2>/dev/null; git status --porcelain=v2 --branch --untracked-files=no 2>/dev/null; git for-each-ref --sort=-committerdate --format="ref %(refname)" refs/heads refs/remotes/origin 2>/dev/null; echo "head $(git symbolic-ref -q --short refs/remotes/origin/HEAD)"; echo "url $(git remote get-url origin 2>/dev/null)"; echo "local $(git rev-list --count HEAD --not --remotes 2>/dev/null)"; echo "last $(git log -1 --format=%s 2>/dev/null)"; echo "merge $(git rev-parse -q --verify MERGE_HEAD)"';
async function readGit() {
  const dir = state.folder,
    [{ output }, files] = await Promise.all([
      git(LOOK),
      api("GET", "/vcs/status", { dir }).catch(() => []),
    ]);
  if (state.folder !== dir) return;
  const get = (name) =>
      output.match(new RegExp(`^${name} (.*)$`, "m"))?.[1].trim() || "",
    refs = (at) =>
      [...output.matchAll(new RegExp(`^ref ${at}/(.+)$`, "gm"))]
        .map((m) => m[1])
        .filter((n) => n !== "HEAD"),
    ab = output.match(/^# branch\.ab \+(\d+) -(\d+)$/m),
    head = get("# branch.head"),
    here = refs("refs/heads"),
    there = refs("refs/remotes/origin");
  state.looked = Date.now();
  state.git = /^true/.test(output)
    ? {
        branch: head === "(detached)" ? "" : head,
        here,
        there: there.filter((n) => !here.includes(n)),
        main:
          get("head").replace(/^origin\//, "") ||
          ["main", "master"].find(
            (n) => here.includes(n) || there.includes(n),
          ) ||
          "",
        url: get("url"),
        // Without these numbers the branch is not on GitHub, or was deleted there.
        known: !!ab,
        ahead: +(ab?.[1] || 0),
        behind: +(ab?.[2] || 0),
        local: +get("local"),
        last: get("last"),
        merging: !!get("merge"),
        empty: /^# branch\.oid \(initial\)$/m.test(output),
        dirty: /^[12u] /m.test(output),
        files,
      }
    : { none: true };
  drawGit();
}
// The address of the project on github.com, without a name or password that may be in it.
function webOf(url) {
  const m = url.match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/);
  return m ? "https://github.com/" + m[1] : "";
}
function drawGit() {
  const box = $("git"),
    g = state.git;
  if (!box || !g) return;
  try {
    if (box.querySelector("select:open")) return; // never closes a menu that is open right now
  } catch {
    /* an older browser without :open */
  }
  if (g.none)
    return sync(box, [
      {
        key: "none",
        sig: "",
        make: () =>
          h(
            "button",
            {
              title: "Keeps every version of your files",
              onclick: act(async () => {
                await api("POST", "/vcs/init", { dir: state.folder });
                await readGit();
                tell("Git now keeps the versions of this project.");
              }),
            },
            "Start with Git",
          ),
      },
    ]);
  const n = g.files.length,
    up = syncStep(g);
  sync(box, [
    {
      key: "branch",
      sig: JSON.stringify([g.branch, g.here, g.there]),
      make: () => branchMenu(g),
    },
    {
      key: "commit",
      sig: String(n),
      make: () =>
        h(
          "button",
          {
            id: "commit",
            disabled: !n,
            onclick: act(() => panel("commit", commitPanel)),
          },
          n ? `Commit ${many(n, "file")}` : "Nothing to commit",
        ),
    },
    ...(up
      ? [
          {
            key: "sync",
            sig: up[0],
            make: () =>
              h(
                "button",
                {
                  title: up[2],
                  onclick: act(async (e) => {
                    const b = e.currentTarget || e.target;
                    b.textContent = "One moment…";
                    try {
                      await up[1]();
                    } finally {
                      b.textContent = up[0];
                    }
                  }),
                },
                up[0],
              ),
          },
        ]
      : []),
    {
      key: "more",
      sig: "",
      make: () =>
        h(
          "button",
          {
            class: "plain",
            onclick: act(() => panel("more", morePanel)),
          },
          "More",
        ),
    },
  ]);
}
// The one next step with GitHub: its name, what it does, and what it means.
function syncStep(g) {
  if (!g.url || !g.branch || g.empty) return null;
  if (!g.known) return ["Publish branch", push, "Puts this branch on GitHub"];
  if (g.behind)
    return [`Pull ${g.behind}`, pull, "Gets new commits from GitHub"];
  if (g.ahead) return [`Push ${g.ahead}`, push, "Sends your commits to GitHub"];
  return [
    "Check GitHub",
    async () => {
      await change("git fetch --prune origin", { reads: true });
      const { ahead, behind } = state.git;
      tell(
        behind
          ? `GitHub has ${many(behind, "new commit")}.`
          : ahead
            ? ""
            : "This branch is the same here and on GitHub.",
      );
    },
    "Looks for new commits",
  ];
}
// A new branch or new files under the hands of a working team would mix up its work.
// While it waits for an answer from you, a commit is fine.
async function quiet(commit) {
  const [tasks, active] = await Promise.all([
    api("GET", "/session", {
      query: { directory: state.folder, limit: 100, order: "desc" },
    }),
    api("GET", "/session/active"),
  ]);
  if (tasks.some((t) => active[t.id]) && !(commit && state.waiting))
    throw new Error(
      "The team is working in this folder. Wait until it is finished, or stop it first.",
    );
}
async function change(command, { commit, reads } = {}) {
  tell("");
  if (!reads) await quiet(commit);
  const r = await git(command);
  await readGit();
  refresh(0);
  if (r.exit !== 0) throw new Error(whyNot(r));
  return r;
}
const UNFINISHED =
  "if git rev-parse -q --verify MERGE_HEAD >/dev/null; then exit 9; fi; ";
function whyNot({ exit, output }) {
  const has = (re) => re.test(output);
  if (exit === 9)
    return "An earlier merge in this folder is not finished. Finish it in your editor, or ask the team, then try again.";
  if (exit === 7)
    return "Some files still have the marks <<<<<<< and >>>>>>>. Choose what stays in these places first, then commit.";
  if (exit === 8)
    return "Both sides changed the same lines, so nothing was merged and your files are as before. You can ask the team to merge the two branches and solve the conflicts.";
  if (has(/would be overwritten|commit your changes or stash/))
    return "You have changes that would be lost. Commit them first, then try again.";
  if (has(/not possible to fast-forward|diverging branches/i))
    return "You and GitHub both have new commits. Commit your changes first, then pull.";
  if (has(/\(fetch first\)|non-fast-forward/))
    return "GitHub has newer commits. Click Pull first, then push again.";
  if (
    has(
      /Authentication failed|could not read (Username|Password)|Permission denied|Repository not found|terminal prompts disabled/,
    )
  )
    return "GitHub did not accept the sign-in of this computer, or your account may not change this project. Sign in with GitHub Desktop or VS Code, then try again.";
  if (
    has(
      /Could not resolve host|unable to access|Connection (refused|timed out)/,
    )
  )
    return "GitHub cannot be reached. Check your internet, then try again.";
  if (has(/tell me who you are|empty ident/))
    return 'Git does not know your name yet. Run this once in Terminal: git config --global user.name "Your Name" and git config --global user.email "you@example.com"';
  if (has(/already exists/)) return "There is already a branch with this name.";
  return (
    output
      .split("\n")
      .filter((l) => l.trim() && !/^hint:/.test(l))
      .slice(-4)
      .join(" ") || "Git could not do this."
  );
}
const push = async () => {
  const { known, branch: b } = state.git;
  // A branch that GitHub already has, but that is not tied to it yet, is tied first. Then Pull works too.
  await change(
    (known
      ? ""
      : `git fetch -q origin; git branch -q -u origin/${word(b)} 2>/dev/null; `) +
      "git push -u origin HEAD",
    { commit: true },
  );
  const web = webOf(state.git.url),
    { branch, main } = state.git;
  tell(
    `${branch} is now on GitHub. `,
    web && main && branch !== main ? pullRequest(web) : null,
  );
};
const away = (href, text) =>
  h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
const pathOf = (branch) => branch.split("/").map(encodeURIComponent).join("/");
const pullRequest = (web) =>
  away(
    `${web}/compare/${pathOf(state.git.main)}...${pathOf(state.git.branch)}?expand=1`,
    "Create a pull request",
  );
async function pull() {
  // With changes that are not committed, only the safe kind of pull runs. It never mixes two versions.
  await change(
    UNFINISHED +
      (state.git.dirty
        ? "git pull --ff-only"
        : "git pull --no-rebase --no-edit || { git rev-parse -q --verify MERGE_HEAD >/dev/null || exit 1; git merge --abort; exit 8; }"),
  );
  tell("You now have the newest version from GitHub.");
}
async function switchTo(name) {
  const had = state.git.files.length;
  await change("git switch " + word(name));
  tell(
    `You are now on ${name}.` +
      (had && state.git.files.length
        ? " Your changes that are not committed came with you."
        : ""),
  );
}
async function newBranch(text) {
  const name = text.trim().replace(/\s+/g, "-");
  if (
    !/^[\p{L}\p{N}_][\p{L}\p{N}_./-]*$/u.test(name) ||
    /\.\.|\/\/|[./]$|\.lock$|\/\./.test(name)
  )
    throw new Error(
      "Use letters, numbers and hyphens for a branch name, for example dark-mode.",
    );
  await change("git switch -c " + word(name));
  $("bar-panel").hidden = true;
  tell(`You are now on the new branch ${name}.`);
}
function branchMenu(g) {
  const group = (title, names) =>
      names.length
        ? h(
            "optgroup",
            STYLED ? {} : { label: title },
            STYLED ? h("legend", {}, title) : null,
            names.map((n) => choice(n, n, {})),
          )
        : null,
    now = g.branch || "?",
    sel = h(
      "select",
      {
        id: "branch",
        "aria-label": "Branch",
        onchange: act(async () => {
          const to = sel.value;
          sel.value = now;
          if (to === "+") return panel("more", morePanel);
          sel.disabled = true;
          try {
            await switchTo(to);
          } finally {
            sel.disabled = false;
          }
        }),
      },
      STYLED ? h("button", { type: "button" }, h("selectedcontent")) : null,
      g.here.includes(now) ? null : choice(now, g.branch || "No branch", {}),
      group("On this computer", g.here),
      group("Only on GitHub", g.there),
      g.empty ? null : choice("+", "New branch…", {}),
    );
  sel.value = now;
  return sel;
}

// Files that often hold passwords. They start without a tick.
const SECRET =
  /(^|\/)(\.env(?!\.(example|sample|template)$)(\..+)?|id_(rsa|ed25519)|credentials(\.json)?|.*\.(pem|key|p12|pfx))$/i;
async function commitPanel() {
  const files = await api("GET", "/vcs/diff", {
    dir: state.folder,
    query: { mode: "working" },
  });
  const boxes = files.map((f) =>
      h("input", {
        type: "checkbox",
        checked: !SECRET.test(f.file),
        "aria-label": `Commit ${f.file}`,
      }),
    ),
    secrets = files.filter((f) => SECRET.test(f.file)).length,
    text = h("input", {
      type: "text",
      "aria-label": "What did you change?",
      placeholder: "What did you change? For example: Add dark mode",
    }),
    go = h(
      "button",
      {
        class: "main",
        onclick: act(async () => {
          const message = text.value.trim(),
            picked = files.filter((_, i) => boxes[i].checked);
          if (!picked.length) throw new Error("Tick at least one file first.");
          if (!message) return text.focus();
          const names = (list) => list.map((f) => word(f.file)).join(" "),
            fresh = picked.filter((f) => f.status === "added"),
            m = word(message);
          let command = `cd "$(git rev-parse --show-toplevel)" && ${fresh.length ? `git --literal-pathspecs add -- ${names(fresh)} && ` : ""}git --literal-pathspecs commit -m ${m} -- ${names(picked)}`;
          // Two cases need all files at once: the end of a merge, and a list that is too long for one command.
          if (state.git.merging || command.length > 100000) {
            if (picked.length < files.length)
              throw new Error(
                state.git.merging
                  ? "A merge is not finished yet. Tick all files to finish it."
                  : "These are too many files to choose from. Tick all of them.",
              );
            command = `git diff --check | grep -q "leftover conflict marker" && exit 7; git add -A -- . && git commit -m ${m}`;
          }
          await change(command, { commit: true });
          $("bar-panel").hidden = true;
          tell(
            `Saved as a commit on ${state.git.branch}.` +
              (state.git.url
                ? " It is only on this computer until you push it."
                : ""),
          );
        }),
      },
      `Commit to ${state.git.branch || "no branch"}`,
    );
  text.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) go.click();
  });
  return h(
    "div",
    {},
    h("h2", {}, "Commit your changes"),
    h("div", { class: "line" }, text, go),
    secrets
      ? h(
          "p",
          { class: "error" },
          `${many(secrets, "file")} without a tick may hold passwords. Such files should stay on this computer.`,
        )
      : null,
    h(
      "div",
      { class: "picks" },
      files.map((f, i) => h("div", { class: "pick" }, boxes[i], changeCard(f))),
    ),
  );
}

async function morePanel() {
  const g = state.git,
    web = webOf(g.url),
    other = g.main && g.branch && g.branch !== g.main,
    name = h("input", {
      type: "text",
      "aria-label": "Name of the new branch",
      placeholder: "Name of the new branch",
    }),
    make = h(
      "button",
      {
        onclick: act(() =>
          name.value.trim() ? newBranch(name.value) : name.focus(),
        ),
      },
      "Create branch",
    );
  name.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) make.click();
  });
  const log = g.empty
    ? []
    : (await git('git log -12 --format="%h%x09%s%x09%an, %ar"')).output
        .split("\n")
        .filter((l) => l.includes("\t"))
        .map((l) => l.split("\t"));
  return h(
    "div",
    {},
    g.empty
      ? h(
          "p",
          {},
          "Make a first commit. After that you can use branches and GitHub.",
        )
      : [
          h("h2", {}, "New branch"),
          h(
            "p",
            { class: "soft" },
            `It starts from ${g.branch || "here"}, so your work there stays as it is.`,
          ),
          h("div", { class: "line" }, name, make),
        ],
    other || web || g.local
      ? h(
          "div",
          { class: "row", style: "margin-top:1rem" },
          other
            ? h(
                "button",
                { onclick: act(() => mergeInto(g.branch, g.main)) },
                `Merge ${g.branch} into ${g.main}`,
              )
            : null,
          g.local && !g.empty
            ? h("button", { onclick: act(undoCommit) }, "Undo the last commit")
            : null,
          other && web && g.known ? pullRequest(web) : null,
          web
            ? away(
                g.known ? `${web}/tree/${pathOf(g.branch)}` : web,
                "Open on GitHub",
              )
            : null,
        )
      : null,
    !g.url && !g.empty ? hubForm() : null,
    log.length
      ? [
          h("h2", { style: "margin-top:1.2rem" }, "Last commits"),
          h(
            "ul",
            { class: "log" },
            log.map(([id, text, who]) =>
              h(
                "li",
                {},
                h("span", {}, text),
                h("small", { class: "soft" }, `${who}, ${id}`),
              ),
            ),
          ),
        ]
      : null,
  );
}
async function mergeInto(from, to) {
  if (state.git.dirty)
    throw new Error("Commit your changes first, then merge.");
  await change(
    `${UNFINISHED}git switch ${word(to)} && { git merge --no-edit ${word(from)} || { git rev-parse -q --verify MERGE_HEAD >/dev/null && c=8 || c=1; git merge --abort; git switch ${word(from)}; exit $c; }; }`,
  );
  $("bar-panel").hidden = true;
  tell(
    `${from} is now part of ${to}, and you are on ${to}. `,
    h(
      "button",
      {
        class: "plain",
        onclick: act(async () => {
          await change("git branch -d " + word(from));
          tell(`${from} is deleted on this computer. Its work is in ${to}.`);
        }),
      },
      `Delete ${from}`,
    ),
  );
}
async function undoCommit() {
  const { last } = state.git;
  if (
    !confirm(
      `Undo the commit “${last}”? Your files stay as they are, and you can commit them again.`,
    )
  )
    return;
  await change(
    "git rev-parse -q --verify HEAD~1 >/dev/null || { echo This is the first commit, so it stays.; exit 1; }; git reset --soft HEAD~1",
  );
  $("bar-panel").hidden = true;
  tell(`The commit “${last}” is undone. Your files did not change.`);
}
// GitHub makes the empty project on its own page. Here it is only connected.
function hubForm() {
  const box = h("input", {
    type: "text",
    "aria-label": "Address of the repository",
    placeholder: "https://github.com/you/project.git",
  });
  return h(
    "div",
    { style: "margin-top:1.2rem" },
    h("h2", {}, "Put it on GitHub"),
    h(
      "p",
      { class: "soft" },
      away(
        "https://github.com/new?" +
          new URLSearchParams({
            name: base(state.folder),
            visibility: "private",
          }),
        "Make an empty repository",
      ),
      ", then paste its address here.",
    ),
    h(
      "div",
      { class: "line" },
      box,
      h(
        "button",
        {
          onclick: act(async () => {
            const url = box.value.trim();
            if (!/^(https:\/\/[\w.-]+\/|git@[\w.-]+:)[\w./-]+$/.test(url))
              throw new Error(
                "This is not the address of a repository. It looks like https://github.com/you/project.git",
              );
            await change("git remote add origin " + word(url));
            $("bar-panel").hidden = true;
            tell("Connected. Click Publish branch to send your work.");
          }),
        },
        "Connect",
      ),
    ),
  );
}

/* ---------- accounts ---------- */
const ACCOUNTS = [
  [
    "claude",
    "Claude",
    "Leads the work, and steps in when another model cannot.",
  ],
  ["openai", "ChatGPT", "A strong choice for writing code."],
  ["google", "Google", "Gemini reviews the code and researches on the web."],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOOLS =
  'PATH="$HOME/.local/bin:$HOME/.opencode/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; ';

// Runs a fixed command on this computer. Text from agents or web pages must never go in here.
// It runs in the home folder, or in the folder given as "dir".
async function run(command, minutes = 1, dir = state.home) {
  const { id } = await api("POST", "/shell", {
    dir,
    body: { command: TOOLS + command, timeout: minutes * 60000 },
  });
  const read = async () =>
    ((await api("GET", `/shell/${id}/output`, { dir })).output || "").replace(
      /\x1b\[[0-9;?]*[A-Za-z]/g,
      "",
    );
  const stop = () => api("DELETE", `/shell/${id}`, { dir }).catch(() => {});
  const done = (async () => {
    let now;
    do {
      await sleep(400);
      now = await api("GET", `/shell/${id}`, { dir });
    } while (now.status === "running");
    const output = await read();
    stop();
    return { exit: now.exit, output };
  })();
  done.catch(() => {});
  return { read, stop, done };
}
const result = async (command, dir) => (await run(command, 3, dir)).done;

// The time if it is today, otherwise the day.
const when = (at) =>
  at.toLocaleString(
    undefined,
    at.toDateString() === new Date().toDateString()
      ? { hour: "numeric", minute: "2-digit" }
      : { day: "numeric", month: "short" },
  );
// A limit can end tonight or next week, so this always says the day too, unless it is today.
const clock = (ms) => {
  const at = new Date(ms),
    today = at.toDateString() === new Date().toDateString();
  return (
    (today ? "at " : "on ") +
    at.toLocaleString(undefined, {
      ...(today ? {} : { weekday: "long" }),
      hour: "numeric",
      minute: "2-digit",
    })
  );
};
// OpenCode's names for "you used all you may use".
const LIMIT = /^provider\..*(limit|quota)/;
// Claude writes "Dec 23 at 5:30pm" or "Dec 23 at 5pm".
function claudeTime(text) {
  const m = text.match(/^(\w+ \d+) at (\d+)(?::(\d+))?(am|pm)$/),
    at =
      m &&
      new Date(
        `${m[1]} ${new Date().getFullYear()} ${m[2]}:${m[3] || "00"} ${m[4]}`,
      );
  return at && !isNaN(at) ? when(at) : text;
}
function claudeMeters(text) {
  return [
    ...text.matchAll(
      /^Current (session|week)(?: \(([^)]+)\))?: (\d+)% used(?:[^\n]*?resets ([^\n(]+))?/gm,
    ),
  ].map((m) => ({
    label:
      m[1] === "session"
        ? "These 5 hours"
        : "This week" + (m[2] && m[2] !== "all models" ? `, ${m[2]}` : ""),
    left: 100 - m[3],
    reset: claudeTime((m[4] || "").trim()),
  }));
}
function googleMeters(text) {
  const groups = JSON.parse(text.slice(text.indexOf("{"))).command.data.groups,
    other = Object.values(state.conf).some((v) => /^(claude|gpt)/.test(v));
  return groups
    .filter((g) => /gemini/i.test(g.name) || other)
    .flatMap((g) =>
      g.buckets.map((b) => {
        return {
          label:
            (/gemini/i.test(g.name) ? "" : g.name + ", ") +
            (b.window === "weekly" ? "This week" : "These 5 hours"),
          left: Math.round(b.remaining_fraction * 100),
          week: b.window === "weekly",
          reset: b.reset_time ? when(new Date(b.reset_time)) : "",
        };
      }),
    )
    .sort((a, b) => a.week - b.week);
}

async function checkAccounts() {
  const set = (id, v) => {
    Object.assign(state.acc[id], v);
    drawAccounts();
  };
  const all = api("GET", "/integration", { dir: state.home }),
    linked = async (id) =>
      !!(await all)
        .find((i) => i.id === id)
        ?.connections.some(
          (c) => c.method === (id === "openai" ? "oauth" : "external"),
        );
  await Promise.allSettled([
    (async () => {
      const on =
        (await linked("claude-agent")) &&
        /"loggedIn":\s*true/.test((await result("claude auth status")).output);
      set("claude", { on });
      if (!on) return;
      const { output } = await result(
        'claude -p "/usage" --no-session-persistence </dev/null',
      );
      set("claude", {
        meters: claudeMeters(output),
        ends: /sign-in ends/.test(output),
      });
    })(),
    (async () => set("openai", { on: await linked("openai") }))(),
    (async () => {
      const r = await result("agy login --status && agy usage --json");
      let meters = [];
      try {
        if (r.exit === 0) meters = googleMeters(r.output);
      } catch {
        /* signed in, but the numbers came in a new form */
      }
      set("google", { on: r.exit === 0, meters });
      if (r.exit !== 0) await freshJobs();
    })(),
  ]);
}

function tube(left, text) {
  const v = Math.max(0, Math.min(100, left));
  return h(
    "span",
    {
      class: "tube",
      role: "img",
      "aria-label": text,
      style: `--c:var(--${v <= 15 ? "bad" : "researcher"})`,
    },
    v ? h("i", { style: `width:${v}%` }) : null,
  );
}
function drawAccounts() {
  const known = ACCOUNTS.filter(([id]) => state.acc[id].meters?.length).map(
    ([id, name]) => [
      name,
      Math.min(...state.acc[id].meters.map((m) => m.left)),
    ],
  );
  $("left").hidden = !known.length;
  $("left").replaceChildren(
    ...known.map(([name, left]) =>
      h("span", { class: left <= 15 ? "low" : "" }, `${name} ${left}% left`),
    ),
  );
  if (!$("accounts")) return;
  $("accounts").replaceChildren(
    ...ACCOUNTS.map(([id, name, job]) => {
      const a = state.acc[id],
        b = a.busy,
        code =
          b?.paste &&
          h("input", {
            type: "text",
            placeholder: "Paste the code or address here",
            "aria-label": "Code or address from the sign-in page",
          });
      return h(
        "section",
        { class: "panel account", "aria-label": name },
        h(
          "h3",
          {},
          name,
          h(
            "span",
            { class: a.on ? "on" : "" },
            a.on === undefined
              ? "Checking…"
              : a.on
                ? "Connected"
                : "Not connected",
          ),
        ),
        b
          ? [
              h(
                "p",
                {},
                "Finish the sign-in in the browser tab that opened. This page then updates by itself.",
              ),
              b.url
                ? h(
                    "p",
                    {},
                    h(
                      "a",
                      {
                        href: b.url,
                        target: "_blank",
                        rel: "noopener noreferrer",
                      },
                      "Open the sign-in page again",
                    ),
                  )
                : h(
                    "p",
                    { class: "soft" },
                    "If no tab opens, cancel and run setup.sh instead.",
                  ),
              code
                ? h(
                    "details",
                    {},
                    h("summary", {}, "The page shows a code or does not close"),
                    h("div", { style: "margin-top:.5rem" }, code),
                    h(
                      "button",
                      {
                        style: "margin-top:.5rem",
                        onclick: act(
                          async () =>
                            code.value.trim() && b.paste(code.value.trim()),
                        ),
                      },
                      "Use this code",
                    ),
                  )
                : null,
              h(
                "div",
                { class: "end" },
                h("button", { onclick: act(b.stop) }, "Cancel"),
              ),
            ]
          : [
              h("p", { class: "soft" }, job),
              ...(a.meters || []).map((m) =>
                h(
                  "div",
                  { class: "meter" },
                  h(
                    "div",
                    {},
                    h("b", {}, m.label),
                    h(
                      "span",
                      {},
                      `${m.left}% left`,
                      m.reset
                        ? h("span", { class: "soft" }, `, resets ${m.reset}`)
                        : null,
                    ),
                  ),
                  tube(m.left, `${m.label}: ${m.left}% left`),
                ),
              ),
              a.on && id === "openai"
                ? h(
                    "p",
                    { class: "soft" },
                    `${short(state.used.openai || 0)} tokens used by the team in 7 days. ChatGPT does not share how much of the plan is left.`,
                  )
                : null,
              a.ends
                ? h(
                    "p",
                    {},
                    "This sign-in ends within a few days. Sign in again to keep working.",
                  )
                : null,
              a.on === false || a.ends
                ? h(
                    "div",
                    { class: "end" },
                    h(
                      "button",
                      { class: "main", onclick: act(() => signIn(id)) },
                      a.ends ? "Sign in again" : `Sign in to ${name}`,
                    ),
                  )
                : null,
            ],
      );
    }),
  );
}

async function signIn(id) {
  const a = state.acc[id],
    dir = state.home,
    name = ACCOUNTS.find((x) => x[0] === id)[1];
  let off = false;
  const wait = (v) => {
    a.busy = v;
    drawAccounts();
  };
  try {
    if (id === "openai" && keyOf("openai")?.id)
      throw new Error(
        "Remove the OpenAI key below first. Otherwise the team could use the key, which costs money, and not your plan.",
      );
    if (id === "openai") {
      const t = await api("POST", "/integration/openai/connect/oauth", {
          dir,
          body: { methodID: "chatgpt-token-sharing" },
        }),
        path = `/integration/openai/connect/oauth/${encodeURIComponent(t.attemptID)}`;
      if (!/^https:\/\//.test(t.url))
        throw new Error("ChatGPT gave no sign-in page. Try again later.");
      wait({
        url: t.url,
        paste:
          t.paste || t.mode === "code"
            ? (code) => api("POST", path + "/complete", { dir, body: { code } })
            : null,
        stop: () => {
          off = true;
          wait(null);
          return api("DELETE", path, { dir });
        },
      });
      window.open(t.url, "_blank", "noopener,noreferrer");
      let s;
      do {
        await sleep(1500);
        if (off) return;
        s = await api("GET", path, { dir });
      } while (s.status === "pending");
      if (s.status !== "complete")
        throw new Error(
          s.status === "expired"
            ? "The sign-in was not finished in 10 minutes. Start it again."
            : s.message || "The sign-in did not work. Start it again.",
        );
    } else {
      const tool = id === "claude" ? "claude" : "agy",
        job = await run(
          `command -v ${tool} >/dev/null || exit 127; ${tool} ${id === "claude" ? "auth login" : "login"}`,
          10,
        );
      wait({
        stop: () => {
          off = true;
          wait(null);
          return job.stop();
        },
      });
      const r = await job.done.catch(() => null);
      if (off) return;
      if (r?.exit === 127)
        throw new Error(
          `The ${name} program is not installed on this computer. Run setup.sh once, then try again.`,
        );
      if (r?.exit !== 0)
        throw new Error("The sign-in was not finished. Start it again.");
      if (
        id === "claude" &&
        !(await api("GET", "/integration", { dir })).find(
          (i) => i.id === "claude-agent",
        )?.connections.length
      )
        await api("POST", "/integration/claude-agent/connect/external", {
          dir,
          body: { methodID: "claude-login" },
        });
    }
  } finally {
    if (!off) wait(null);
  }
  await checkAccounts();
  if ($("jobs")) await showTeam();
}

/* ---------- team ---------- */
const JOBS = [
  ["lead"],
  ["researcher", "researcher-backup"],
  ["coder", "coder-backup"],
  ["reviewer", "reviewer-backup"],
  ["helper"],
];
const LEVELS = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra",
  max: "Max",
};
const PLANS = {
  google: "Google, on your plan",
  "claude-agent": "Claude, on your plan",
  openai: "ChatGPT, on your plan",
  opencode: "Free models",
};
const PLAN = {
  google: "Google plan",
  "claude-agent": "Claude plan",
  openai: "ChatGPT plan",
  opencode: "Free",
};
// Services for "More models". Any other service that OpenCode knows works too.
// Only services whose own documentation says so are marked as free. "limits" is where they show yours.
const SERVICES = {
  openrouter: {
    info: "some models are free",
    key: "https://openrouter.ai/settings/keys",
  },
  google: {
    name: "Gemini",
    info: "has a free plan",
    key: "https://aistudio.google.com/apikey",
    limits: "https://aistudio.google.com/rate-limit",
  },
  // Its free plan allows about 8,000 tokens a minute, and the lead's first message alone is that big.
  groq: {
    info: "free plan is very small",
    key: "https://console.groq.com/keys",
    limits: "https://console.groq.com/settings/limits",
  },
  cerebras: { key: "https://cloud.cerebras.ai" },
  mistral: { key: "https://console.mistral.ai/api-keys" },
  nvidia: { key: "https://build.nvidia.com/settings/api-keys" },
  deepseek: { key: "https://platform.deepseek.com/api_keys" },
  openai: { key: "https://platform.openai.com/api-keys" },
  anthropic: { key: "https://platform.claude.com/settings/keys" },
  xai: { key: "https://console.x.ai" },
};
const serviceName = (id) =>
  SERVICES[id]?.name || state.services.find((s) => s.id === id)?.name || id;
// The connection of a service that uses a key: saved in OpenCode, or set in the terminal ("env").
// A plan that is signed in always comes first.
const keyOf = (id) => {
  const all = state.services.find((s) => s.id === id)?.connections || [];
  return all.some((c) => c.method === "oauth" || c.method === "external")
    ? undefined
    : all.find((c) => c.method === "key" || c.type === "env");
};
// A price of 0 is not enough: some services list it for models that a paid plan covers, or that hand
// the work to paid ones. So "free" is only what OpenCode gives away, or what OpenRouter itself names free.
const isFree = (m) =>
  m.providerID === "openrouter"
    ? /[:/]free$/.test(m.id)
    : m.providerID === "opencode" &&
      m.cost?.length > 0 &&
      m.cost.every((c) => !c.input && !c.output);
const planOf = (m) =>
  m.providerID !== "opencode" && !keyOf(m.providerID)
    ? PLAN[m.providerID] || m.providerID
    : isFree(m)
      ? "Free"
      : "API key";
const limitOf = (m) => m && state.limits[`${m.providerID}/${m.id}`];
const limitText = (l) =>
  `Limit reached${l.sure ? `, works again ${clock(l.until)}` : ". Try again later"}`;
const short = (n) =>
  n >= 1e6
    ? (n / 1e6).toFixed(1) + "M"
    : n >= 1e3
      ? Math.round(n / 1e3) + "k"
      : String(n);
const total = (t) =>
  t
    ? (t.input || 0) +
      (t.output || 0) +
      (t.reasoning || 0) +
      (t.cache?.write || 0)
    : 0;
// Research and review have no agent of their own in OpenCode, only a backup. They can also be skipped.
const canSkip = (job) => job === "researcher" || job === "reviewer",
  agentOf = (job) => (canSkip(job) ? job + "-backup" : job);
const agentModel = (id) => state.agents.find((a) => a.id === id)?.model;

// Gemini works outside OpenCode, so its choices are in a small file that the gemini commands read.
async function loadConf() {
  const { output } = await result(
    'cat "$HOME/.config/ai-team.conf" 2>/dev/null',
  );
  state.conf = {
    ...state.conf,
    ...Object.fromEntries(
      [...output.matchAll(/^([a-z-]+)=([a-z0-9.-]+)$/gm)]
        .filter((m) => m[1] in state.conf)
        .map((m) => [m[1], m[2]]),
    ),
  };
  drawCrew();
}
// Google can take half a minute to list its models, so nothing waits for this. The Team screen fills them in later.
function loadGemini() {
  return (state.asking ||= (async () => {
    const { output } = await result("agy models 2>/dev/null </dev/null"),
      found = {},
      first = !state.gemini.length,
      order = Object.keys(LEVELS);
    for (const [, full, name] of output.matchAll(
      /^([a-z0-9.-]+)\t(.+?)\s*$/gm,
    )) {
      const { id, level } = geminiPick(full);
      (found[id] ||= {
        id,
        name: level ? name.replace(/ \([^)]*\)$/, "") : name,
        levels: [],
      }).levels.push(...(level ? [level] : []));
    }
    const list = Object.values(found);
    if (!list.length) return;
    list.forEach((g) =>
      g.levels.sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    );
    state.gemini = list;
    if (first) await freshJobs();
  })().finally(() => (state.asking = null)));
}
// Draws the jobs again, but never closes a menu that is open right now.
async function freshJobs() {
  const open = () => {
    try {
      return $("jobs")?.querySelector("select:open");
    } catch {
      return null;
    }
  };
  drawCrew();
  while (open()) await sleep(300);
  if ($("jobs")?.querySelector(".job")) drawJobs();
}
const geminiPick = (v) => {
  if (!v || v === "off" || v === "other") return null;
  const m = v.match(/^(.+)-(low|medium|high|xhigh|max)$/);
  return m ? { id: m[1], level: m[2] } : { id: v, level: "" };
};
async function saveGemini(job, value) {
  const next = { ...state.conf, [job]: value };
  // A backup on the same plan would fail together with the first choice.
  if (job === "coder" && geminiPick(value) && geminiPick(next["coder-backup"]))
    next["coder-backup"] = "other";
  if (!Object.values(next).every((v) => /^[a-z0-9.-]+$/.test(v)))
    throw new Error("This model name cannot be saved.");
  await api("POST", "/experimental/fs/write", {
    dir: state.home,
    query: { path: state.home + "/.config/ai-team.conf" },
    raw: Object.entries(next)
      .map(([k, v]) => `${k}=${v}\n`)
      .join(""),
  });
  state.conf = next;
}
async function saveAgent(id, model) {
  await api("PATCH", "/experimental/config", {
    body: {
      agents: {
        [id]: {
          model: `${model.providerID}/${model.id}${model.variant ? "#" + model.variant : ""}`,
        },
      },
    },
  });
  const a = state.agents.find((x) => x.id === id);
  if (a) a.model = model;
}
const modelName = (m) =>
  (
    state.models.find(
      (x) => x.id === m.id && x.providerID === m.providerID,
    ) || { name: m.id }
  ).name + (LEVELS[m.variant] ? `, ${LEVELS[m.variant].toLowerCase()}` : "");
// The name people know: who does this job now, and how hard it thinks.
function modelOf(job) {
  const g = geminiPick(state.conf[job]);
  if (state.conf[job] === "off") return "turned off";
  if (!g) {
    const m = agentModel(agentOf(job));
    return m ? modelName(m) : "";
  }
  const { name } = state.gemini.find((x) => x.id === g.id) || {
    name: g.id,
  };
  return name + (LEVELS[g.level] ? `, ${LEVELS[g.level].toLowerCase()}` : "");
}

async function showTeam() {
  leave();
  page("team");
  const dir = state.folder || state.home;
  if (!$("jobs"))
    view.replaceChildren(
      h(
        "div",
        { class: "wide" },
        h("h1", {}, "Your team"),
        h(
          "p",
          {},
          "Sign in to your plans, then choose who does each job and how hard they think. Free models and API keys are at the end of this page.",
        ),
        h("div", { id: "accounts" }),
        h(
          "section",
          {
            class: "panel pane",
            id: "jobs",
          },
          h("p", { class: "soft" }, "Loading the team…"),
        ),
        h(
          "section",
          {
            class: "panel pane",
            id: "more",
          },
          h("h2", {}, "More models"),
          h("h3", {}, "Free models"),
          h("div", { id: "free" }),
          h("p", { class: "soft", id: "free-note" }),
          h("h3", {}, "With an API key"),
          h("div", { id: "keys" }),
          keyForm(),
        ),
      ),
    );
  drawAccounts();
  const week = Date.now() - 7 * 86400000,
    [ready, , , active, recent] = await Promise.all([
      loadTeam(dir),
      loadModels(dir),
      loadConf(),
      api("GET", "/session/active"),
      api("GET", "/session", { query: { limit: 200, order: "desc" } }),
      loadServices(),
    ]);
  await loadLimits(recent.filter((s) => s.time.updated > week));
  if (!$("jobs")) return;
  // ponytail: counts the newest 200 tasks; a very busy week would show a little less than was used
  state.used = {};
  state.cost = {};
  for (const s of recent)
    if (s.time.updated > week) {
      const m = s.model;
      for (const k of [
        s.agent,
        ...(m ? [m.providerID, `${m.providerID}/${m.id}`] : []),
      ])
        state.used[k] = (state.used[k] || 0) + total(s.tokens);
      if (m)
        state.cost[m.providerID] =
          (state.cost[m.providerID] || 0) + (s.cost || 0);
    }
  state.locked = Object.keys(active).length > 0;
  drawMore();
  loadQuota().catch(() => {});
  if (!ready)
    return $("jobs").replaceChildren(
      h("h2", {}, "The team is not set up here"),
      h(
        "p",
        {},
        "Open a folder that has the team, or run setup.sh to use it in every folder.",
      ),
    );
  drawAccounts();
  drawJobs();
  loadGemini().catch(() => {});
}
function drawJobs() {
  $("jobs").replaceChildren(
    h("h2", {}, "Who does what"),
    h(
      "p",
      { class: state.locked ? "error" : "soft" },
      state.locked
        ? "A task is running, so the team is locked. A change now would cancel questions that wait for you."
        : "Work goes from top to bottom. Your choices apply to every folder on this computer. More effort gives better answers, but is slower and uses more of your plan.",
    ),
    ...JOBS.flatMap(([id, spare]) => {
      const g = geminiPick(state.conf[id]),
        off = state.conf[id] === "off",
        used = (state.used[id] || 0) + (spare ? state.used[spare] || 0 : 0);
      const note = g
        ? (id === "helper"
            ? "Gemini can only read here, so the coder saves documents. "
            : "") + "Counts toward your Google plan."
        : off
          ? ""
          : `${short(used)} tokens in 7 days.`;
      const rows = [
        seat(id, ROLES[id].name, `${ROLES[id].job} ${note}`, {
          gemini: g,
          off,
          agent: agentOf(id),
          closed: id === "lead" ? "needs the AI Ultra plan or an API key" : "",
        }),
      ];
      if (g || id === "coder")
        rows.push(
          seat(
            spare || id + "-backup",
            "",
            `If ${g ? "Gemini" : "that model"} is not available:`,
            {
              gemini: geminiPick(state.conf[spare]),
              agent: spare || id,
              spare: true,
              closed: g ? "already the first choice" : "",
            },
          ),
        );
      return rows;
    }),
  );
}

/* ---------- free models and API keys ---------- */
const loadServices = async () =>
  (state.services = await api("GET", "/integration", {
    dir: state.home,
  }));
// OpenCode saves a reached limit in the task that met it. It counts until the time that the service gave,
// or for one hour when it gave none, or until the same model finished newer work.
async function loadLimits(recent) {
  const found = {},
    name = (s) => `${s.model?.providerID}/${s.model?.id}`;
  await Promise.all(
    recent
      .filter((s) => s.outcome === "failed" && s.model)
      .map(async (s) => {
        const [m] = await api("GET", `/session/${s.id}/message`, {
          query: { limit: 1, order: "desc" },
        }).catch(() => []);
        if (!LIMIT.test(m?.error?.type)) return;
        const at = m.time.created,
          wait = m.error.retryAfterMs,
          until = at + (wait ?? 3600000);
        if (
          until > Date.now() &&
          !(found[name(s)]?.until >= until) &&
          !recent.some(
            (x) =>
              name(x) === name(s) &&
              x.outcome === "succeeded" &&
              x.time.updated > at,
          )
        )
          found[name(s)] = { until, sure: wait !== undefined };
      }),
  );
  state.limits = found;
}
// Only OpenRouter tells how much is left. The script gives the numbers, so the page never sees the key.
async function loadQuota() {
  state.quota = null;
  if (keyOf("openrouter")?.type !== "credential") return;
  const r = await result("bin/key-limits", link.here);
  state.quota = r.exit === 0 ? JSON.parse(r.output) : "none";
  drawMore();
}
function quotaMeters() {
  const q = state.quota || {},
    day = q.free_model_daily_requests,
    pct = (left, all) =>
      all > 0 ? Math.max(0, Math.round((left / all) * 100)) : 0,
    bar = (label, left, text) =>
      h(
        "div",
        { class: "meter" },
        h("div", {}, h("b", {}, label), h("span", {}, text)),
        tube(left, `${label}: ${text}`),
      );
  return [
    day &&
      bar(
        "Free requests today",
        pct(day.remaining, day.limit),
        `${Math.max(0, day.remaining)} of ${day.limit} left, resets ${clock(new Date().setUTCHours(24, 0, 0, 0))}`,
      ),
    q.limit
      ? bar(
          "Spending limit of the key",
          pct(q.limit_remaining, q.limit),
          `$${Math.max(0, q.limit_remaining).toFixed(2)} of $${q.limit.toFixed(2)} left`,
        )
      : null,
    q === "none"
      ? h(
          "p",
          { class: "soft" },
          "OpenRouter did not tell its limits just now.",
        )
      : null,
  ];
}
function drawMore() {
  if (!$("free")) return;
  const free = state.models.filter(
    (m) => m.providerID === "opencode" && isFree(m),
  );
  fill(
    $("free"),
    free.map((m) => {
      const l = limitOf(m),
        used = state.used[`opencode/${m.id}`];
      return h(
        "p",
        {},
        h("b", {}, m.name.replace(/\s+free$/i, "")),
        h(
          "span",
          { class: l ? "error" : "soft" },
          l
            ? limitText(l)
            : used
              ? `${short(used)} tokens in 7 days`
              : "Not used in 7 days",
        ),
      );
    }),
  );
  $("free-note").textContent = free.length
    ? "OpenCode gives these for free, without an account. It has limits, but does not tell how much is left. When a limit is reached, you see here when the model works again. Free models may keep what you send, so avoid them for private work."
    : "OpenCode has no free models right now.";
  const on = state.services.filter((s) => keyOf(s.id));
  fill(
    $("keys"),
    on.length
      ? null
      : h("p", { class: "soft" }, "No service is connected yet."),
    on.map((s) => {
      const c = keyOf(s.id),
        list = state.models.filter((m) => m.providerID === s.id),
        none = list.filter(isFree).length,
        cost = state.cost[s.id],
        page = SERVICES[s.id]?.limits;
      return h(
        "div",
        { class: "service" },
        h(
          "div",
          {},
          h("b", {}, serviceName(s.id)),
          c.id
            ? h(
                "button",
                {
                  disabled: state.locked,
                  "aria-label": `Remove the key of ${serviceName(s.id)}`,
                  onclick: act(() => removeKey(s.id, c.id)),
                },
                "Remove",
              )
            : h("span", { class: "soft" }, `From ${c.name} on this computer`),
        ),
        h(
          "p",
          { class: "soft" },
          `${list.length} models${none ? `, ${none} free` : ""}.`,
          cost
            ? ` The team used about $${cost.toFixed(2)} in 7 days, at normal prices.`
            : "",
          page
            ? [
                " ",
                h(
                  "a",
                  {
                    href: page,
                    target: "_blank",
                    rel: "noopener noreferrer",
                  },
                  "See your limits",
                ),
              ]
            : null,
        ),
        s.id === "openrouter" ? quotaMeters() : null,
        list
          .filter(limitOf)
          .map((m) =>
            h("p", { class: "error" }, `${m.name}: ${limitText(limitOf(m))}`),
          ),
      );
    }),
  );
  const pick = $("service");
  if (pick && pick.options.length < 2 && state.services.length)
    fillServices(pick);
}
const keyMethod = (id) =>
  state.services
    .find((s) => s.id === id)
    ?.methods.find((m) => m.type === "key");
function fillServices(pick) {
  const known = Object.keys(SERVICES).filter(keyMethod),
    rest = state.services
      .map((s) => s.id)
      .filter((id) => keyMethod(id) && !SERVICES[id])
      .sort((a, b) => serviceName(a).localeCompare(serviceName(b))),
    group = (title, ids) =>
      h(
        "optgroup",
        STYLED ? {} : { label: title },
        STYLED ? h("legend", {}, title) : null,
        ids.map((id) =>
          choice(id, serviceName(id), { note: SERVICES[id]?.info }),
        ),
      );
  pick.append(group("Often used", known), group("All others", rest));
}
function keyForm() {
  const pick = h(
      "select",
      { id: "service", "aria-label": "Service" },
      STYLED ? h("button", { type: "button" }, h("selectedcontent")) : null,
      choice("", "Choose a service"),
    ),
    // Some services also need an address or an account number.
    extra = h("div", { hidden: true, style: "grid-column:1/-1" }),
    secret = h("input", {
      type: "text",
      class: "secret",
      autocomplete: "off",
      autocapitalize: "off",
      "aria-label": "API key",
      placeholder: "Paste the API key",
    }),
    help = h("p", { class: "soft", role: "status" }),
    rule =
      "OpenCode saves the key on this computer only. Paid services bill you for what the team uses, so set a spending limit on their website.";
  secret.spellcheck = false;
  help.textContent = rule;
  const add = h(
    "button",
    {
      class: "main",
      onclick: act(async () => {
        const id = pick.value,
          key = secret.value.trim(),
          boxes = [...extra.querySelectorAll("input")];
        if (!id) return pick.focus();
        const empty = [...boxes, secret].find((x) => !x.value.trim());
        if (empty) return empty.focus();
        add.textContent = "Checking the key…";
        try {
          await addKey(
            id,
            key,
            Object.fromEntries(boxes.map((b) => [b.name, b.value.trim()])),
          );
        } finally {
          add.textContent = "Connect";
        }
        secret.value = pick.value = "";
        extra.hidden = true;
        extra.replaceChildren();
        help.textContent = `${serviceName(id)} is connected. You can now choose its models above.`;
      }),
    },
    "Connect",
  );
  secret.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) add.click();
  });
  pick.addEventListener("change", () => {
    const id = pick.value,
      url = SERVICES[id]?.key,
      asks = keyMethod(id)?.form || [];
    extra.hidden = !asks.length;
    fill(
      extra,
      asks.map((f) =>
        h("input", {
          type: "text",
          name: f.key,
          "aria-label": f.title || f.key,
          placeholder: `${f.title || f.key}${f.placeholder ? ", " + f.placeholder : ""}`,
          style: "margin-bottom:.5rem",
        }),
      ),
    );
    fill(
      help,
      url
        ? [
            h(
              "a",
              { href: url, target: "_blank", rel: "noopener noreferrer" },
              `Get a key from ${serviceName(id)}`,
            ),
            ". ",
          ]
        : null,
      rule,
    );
  });
  return h("div", { id: "add" }, pick, secret, add, extra, help);
}
// OpenCode needs a moment to show the models of a new key, or to take away those of a removed one.
async function settled(id, there) {
  let mine;
  for (let i = 0; i < 12; i++) {
    await sleep(500);
    await loadModels(state.home);
    mine = state.models.filter((m) => m.providerID === id);
    if (!!mine.length === there) break;
  }
  return mine;
}
async function addKey(id, key, answer) {
  const name = serviceName(id),
    dir = state.home;
  await loadServices();
  if (keyOf(id))
    throw new Error(
      `${name} already has a key. Remove that one first, then add the new one.`,
    );
  if (id === "openai" && state.acc.openai.on)
    throw new Error(
      "ChatGPT is already connected with your plan. A key would cost extra, so the team does not need it.",
    );
  await api("POST", `/integration/${encodeURIComponent(id)}/connect/key`, {
    dir,
    body: { key, ...(Object.keys(answer).length ? { answer } : {}) },
  });
  const mine = await settled(id, true);
  await loadServices();
  // OpenCode takes any text as a key, so ask the cheapest model for one word. Only a clear "wrong key" counts.
  const price = (m) =>
      (m.status === "active" ? 0 : 1e6) +
      (isFree(m) ? -1 : (m.cost?.[0]?.input ?? 1e5)),
    [test] = mine.sort((a, b) => price(a) - price(b));
  const refused =
    test &&
    (await Promise.race([
      sleep(25000),
      api("POST", "/experimental/generate", {
        dir,
        body: {
          prompt: "Say ok",
          model: { providerID: id, id: test.id },
        },
      }).catch((e) => e.reason === "authentication"),
    ])) === true;
  if (refused) {
    await api("DELETE", `/credential/${keyOf(id).id}`);
    await settled(id, false);
    await showTeam();
    throw new Error(
      `${name} did not accept this key, so it was not saved. Copy the key again and paste it here.`,
    );
  }
  await showTeam();
}
async function removeKey(id, credential) {
  const name = serviceName(id),
    who = state.agents
      .filter((a) => a.model?.providerID === id && ROLES[a.id])
      .map((a) => ROLES[a.id].name);
  if (who.length)
    throw new Error(
      `${[...new Set(who)].join(" and ")}: still on a model from ${name}. Choose another model there first.`,
    );
  if (!confirm(`Remove the key of ${name} from this computer?`)) return;
  await api("DELETE", `/credential/${credential}`);
  await settled(id, false);
  await showTeam();
}
const STYLED = CSS.supports("appearance", "base-select");
// One line of the menu. "plan" shows when the menu is closed, and "note" when it is open.
function choice(value, name, { plan, note, off, disabled } = {}) {
  const [, brand, rest] = name.match(/^(Claude )(.+)$/) || [, "", name];
  return h(
    "option",
    { value, disabled, class: off ? "off" : null },
    !STYLED
      ? name +
          (plan === "loading…" || plan === "not available" ? ` (${plan})` : "")
      : [
          h(
            "span",
            { class: "model" },
            plan === PLAN["claude-agent"] && brand
              ? h("span", { class: "brand" }, brand)
              : brand,
            rest,
          ),
          note ? h("small", { class: "note" }, note) : null,
          plan ? h("small", { class: "plan" }, plan) : null,
        ],
  );
}
// The models to choose from, in groups. Newest first, and older Claude models at the end.
function menu(value, closed) {
  const names = new Set(),
    groups = {},
    id = (m) => `${m.providerID}/${m.id}`,
    kind = (m) => m.name.replace(/\s*\d.*$/, "");
  // Some models appear twice under one name. Keep the short one, and always the chosen one.
  for (const m of [...state.models].sort((a, b) => a.id.length - b.id.length)) {
    if (names.has(m.providerID + m.name) && id(m) !== value) continue;
    names.add(m.providerID + m.name);
    (groups[m.providerID] ||= []).push(m);
  }
  const kinds = ["Claude Opus", "Claude Sonnet", "Claude Haiku"],
    rank = (m) => (kinds.indexOf(kind(m)) + 9) % 9,
    newest = new Set();
  const byName = (a, b) =>
    rank(a) - rank(b) ||
    kind(a).localeCompare(kind(b)) ||
    b.name.localeCompare(a.name, "en", { numeric: true });
  // The names without a number in their id are the ones Claude itself uses now.
  const now = (m) => {
    const first = !newest.has(kind(m));
    newest.add(kind(m));
    return first || !/\d/.test(m.id);
  };
  const line = (m) =>
    choice(
      id(m),
      m.providerID === "opencode" ? m.name.replace(/\s+free$/i, "") : m.name,
      {
        plan: planOf(m),
        note: limitOf(m) ? "limit reached" : m.status === "beta" ? "beta" : "",
      },
    );
  const order = Object.keys(PLANS),
    out = [];
  const wait = (text) => [choice("-", text, { disabled: true })];
  out.push([
    closed ? `Google, ${closed}` : PLANS.google,
    state.gemini.length
      ? state.gemini.map((g) =>
          choice("gemini:" + g.id, g.name, {
            plan: PLAN.google,
            disabled: !!closed,
          }),
        )
      : wait(
          state.acc.google.on === false
            ? "Sign in above to see them"
            : "Loading Google’s models…",
        ),
  ]);
  if (!groups.openai)
    out.push([PLANS.openai, wait("Sign in above to see them")]);
  // Your plans first, then the free models, then the services with a key.
  const place = ([p]) =>
    keyOf(p) && p !== "opencode" ? 99 : (order.indexOf(p) + 99) % 99;
  for (const [p, list] of Object.entries(groups).sort(
    (a, b) => place(a) - place(b),
  )) {
    if (p !== "claude-agent") {
      out.push([
        keyOf(p)
          ? `${p === "opencode" ? "OpenCode, free and" : serviceName(p) + ","} with your API key`
          : PLANS[p] || p,
        list
          .sort(
            (a, b) =>
              isFree(b) - isFree(a) ||
              (b.time?.released || 0) - (a.time?.released || 0),
          )
          .map(line),
      ]);
      continue;
    }
    const current = [],
      older = [];
    for (const m of list.sort(byName)) (now(m) ? current : older).push(line(m));
    out.push([PLANS[p], current]);
    if (older.length) out.push(["Older Claude models, on your plan", older]);
  }
  // What you cannot choose here comes last, and just before it the older models.
  const last = ([title, list]) =>
    list.every((o) => o.disabled) ? 2 : title.startsWith("Older") ? 1 : 0;
  return out.sort((a, b) => last(a) - last(b));
}
// One row: the job, its model, and its effort.
function seat(id, name, job, { gemini, off, agent, spare, closed }) {
  const now = agentModel(agent),
    value = off
      ? "off"
      : gemini
        ? "gemini:" + gemini.id
        : now
          ? `${now.providerID}/${now.id}`
          : "";
  const levels = off
    ? []
    : gemini
      ? state.gemini.find((x) => x.id === gemini.id)?.levels ||
        [gemini.level].filter(Boolean)
      : state.models
          .find((m) => m.id === now?.id && m.providerID === now?.providerID)
          ?.variants?.map((v) => v.id) || [];
  const level = gemini
      ? gemini.level
      : levels.includes(now?.variant)
        ? now.variant
        : "",
    label = name || `Backup for the ${id.replace("-backup", "")}`;
  const save = (fn) =>
    act(async (e) => {
      try {
        await fn(e.currentTarget?.value ?? e.target.value);
      } finally {
        if ($("jobs")) {
          drawJobs();
          $("jobs").querySelector(`[data-seat="${id}"]`)?.focus();
        }
      }
    });
  const pick = save(async (v) => {
    if (v === "off") return saveGemini(id, "off");
    if (v.startsWith("gemini:")) {
      const g = state.gemini.find((x) => x.id === v.slice(7)),
        keep = gemini?.level;
      const level = [keep, "medium", g.levels[0]].find((x) =>
        g.levels.includes(x),
      );
      return saveGemini(id, level ? `${g.id}-${level}` : g.id);
    }
    const m = state.models.find((x) => `${x.providerID}/${x.id}` === v),
      keep = m.variants?.some((x) => x.id === now?.variant)
        ? now.variant
        : undefined;
    await saveAgent(agent, {
      providerID: m.providerID,
      id: m.id,
      ...(keep ? { variant: keep } : {}),
    });
    if (gemini || off) await saveGemini(id, "other");
  });
  const think = save((v) =>
    gemini
      ? saveGemini(id, `${gemini.id}-${v}`)
      : saveAgent(agent, {
          providerID: now.providerID,
          id: now.id,
          ...(v ? { variant: v } : {}),
        }),
  );
  const groups = menu(value, closed),
    found = groups.some(([, list]) => list.some((o) => o.value === value));
  const sel = h(
    "select",
    {
      disabled: state.locked,
      "aria-label": `Model for: ${label}`,
      "data-seat": id,
      onchange: pick,
      // Space and the arrow keys open the menu already. People expect Enter to do it too.
      onkeydown: (e) => {
        if (e.key !== "Enter" || e.target !== sel || !STYLED) return;
        e.preventDefault();
        sel.showPicker();
      },
    },
    STYLED ? h("button", { type: "button" }, h("selectedcontent")) : null,
    !value
      ? choice("", "Choose a model")
      : value !== "off" && !found
        ? choice(value, gemini?.id || now.id, {
            plan: gemini && !state.gemini.length ? "loading…" : "not available",
          })
        : null,
    groups.map(([title, list]) =>
      h(
        "optgroup",
        STYLED ? {} : { label: title },
        STYLED ? h("legend", {}, title) : null,
        list,
      ),
    ),
    canSkip(id) ? choice("off", "Nobody, skip this job", { off: true }) : null,
  );
  sel.value = value;
  const radio = (v, text) =>
    h(
      "label",
      {},
      h("input", {
        type: "radio",
        name: "effort-" + id,
        value: v,
        checked: level === v,
        onchange: think,
      }),
      text,
    );
  return h(
    "div",
    {
      class: "job" + (spare ? " spare" : ""),
      style: `--c:var(${(ROLES[id] || ROLES[agent]).c})`,
    },
    h(
      "div",
      {},
      name ? h("span", { class: "name" }, name) : null,
      h("p", { class: "soft" }, job),
      !off && !gemini && limitOf(now)
        ? h("p", { class: "error" }, limitText(limitOf(now)) + ".")
        : null,
    ),
    sel,
    levels.length
      ? h(
          "fieldset",
          {
            class: "effort",
            disabled: state.locked,
            "aria-label": `Effort for: ${label}`,
          },
          gemini ? null : radio("", "Auto"),
          levels.map((v) => radio(v, LEVELS[v] || v)),
        )
      : h(
          "p",
          { class: "soft" },
          off || !value ? "" : "This model has no effort setting.",
        ),
  );
}

/* ---------- project docs ---------- */
const fill = (el, ...kids) =>
  el.replaceChildren(...h("div", {}, ...kids).childNodes);
const readFile = (dir, path) =>
  api("GET", "/fs/read/" + path.split("/").map(encodeURIComponent).join("/"), {
    dir,
    plain: true,
  });

async function showDocs() {
  const dir = state.folder;
  if (!dir) return showFolders();
  leave();
  page("docs");
  const sheet = h(
    "section",
    { id: "sheet", class: "panel", "aria-label": "Reading" },
    h("p", { class: "soft" }, "Reading the project and updating the map…"),
  );
  view.replaceChildren(
    h(
      "div",
      { id: "docs" },
      h("section", {
        id: "shelf",
        class: "panel",
        "aria-label": "Documents",
      }),
      sheet,
    ),
  );
  const { output } = await result(
    '"$HOME/.local/bin/project-map"; echo "@@$?"; cd "$(git rev-parse --show-toplevel 2>/dev/null || echo /dev/null)" 2>/dev/null && git rev-parse --show-toplevel && git -c core.quotepath=off ls-files -co --exclude-standard -- "*.md" ":!graphify-out"',
    dir,
  );
  if (!sheet.isConnected) return;
  const [info, rest = ""] = output.split("@@"),
    [code, root, ...files] = rest.split("\n"),
    got = (k) => info.match(new RegExp(`^${k}: (.*)$`, "m"))?.[1];
  if (!root)
    return fill(
      sheet,
      h("h1", {}, "No docs yet"),
      h(
        "p",
        {},
        "This folder is not a Git project. Start a task, and the lead will ask to set that up. The docs and the map then appear here.",
      ),
    );
  const arch = got("architecture"),
    d = (state.docs = {
      root,
      map: got("map"),
      arch:
        arch === "missing"
          ? ""
          : arch || files.find((f) => /(^|\/)architecture\.md$/i.test(f)) || "",
      behind: Number(got("commits since it was updated")) || 0,
      why:
        code === "0"
          ? ""
          : code === "3" || code === "127"
            ? "The map needs a small program called graphify. Run setup.sh once to add it."
            : "There is no map yet. It appears when this project has code.",
    });
  const others = files
    .filter((f) => f && f !== d.arch)
    .sort(
      (a, b) =>
        /^readme/i.test(b) - /^readme/i.test(a) ||
        a.split("/").length - b.split("/").length ||
        a.localeCompare(b),
    );
  const item = (key, name, path, go) =>
    h(
      "li",
      {},
      h(
        "button",
        {
          "data-key": key,
          title: path || null,
          onclick: act(async () => {
            state.shelf = key;
            $("shelf")
              .querySelectorAll("button")
              .forEach((b) =>
                b.toggleAttribute("aria-current", b.dataset.key === key),
              );
            await go();
          }),
        },
        h("span", {}, name),
        path?.includes("/") && key !== "arch"
          ? h("small", {}, path.replace(/\/[^/]*$/, ""))
          : null,
      ),
    );
  $("shelf").replaceChildren(
    h("h2", {}, "Project"),
    h(
      "ul",
      { class: "list" },
      item("arch", "Architecture", d.arch, openArchitecture),
      item("tree", "Code tree", "", openTree),
      item("graph", "Code graph", "", openGraph),
    ),
    ...(others.length
      ? [
          h("h2", {}, "Documents"),
          h(
            "ul",
            { class: "list" },
            others.map((f) =>
              item(f, base(f).replace(/\.md$/i, ""), f, () => openDoc(f)),
            ),
          ),
        ]
      : []),
  );
  const buttons = [...$("shelf").querySelectorAll("button")];
  (buttons.find((b) => b.dataset.key === state.shelf) || buttons[0]).click();
}

async function openDoc(path, ...head) {
  const text = await readFile(state.docs.root, path).catch(() => {
    throw new Error(
      `“${path}” could not be read. It may have been moved or deleted.`,
    );
  });
  fill(
    $("sheet"),
    h("div", { class: "doc" }, head, md(readable(text.slice(0, 400000)), 1)),
  );
  scrollTo(0, 0);
}
function openArchitecture() {
  const d = state.docs,
    n = d.behind;
  if (d.arch)
    return openDoc(
      d.arch,
      h(
        "div",
        { class: "row note" },
        h(
          "span",
          { class: "soft" },
          `${d.arch}. ${n ? `${n} ${n === 1 ? "commit" : "commits"} since it was last changed.` : "No commits since it was last changed."}`,
        ),
        n
          ? h(
              "button",
              {
                onclick: act(() =>
                  startTask(
                    `Check ${d.arch} against the code and correct only what is no longer true. No code changes.`,
                  ),
                ),
              },
              "Ask the team to check it",
            )
          : null,
      ),
    );
  fill(
    $("sheet"),
    h(
      "div",
      { class: "doc" },
      h("h1", {}, "No architecture page yet"),
      h(
        "p",
        {},
        "This page explains the project in a few minutes: what it does, where things are, and why. The team reads it first, so it does not have to read all the code and uses fewer tokens.",
      ),
      h(
        "p",
        {},
        "The team adds it with the first task in this project. You can also ask for it now.",
      ),
      h(
        "button",
        {
          class: "main",
          onclick: act(() =>
            startTask(
              "Write docs/ARCHITECTURE.md for this project, as your instructions describe. No code changes.",
            ),
          ),
        },
        "Ask the team to write it",
      ),
    ),
  );
}

// Turns graphify's data into files: what is in each one, what it uses, and what uses it.
async function loadMap() {
  const d = state.docs;
  if (d.list) return d.list;
  const g = JSON.parse(await readFile(d.root, d.map.replace(d.root + "/", ""))),
    files = new Map(),
    of = new Map();
  for (const n of g.nodes) {
    const path = n.source_file;
    if (!path || /\.(md|mdx|txt)$/i.test(path)) continue;
    let f = files.get(path);
    if (!f)
      files.set(
        path,
        (f = { path, parts: [], uses: new Set(), by: new Set() }),
      );
    of.set(n.id, f);
    if (n.label !== base(path))
      f.parts.push({
        name: n.label,
        line: Number(String(n.source_location || "").slice(1)) || 0,
      });
  }
  for (const e of g.links || g.edges) {
    const a = of.get(e.source),
      b = of.get(e.target);
    // Lists of packages are not code, and nearly every file would point to them.
    if (a && b && a !== b && !/\.(json|toml|lock|mod)$/.test(b.path)) {
      a.uses.add(b);
      b.by.add(a);
    }
  }
  return (d.list = [...files.values()].sort((a, b) =>
    a.path.localeCompare(b.path),
  ));
}
const byUse = (a, b) => b.by.size - a.by.size || a.path.localeCompare(b.path);
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
function fileCard(f, go) {
  const links = (title, set) =>
    set.size
      ? [
          h("h4", {}, title),
          h(
            "ul",
            { class: "links" },
            [...set].sort(byUse).map((x) =>
              h(
                "li",
                {},
                h(
                  "button",
                  {
                    class: "plain",
                    title: x.path,
                    onclick: () => go(x),
                  },
                  x.path,
                ),
              ),
            ),
          ),
        ]
      : [];
  return h(
    "div",
    { class: "card" },
    links("Used by", f.by),
    links("Uses", f.uses),
    f.parts.length
      ? [
          h("h4", {}, "Inside"),
          h(
            "ul",
            { class: "parts" },
            f.parts
              .sort((a, b) => a.line - b.line)
              .map((p) =>
                h(
                  "li",
                  {},
                  h("code", {}, p.name),
                  p.line ? h("small", {}, ` line ${p.line}`) : null,
                ),
              ),
          ),
        ]
      : null,
    f.by.size + f.uses.size + f.parts.length
      ? null
      : h(
          "p",
          { class: "soft" },
          "Nothing in this file is connected to other files.",
        ),
  );
}
// Finds a file or a function by name.
function finder(files, go) {
  const hits = h("ul", { class: "list hits", hidden: true }),
    box = h("input", {
      type: "text",
      placeholder: "Find a file or function",
      "aria-label": "Find a file or function",
    });
  box.oninput = () => {
    const q = box.value.trim().toLowerCase(),
      out = [];
    hits.hidden = !q;
    if (q)
      for (const f of files) {
        if (f.path.toLowerCase().includes(q)) out.push([f, f.path, ""]);
        for (const p of f.parts)
          if (p.name.toLowerCase().includes(q))
            out.push([f, p.name, f.path + (p.line ? `, line ${p.line}` : "")]);
      }
    const near = (x) => (base(x[1]).toLowerCase().startsWith(q) ? 0 : 1);
    hits.replaceChildren(
      ...(out.length
        ? out
            .sort((a, b) => near(a) - near(b))
            .slice(0, 30)
            .map(([f, name, where]) =>
              h(
                "li",
                {},
                h(
                  "button",
                  {
                    onclick: () => {
                      box.value = "";
                      hits.hidden = true;
                      go(f);
                    },
                  },
                  h("span", {}, name),
                  h("small", { class: "path" }, where),
                ),
              ),
            )
        : [h("li", { class: "soft" }, "Nothing has this name.")]),
    );
  };
  return h("div", { class: "finder" }, box, hits);
}

async function openTree() {
  if (state.docs.why)
    return fill(
      $("sheet"),
      h("h1", {}, "Code tree"),
      h("p", {}, state.docs.why),
    );
  fill($("sheet"), h("p", { class: "soft" }, "Loading the map…"));
  const files = await loadMap(),
    top = Object.create(null),
    rows = new Map();
  for (const f of files) {
    const names = f.path.split("/");
    let at = top;
    names
      .slice(0, -1)
      .forEach((n) => (at = at[n + "/"] ||= Object.create(null)));
    at[names.at(-1)] = f;
  }
  const go = (f) => {
    const row = rows.get(f);
    for (let p = row; p; p = p.parentElement.closest("details")) p.open = true;
    row.scrollIntoView({ block: "center" });
    row.firstElementChild.focus({ preventScroll: true });
  };
  const count = (o) =>
    Object.entries(o).reduce(
      (n, [k, v]) => n + (k.endsWith("/") ? count(v) : 1),
      0,
    );
  const branch = (o, depth) =>
    Object.entries(o)
      .sort(
        (a, b) =>
          b[0].endsWith("/") - a[0].endsWith("/") || a[0].localeCompare(b[0]),
      )
      .map(([k, v]) => {
        if (k.endsWith("/"))
          return h(
            "details",
            { class: "dir", open: depth < 1 },
            h(
              "summary",
              {},
              h("b", {}, k),
              h("small", {}, many(count(v), "file")),
            ),
            branch(v, depth + 1),
          );
        const row = h(
          "details",
          { class: "file" },
          h(
            "summary",
            {},
            h("span", {}, k),
            h(
              "small",
              {},
              v.by.size ? `used by ${many(v.by.size, "file")}` : "",
            ),
          ),
        );
        row.addEventListener("toggle", () => {
          if (row.open && row.children.length === 1)
            row.append(fileCard(v, go));
        });
        rows.set(v, row);
        return row;
      });
  fill(
    $("sheet"),
    h("h1", {}, "Code tree"),
    h(
      "p",
      {},
      "Open a file to see what is inside, what it uses, and what uses it.",
    ),
    files.length
      ? [finder(files, go), h("div", { id: "tree" }, branch(top, 0))]
      : h("p", { class: "soft" }, "There is no code in this project yet."),
  );
}

/* The graph: each file is a dot (a "drop" here), and lines join files that use each other. */
const svg = (tag, props, ...kids) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(props || {})) el.setAttribute(k, v);
  el.append(...kids.flat());
  return el;
};
const COLOURS = ["lead", "researcher", "coder", "reviewer", "helper"];
function placeDrops(drops, lines) {
  const n = drops.length,
    k = 62,
    turns = Math.max(30, Math.min(300, (6e7 / (n * n)) | 0));
  drops.forEach((a, i) => {
    const t = i * 2.4,
      r = 26 * Math.sqrt(i);
    a.x = r * Math.cos(t);
    a.y = r * Math.sin(t);
  });
  for (let turn = 0; turn < turns; turn++) {
    for (const a of drops) {
      a.dx = -a.x * 0.9;
      a.dy = -a.y * 0.9;
    }
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = drops[i],
          b = drops[j],
          x = a.x - b.x || 0.1,
          y = a.y - b.y || 0.1,
          d2 = x * x + y * y,
          room = a.r + b.r + 10,
          f =
            ((k * k) / d2) *
            (a.group === b.group ? 1 : 1.5) *
            (d2 < room * room ? 6 : 1);
        a.dx += x * f;
        a.dy += y * f;
        b.dx -= x * f;
        b.dy -= y * f;
      }
    for (const [a, b] of lines) {
      const x = a.x - b.x,
        y = a.y - b.y,
        d = Math.hypot(x, y),
        f = ((d / k) * 2.4) / Math.sqrt(Math.min(a.near.size, b.near.size));
      a.dx -= x * f;
      a.dy -= y * f;
      b.dx += x * f;
      b.dy += y * f;
    }
    const heat = 34 * (1 - turn / turns) + 0.5;
    for (const a of drops) {
      const d = Math.hypot(a.dx, a.dy) || 1,
        m = Math.min(d, heat) / d;
      a.x += a.dx * m;
      a.y += a.dy * m;
    }
  }
  // Spread the drops evenly from the middle outwards, so a busy middle is not a knot. Then push apart any that touch.
  const size = 21 * Math.sqrt(n),
    far = (a) => Math.hypot(a.x, a.y);
  [...drops]
    .sort((a, b) => far(a) - far(b))
    .forEach((a, i) => {
      const by = (size * Math.sqrt((i + 0.5) / n)) / (far(a) || 1);
      a.x *= by * 1.25;
      a.y *= by;
    });
  for (let turn = 0; turn < 40; turn++)
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = drops[i],
          b = drops[j],
          x = a.x - b.x || 0.1,
          y = a.y - b.y || 0.1,
          d = Math.hypot(x, y),
          room = a.r + b.r + 7;
        if (d < room) {
          const m = (room - d) / d / 2;
          a.x += x * m;
          a.y += y * m;
          b.x -= x * m;
          b.y -= y * m;
        }
      }
}
// Many files are called "page" or "index", so those get the name of their folder too.
const known = (path) =>
  /^(page|route|index|layout|loading|main|mod|__init__)(\.\w+)+$/.test(
    base(path),
  )
    ? path.split("/").slice(-2).join("/")
    : base(path);
async function openGraph() {
  if (state.docs.why)
    return fill(
      $("sheet"),
      h("h1", {}, "Code graph"),
      h("p", {}, state.docs.why),
    );
  fill($("sheet"), h("p", { class: "soft" }, "Drawing the graph…"));
  const files = await loadMap();
  await sleep(30);
  // ponytail: draws the 700 most connected files; a bigger project needs a faster layout
  const joined = files.filter((f) => f.by.size + f.uses.size),
    shown = [...joined]
      .sort((a, b) => b.by.size + b.uses.size - a.by.size - a.uses.size)
      .slice(0, 700);
  const intro = [
    h("h1", {}, "Code graph"),
    h(
      "p",
      {},
      "Each dot is a file, and a line joins two files when one uses the other. Bigger dots are used by more files. Choose a dot to see its connections.",
    ),
  ];
  if (!shown.length)
    return fill(
      $("sheet"),
      ...intro,
      h(
        "p",
        { class: "soft" },
        files.length
          ? "No file uses another file yet. Look at the tree instead."
          : "There is no code in this project yet.",
      ),
    );
  // Colour by folder. When nearly everything is in one folder, such as src, colour by the folders inside it.
  const count = (list) =>
    Object.entries(
      list.reduce((o, x) => ((o[x] = (o[x] || 0) + 1), o), Object.create(null)),
    ).sort((a, b) => b[1] - a[1]);
  const first = (p) => (p.includes("/") ? p.split("/")[0] : "Main folder"),
    big = count(shown.map((f) => first(f.path)))[0],
    inner = big[1] > shown.length * 0.6 && big[0];
  const area = (p) => {
    const s = p.split("/");
    return s[0] === inner && s.length > 2 ? `${s[0]}/${s[1]}` : first(p);
  };
  const areas = count(shown.map((f) => area(f.path))),
    colour = (a) => {
      const i = areas.findIndex((x) => x[0] === a);
      return i < COLOURS.length ? COLOURS[i] : "soft";
    };
  const has = new Set(shown),
    drops = shown.map((f) => ({
      f,
      r: 5 + 2.6 * Math.sqrt(f.by.size),
      group: area(f.path),
      near: new Set(),
    })),
    of = new Map(drops.map((d) => [d.f, d])),
    lines = [];
  for (const a of drops)
    for (const g of a.f.uses)
      if (has.has(g)) {
        const b = of.get(g);
        if (!a.near.has(b)) lines.push([a, b]);
        a.near.add(b);
        b.near.add(a);
      }
  placeDrops(
    drops.sort((a, b) => a.group.localeCompare(b.group)),
    lines,
  );

  const path = (list) =>
    list
      .map(
        ([a, b]) =>
          `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
      )
      .join("");
  const lit = svg("path", { class: "lit" }),
    names = svg("g", { class: "names" }),
    picture = svg(
      "svg",
      {
        role: "img",
        "aria-label":
          "Graph of the files. The tree has the same information as text.",
      },
      svg("path", { class: "lines", d: path(lines) }),
      lit,
      drops.map((d) => {
        d.el = svg(
          "circle",
          {
            cx: d.x.toFixed(1),
            cy: d.y.toFixed(1),
            r: d.r.toFixed(1),
            style: `--c:var(--${colour(d.group)})`,
          },
          svg("title", {}, document.createTextNode(d.f.path)),
        );
        d.el.drop = d;
        return d.el;
      }),
      names,
    );
  const xs = drops.flatMap((d) => [d.x - d.r, d.x + d.r]),
    ys = drops.flatMap((d) => [d.y - d.r, d.y + d.r]),
    pad = 40,
    card = h("aside", { id: "about" });
  let chosen = null,
    box;
  // Names are shown where there is room: the chosen drop and its neighbours first, then the biggest drops.
  const look = () => {
    const w = picture.clientWidth || 800,
      k = box.w / w,
      taken = [];
    picture.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
    picture.style.setProperty("--k", k);
    const order = chosen
      ? [chosen, ...[...chosen.near].sort((a, b) => b.r - a.r)]
      : [...drops].sort((a, b) => b.r - a.r);
    names.replaceChildren(
      ...order.flatMap((d) => {
        const text = known(d.f.path),
          half = text.length * 3.5 * k,
          y = d.y + d.r + 13 * k,
          r = [d.x - half, y - 12 * k, d.x + half, y + 4 * k];
        if (
          d.x < box.x ||
          d.x > box.x + box.w ||
          d.y < box.y ||
          d.y > box.y + box.h ||
          taken.length > (chosen ? 40 : 24) ||
          taken.some(
            (t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1],
          )
        )
          return [];
        taken.push(r);
        return [svg("text", { x: d.x, y }, document.createTextNode(text))];
      }),
    );
  };
  const fit = () => {
    const w = Math.max(...xs) - Math.min(...xs) + pad * 2,
      hh = Math.max(...ys) - Math.min(...ys) + pad * 2,
      shape = (picture.clientHeight || 500) / (picture.clientWidth || 800),
      W = Math.max(w, hh / shape, 460);
    box = {
      x: Math.min(...xs) - pad - (W - w) / 2,
      y: Math.min(...ys) - pad - (W * shape - hh) / 2,
      w: W,
      h: W * shape,
    };
    look();
  };
  const zoom = (by, px = 0.5, py = 0.5) => {
    const w = Math.max(60, Math.min(box.w * by, 20000)),
      s = w / box.w;
    box = {
      x: box.x + box.w * px * (1 - s),
      y: box.y + box.h * py * (1 - s),
      w,
      h: box.h * s,
    };
    look();
  };
  const choose = (d) => {
    chosen = d;
    picture.classList.toggle("chosen", !!d);
    drops.forEach((x) =>
      x.el.classList.toggle("near", !!d && (x === d || d.near.has(x))),
    );
    lit.setAttribute("d", d ? path([...d.near].map((x) => [d, x])) : "");
    if (d) lit.setAttribute("style", `--c:var(--${colour(d.group)})`);
    card.replaceChildren(
      ...(d
        ? [
            h("h2", {}, base(d.f.path)),
            h("p", { class: "soft" }, d.f.path),
            h("button", { onclick: () => choose(null) }, "Show all files"),
            fileCard(d.f, go),
          ]
        : [
            h("h2", {}, "Most used files"),
            h(
              "p",
              { class: "soft" },
              "A change here can affect many other files.",
            ),
            h(
              "ul",
              { class: "links" },
              [...shown]
                .sort(byUse)
                .slice(0, 10)
                .map((f) =>
                  h(
                    "li",
                    {},
                    h(
                      "button",
                      {
                        class: "plain",
                        title: f.path,
                        onclick: () => go(f),
                      },
                      known(f.path),
                    ),
                    h("small", {}, `${f.by.size}`),
                  ),
                ),
            ),
          ]),
    );
    card.scrollTop = 0;
    look();
  };
  const go = (f) => {
    const d = of.get(f);
    if (d) choose(d);
    else alertUser(`“${f.path}” is not in the graph. Look in the tree.`);
  };
  let from = null,
    moved = false;
  picture.addEventListener("pointerdown", (e) => {
    from = { x: e.clientX, y: e.clientY, bx: box.x, by: box.y };
    moved = false;
  });
  picture.addEventListener("pointermove", (e) => {
    if (!from || !e.buttons) return;
    const k = box.w / picture.clientWidth,
      x = e.clientX - from.x,
      y = e.clientY - from.y;
    if (!moved && Math.hypot(x, y) < 5) return;
    if (!moved) picture.setPointerCapture(e.pointerId);
    moved = true;
    box.x = from.bx - x * k;
    box.y = from.by - y * k;
    look();
  });
  picture.addEventListener("pointerup", () => {
    from = null;
  });
  picture.addEventListener("click", (e) => {
    if (!moved) choose(e.target.closest("circle")?.drop || null);
  });
  // Pinch, or Ctrl and scroll, zooms. Plain scrolling still moves the page.
  picture.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = picture.getBoundingClientRect();
      zoom(
        Math.exp(e.deltaY * 0.01),
        (e.clientX - r.x) / r.width,
        (e.clientY - r.y) / r.height,
      );
    },
    { passive: false },
  );
  const alone = files.length - joined.length,
    cutOff = joined.length - shown.length;
  fill(
    $("sheet"),
    ...intro,
    h(
      "div",
      { class: "row tools" },
      finder(files, go),
      h("button", { "aria-label": "Zoom in", onclick: () => zoom(0.7) }, "+"),
      h("button", { "aria-label": "Zoom out", onclick: () => zoom(1.4) }, "−"),
      h("button", { onclick: fit }, "Fit"),
    ),
    h("div", { id: "graph" }, picture, card),
    h(
      "ul",
      { class: "key" },
      areas
        .slice(0, 5)
        .map(([a]) => h("li", { style: `--c:var(--${colour(a)})` }, a)),
      areas.length > 5
        ? h("li", { style: "--c:var(--soft)" }, "Other folders")
        : null,
    ),
    alone || cutOff
      ? h(
          "p",
          { class: "soft" },
          [
            alone
              ? `${many(alone, "file")} without connections ${alone === 1 ? "is" : "are"} only in the tree.`
              : "",
            cutOff
              ? `The graph shows the ${shown.length} most connected files.`
              : "",
          ].join(" "),
        )
      : null,
  );
  fit();
  choose(null);
  addEventListener("resize", function again() {
    if (picture.isConnected) fit();
    else removeEventListener("resize", again);
  });
}

/* ---------- live updates ---------- */
async function listen() {
  const types = [
    "session.created",
    "session.step.started",
    "session.step.ended",
    "session.step.failed",
    "session.tool.called",
    "session.tool.success",
    "session.tool.failed",
    "session.text.ended",
    "session.execution.started",
    "session.execution.succeeded",
    "session.execution.failed",
    "session.execution.interrupted",
    "form.created",
    "form.replied",
    "form.cancelled",
    "permission.asked",
    "permission.replied",
  ];
  for (let wait = 1000; ; wait = Math.min(wait * 2, 15000)) {
    try {
      const r = await fetch(
        `${server}/api/event?` +
          new URLSearchParams(types.map((t) => ["types", t])),
        { headers: auth() },
      );
      if (!r.ok) throw new Error();
      const reader = r.body.getReader();
      wait = 1000;
      while (!(await reader.read()).done) {
        if (state.task) refresh(300);
        peek(1000);
      }
    } catch {
      /* try again below; load() tells the user if OpenCode is really gone */
    }
    await new Promise((r) => setTimeout(r, wait));
  }
}

// You may have changed something in your editor.
addEventListener("focus", () => $("bar") && readGit().catch(() => {}));
$("add").onclick = act(addFolder);
$("new").onclick = act(() => showFolder(state.folder));
$("go-docs").onclick = act(showDocs);
$("go-guide").onclick = act(showGuide);
$("go-team").onclick = $("left").onclick = act(showTeam);
(async () => {
  if (!key) return showConnect();
  try {
    const r = await fetch(`${server}/api/agent`, { headers: auth() });
    if (!r.ok)
      return showConnect(
        "OpenCode did not accept the key. Close this page and double-click “Vela” again.",
      );
    state.home =
      JSON.parse(await r.text(), slashes).location.directory.match(
        /^((?:[A-Z]:)?\/Users\/[^/]+|\/home\/[^/]+|\/root)/i,
      )?.[0] || "/";
    const here = await savedFolders();
    await findWork();
    // A task that runs comes first, then the folder of last time.
    const last = state.last[here] ? here : Object.keys(state.last)[0] || here;
    await (last
      ? openFolder(last).catch((e) => alertUser(e.message))
      : showFolders());
    listen();
    loadConf()
      .then(loadGemini)
      .catch(() => {});
    checkAccounts();
    setInterval(() => document.hidden || checkAccounts(), 10 * 60000);
  } catch {
    showConnect(
      "OpenCode is not answering. Close this page and double-click “Vela” to start it.",
    );
  }
})();
