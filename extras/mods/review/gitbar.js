// This fork: Review as a git workflow. The repo picker in the header, Tab between sections, and the git bar along the
// bottom (branch, message, Commit, Push ▾, Agent ▾). Every button has a command (review.<name>, keys.json and the palette).
import { div } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { exec, notify, home, readTextFile, appHome, spaces, shared, run } from "herdr";
import { readReview } from "./review-git.js";
import { changesPage, releaseScope } from "./review-scope.js";
import { popover } from "./controls.js";
import { showGroup } from "./files.js";

export const GITBAR = 70;
const CONFIRM_MS = 4000;
// Pushing these asks twice: they deploy or are shared (dsmorgan-site main, maths publish, and the like).
const GUARDED = /^(main|master|publish|production|prod|release|live)$/;

const git = (cwd, args, timeout = 120000) =>
  exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], { cwd, timeout }).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
const tilde = (p) => (p && p.startsWith(home() + "/") ? "~" + p.slice(home().length) : p);
const nameOf = (p) => (p || "").split("/").filter(Boolean).pop() || p;
const said = (r) => ((r.stderr || "") + "\n" + (r.stdout || "")).trim().split("\n").filter(Boolean).slice(-3).join("\n");

// ---------- where the space's repos are ----------

async function shepherdState() {
  return readTextFile(`${home()}/.local/state/shepherd/state.json`).then(JSON.parse).catch(() => null);
}

/** Every checkout a space is made of: the repos in its folders (the Shepherd's New space folders, else its header folder,
 *  else the space's folder, never the home folder), each followed by its worktrees. */
export async function checkouts(space) {
  const st = await shepherdState();
  const cfg = st?.spaces?.[space], sp = spaces().find((x) => x.id === space);
  const folders = cfg?.folders?.length ? cfg.folders : cfg?.root ? [cfg.root] : sp?.folder && sp.folder !== home() ? [sp.folder] : [];
  const out = [];
  for (const f of folders) {
    const found = await exec("find", [f, "-maxdepth", "3", "(", "-name", "node_modules", "-prune", ")", "-o", "-name", ".git", "-print"]).catch(() => null);
    let tops = (found?.stdout ?? "").split("\n").filter(Boolean).map((p) => p.replace(/\/\.git$/, "")).sort();
    if (!tops.length) {
      const top = await git(f, ["rev-parse", "--show-toplevel"]);
      if (top.code === 0) tops = [top.stdout.trim()];
    }
    for (const top of tops) {
      const w = await git(top, ["worktree", "list", "--porcelain"]);
      const blocks = w.code === 0 ? w.stdout.split("\n\n").filter((b) => b.startsWith("worktree ") && !/\nprunable/.test(b)) : [];
      const paths = blocks.length ? blocks.map((b) => b.split("\n")[0].slice(9)) : [top];
      paths.forEach((p, i) => { if (!out.some((o) => o.path === p)) out.push({ path: p, main: paths[0], worktree: i > 0 }); });
    }
  }
  return out;
}

/** The page a checkout opens on. The daemon compares a branch with the repo's default branch (origin/HEAD, else main or
 *  master) and has no review for that branch against itself, so: another branch against the default; the default branch
 *  (or a repo with none) against its upstream, which shows what isn't pushed; a local-only branch against the branch its
 *  main checkout is on; else the uncommitted changes. */
