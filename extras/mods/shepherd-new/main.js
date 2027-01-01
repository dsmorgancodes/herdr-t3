// The sidebar's Shepherd row: "＋ Shepherd" makes a shepherded space over a header folder; "Guard"
// switches the watchers for the space you're in (⌘⌥S); "All" is the Head Shepherd (⌘⌥⇧S). When an
// agent in this space is stopped, a red ⏸ count appears: click it to go to the agent.
// Opened as a dialog (⌘⌥N, the palette, the ＋ button) it asks for the space's name and its folders.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { exec, props, closeOverlay, openOverlay, notify, appHome, pickFolder, theme, checking, home, focused, readTextFile, watchFolder, run, spaces, panes, nextCommand } from "herdr";

const STATE = () => `${home()}/.local/state/shepherd`;
const CLI = () => `${appHome()}/mods/shepherd/shepherd`;

const tilde = (f) => (f.startsWith(home() + "/") ? "~" + f.slice(home().length) : f);
const DIALOG = { mod: "shepherd-new", kind: "dialog", width: 560, height: 460 };

// What a folder holds, for its row: a repo, or how many repos are in it.
async function describe(folder) {
  const top = await exec("git", ["-C", folder, "rev-parse", "--show-toplevel"]).catch(() => null);
  if (top?.code === 0 && top.stdout.trim() === folder) return "git repo";
  if (top?.code === 0) return "inside " + tilde(top.stdout.trim());
  const found = await exec("find", [folder, "-maxdepth", "3", "-name", ".git", "-not", "-path", "*/node_modules/*"]).catch(() => null);
  const n = found?.code === 0 ? found.stdout.split("\n").filter(Boolean).length : 0;
  return n ? `${n} repo${n === 1 ? "" : "s"}` : "no git repos";
}

