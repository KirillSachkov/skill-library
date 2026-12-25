// Small things the tab is drawn from. The pictures of workspace-chrome come with Herdr.
import { div, svg } from 'gpui-kit';
import { h_flex } from 'gpui-base';

const OURS = ['open', 'globe', 'reload', 'comet', 'skill'];
export const icon = (name, size = 14) => svg(`mods/${OURS.includes(name) ? 'skill-library' : 'workspace-chrome'}/${name}.svg`).size(size).flex_none();
export const spinner = (size = 13) => icon('comet', size).spin(1300);
export const waits = (t, size = 13) => h_flex().size(24).flex_none().items_center().justify_center().text_color(t.dim).child(spinner(size));
// The press must not go on to what stands under the button.
const still = el => el.on_mouse_down('left', (_e, cx) => cx.stop_propagation());

export const iconButton = (t, id, glyph, label, press, size = 14) =>
  still(h_flex().id(id).size(24).flex_none().items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer())
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .active(s => s.opacity(0.6))
    .tooltip(label)
    .accessibility_label(label)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      press(cx);
      cx.notify();
    })
    .child(icon(glyph, size));

export const button = (t, id, label, main, press) =>
  still(h_flex().id(id).h(26).px(10).flex_none().items_center().rounded(7).text_size(12).cursor_pointer())
    .bg(main ? t.solid : t.hover)
    .text_color(main ? t.solid_foreground : t.foreground)
    .hover(s => s.opacity(0.85))
    .active(s => s.opacity(0.65))
    .on_click((_e, cx) => {
      press(cx);
      cx.notify();
    })
    .child(label);

// Something waits for a person.
export const dot = (t, id, text) => {
  const el = div().id(`skl-dot-${id}`).size(7).rounded(4).flex_none().bg(t.working);
  return text ? el.tooltip(text).accessibility_label(text) : el;
};
// Each needs an id of its own: two with one id pull the same knob to two places, and the window never rests.
export const knob = (t, id, on, live) =>
  div().relative().w(30).h(18).flex_none().rounded(9).bg(on ? t.accent : t.selected).when(!live, el => el.opacity(0.55))
    .child(div().id(`skl-knob-${id}`).absolute().top(2).left(on ? 14 : 2).size(14).rounded(7).bg(on ? t.accent_foreground : t.muted).transition('left', { duration: 130, easing: 'ease-out' }));

export const box = (t, ...children) => div().w_full().px(11).py(9).rounded(9).bg(t.raised).children(children);
export const quiet = (t, text) => div().w_full().text_size(12.5).line_height('18px').text_color(t.muted).child(text);
export const empty = (t, text) => div().p(14).text_size(12.5).line_height('19px').text_color(t.dim).child(text);
