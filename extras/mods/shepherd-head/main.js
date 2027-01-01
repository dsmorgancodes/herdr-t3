// cmd-alt-shift-s: the Head Shepherd on or off (all projects' sub-shepherds), say so, and close.
import { View, div } from "gpui-kit";
import { exec, props, closeOverlay, notify, appHome, checking } from "herdr";

export default class ShepherdHead extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      const overlay = props()?.overlay;
      if (overlay) closeOverlay(overlay);
      const r = await exec(`${appHome()}/mods/shepherd/shepherd`, ["head", "toggle"], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) { notify({ title: "Shepherd couldn't switch", body: (r.stderr || r.stdout).trim().slice(0, 200), level: "error" }); return; }
      const s = JSON.parse(r.stdout);
      notify({ title: s.head ? "Head Shepherd on" : "Head Shepherd off",
        body: s.head ? "Projects switched on are being watched again." : "Every sub-shepherd stopped.", level: s.head ? "success" : "info" });
    });
  }
  render() { return div(); }
}
