// Small things the tab and its windows are drawn from. The pictures of workspace-chrome come with Herdr.
import { div, image, svg } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { shared } from 'herdr';

const OURS = ['open', 'globe', 'reload', 'comet', 'skill', 'alert'];
export const FONT = () => shared('kit.font')?.ui ?? 'Geist';
export const icon = (name, size = 14, color) => {
  const el = svg(`mods/${OURS.includes(name) ? 'skill-library' : 'workspace-chrome'}/${name}.svg`).size(size).flex_none();
  return color ? el.text_color(color) : el;
};
export const spinner = (size = 13) => icon('comet', size).spin(1300);
// The press must not go on to what stands under the button.
const still = el => el.on_mouse_down('left', (_e, cx) => cx.stop_propagation());
const pressed = press => (_e, cx) => {
  cx.stop_propagation();
  press(cx);
  cx.notify();
};
export const hue = t => ({ ask: t.working, wait: t.working, news: t.ansi4, in: t.ansi2, out: t.dim });

export const dot = (color, size = 8, hollow = false) =>
  hollow ? div().size(size).flex_none().rounded(size / 2).border(1.5).border_color(color) : div().size(size).flex_none().rounded(size / 2).bg(color);

export const iconButton = (t, id, glyph, label, press, size = 14) =>
  still(h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer())
    .hover(s => s.bg(t.hover).text_color(t.foreground)).active(s => s.opacity(0.6))
    .tooltip(label).accessibility_label(label).on_click(pressed(press)).child(icon(glyph, size));

// kind: "main", "danger" or an outline. busy: turns, takes no press.
export const button = (t, id, label, press, { kind = '', glyph = null, busy = false, off = false } = {}) => {
  const [bg, fg] = kind === 'main' ? [t.solid, t.solid_foreground] : kind === 'danger' ? [t.ansi1, t.background] : [null, t.foreground];
  const el = still(h_flex().id(id).h(28).px(11).gap(6).flex_none().items_center().rounded(7).text_size(12.5).text_color(fg).border_1().border_color(bg ?? t.border)).when(Boolean(bg), x => x.bg(bg).font_medium())
    .children(busy ? [spinner(12)] : glyph ? [icon(glyph, 13)] : []).child(label);
  return busy || off ? el.opacity(0.6) : el.cursor_pointer().hover(s => (bg ? s.opacity(0.86) : s.bg(t.hover))).active(s => s.opacity(0.65)).on_click(pressed(press));
};

export const pill = (t, text) => h_flex().h(20).px(8).min_w(0).items_center().rounded(10).bg(t.selected).text_size(11.5).text_color(t.muted).child(div().min_w(0).truncate().child(text));

// How a pack stands to the public: { word, waits } from publicOf.
export const seal = (t, { word, waits }) => h_flex().h(18).px(6).gap(4).flex_none().items_center().rounded(5).bg(t.hover).text_size(11.5).text_color(waits ? t.working : t.muted).child(icon('globe', 11, waits ? t.working : t.muted)).child(word);

// A tab: its label and a line under the one that is on.
export const tab = (t, id, label, on, press, n = null) =>
  still(h_flex().id(id).h(36).gap(5).flex_none().items_center().border_b(2).border_color(on ? t.foreground : '#00000000').text_color(on ? t.foreground : t.muted).cursor_pointer()).when(on, x => x.font_medium())
    .hover(s => s.text_color(t.foreground)).on_click(pressed(press)).child(label).children(n == null ? [] : [div().text_size(12).text_color(t.dim).child(String(n))]);

// One of several: [[key, label]], the picked one is raised. A label longer than the line goes on in the next one.
export const segments = (t, id, options, value, pick) =>
  h_flex().max_w_full().flex_wrap().p(2).gap(1).rounded(8).bg(t.hover).children(options.map(([key, label]) => {
    const on = key === value;
    return still(h_flex().id(`${id}-${key}`).min_h(22).max_w_full().px(8).py(2).items_center().rounded(6).text_size(12).cursor_pointer()).text_color(on ? t.foreground : t.muted).when(on, x => x.bg(t.background).font_medium())
      .hover(s => s.text_color(t.foreground)).on_click(pressed(cx => pick(key, cx))).child(div().min_w(0).child(label));
  }));

