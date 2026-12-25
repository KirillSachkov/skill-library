// The skill library in Herdr: a tab beside Files and Changes, and the windows it opens (props.role).
// src/herdr/ask.mjs of the program answers and acts; herdr-kit tells which thread is on screen and takes requests to open a file or to write into the message field
// (its docs/architecture.md, "Tabs of other mods"). shelf.js knows what it all means, store.js keeps it for the tab and the windows.
import { View } from 'gpui-kit';
import { props } from 'herdr';
import { Card } from './windows.js';
import { Panel } from './panel.js';

export default class SkillLibrary extends View {
  init(_props, cx) {
    this.part = props()?.role ? new Card(props(), cx) : new Panel(cx);
  }
  render(cx) {
    return this.part.draw(cx);
  }
}