export async function openingPage(root, branch, base) {
  if (!branch) return "/worktree";
  if (base) return changesPage(base, branch);
  const dflt = await defaultBranch(root);
  if (dflt && dflt !== branch) return changesPage(null, branch);
  const up = await git(root, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  if (up.code === 0) return changesPage(up.stdout.trim(), branch);
  const main = await mainBranch(root);
  return main && main !== branch ? changesPage(main, branch) : "/worktree";
}

async function defaultBranch(root) {
  const head = await git(root, ["symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"]);
  if (head.code === 0 && head.stdout.trim()) return head.stdout.trim().replace(/^origin\//, "");
  for (const name of ["main", "master"])
    for (const ref of [`refs/remotes/origin/${name}`, `refs/heads/${name}`])
      if ((await git(root, ["show-ref", "--verify", "--quiet", ref])).code === 0) return name;
  return null;
}

async function mainBranch(root) {
  const list = await git(root, ["worktree", "list", "--porcelain"]);
  return list.code === 0 ? (list.stdout.split("\n\n")[0].match(/\nbranch refs\/heads\/(.+)/) || [])[1] ?? null : null;
}

/** Show `root` in this space's Review. Done outside a draw, so its read starts. */
export async function showRepo(s, root, cx) {
  const head = await git(root, ["symbolic-ref", "--short", "-q", "HEAD"]);
  const branch = head.code === 0 && head.stdout.trim();
  const page = await openingPage(root, branch, null);
  if (root !== s.root) { releaseScope(s); s.root = root; s.seen.clear(); s.collapsed.clear(); s.flipped.clear(); s.page = null; s.forget(); }
  s.baseCommits = null; s.base = page; s.analyzeFor = null; s.noRepo = false; s.git = null;
  s.open(page, cx);
  refreshGit(s, cx);
  cx.notify();
}

export async function stepRepo(s, dir, cx) {
  const list = await checkouts(s.space);
  if (!list.length) return notify({ title: "Review", body: "No git repos in this space's folders.", timeout: 3000 });
  const at = list.findIndex((c) => c.path === s.root);
  const i = at < 0 ? (dir > 0 ? 0 : list.length - 1) : (at + dir + list.length) % list.length;
  await showRepo(s, list[i].path, cx);
  notify({ title: `Review · ${i + 1} of ${list.length}`, body: tilde(list[i].path), timeout: 2000 });
}

// ---------- the branch line ----------

export function refreshGit(view, cx) {
  const root = view.root;
  if (!root || view.gitReading === root) return;
  view.gitReading = root;
  cx.spawn(async (cx) => {
    const [r, f] = await Promise.all([readReview(root).catch(() => null), flowInfo(root).catch(() => null)]);
    if (view.gitReading === root) view.gitReading = null;
    if (view.root === root) { view.git = r; view.flow = f; cx.notify(); }
  });
}

// ---------- the flow: work goes to staging first, and main only ever takes staging ----------

/** The repo's two trees, as Git In Order appointed them: `herdr.staging` and `herdr.main` in its own git config. */
export async function flowInfo(root) {
  const cfg = async (k) => { const r = await git(root, ["config", "--get", k]); return (r.code === 0 && r.stdout.trim()) || null; };
  const staging = await cfg("herdr.staging"), main = await cfg("herdr.main");
  // Git In Order appoints them once per repo; until then the flow doesn't guess.
  if (!staging || !main) return { set: false, staging, main };
  const has = async (b) => (await git(root, ["show-ref", "--verify", "--quiet", `refs/remotes/origin/${b}`])).code === 0;
  const count = async (range) => { const r = await git(root, ["rev-list", "--count", range]); return r.code === 0 ? Number(r.stdout.trim()) || 0 : null; };
  const ancestor = async (a, b) => (await git(root, ["merge-base", "--is-ancestor", a, b])).code === 0;
  const f = { set: true, staging, main, hasStaging: await has(staging), hasMain: await has(main), toStaging: null, ffStaging: false, toMain: null, ffMain: false };
  if (f.hasStaging) { f.toStaging = await count(`origin/${staging}..HEAD`); f.ffStaging = await ancestor(`origin/${staging}`, "HEAD"); }
  if (f.hasStaging && f.hasMain) { f.toMain = await count(`origin/${main}..origin/${staging}`); f.ffMain = await ancestor(`origin/${main}`, `origin/${staging}`); }
  return f;
}

/** → Staging: the branch's commits onto staging. A fast-forward pushes straight there; one that isn't goes to the
 *  Shepherd to merge after a full check. On staging itself it's a plain push. */
export function toStaging(view, cx) {
  if (!view.root || view.gitBusy) return;
  const root = view.root;
  busy(view, "checking staging", cx);
  cx.spawn(async (cx) => {
    await git(root, ["fetch", "origin", "--prune"], 120000);
    const [r, f] = await Promise.all([readReview(root), flowInfo(root)]);
    view.git = r; view.flow = f; view.gitBusy = null; cx.notify();
    if (!f) return;
    if (!f.set) return gitInOrder(view, false);
    if (!f.hasStaging) return notify({ title: `${f.staging} isn't on GitHub`, body: `Push ${f.staging} once, or pick another branch with Agent ▾ → Git In Order.`, level: "error" });
    if (r?.changed) return notify({ title: "Commit first", body: `${r.changed} changed files aren't committed. Commit them, then send them to ${f.staging}.`, timeout: 4000 });
    if (r?.branch === f.main) return notify({ title: `You're on ${f.main}`, body: `Work goes to ${f.staging} from a branch, or from ${f.staging} itself. Switch branch first.`, level: "error" });
    if (r?.branch === f.staging) return simple(view, cx, "pushing staging", ["push", "origin", f.staging], `Pushed ${f.staging}`, false);
    if (!f.toStaging) return notify({ title: `Nothing new for ${f.staging}`, body: `${f.staging} already has this branch's commits.`, timeout: 3000 });
    if (!f.ffStaging) {
      return agentDo(view, "staging", cx);
    }
    simple(view, cx, "pushing to staging", ["push", "origin", `HEAD:refs/heads/${f.staging}`], `${f.toStaging} commit${f.toStaging === 1 ? "" : "s"} to ${f.staging}`, false);
  });
}

/** Staging → Main: main fast-forwards to what's on staging on GitHub, and only that. Asks twice: it's production. */
export function toMain(view, cx) {
  if (!view.root || view.gitBusy) return;
  const root = view.root;
  const first = !(view.confirm?.key === "promote" && Date.now() < view.confirm.until);
  if (first) busy(view, "checking main", cx);
  cx.spawn(async (cx) => {
    if (first) await git(root, ["fetch", "origin", "--prune"], 120000);
    const f = await flowInfo(root);
    view.flow = f; view.gitBusy = null; cx.notify();
    if (!f.set) return gitInOrder(view, false);
    if (!f.hasMain) return notify({ title: `No ${f.main} branch`, body: `This repo has no ${f.main} on GitHub.`, level: "error" });
    if (!f.hasStaging) return notify({ title: `No ${f.staging} branch`, body: `Send work to ${f.staging} first (→ ${f.staging} makes it).`, level: "error" });
    if (!f.toMain) { view.confirm = null; return notify({ title: `${f.main} is up to date`, body: `${f.main} already has everything on ${f.staging}.`, timeout: 3000 }); }
    if (!f.ffMain) { view.confirm = null; return notify({ title: `${f.main} has commits ${f.staging} doesn't`, body: `Bring ${f.staging} up to date with ${f.main} first (Agent ▾).`, level: "error" }); }
    if (!armed(view, "promote", cx)) return;
    simple(view, cx, "promoting", ["push", "origin", `origin/${f.staging}:refs/heads/${f.main}`], `${f.main} now matches ${f.staging} (${f.toMain} commit${f.toMain === 1 ? "" : "s"})`, false);
  });
}

// ---------- actions ----------

function busy(view, what, cx) { view.gitBusy = what; cx.notify(); }
function done(view, cx, reload = true) {
  view.gitBusy = null; view.git = null; refreshGit(view, cx);
  if (reload) view.load(cx);
  cx.notify();
}

/** Two presses for anything that can't be taken back, or deploys: the first arms it for a few seconds. */
function armed(view, key, cx) {
  if (view.confirm?.key === key && Date.now() < view.confirm.until) { view.confirm = null; return true; }
  view.confirm = { key, until: Date.now() + CONFIRM_MS };
  cx.timer.after(CONFIRM_MS + 50, (cx) => cx.notify());
  cx.notify();
  return false;
}

export function commit(view, cx) {
  if (!view.root || view.gitBusy) return;
  const msg = view.commitInput.value().trim();
  if (!msg) { view.commitInput.focus(); return notify({ title: "Commit", body: "Write a message first, or Agent ▾ → Commit with a good message.", timeout: 3000 }); }
  const root = view.root;
  busy(view, "commit", cx);
  cx.spawn(async (cx) => {
    const add = await git(root, ["add", "-A"]);
    const r = add.code === 0 ? await git(root, ["commit", "-m", msg]) : add;
    if (r.code === 0) { view.commitInput.set_value(""); notify({ title: `Committed in ${nameOf(root)}`, body: msg, level: "success", timeout: 3000 }); }
    else notify({ title: "Commit failed", body: said(r), level: "error" });
    done(view, cx);
  });
}

export function push(view, cx) {
  const r = view.git;
  if (!view.root || view.gitBusy || !r?.branch || r.branch === "(detached)") return;
  const f = view.flow;
  if (f?.set && r.branch === f.main) return notify({ title: `${f.main} only takes ${f.staging}`, body: `Send work to ${f.staging}, then use ${f.staging} → ${f.main}.`, level: "error" });
  if (GUARDED.test(r.branch) && r.branch !== f?.staging && !armed(view, "push", cx)) return;
  const root = view.root, branch = r.branch, args = r.upstream && !r.gone ? ["push"] : ["push", "-u", "origin", branch];
  busy(view, "push", cx);
  cx.spawn(async (cx) => {
    const out = await git(root, args, 300000);
    notify(out.code === 0 ? { title: `Pushed ${branch}`, body: tilde(root), level: "success", timeout: 3000 } : { title: "Push failed", body: said(out), level: "error" });
    done(view, cx, false);
  });
}

function simple(view, cx, key, args, title, reload = true) {
  if (!view.root || view.gitBusy) return;
  const root = view.root;
  busy(view, key, cx);
  cx.spawn(async (cx) => {
    const out = await git(root, args, 300000);
    notify(out.code === 0 ? { title, body: said(out) || tilde(root), level: "success", timeout: 3000 } : { title: `${title}: failed`, body: said(out), level: "error" });
    done(view, cx, reload);
  });
}

export const pull = (view, cx) => simple(view, cx, "pull", ["pull", "--ff-only"], "Pulled");
export const fetchAll = (view, cx) => simple(view, cx, "fetch", ["fetch", "--all", "--prune"], "Fetched", false);
export const stash = (view, cx) => simple(view, cx, "stash", ["stash", "push", "-u", "-m", `Review stash ${new Date().toISOString().slice(0, 16)}`], "Stashed");
export const unstash = (view, cx) => simple(view, cx, "unstash", ["stash", "pop"], "Stash applied");
export function discard(view, cx) {
  if (!armed(view, "discard", cx)) return;
  simple(view, cx, "discard", ["restore", "--staged", "--worktree", "--", "."], "Discarded changes to tracked files");
}

/** Appoints the Git In Order agent: the space's repos without a Staging and Main, or (`thisRepo`) this one anew. */
export async function gitInOrder(view, thisRepo) {
  const args = ["git-in-order", "--space", view.space, ...(thisRepo ? [view.root] : [])];
  const r = await exec(`${appHome()}/mods/shepherd/shepherd`, args, { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
  const said = (r.stdout || r.stderr || "").trim();
  if (r.code !== 0) return notify({ title: "Git In Order couldn't start", body: said.slice(0, 200), level: "error" });
  notify({ title: "Git In Order", body: said.startsWith("every repo") ? "Every repo here already has its Staging and Main." : "It's asking you in the Agents tab: which branch is Staging and which is Main.", timeout: 5000 });
}

// ---------- the agent menu: the space's Shepherd does it ----------

async function askShepherd(view, text) {
  const r = await exec(`${appHome()}/mods/shepherd/shepherd`, ["ask", view.space, text], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
  notify(r.code === 0 ? { title: "Sent to the Shepherd", body: text.split("\n")[0].slice(0, 120), level: "success", timeout: 3000 }
    : { title: "No Shepherd to ask", body: (r.stderr || r.stdout || "").trim().slice(0, 200) || "Turn Guard on for this space first.", level: "error" });
}

export async function agentDo(view, what, cx) {
  const root = view.root, r = view.git;
  if (!root) return;
  if (what === "order") { view.closePopup(cx); return gitInOrder(view, true); }
  const branch = r?.branch, main = (await mainBranch(root)) || r?.base || "main";
  const f = view.flow ?? await flowInfo(root).catch(() => null), stg = f?.staging ?? "staging", prod = f?.main ?? "main";
  const mainPath = (await checkouts(view.space)).find((c) => c.path === root)?.main ?? root;
  const text = {
    staging: branch && branch !== stg && branch !== prod
      ? `Merge \`${branch}\` (${root}) into \`${stg}\` after a full check: read the whole diff against ${stg}, run the repo's tests, build and lint, and fix or report anything that fails. Only when everything passes, merge it into ${stg} and push ${stg} (never ${prod}: it only takes ${stg}, and I promote it). Tell me what you checked.`
      : null,
    check: `Check \`${stg}\` in ${root} before I promote it to \`${prod}\`: fetch, read everything on origin/${stg} that isn't on origin/${prod}, run the tests, build and lint on ${stg}, and tell me whether it's safe to promote and anything risky. Don't push or change ${prod}.`,
    commit: `In ${root}${branch ? ` (branch ${branch})` : ""}, look at the uncommitted changes, group them into sensible commits and commit them with clear messages. Don't push. Tell me what you committed.`,
    review: `Review the changes Review is showing in ${root}${branch ? ` (branch ${branch})` : ""}: what's risky, wrong or missing. Don't change files; report back.`,
    tests: `In ${root}, run the repo's tests, build and lint, and tell me what passes and what fails. Don't change files.`,
    sync: `In ${root}${branch ? ` (branch ${branch})` : ""}, bring the branch up to date with ${stg}: rebase or merge as the repo does it, resolve any conflicts carefully, run the tests, and tell me what changed. Don't push.`,
  }[what];
  if (!text) return notify({ title: "Nothing to merge", body: `This checkout is on ${branch}: merging into ${stg} is for a work branch.`, timeout: 3500 });
  view.closePopup(cx);
  await askShepherd(view, text);
}

// ---------- menus ----------

export const PUSH_ITEMS = [
  { key: "push", label: "Push" }, { key: "pull", label: "Pull" }, { key: "fetch", label: "Fetch" },
  { key: "stash", label: "Stash changes" }, { key: "unstash", label: "Apply last stash" }, { key: "discard", label: "Discard changes…" },
];
export const AGENT_ITEMS = [
  { key: "staging", label: "Merge into staging after a full check" }, { key: "check", label: "Check staging before promoting to main" },
  { key: "commit", label: "Commit with good messages" }, { key: "order", label: "Git In Order: pick Staging and Main" },
  { key: "review", label: "Review these changes" }, { key: "tests", label: "Run the tests and report" },
  { key: "sync", label: "Bring up to date with staging" },
];

export function runPush(view, key, cx) {
  if (key !== "push" && key !== "discard") view.closePopup(cx);
  ({ push, pull, fetch: fetchAll, stash, unstash, discard })[key]?.(view, cx);
}

export function openRepos(view, cx) {
  view.repoList = null;
  cx.spawn(async (cx) => {
    const list = await checkouts(view.space);
    view.repoList = list.map((c) => ({ ...c, branch: null, changed: null }));
    view.menuAt = Math.max(0, list.findIndex((c) => c.path === view.root));
    cx.notify();
    for (const row of view.repoList) {
      const r = await readReview(row.path).catch(() => null);
      row.branch = r?.branch ?? null; row.changed = r?.changed ?? null;
      cx.notify();
    }
  });
}

function menu(view, t, id, rows, pick) {
  return popover(view, t, id).min_w(260).max_w(380).p(4).max_h(360).overflow_y_scroll()
    .children(rows.map((row, i) => h_flex().id(`${id}-${i}`).h(28).px(8).gap(10).items_center().rounded(4).text_size(13)
      .when(i === view.menuAt, (el) => el.bg(t.selected))
      .on_hover((on, cx) => { if (on && view.menuAt !== i) { view.menuAt = i; cx.notify(); } })
      .role("button").accessibility_label(row.label).on_click((_e, cx) => pick(row, cx))
      .child(div().flex_1().min_w(0).truncate().text_color(row.color ?? t.foreground).child(row.label))
      .when(Boolean(row.note), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.muted).child(row.note)))));
}

export function repoRows(view) {
  return (view.repoList ?? []).map((c) => ({
    key: c.path, path: c.path,
    label: `${c.worktree ? "   ↳ " : ""}${nameOf(c.path)}`,
    note: [c.branch, c.changed ? `${c.changed} changed` : null].filter(Boolean).join(" · ") || "…",
  }));
}

export function gitMenus(view, t) {
  const confirmKey = view.confirm && Date.now() < view.confirm.until ? view.confirm.key : null;
  if (view.popup === "repos") {
    const rows = repoRows(view);
    return div().absolute().top(36).left(12).child(rows.length
      ? menu(view, t, "review-repos", rows, (row, cx) => { view.closePopup(cx); cx.spawn(async (cx) => showRepo(view, row.path, cx)); })
      : popover(view, t, "review-repos").p(10).text_size(12).text_color(t.muted).child(view.repoList ? "No git repos in this space's folders." : "Finding repos…"));
  }
  if (view.popup === "push") {
    const rows = PUSH_ITEMS.map((it) => ({ ...it,
      label: it.key === "push" && confirmKey === "push" ? `Push to ${view.git?.branch}: press again` : it.key === "discard" && confirmKey === "discard" ? "Discard: press again (untracked files stay)" : it.label,
      color: (it.key === confirmKey) ? t.blocked : null,
      note: it.key === "push" && view.git ? (view.git.upstream ? `↑${view.git.ahead}` : "new upstream") : it.key === "pull" && view.git?.behind ? `↓${view.git.behind}` : null }));
    return div().absolute().bottom(GITBAR + 4).right(92).child(menu(view, t, "review-push", rows, (row, cx) => runPush(view, row.key, cx)));
  }
  if (view.popup === "agent") {
    const rows = AGENT_ITEMS.map((it) => ({ ...it }));
    return div().absolute().bottom(GITBAR + 4).right(12).child(menu(view, t, "review-agent", rows, (row, cx) => cx.spawn(async (cx) => agentDo(view, row.key, cx))));
  }
  return null;
}

/** ↑/↓ move, Enter picks, Escape closes, in the git menus. True when the key was theirs. */
export function gitMenuKey(view, e, cx) {
  const rows = view.popup === "repos" ? repoRows(view) : view.popup === "push" ? PUSH_ITEMS : view.popup === "agent" ? AGENT_ITEMS : null;
  if (!rows) return false;
  if (e.keystroke === "escape") { view.closePopup(cx); return true; }
  if (e.key === "down" || e.key === "up") { view.menuAt = ((view.menuAt ?? 0) + (e.key === "down" ? 1 : -1) + rows.length) % Math.max(rows.length, 1); cx.notify(); return true; }
  if (e.key === "enter" || e.key === "space") {
    const row = rows[view.menuAt ?? 0];
    if (!row) return true;
    if (view.popup === "repos") { view.closePopup(cx); cx.spawn(async (cx) => showRepo(view, row.path, cx)); }
    else if (view.popup === "push") runPush(view, row.key, cx);
    else cx.spawn(async (cx) => agentDo(view, row.key, cx));
    return true;
  }
  return false;
}

/** Tab / ⇧Tab: the next or previous section (group) of the review. */
export function stepSection(view, dir, cx) {
  const groups = view.review?.groups ?? [];
  if (groups.length < 2 || view.switching) return false;
  const at = groups.findIndex((g) => g.key === view.groupKey);
  const next = groups[((at < 0 ? 0 : at) + dir + groups.length) % groups.length];
  showGroup(view, next.key, cx);
  return true;
}

// ---------- the bar ----------

function barButton(t, id, label, { primary = false, on = false, color = null, tip = null, act }) {
  return h_flex().id(id).flex_none().h(26).px(10).gap(6).items_center().rounded(6).text_size(12.5).cursor_pointer()
    .when(primary, (el) => el.bg(t.solid).text_color(t.solid_foreground))
    .when(!primary, (el) => el.border_1().border_color(color ?? t.border).text_color(color ?? t.foreground))
    .when(on, (el) => el.bg(t.selected))
    .hover((s) => s.opacity(0.85))
    .when(Boolean(tip), (el) => el.tooltip(tip))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => act(cx))
    .child(div().child(label));
}

export function gitBar(view, t) {
  const r = view.git, b = view.gitBusy, f = view.flow;
  const branch = r?.branch ?? "…";
  const counts = r ? [r.upstream ? `↑${r.ahead} ↓${r.behind}` : "no upstream", r.changed ? `${r.changed} changed` : "clean"].join("  ·  ") : "";
  const hasMsg = Boolean(view.commitInput?.value().trim());
  const confirmKey = view.confirm && Date.now() < view.confirm.until ? view.confirm.key : null;
  const stg = f?.staging ?? "staging", prod = f?.main ?? "main";
  const stagingLabel = !f ? "→ staging" : r?.branch === stg ? `Push ${stg}` : `→ ${stg}${f.toStaging ? ` (${f.toStaging})` : ""}`;
  const mainLabel = confirmKey === "promote" ? `Promote ${f?.toMain ?? ""} to ${prod}: press again`
    : `${stg} → ${prod}${f?.toMain ? ` (${f.toMain})` : ""}`;
  return v_flex().id("review-gitbar").flex_none().h(GITBAR).px(10).py(5).gap(5).border_t_1().border_color(t.border).bg(t.chrome)
    .child(h_flex().h(28).gap(8).items_center()
      .child(h_flex().flex_1().min_w(80).h(28).px(8).items_center().rounded(6).border_1().border_color(t.border).bg(t.input)
        .child(Input.new(view.commitInput).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
      .child(barButton(t, "review-commit", b === "commit" ? "Committing…" : "Commit", { primary: hasMsg, tip: "Commit every change in this checkout (↩ in the message, ⌘⌥C)", act: (cx) => commit(view, cx) }))
      .child(barButton(t, "review-nvim", "Neovim", { tip: "Open the file in front in this checkout's Neovim, in a Herdr tab (⌘⌥O). With no file in front, the checkout.", act: () => openCurrent(view) })))
    .child(h_flex().h(26).gap(8).items_center()
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(12).font_medium().text_color(t.foreground).child(`⎇ ${branch}`))
        .child(div().truncate().text_size(10.5).text_color(t.muted).child(b ? `${b}…` : counts)))
      .when(f && !f.set, (el) => el.child(barButton(t, "review-git-in-order", "Git In Order…", { color: t.ansi3,
        tip: "This repo has no Staging and Main yet. Git In Order asks you once which branch is which, then the staging → main flow works here.",
        act: () => gitInOrder(view, false) })))
      .when(!f || f.set, (el) => el
        .child(barButton(t, "review-to-staging", stagingLabel, {
          tip: `Send this branch's commits to ${stg}. If ${stg} has moved on, the Shepherd merges it after a full check.`,
          act: (cx) => toStaging(view, cx) }))
        .child(barButton(t, "review-to-main", mainLabel, { color: confirmKey === "promote" ? t.blocked : null,
          tip: `Promote ${stg} to ${prod}: ${prod} fast-forwards to exactly what's on ${stg} on GitHub. Asks twice: it's production.`,
          act: (cx) => toMain(view, cx) })))
      .child(barButton(t, "review-push-menu", "Push ▾", { on: view.popup === "push", tip: "Push, Pull, Fetch, Stash, Discard (⌘⌥U)", act: (cx) => view.togglePopup("push", cx) }))
      .child(barButton(t, "review-agent-menu", "Agent ▾", { on: view.popup === "agent", tip: "Hand it to the Shepherd: merge into staging after a full check, check staging, commit, review, test (⌘⌥M)", act: (cx) => view.togglePopup("agent", cx) })));
}

// ---------- opening the code ----------

// Editors that can go to a line, by the name Open in keeps (t3.openTarget) and their command-line tools.
const AT_LINE = {
  "Visual Studio Code": (p, l) => ["/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code", ["-g", `${p}:${l}`]],
  "Cursor": (p, l) => ["/Applications/Cursor.app/Contents/Resources/app/bin/cursor", ["-g", `${p}:${l}`]],
  "VSCodium": (p, l) => ["/Applications/VSCodium.app/Contents/Resources/app/bin/codium", ["-g", `${p}:${l}`]],
  "Zed": (p, l) => ["/Applications/Zed.app/Contents/MacOS/cli", [`${p}:${l}`]],
};

/** Opens `rel` of the checkout at `root` at `line`, in the editor Open in last picked; one that can't go to a line opens
 *  the file, and with none picked the first of VS Code, Cursor, Zed that's installed. */
export async function openInEditor(root, rel, line) {
  if (!root || !rel) return;
  const path = `${root}/${rel}`, l = Math.max(1, Number(line) || 1);
  const picked = shared("t3.openTarget");
  const order = [picked, "Visual Studio Code", "Cursor", "Zed"].filter((n, i, a) => n && n !== "Finder" && a.indexOf(n) === i);
  for (const name of order) {
    const how = AT_LINE[name];
    if (how) {
      const [bin, args] = how(path, l);
      const r = await exec(bin, args).catch(() => null);
      if (r?.code === 0) return;
    } else if (name === picked) {
      const r = await exec("open", ["-a", name, "--", path]).catch(() => null);
      if (r?.code === 0) return;
    }
  }
  const r = await exec("open", ["--", path]).catch(() => null);
  if (r?.code !== 0) notify({ title: "Couldn't open the file", body: path, level: "error" });
}

// ---------- Neovim inside Herdr ----------
// One Neovim per checkout, in a tab of the space named "nvim · <repo>", listening on a socket so the next open lands in it.

// Whichever nvim the person's login shell finds, looked up once.
let nvimPath = null;
async function nvim() {
  if (nvimPath) return nvimPath;
  const r = await exec("/bin/zsh", ["-lc", "command -v nvim"]).catch(() => null);
  nvimPath = (r?.code === 0 && r.stdout.trim().split("\n").pop()) || "nvim";
  return nvimPath;
}
const hash = (text) => { let h = 5381; for (const c of text) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(16); };
const sockOf = (root) => `${home()}/.local/state/shepherd/nvim-${hash(root)}.sock`;

function nvimTab(space, root) {
  const name = `nvim · ${nameOf(root)}`;
  return spaces().find((s) => s.id === space)?.tabs.find((t) => t.name === name) ?? null;
}

/** Opens `rel` of `root` at `line` in this checkout's Neovim, in a Herdr tab; with no file, the checkout itself. */
export async function openInNvim(view, root, rel = null, line = 1) {
  if (!root) return;
  const NVIM = await nvim(), sock = sockOf(root), file = rel ? `${root}/${rel}` : null, l = Math.max(1, Number(line) || 1);
  const tab = nvimTab(view.space, root);
  const alive = tab && (await exec(NVIM, ["--server", sock, "--remote-expr", "1"]).catch(() => null))?.code === 0;
  if (alive) {
    if (file) {
      const quoted = file.replaceAll("'", "''");
      await exec(NVIM, ["--server", sock, "--remote-expr", `execute('edit +${l} ' . fnameescape('${quoted}'))`]).catch(() => null);
    }
    run("tab.select", { id: tab.id });
    return;
  }
  await exec("mkdir", ["-p", `${home()}/.local/state/shepherd`]).catch(() => null);
  await exec("rm", ["-f", sock]).catch(() => null);
  run("tab.new", { space: view.space, name: `nvim · ${nameOf(root)}`, folder: root,
    argv: [NVIM, "--listen", sock, ...(file ? [`+${l}`, file] : ["."])] });
}

/** ⌘⌥O: the file in front, at its first changed line, in Neovim inside Herdr (no file in front: the checkout). */
export function openCurrent(view) {
  const file = view.review?.files.find((f) => f.path === view.current);
  const first = (file?.hunks ?? []).flatMap((h) => h.rows ?? []).find((r) => r.kind === "+" || r.kind === "-");
  openInNvim(view, view.root, file?.path ?? null, first?.new ?? first?.old ?? 1);
}
