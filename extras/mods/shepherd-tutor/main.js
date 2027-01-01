// ⌘⌥T: this space's Tutor in a window, or away again. Opened as a popup it opens or closes the Tutor's window and
// closes itself. The window is one for every space ("tutor"): drag it where you want it (the right edge) and it opens
// there from then on. In the window it's the title bar: the Tutor's name and ×; a press anywhere else drags it.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, props, closeOverlay, openOverlay, notify, appHome, theme, checking, focused, shared, setShared } from "herdr";

const KEY = "shepherd.tutor";

export default class Tutor extends View {
  init(_props, cx) {
    this.done = false;
    if (checking()) return;
    const p = props();
    if (p?.bar) return;
    this.go(cx);
  }

  go(cx) {
    if (this.done) return;
    this.done = true;
    const me = props()?.overlay;
    // This popup closes last: closing it first would end this task before the window opens.
    const finish = () => { if (me) closeOverlay(me); };
    cx.spawn(async () => {
      const space = focused()?.space;
      if (!space) return finish();
      const open = shared(KEY);
      if (open?.id) {
        closeOverlay(open.id);
        setShared(KEY, null);
        if (open.space === space) return finish(); // ⌘⌥T again: away
      }
      const r = await exec(`${appHome()}/mods/shepherd/shepherd`, ["tutor", "--space", space], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) { finish(); return notify({ title: "The Tutor couldn't start", body: (r.stderr || r.stdout || "").trim().slice(0, 200), level: "error" }); }
      const { terminal, name } = JSON.parse(r.stdout);
      const id = openOverlay({
        kind: "window", key: "tutor", width: 0.32, height: 0.86,
        layout: { type: "column", children: [
          { type: "block", size: { px: 30 }, content: { mod: "shepherd-tutor", props: { bar: true, space, name } } },
          { type: "block", content: { terminal } },
        ] },
      });
      setShared(KEY, { id, space });
      finish();
    });
  }

  render(cx) {
    const t = theme(), p = props();
    if (!p?.bar) return div();
    return h_flex().id("tutor-bar").size_full().px(10).gap(8).items_center().bg(t.chrome).border_b_1().border_color(t.border)
      .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child("Tutor"))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(p.name ?? ""))
      .child(div().id("tutor-close").px(6).rounded(4).text_size(14).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close the Tutor window (⌘⌥T). The Tutor keeps its conversation.")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => { setShared(KEY, null); closeOverlay(p.overlay); })
        .child("×"));
  }
}
