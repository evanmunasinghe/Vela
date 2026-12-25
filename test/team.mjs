// Checks what the Work page says about each role and how far a task is. Run: node test/team.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The page is one file, so this takes the part without buttons and boxes out of it.
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8"),
  from = page.indexOf("/* ---------- words ---------- */"),
  to = page.indexOf("/* ---------- small Markdown reader");
assert.ok(from > 0 && to > from, "index.html lost the marks around this part");
const { teamNow } = new Function(page.slice(from, to) + "; return { teamNow };")();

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

console.log("The team states and the progress line are right.");