// The Tutor's terminal runs out of sight (shepherd tutor); showing it gives it a pane right of the one you're in,
// and hiding it parks it, so it keeps its conversation. In another tab it moves there.
async function toggleTutor() {
  const sp = spaces().find((s) => s.active), space = sp?.id, here = sp?.tabs.find((t) => t.active)?.id;
  if (!space) return;
  const r = await exec(CLI(), ["tutor", "--space", space], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
  if (r.code !== 0) return notify({ title: "The Tutor couldn't start", body: (r.stderr || r.stdout || "").trim().slice(0, 200), level: "error" });
  const { terminal } = JSON.parse(r.stdout);
  // Inside Herdr the spaces list has no terminals: panes() says which pane shows which terminal.
  const shown = panes().find((p) => p.terminal === terminal) ?? null;
  // The pane it goes beside, and the one that gets the keyboard back: your pane in this tab, not the Tutor's.
  const yours = panes().find((p) => p.tab === here && p.terminal && p.terminal !== terminal && p.terminal === focused()?.terminal)
    ?? panes().find((p) => p.tab === here && p.terminal && p.terminal !== terminal);
  if (shown) {
    run("terminal.park", { terminal });
    if (yours) run("pane.focus", { pane: yours.pane });
    if (shown.tab === here) return;
  }
  if (yours) run("pane.focus", { pane: yours.pane });
  const made = run("terminal.keep", { terminal, place: "right" });
  if (made?.pane) run("pane.rename", { pane: made.pane, name: "Tutor" });
}

export default class ShepherdRow extends View {
  init(_props, cx) {
    this.busy = false;
    this.state = null;
    this.alerts = [];
    if (checking()) return;
    const overlay = props()?.overlay;
    if (overlay) {
      this.folders = [];  // [{ path, about }]
      this.error = "";
      this.name = InputState.new({ placeholder: "Name (optional: the folder's name otherwise)" });
      this.name.on("submit", (_e, cx) => this.create(cx));
      cx.spawn(async (cx) => this.add(cx));  // the picker opens at once for the first folder
      return;
    }
    // shepherd-new.tutor (⌘⌥T, the palette): this space's Tutor as a side panel right of your pane, or away again.
    cx.spawn(async () => { for (;;) { const c = await nextCommand(); if (c === "tutor") await toggleTutor(); } });
    cx.spawn(async (cx) => {
      await exec("mkdir", ["-p", STATE()]).catch(() => null);
      for (;;) {
        const [st, al, ru, cf] = await Promise.all([readTextFile(`${STATE()}/state.json`), readTextFile(`${STATE()}/alerts.json`),
          readTextFile(`${STATE()}/runs.json`), readTextFile(`${appHome()}/mods/shepherd/config.json`)].map((p) => p.catch(() => null)));
        try { this.runs = ru ? JSON.parse(ru) : {}; } catch { this.runs = {}; }
        try { this.cfg = cf ? JSON.parse(cf) : {}; } catch { this.cfg = {}; }
        try { this.state = st ? JSON.parse(st) : null; } catch { this.state = null; }
        try { this.alerts = al ? JSON.parse(al) : []; } catch { this.alerts = []; }
        cx.notify();
        await watchFolder(STATE()).catch(() => null);
      }
    });
  }

  async add(cx) {
    const folder = await pickFolder({ prompt: this.folders.length ? "Add to the space" : "First folder of the space" }).catch(() => null);
    if (!folder || this.folders.some((f) => f.path === folder)) return;
    const row = { path: folder, about: "…" };
    this.folders.push(row);
    cx.notify();
    row.about = await describe(folder);
    cx.notify();
  }

  create(cx) {
    if (this.busy || !this.folders.length) return;
    this.busy = true; this.error = "";
    cx.notify();
    cx.spawn(async (cx) => {
      const name = this.name.value().trim();
      const args = ["new", ...(name ? ["--name", name] : []), ...this.folders.map((f) => f.path)];
      const r = await exec(CLI(), args, { timeout: 90000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      this.busy = false;
      if (r.code === 0) return closeOverlay(props().overlay);
      this.error = (r.stderr || r.stdout || "").trim().slice(0, 300);
      cx.notify();
    });
  }

  button(t, id, label, primary, enabled, onClick) {
    return h_flex().id(id).flex_none().h(30).px(12).items_center().rounded(7).text_size(13)
      .when(primary, (el) => el.bg(enabled ? t.accent : t.border).text_color(enabled ? t.accent_foreground : t.muted))
      .when(!primary, (el) => el.border(1).border_color(t.border).text_color(t.foreground))
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click((_e, cx) => onClick(cx)))
      .child(div().child(label));
  }

  dialog(t) {
    const rows = this.folders.map((f, i) => h_flex().id(`folder-${i}`).h(34).px(10).gap(10).items_center().rounded(6)
      .bg(t.hover)
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(tilde(f.path)))
      .child(div().flex_none().text_size(11.5).text_color(t.muted).child(f.about))
      .child(div().id(`folder-x-${i}`).flex_none().px(4).text_size(14).text_color(t.muted).cursor_pointer()
        .hover((s) => s.text_color(t.foreground)).tooltip("Leave this folder out")
        .on_click((_e, cx) => { this.folders.splice(i, 1); cx.notify(); })
        .child("×")));
    return v_flex().id("new-space").size_full().p(20).gap(14).bg(t.popover).text_color(t.foreground)
      .child(div().text_size(16).font_medium().child("New project space"))
      .child(v_flex().gap(6)
        .child(div().text_size(12).text_color(t.muted).child("Name"))
        .child(h_flex().h(34).px(10).items_center().rounded(6).border(1).border_color(t.border)
          .child(Input.new(this.name).flex_1().h_full().text_size(13).text_color(t.foreground))))
      .child(v_flex().flex_1().min_h(0).gap(6)
        .child(div().text_size(12).text_color(t.muted).child("Folders: the Shepherd oversees these, and Review cycles through their repos and worktrees"))
        .child(v_flex().id("folders").flex_1().min_h(0).gap(4).overflow_y_scroll()
          .children(rows)
          .child(h_flex().id("add-folder").h(34).px(10).gap(8).items_center().rounded(6).cursor_pointer()
            .border(1).border_color(t.border).text_size(13).text_color(t.muted)
            .hover((s) => s.text_color(t.foreground).bg(t.hover))
            .on_click((_e, cx) => cx.spawn(async (cx) => this.add(cx)))
            .child(div().child("＋  Add folder…")))))
      .when(!!this.error, (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.error)))
      .child(h_flex().gap(8).justify_end()
        .child(this.button(t, "cancel", "Cancel", false, true, () => closeOverlay(props().overlay)))
        .child(this.button(t, "create", this.busy ? "Making…" : "Create space", true, this.folders.length > 0 && !this.busy, (cx) => this.create(cx))));
  }

  act(cx, args) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await exec(CLI(), args, { timeout: 90000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) notify({ title: "Shepherd", body: (r.stderr || r.stdout).trim().slice(0, 200), level: "error" });
      this.busy = false;
      cx.notify();
    });
  }

  chip(t, id, label, on, tip, onClick, color) {
    return h_flex().id(id).flex_none().h(26).px(7).gap(5).items_center().rounded(6).cursor_pointer()
      .border(1).border_color(color ?? (on ? t.working : t.border)).text_size(11.5).text_color(color ?? (on ? t.foreground : t.muted))
      .hover((s) => s.bg(t.hover)).tooltip(tip).on_click((_e, cx) => onClick(cx))
      .when(!color, (el) => el.child(div().flex_none().w(7).h(7).rounded(4).bg(on ? t.working : t.idle)))
      .child(div().child(label));
  }

  wide(t, id, label, tip, onClick, color) {
    return h_flex().id(id).flex_1().min_w(0).h(26).px(8).gap(6).items_center().justify_center().rounded(6).cursor_pointer()
      .border(1).border_color(color ?? t.border).text_size(11.5).text_color(color ?? t.muted)
      .hover((s) => s.bg(t.hover).text_color(color ?? t.foreground)).tooltip(tip).on_click((_e, cx) => onClick(cx))
      .child(div().min_w(0).truncate().child(label));
  }

  render() {
    const t = theme();
    if (props()?.overlay) return this.folders ? this.dialog(t) : div();
    const space = focused()?.space;
    const head = !!this.state?.head;
    const paused = !!this.state?.pausedAll;
    const guard = !!(space && this.state?.spaces?.[space]?.on);
    const stopped = this.alerts.filter((a) => a.open && a.space === space && (a.kind === "sling" || a.kind === "pause"));
    const arming = this.offUntil && Date.now() < this.offUntil;
    const top = h_flex().id("shepherd-row").w_full().h(30).items_center().gap(5)
      .child(h_flex().id("shepherd-new-button").flex_1().min_w(0).h(26).px(7).gap(6).items_center().rounded(6).cursor_pointer()
        .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("New project space (⌘⌥N): name it and pick its folders")
        .on_click(() => openOverlay(DIALOG))
        .child(div().flex_none().text_size(14).child("＋"))
        .child(div().min_w(0).truncate().child("New space")))
      .child(this.chip(t, "shepherd-guard", "Guard", guard && head,
        guard ? "Watchers are guarding this space. Click to stop (⌘⌥S)" : "Guard this space with a Shepherd and watchers (⌘⌥S)",
        (cx) => space && this.act(cx, ["toggle", space])));
    if (stopped.length) {
      top.child(this.chip(t, "shepherd-stopped", `⏸ ${stopped.length}`, true,
        `${stopped.map((a) => `${a.agent}: ${a.reason}`).join("\n")}\nClick to go to it. Ask the Shepherd for the Slingshot's course.`,
        () => run("pane.focus", { terminal: stopped[0].agent }), t.blocked));
    }
    const bottom = h_flex().id("shepherd-all-row").w_full().h(30).items_center().gap(5)
      .child(this.wide(t, "shepherd-pause-all", paused ? "▶ Resume all" : "⏸ Pause all",
        paused ? "Tell the agents paused by Pause all to carry on, and turn the watchers back on (⌘⌥P)"
               : "Stop every working agent's turn, in every space, and the watchers (⌘⌥P). Nothing is closed.",
        (cx) => this.act(cx, [paused ? "resume-all" : "pause-all"]), paused ? t.working : null))
      .child(this.wide(t, "shepherd-off-all", arming ? "Click to confirm" : "⏻ Turn off all",
        arming ? "Ends every agent in every space, Shepherds too. Their conversations can be resumed later (claude --resume)."
               : "End every agent in every space, and the watchers. Asks you to click again first.",
        (cx) => {
          if (!arming) { this.offUntil = Date.now() + 4000; cx.notify(); cx.timer.after(4100, (cx) => cx.notify()); return; }
          this.offUntil = 0; this.act(cx, ["off-all"]);
        }, arming ? t.blocked : null));
    // The Shepherd's own Copilot use today: watcher runs and Slingshot reports, against their daily caps per space.
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, on = Object.entries(this.state?.spaces ?? {}).filter(([, c]) => c.on);
    const n = (kind, id) => { const r = this.runs?.[`${kind}:${id}`]; return r?.day === today ? r.n : 0; };
    const runs = on.reduce((a, [id]) => a + n("sub", id), 0), slings = on.reduce((a, [id]) => a + n("sling", id), 0);
    const capR = (this.cfg?.maxRunsPerDay ?? 30) * on.length, capS = (this.cfg?.maxSlingsPerDay ?? 20) * on.length;
    const usage = h_flex().id("shepherd-usage").w_full().h(16).px(2).items_center().cursor_pointer().text_size(10.5).text_color(t.muted)
      .hover((s) => s.text_color(t.foreground))
      .tooltip(`${on.map(([id, c]) => `${c.name}: ${n("sub", id)}/${this.cfg?.maxRunsPerDay ?? 30} watcher runs · ${n("sling", id)}/${this.cfg?.maxSlingsPerDay ?? 20} Slingshot`).join("\n") || "No space is guarded"}\nClick for Usage: plans left, agent activity (⌘⇧U)`)
      .on_click(() => run("mod.open", { name: "usage" }))
      .child(div().min_w(0).truncate().child(`Copilot today · ${runs}/${capR} watcher · ${slings}/${capS} Slingshot`));
    return v_flex().id("shepherd-block").size_full().px(10).py(2).gap(2).justify_center().bg(t.chrome).child(top).child(bottom).child(usage);
  }
}
