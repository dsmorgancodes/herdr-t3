// cmd-alt-p: pause every agent in every space (their turns stop, the watchers stop), or resume them.
import { View, div } from "gpui-kit";
import { exec, props, closeOverlay, notify, appHome, home, readTextFile, checking } from "herdr";

export async function togglePause() {
  const st = await readTextFile(`${home()}/.local/state/shepherd/state.json`).then(JSON.parse).catch(() => ({}));
  const cmd = st.pausedAll ? "resume-all" : "pause-all";
  const r = await exec(`${appHome()}/mods/shepherd/shepherd`, [cmd], { timeout: 120000 }).catch((e) => ({ code: 1, stderr: String(e) }));
  if (r.code !== 0) return notify({ title: "Shepherd", body: (r.stderr || r.stdout).trim().slice(0, 200), level: "error" });
  const out = JSON.parse(r.stdout);
  if (cmd === "pause-all") notify({ title: "All agents paused", body: `${out.paused.length} stopped mid-turn; watchers off. Resume all picks them up again.`, level: "info" });
  else notify({ title: "Resumed", body: `${out.resumed.length} agents told to carry on; watchers back on.`, level: "success" });
}

export default class ShepherdPause extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => { const o = props()?.overlay; if (o) closeOverlay(o); await togglePause(); });
  }
  render() { return div(); }
}