// Each needs an id of its own: two with one id pull the same knob to two places, and the window never rests.
export const knob = (t, id, on, live = true) =>
  div().relative().w(30).h(18).flex_none().rounded(9).bg(on ? t.accent : t.selected).when(!live, el => el.opacity(0.55))
    .child(div().id(`skl-knob-${id}`).absolute().top(2).left(on ? 14 : 2).size(14).rounded(7).bg(on ? t.accent_foreground : t.muted).transition('left', { duration: 130, easing: 'ease-out' }));

export const quiet = (t, text) => div().w_full().text_size(12.5).line_height('18px').text_color(t.muted).child(text);
export const empty = (t, text) => div().px(16).py(14).text_size(12.5).line_height('19px').text_color(t.dim).child(text);
export const caption = (t, text, color, side) =>
  h_flex().h(34).pl(16).pr(12).gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(11).font_semibold().text_color(color ?? t.muted).child(text.toUpperCase())).children(side ? [side] : []);

// A line of a list: a mark, a name, a few words under it, what can be done, and that it opens.
export const row = (t, id, { mark, name, sub, tag, side, press, opens = true }) =>
  h_flex().id(id).h(46).mx(6).px(10).gap(10).items_center().rounded(8).when(Boolean(press), x => x.cursor_pointer().hover(s => s.bg(t.hover)).active(s => s.bg(t.selected)).on_click(pressed(press)))
    .child(mark)
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(h_flex().w_full().gap(6).items_center().child(div().min_w(0).truncate().font_medium().child(name)).children(tag ? [tag] : []))
      .children(sub ? [div().w_full().truncate().text_size(12).text_color(t.muted).child(sub)] : []))
    .children(side ? [side].flat() : [])
    .children(opens && press ? [icon('chevron-right', 14, t.dim)] : []);

// The way from the library to a place: whole when all is there, broken while something waits. It moves only while a sync does, so the window rests.
export const thread = (t, waits, moves) => {
  if (!waits) return div().w(34).h(2).flex_none().bg(t.border);
  const line = h_flex().w(34).h(2).flex_none().gap(3).children([0, 1, 2, 3].map(() => div().w(6).h(2).bg(t.working)));
  return moves ? line.loop('opacity', { from: 0.3, to: 1, period: 700 }) : line;
};
// One place on the map. The trunk comes from the box above and ends at the middle of the last line.
export const lane = (t, id, last, waits, moves, children, press) =>
  h_flex().h(32).pl(18).gap(9).items_center()
    .child(h_flex().h_full().flex_none().items_center()
      .child(v_flex().w(2).h_full().flex_none().child(div().w(2).h(16).bg(t.border)).child(div().w(2).h(16).when(!last, x => x.bg(t.border))))
      .child(thread(t, waits, moves)))
    .child(h_flex().id(id).flex_1().min_w(0).h(28).px(6).gap(9).items_center().rounded(7).when(Boolean(press), x => x.cursor_pointer().hover(s => s.bg(t.hover)).on_click(pressed(press))).children(children));

// Herdr's own picture of an agent, by the library's name for it.
const CALLED = { 'claude-code': 'claude', 'gemini-cli': 'gemini', 'github-copilot': 'copilot' };
export const agentIcon = (t, programs, id, size = 15) => {
  const p = programs.find(x => x.key === (CALLED[id] ?? id));
  if (!p?.icon) return svg('icons/agent.svg').size(size).flex_none().text_color(t.muted);
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(t.foreground) : image(p.icon).w(size).h(size).flex_none();
};
// The shape of what is still being read.
export const bones = (t, n) =>
  v_flex().loop('opacity', { from: 0.45, to: 1, period: 1200 }).children(Array.from({ length: n }, (_, i) =>
    h_flex().h(46).mx(6).px(10).gap(10).items_center().child(dot(t.selected)).child(v_flex().flex_1().gap(7).child(div().w([150, 110, 170, 130][i % 4]).h(9).rounded(4).bg(t.selected)).child(div().w([230, 180, 140, 210][i % 4]).h(7).rounded(4).bg(t.selected)))));
