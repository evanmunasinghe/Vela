// Checks what the Work page says about each role and how far a task is, and the rules for secrets files. Run: node test/team.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The code of the page is one file, so this takes the part without buttons and boxes out of it.
const file = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8"),
  page = file("vela.js"),
  from = page.indexOf("/* ---------- words ---------- */"),
  to = page.indexOf("/* ---------- small Markdown reader");
assert.ok(from > 0 && to > from, "vela.js lost the marks around this part");
const { teamNow, history, branchOf, writesCode, ended, background, patchLines, notesText, readable } = new Function(
  page.slice(from, to) + "; return { teamNow, history, branchOf, writesCode, ended, background, patchLines, notesText, readable };",
)();

// Paths: Windows ones are turned around, and those of a Mac stay exactly as they are.
const code = page.replaceAll("\r\n", "\n"),
  cut = code.slice(code.indexOf("const WINDOWS ="), code.indexOf("const $ =")),
  home = new RegExp(code.match(/location\.directory\.match\(\s*\/(.+)\/i,/)[1], "i"),
  paths = (here, path) => JSON.parse(JSON.stringify({ path, text: path }), new Function("link", cut + "; return slashes;")({ here }));
assert.deepEqual(paths("C:/vela", "C:\\Users\\a\\b"), { path: "C:/Users/a/b", text: "C:\\Users\\a\\b" });
assert.equal(paths("/Users/a/vela", "/Users/a/odd\\name").path, "/Users/a/odd\\name");
for (const h of ["/Users/a", "/home/a", "/root", "C:/Users/a"]) assert.equal((h + "/x").match(home)[0], h);

let clock = 1000;
const tool = (name, input, state = {}) => {
  const created = (clock += 1000);
  const running = state.status === "running";
  return {
    type: "tool",
    name,
    time: { created, ran: created, ...(running ? {} : { completed: (clock += 5000) }) },
    state: { status: "completed", input, ...state },
  };
};
const said = (text) => ({ type: "text", text });
const reply = (agent, ...content) => ({
  type: "assistant",
  agent,
  content,
  time: { created: clock, completed: content.some((c) => c.state?.status === "running") ? undefined : clock + 1 },
});
const user = (text) => ({ type: "user", text, time: { created: (clock += 1000) } });
const part = (agent, msgs, more = {}) => ({
  s: { id: more.id || agent, agent, title: more.title, outcome: more.outcome || "succeeded", time: { created: msgs[0]?.time.created || clock } },
  msgs,
  forms: more.forms || [],
  asks: more.asks || [],
  live: !!more.live,
});
const ask = (header, answer) =>
  tool("question", { questions: [{ header, question: header + "?" }] }, answer ? { metadata: { answers: [[answer]] } } : { status: "running" });
const hand = (agent, sessionID = agent) =>
  tool("subagent", { agent, description: `Job for ${agent}` }, { metadata: { sessionID } });
const now = (parts, conf = {}) => teamNow(parts, conf, clock + 1000);
const stages = (t) => t.stages.map(([id, state]) => (state ? `${id}:${state}` : id)).join(" ");

// Two teammates at once, while the lead has nothing to do.
let t = now([
  part("lead", [user("go"), reply("lead", ask("Look", "Light"), said("## Plan\n\nOne page."), ask("Approve plan", "Yes"), hand("helper"), hand("coder"))]),
  part("coder", [user("step 1"), reply("coder", tool("edit", { path: "/a/app.js" }, { status: "running" }))], { live: true }),
  part("helper", [user("look"), reply("helper", tool("grep", { pattern: "login" }, { status: "running" }))], { live: true }),
]);
assert.equal(t.roles.coder.state, "work");
assert.equal(t.roles.coder.doing, "changing app.js");
assert.equal(t.roles.coder.job, "Job for coder");
assert.equal(t.roles.helper.doing, "searching for login");
assert.equal(t.roles.lead.state, "wait");
assert.equal(t.roles.lead.doing, "waiting for the coder and the helper");
assert.equal(t.roles.reviewer.state, "idle");
assert.equal(stages(t), "ask:done plan:done code:now review report");
assert.equal(t.plan.text, "## Plan\n\nOne page.");
assert.equal(t.plan.answer, "Yes");

// The coder needs a permission. The lead has a question.
t = now([
  part("lead", [user("go"), reply("lead", said("## Plan"), ask("Approve plan"))], { live: true, forms: [{}] }),
  part("coder", [user("x"), reply("coder")], { live: true, asks: [{}] }),
]);
assert.equal(t.roles.lead.state, "you");
assert.equal(t.roles.coder.state, "you");
assert.equal(stages(t), "ask:skipped plan:now code review report");
assert.equal(t.plan.answer, "");

// Only the coder waits for you. The lead has not finished, because it still needs the coder.
t = now([
  part("lead", [user("go"), reply("lead", hand("coder"))]),
  part("coder", [user("x"), reply("coder")], { live: true, asks: [{}] }),
]);
assert.equal(t.roles.lead.state, "wait");
assert.equal(t.roles.lead.doing, "waiting for the coder");

// A plan that stands only in the question, as in older tasks.
t = now([part("lead", [user("go"), reply("lead", ask("Approve plan", "No"))])]);
assert.equal(t.plan.text, "Approve plan?");
assert.equal(t.plan.answer, "No");
assert.equal(stages(t), "ask:skipped plan:now code review report");

// Stopped while the plan waited. A heading that only starts with the word "plan" is not the plan.
t = now([part("lead", [user("go"), reply("lead", said("## Plan: a page\n\nOne file."), said("## Planned later\n\nMore."))], { outcome: "interrupted" })]);
assert.equal(t.plan.text, "## Plan: a page\n\nOne file.");
assert.equal(stages(t), "ask:skipped plan:stopped code review report");

// The coder failed and the lead was stopped.
t = now([
  part("lead", [user("go"), reply("lead", hand("coder"))], { outcome: "interrupted" }),
  part("coder", [user("x"), reply("coder")], { outcome: "failed" }),
]);
assert.equal(t.roles.coder.state, "failed");
assert.equal(t.roles.lead.state, "stopped");
assert.equal(stages(t), "ask:skipped plan:skipped code:stopped review report");

// The coder failed and the lead ended its turn: the code is not done.
t = now([part("lead", [user("go"), reply("lead", hand("coder"))]), part("coder", [user("x"), reply("coder")], { outcome: "failed" })]);
assert.equal(stages(t), "ask:skipped plan:skipped code:stopped review report");

// Gemini reviews: a command of the lead, so the reviewer works and the lead waits.
const review = (state) => tool("shell", { command: "~/.local/bin/gemini-review abc123" }, state);
t = now([
  part("lead", [user("go"), reply("lead", hand("coder"), review({ status: "running" }))], { live: true }),
  part("coder", [user("x"), reply("coder")]),
]);
assert.equal(t.roles.reviewer.state, "work");
assert.equal(t.roles.reviewer.gemini, true);
assert.equal(t.roles.lead.doing, "waiting for the reviewer");
assert.equal(t.roles.coder.state, "done");
assert.equal(stages(t), "ask:skipped plan:skipped code:done review:now report");

// Gemini was not signed in, so there was no review, and the backup did it.
const lead = [user("go"), reply("lead", hand("coder"), review({ metadata: { exit: 3 } }))];
t = now([part("lead", lead), part("coder", [user("x"), reply("coder")])]);
assert.equal(t.roles.reviewer.state, "failed");
assert.equal(stages(t), "ask:skipped plan:skipped code:done review report");
lead.push(reply("lead", hand("reviewer-backup")));
t = now([
  part("lead", lead),
  part("coder", [user("x"), reply("coder")]),
  part("reviewer-backup", [user("x"), reply("reviewer-backup")]),
]);
assert.equal(t.roles.reviewer.state, "done");
assert.equal(t.roles.reviewer.agent, "reviewer-backup");
assert.equal(stages(t), "ask:skipped plan:skipped code:done review:done report:done");

// After the review the coder fixes something, so the review is open again. A question in between changes nothing.
lead.push(reply("lead", hand("coder"), ask("Free disk space", "Yes")));
t = now([part("lead", lead), part("coder", [user("x"), reply("coder")], { live: true })]);
assert.equal(stages(t), "ask:skipped plan:skipped code:now review report");

// Reviews are turned off: the task can end without one.
t = now([part("lead", [user("go"), reply("lead", hand("coder"))]), part("coder", [user("x"), reply("coder")])], { reviewer: "off" });
assert.equal(t.roles.reviewer.state, "off");
assert.equal(stages(t), "ask:skipped plan:skipped code:done review:skipped report:done");

// Research only.
const search = (state) => tool("shell", { command: "~/.local/bin/gemini-research 'What is new in Node?'" }, state);
t = now([part("lead", [user("go"), reply("lead", ask("Topic", "Node"), search({ status: "running" }))], { live: true })]);
assert.equal(t.roles.researcher.job, "What is new in Node?");
assert.equal(stages(t), "ask:done research:now");
t = now([part("lead", [user("go"), reply("lead", ask("Topic", "Node"), search(), said("Here it is."))])]);
assert.equal(stages(t), "ask:done research:done answer:done");

// A plain question about the project has no stages. A new message after a finished task marks nothing as "now".
assert.equal(stages(now([part("lead", [user("hi"), reply("lead", said("Hello"))])])), "");
t = now([
  part("lead", [user("go"), reply("lead", hand("coder"), review()), user("more"), reply("lead")], { live: true }),
  part("coder", [user("x"), reply("coder")]),
]);
assert.equal(stages(t), "ask:skipped plan:skipped code:done review:done report");

// A long task comes in pages, newest first. All of it counts, or the plan at its start is lost.
const log = Array.from({ length: 450 }, (_, i) => ({ id: "m" + i }));
let asked = 0;
const pages = (all) => async (cursor) => {
  asked++;
  const end = cursor ? +cursor : all.length,
    start = Math.max(0, end - 200);
  return { data: all.slice(start, end).reverse(), cursor: { next: start ? String(start) : null } };
};
let had = await history(pages(log));
assert.deepEqual(had, log);
assert.equal(asked, 3);
// Later only the new part is asked for, and it replaces what the page had.
log.push({ id: "m450" });
log[449] = { id: "m449", done: true };
asked = 0;
had = await history(pages(log), had);
assert.deepEqual(had, log);
assert.equal(asked, 1);
// After /undo and a new message, the messages that were taken back are gone.
const less = [...log.slice(0, 300), { id: "new" }];
assert.deepEqual(await history(pages(less), had), less);
assert.deepEqual(await history(pages([]), []), []);

// The branch of a task comes from the lead's own command. One that did not work does not count.
const git = (command, metadata = {}) => tool("shell", { command }, { metadata });
assert.equal(branchOf([user("go"), reply("lead", git("git status"))]), "");
assert.equal(branchOf([reply("lead", git("git switch -c ai/dark-mode && git status"))]), "ai/dark-mode");
assert.equal(branchOf([reply("lead", git("git checkout -b 'ai/two'"))]), "ai/two");
assert.equal(branchOf([reply("lead", git("git switch -c ai/one"), git("git switch -c ai/one", { exit: 128 }))]), "ai/one");
assert.equal(branchOf([reply("lead", git("git switch -c ai/one")), user("more"), reply("lead", git("git switch -c ai/two"))]), "ai/two");

// A second task waits while the first one writes code. Questions, research and a plan without a yes do not count.
const writes = (...content) => writesCode([part("lead", [user("go"), reply("lead", ...content)], { live: true })], {});
assert.equal(writes(ask("Topic", "Node")), false);
assert.equal(writes(said("## Plan"), ask("Approve plan")), false);
assert.equal(writes(said("## Plan"), ask("Approve plan", "Yes")), true);
assert.equal(writes(hand("coder")), true);
assert.equal(writesCode([part("lead", [user("go"), reply("lead", said("## Plan"), ask("Approve plan", "Yes"), hand("coder"))])], {}), false);

// A task ends once, after 3 quiet seconds. The rest between a teammate and the lead is not the end.
const worked = new Map(),
  look = (at, ...busy) => ended(worked, new Set(busy), at);
assert.deepEqual(look(1000), []);
assert.deepEqual(look(2000, "a", "b"), []);
assert.deepEqual(look(3000, "b"), []);
assert.deepEqual(look(5000, "a", "b"), []);
assert.deepEqual(look(6000, "b"), []);
assert.deepEqual(look(8999, "b"), []);
assert.deepEqual(look(9000, "b"), ["a"]);
assert.deepEqual(look(20000, "b"), []);

// A task that runs in a folder without a tab opens one. A folder where you left something else stays as you left it.
const open = ["/a", "/b"],
  left = { "/a": "", "/b": "old" };
background(
  [
    { id: "1", location: { directory: "/a" } },
    { id: "2", location: { directory: "/b" } },
    { id: "4", parentID: "3", location: { directory: "/c" } },
    { id: "5", location: { directory: "/c" } },
    { id: "gone" },
  ],
  open,
  left,
);
assert.deepEqual(open, ["/a", "/b", "/c"]);
assert.deepEqual(left, { "/a": "", "/b": "old", "/c": "3" });

// Changed lines have the numbers of the file as it is now, and deleted ones those from before.
const patch = "--- a/x.sql\n+++ b/x.sql\n@@ -4,3 +4,3 @@ top\n one\n--- old\n+new\n\n@@ -20 +20,2 @@\n+more\n last\n\\ No newline at end of file\n";
assert.deepEqual(patchLines(patch), [
  ["h", 0, "@@ -4,3 +4,3 @@ top"],
  ["", 4, " one"],
  ["d", 5, "--- old"],
  ["a", 5, "+new"],
  ["", 6, ""],
  ["h", 0, "@@ -20 +20,2 @@"],
  ["a", 20, "+more"],
  ["", 21, " last"],
  ["", 0, "\\ No newline at end of file"],
]);
assert.deepEqual(patchLines("Binary files differ"), [["", 0, "Binary files differ"]]);
assert.equal(
  notesText([
    { file: "x.sql", kind: "a", line: 5, code: "+new", text: " Use a better name " },
    { file: "x.sql", kind: "d", line: 5, code: "--- old", text: "Keep this" },
  ]).split("\n\n").slice(1).join("|"),
  "1. x.sql, line 5\n   new\n   Note: Use a better name|2. x.sql, deleted line 5\n   -- old\n   Note: Keep this",
);

// The Docs screen shows the words of badges, pictures and note boxes, and leaves code alone.
assert.equal(readable('<p align="center"><img src="a.png" alt="A"></p>\n\nHello'), "\n\nHello");
assert.equal(readable("[![Tests](https://x/b.svg)](https://x/t)"), "[Tests](https://x/t)");
assert.equal(readable("> [!IMPORTANT]\n> Read this."), "> **Important:**\n> Read this.");
assert.equal(readable("a <!-- hidden --> b, `<p>` stays"), "a  b, `<p>` stays");
const sample = "```html\n<p>x</p>\n![a](b)\n```";
assert.equal(readable(sample), sample);

// Every role that can open files is kept away from the usual secrets files.
for (const id of ["coder", "coder-backup", "reviewer-backup", "helper"])
  for (const name of ["*.env", "*.env.*"])
    assert.ok(file(`agents/${id}.md`).includes(`{ action: read, resource: "${name}", effect: deny }`), `${id} may read ${name}`);

// Every role has its part in superpowers.md, and OpenCode loads both skills for all projects and for one.
for (const part of ["Everyone", "Lead", "Coder", "Reviewer", "Researcher", "Helper"])
  assert.match(file("superpowers.md"), new RegExp(`^## ${part}\\r?$`, "m"));
for (const skill of ["ponytail", "superpowers"])
  for (const folder of ["~/.config/opencode", ".opencode"])
    assert.ok(file("opencode.jsonc").includes(`"${folder}/${skill}.md"`), `${skill} is not loaded from ${folder}`);

console.log("The team states, the progress line and the rules for secrets files are right.");
