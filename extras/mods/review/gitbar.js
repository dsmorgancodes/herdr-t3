// This fork: Review as a git workflow. The repo picker in the header, Tab between sections, and the git bar along the
// bottom (branch, message, Commit, Push ▾, Agent ▾). Every button has a command (review.<name>, keys.json and the palette).
import { div } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { exec, notify, home, readTextFile, appHome, spaces } from "herdr";
import { readReview } from "./review-git.js";
import { changesPage, releaseScope } from "./review-scope.js";
import { popover } from "./controls.js";
import { showGroup } from "./files.js";

export const GITBAR = 40;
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
    const r = await readReview(root).catch(() => null);
    if (view.gitReading === root) view.gitReading = null;
    if (view.root === root) { view.git = r; cx.notify(); }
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
  if (GUARDED.test(r.branch) && !armed(view, "push", cx)) return;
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

// ---------- the agent menu: the space's Shepherd does it ----------

async function askShepherd(view, text) {
  const r = await exec(`${appHome()}/mods/shepherd/shepherd`, ["ask", view.space, text], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
  notify(r.code === 0 ? { title: "Sent to the Shepherd", body: text.split("\n")[0].slice(0, 120), level: "success", timeout: 3000 }
    : { title: "No Shepherd to ask", body: (r.stderr || r.stdout || "").trim().slice(0, 200) || "Turn Guard on for this space first.", level: "error" });
}

export async function agentDo(view, what, cx) {
  const root = view.root, r = view.git;
  if (!root) return;
  const branch = r?.branch, main = (await mainBranch(root)) || r?.base || "main";
  const mainPath = (await checkouts(view.space)).find((c) => c.path === root)?.main ?? root;
  const text = {
    merge: branch && branch !== main
      ? `Merge \`${branch}\` (${root}) into \`${main}\` after a full check: read the whole diff against ${main}, run the repo's tests, build and lint, and fix or report anything that fails. Only when everything passes, merge it into ${main} in ${mainPath}. Don't push; tell me when it's merged and what you checked.`
      : null,
    commit: `In ${root}${branch ? ` (branch ${branch})` : ""}, look at the uncommitted changes, group them into sensible commits and commit them with clear messages. Don't push. Tell me what you committed.`,
    review: `Review the changes Review is showing in ${root}${branch ? ` (branch ${branch})` : ""}: what's risky, wrong or missing. Don't change files; report back.`,
    tests: `In ${root}, run the repo's tests, build and lint, and tell me what passes and what fails. Don't change files.`,
    sync: `In ${root}${branch ? ` (branch ${branch})` : ""}, bring the branch up to date with ${main}: rebase or merge as the repo does it, resolve any conflicts carefully, run the tests, and tell me what changed. Don't push.`,
  }[what];
  if (!text) return notify({ title: "Nothing to merge", body: `This checkout is on ${main} itself: pick a worktree or branch.`, timeout: 3500 });
  view.closePopup(cx);
  await askShepherd(view, text);
}

// ---------- menus ----------

export const PUSH_ITEMS = [
  { key: "push", label: "Push" }, { key: "pull", label: "Pull" }, { key: "fetch", label: "Fetch" },
  { key: "stash", label: "Stash changes" }, { key: "unstash", label: "Apply last stash" }, { key: "discard", label: "Discard changes…" },
];
export const AGENT_ITEMS = [
  { key: "merge", label: "Merge into main after a full check" }, { key: "commit", label: "Commit with good messages" },
  { key: "review", label: "Review these changes" }, { key: "tests", label: "Run the tests and report" },
  { key: "sync", label: "Bring up to date with main" },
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
  const r = view.git, b = view.gitBusy;
  const branch = r?.branch ?? "…";
  const counts = r ? [r.upstream ? `↑${r.ahead} ↓${r.behind}` : "no upstream", r.changed ? `${r.changed} changed` : "clean"].join("  ·  ") : "";
  const hasMsg = Boolean(view.commitInput?.value().trim());
  return h_flex().id("review-gitbar").flex_none().h(GITBAR).px(10).gap(8).items_center().border_t_1().border_color(t.border).bg(t.chrome)
    .child(v_flex().flex_none().max_w(200).min_w(0)
      .child(div().truncate().text_size(12.5).font_medium().text_color(t.foreground).child(`⎇ ${branch}`))
      .child(div().truncate().text_size(11).text_color(t.muted).child(b ? `${b}…` : counts)))
    .child(h_flex().flex_1().min_w(80).h(28).px(8).items_center().rounded(6).border_1().border_color(t.border).bg(t.input)
      .child(Input.new(view.commitInput).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
    .child(barButton(t, "review-commit", b === "commit" ? "Committing…" : "Commit", { primary: hasMsg, tip: "Commit every change in this checkout (↩ in the message, ⌘⌥C)", act: (cx) => commit(view, cx) }))
    .child(barButton(t, "review-push-menu", "Push ▾", { on: view.popup === "push", tip: "Push, Pull, Fetch, Stash, Discard (⌘⌥U)", act: (cx) => view.togglePopup("push", cx) }))
    .child(barButton(t, "review-agent-menu", "Agent ▾", { on: view.popup === "agent", tip: "Hand it to the Shepherd: merge after a full check, commit, review, test (⌘⌥M)", act: (cx) => view.togglePopup("agent", cx) }));
}
