// The Shepherd tab used to have a panel here. It no longer does: the switches live in the
// sidebar's Shepherd row (mods/shepherd-new). A copy left over in an old Shepherd tab closes itself.
import { View, div } from "gpui-kit";
import { panes, run, checking } from "herdr";

export default class ShepherdPanelGone extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      for (const p of panes().filter((p) => p.mod === "shepherd")) run("pane.close", { pane: p.pane });
    });
  }
  render() { return div(); }
}
