// The sidebar's Shepherd row: "＋ Shepherd" makes a shepherded space over a header folder; "Guard"
// switches the watchers for the space you're in (⌘⌥S); "All" is the Head Shepherd (⌘⌥⇧S). When an
// agent in this space is stopped, a red ⏸ count appears: click it to go to the agent.
// Opened as a dialog (⌘⌥N, the palette, the ＋ button) it asks for the space's name and its folders.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { exec, props, closeOverlay, openOverlay, notify, appHome, pickFolder, theme, checking, home, focused, readTextFile, watchFolder, run } from "herdr";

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
    cx.spawn(async (cx) => {
      await exec("mkdir", ["-p", STATE()]).catch(() => null);
      for (;;) {
        const [st, al] = await Promise.all([readTextFile(`${STATE()}/state.json`), readTextFile(`${STATE()}/alerts.json`)].map((p) => p.catch(() => null)));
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

  render() {
    const t = theme();
    if (props()?.overlay) return this.folders ? this.dialog(t) : div();
    const space = focused()?.space;
    const head = !!this.state?.head;
    const guard = !!(space && this.state?.spaces?.[space]?.on);
    const stopped = this.alerts.filter((a) => a.open && a.space === space && (a.kind === "sling" || a.kind === "pause"));
    const row = h_flex().id("shepherd-row").size_full().items_center().gap(5).px(10).bg(t.chrome)
      .child(h_flex().id("shepherd-new-button").flex_1().min_w(0).h(26).px(7).gap(6).items_center().rounded(6).cursor_pointer()
        .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("New project space (⌘⌥N): name it and pick its folders")
        .on_click(() => openOverlay(DIALOG))
        .child(div().flex_none().text_size(14).child("＋"))
        .child(div().min_w(0).truncate().child("Shepherd")))
      .child(this.chip(t, "shepherd-guard", "Guard", guard && head,
        guard ? "Watchers are guarding this space. Click to stop (⌘⌥S)" : "Guard this space with a Shepherd and watchers (⌘⌥S)",
        (cx) => space && this.act(cx, ["toggle", space])))
      .child(this.chip(t, "shepherd-all", "All", head,
        head ? "Head Shepherd on: guarded spaces are watched. Click to stop all (⌘⌥⇧S)" : "Head Shepherd off: no space is watched. Click to resume (⌘⌥⇧S)",
        (cx) => this.act(cx, ["head", "toggle"])));
    if (stopped.length) {
      row.child(this.chip(t, "shepherd-stopped", `⏸ ${stopped.length}`, true,
        `${stopped.map((a) => `${a.agent}: ${a.reason}`).join("\n")}\nClick to go to it. Ask the Shepherd for the Slingshot's course.`,
        () => run("pane.focus", { terminal: stopped[0].agent }), t.blocked));
    }
    return row;
  }
}
