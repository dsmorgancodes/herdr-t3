// The sidebar's Shepherd row: "＋ Shepherd" makes a shepherded space over a header folder; "Guard"
// switches the watchers for the space you're in (⌘⌥S); "All" is the Head Shepherd (⌘⌥⇧S). When an
// agent in this space is stopped, a red ⏸ count appears: click it to go to the agent.
// Opened as an overlay (⌘⌥N, the palette) it asks for the folder at once and closes.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, props, closeOverlay, notify, appHome, pickFolder, theme, checking, home, focused, readTextFile, watchFolder, run } from "herdr";

const STATE = () => `${home()}/.local/state/shepherd`;
const CLI = () => `${appHome()}/mods/shepherd/shepherd`;

async function create() {
  const folder = await pickFolder({ prompt: "Header folder for the new shepherded space" }).catch(() => null);
  if (!folder) return;
  const r = await exec(CLI(), ["new", folder], { timeout: 90000 }).catch((e) => ({ code: 1, stderr: String(e) }));
  if (r.code !== 0) notify({ title: "Couldn't make the space", body: (r.stderr || r.stdout).trim().slice(0, 200), level: "error" });
}

export default class ShepherdRow extends View {
  init(_props, cx) {
    this.busy = false;
    this.state = null;
    this.alerts = [];
    if (checking()) return;
    const overlay = props()?.overlay;
    if (overlay) { cx.spawn(async () => { closeOverlay(overlay); await create(); }); return; }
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
    if (props()?.overlay) return div();
    const space = focused()?.space;
    const head = !!this.state?.head;
    const guard = !!(space && this.state?.spaces?.[space]?.on);
    const stopped = this.alerts.filter((a) => a.open && a.space === space && (a.kind === "sling" || a.kind === "pause"));
    const row = h_flex().id("shepherd-row").size_full().items_center().gap(5).px(10).bg(t.chrome)
      .child(h_flex().id("shepherd-new-button").flex_1().min_w(0).h(26).px(7).gap(6).items_center().rounded(6).cursor_pointer()
        .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("New shepherded space (⌘⌥N): pick a project's top folder")
        .on_click((_e, cx) => {
          if (this.busy) return;
          this.busy = true;
          cx.notify();
          cx.spawn(async (cx) => { await create(); this.busy = false; cx.notify(); });
        })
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
