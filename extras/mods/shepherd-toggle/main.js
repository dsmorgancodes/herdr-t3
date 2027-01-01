// cmd-alt-s: switch the shown space's sub-shepherd on or off, say so, and close.
import { View, div } from "gpui-kit";
import { exec, focused, props, closeOverlay, notify, appHome, checking } from "herdr";

export default class ShepherdToggle extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      const space = focused()?.space;
      const overlay = props()?.overlay;
      if (overlay) closeOverlay(overlay);
      if (!space || space.includes("/")) { notify({ title: "Shepherd", body: "Open a project space on this computer first.", level: "warning" }); return; }
      const r = await exec(`${appHome()}/mods/shepherd/shepherd`, ["toggle", space], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) { notify({ title: "Shepherd couldn't switch", body: (r.stderr || r.stdout).trim().slice(0, 200), level: "error" }); return; }
      const s = JSON.parse(r.stdout);
      notify({ title: s.on ? `Shepherd on · ${s.name}` : `Shepherd off · ${s.name}`,
        body: s.on ? "A sub-shepherd is watching this project's agents (Shepherd tab)." : "This project's sub-shepherd stopped.",
        level: s.on ? "success" : "info" });
    });
  }
  render() { return div(); }
}
