// The Usage dialog (⌘⇧U, palette "Usage"): plan limits left, agent activity over the last 24 hours, the agents now,
// and the Shepherd's own Copilot spend. The numbers come from `shepherd usage` (claude /usage, gh api, agy /usage,
// the local Claude Code logs), cached two minutes; Refresh reads afresh.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, props, closeOverlay, appHome, theme, checking, run } from "herdr";

const CLI = () => `${appHome()}/mods/shepherd/shepherd`;

function fmt(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
}
function ago(at) {
  const s = Math.max(0, Math.round(Date.now() / 1000 - at));
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`;
}

export default class Usage extends View {
  init(_props, cx) {
    this.data = null; this.busy = false; this.error = "";
    if (checking()) return;
    this.read(cx, false);
  }

  read(cx, fresh) {
    if (this.busy) return;
    this.busy = true; this.error = ""; cx.notify();
    cx.spawn(async (cx) => {
      const r = await exec(CLI(), ["usage", ...(fresh ? ["--fresh"] : [])], { timeout: 120000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      this.busy = false;
      if (r.code === 0) { try { this.data = JSON.parse(r.stdout); } catch { this.error = "Couldn't read the usage."; } }
      else this.error = (r.stderr || r.stdout || "").trim().slice(0, 200) || "Couldn't read the usage.";
      cx.notify();
    });
  }

  level(t, used) { return used >= 85 ? t.blocked : used >= 60 ? t.ansi3 : t.working; }

  bar(t, id, used, h = 6) {
    return div().id(id).w_full().h(h).rounded(h / 2).bg(t.border).overflow_hidden()
      .child(div().h_full().rounded(h / 2).bg(this.level(t, used)).w(`${Math.max(2, Math.min(100, used))}%`));
  }

  section(t, title, note) {
    return h_flex().items_end().gap(8).mt(6)
      .child(div().text_size(11).font_semibold().text_color(t.muted).child(title.toUpperCase()))
      .when(Boolean(note), (el) => el.child(div().text_size(11).text_color(t.dim).child(note)));
  }

  planCard(t, p, i) {
    const card = v_flex().id(`plan-${i}`).flex_1().min_w(0).p(12).gap(8).rounded(10).bg(t.raised).border_1().border_color(t.border)
      .child(h_flex().gap(6).items_center()
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child(p.name))
        .when(Boolean(p.plan), (el) => el.child(div().px(6).py(1).rounded(4).bg(t.hover).text_size(10.5).text_color(t.muted).child(p.plan))));
    if (p.error) return card.child(div().text_size(11.5).text_color(t.dim).child(p.error));
    return card.children((p.bars ?? []).map((b, j) => v_flex().gap(4)
      .child(h_flex().gap(6)
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.foreground).child(b.label))
        .child(div().flex_none().text_size(11.5).font_semibold().text_color(this.level(t, b.used)).child(`${100 - b.used}% left`)))
      .child(this.bar(t, `plan-${i}-${j}`, b.used))
      .child(div().truncate().text_size(10.5).text_color(t.dim).child([b.note, b.resets ? `resets ${b.resets}` : null].filter(Boolean).join(" · ")))));
  }

  activityRow(t, a, i, peak) {
    const bars = h_flex().flex_1().h(34).gap(2).items_end()
      .children(a.hours.map((n, h) => div().flex_1().rounded(2)
        .h(n ? Math.max(3, Math.round((n / peak) * 34)) : 2)
        .bg(n ? t.accent : t.border).when(!n, (el) => el.opacity(0.6))
        .tooltip(`${23 - h === 0 ? "this hour" : `${23 - h}h ago`}: ${n} request${n === 1 ? "" : "s"}`)
        .id(`act-${i}-${h}`)));
    return h_flex().id(`act-${i}`).gap(12).items_center().py(6)
      .child(v_flex().w(150).flex_none().min_w(0)
        .child(div().truncate().text_size(12.5).font_medium().text_color(t.foreground).child(a.name))
        .child(div().text_size(10.5).text_color(t.dim).child(`${a.requests} requests · ${fmt(a.tokens)} tokens`)))
      .child(bars);
  }

  agentChip(t, a, i) {
    const color = a.status === "working" ? t.working : a.status === "blocked" ? t.blocked : a.status === "done" ? t.accent : t.idle;
    return h_flex().id(`agent-${i}`).flex_none().h(26).px(8).gap(6).items_center().rounded(13).bg(t.raised).border_1().border_color(t.border)
      .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(`${a.space} / ${a.tab} · ${a.app} · ${a.status}\nClick to go to it`)
      .on_click(() => { run("pane.focus", { terminal: a.terminal }); closeOverlay(props().overlay); })
      .child(div().size(8).rounded(4).bg(color))
      .child(div().text_size(11.5).text_color(t.foreground).child(a.tab))
      .child(div().text_size(10.5).text_color(t.dim).child(a.space));
  }

  shepherdRow(t, s, i) {
    const pct = Math.round((s.runs / Math.max(1, s.maxRuns)) * 100);
    return h_flex().id(`shep-${i}`).gap(12).items_center().py(4)
      .child(div().w(150).flex_none().truncate().text_size(12).text_color(t.foreground).child(s.name))
      .child(v_flex().flex_1().gap(3)
        .child(this.bar(t, `shep-bar-${i}`, pct, 5))
        .child(div().text_size(10.5).text_color(t.dim).child(`${s.runs}/${s.maxRuns} watcher runs · ${s.slings}/${s.maxSlings} Slingshot · ${s.watchers} watcher${s.watchers === 1 ? "" : "s"} live`)));
  }

  render() {
    const t = theme(), d = this.data;
    const head = h_flex().items_center().gap(10)
      .child(div().text_size(17).font_semibold().text_color(t.foreground).child("Usage"))
      .child(div().flex_1().text_size(11).text_color(t.dim).child(this.busy ? "Reading…" : d ? `Updated ${ago(d.at)}` : ""))
      .child(h_flex().id("usage-refresh").h(26).px(10).items_center().rounded(6).border_1().border_color(t.border).cursor_pointer()
        .text_size(12).text_color(t.foreground).hover((s) => s.bg(t.hover)).tooltip("Read every plan afresh")
        .on_click((_e, cx) => this.read(cx, true)).child(div().child("↻ Refresh")))
      .child(h_flex().id("usage-close").h(26).px(8).items_center().rounded(6).cursor_pointer().text_size(14).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => closeOverlay(props().overlay)).child(div().child("×")));
    const body = v_flex().id("usage-body").flex_1().min_h(0).gap(10).overflow_y_scroll();
    if (!d) body.child(div().text_size(12).text_color(this.error ? t.blocked : t.dim).child(this.error || "Reading your plans…"));
    else {
      const peak = Math.max(1, ...d.activity.flatMap((a) => a.hours));
      body
        .child(this.section(t, "Plans left"))
        .child(h_flex().gap(10).items_start().children(d.plans.map((p, i) => this.planCard(t, p, i))))
        .child(this.section(t, "Agent activity", "Claude Code requests per hour, last 24 hours"))
        .child(v_flex().px(12).py(4).rounded(10).bg(t.raised).border_1().border_color(t.border)
          .children(d.activity.length ? d.activity.map((a, i) => this.activityRow(t, a, i, peak)) : [div().py(8).text_size(12).text_color(t.dim).child("No Claude Code activity in the last 24 hours.")]))
        .child(this.section(t, "Agents now", `${d.agents.filter((a) => a.status === "working").length} working of ${d.agents.length}`))
        .child(h_flex().flex_wrap().gap(6).children(d.agents.map((a, i) => this.agentChip(t, a, i))))
        .child(this.section(t, "Shepherd's Copilot spend", d.head ? "today, per space" : "Head Shepherd is off"))
        .child(v_flex().px(12).py(6).rounded(10).bg(t.raised).border_1().border_color(t.border)
          .children(d.shepherd.length ? d.shepherd.map((s, i) => this.shepherdRow(t, s, i)) : [div().py(6).text_size(12).text_color(t.dim).child("No space is guarded.")]));
      if (this.error) body.child(div().text_size(11).text_color(t.blocked).child(this.error));
    }
    return v_flex().id("usage").size_full().p(18).gap(12).bg(t.popover).text_color(t.foreground).child(head).child(body);
  }
}
