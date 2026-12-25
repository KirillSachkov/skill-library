// herdr: the Skills tab in the window of Herdr.
import { fail } from '../errors.mjs';
import { exclusive } from '../journal.mjs';
import { L } from '../lang.mjs';
import { herdr as state, put, take } from '../herdr/place.mjs';

const again = () => L('Repeat with --apply', 'Повтори с --apply');

export function herdr([word], on) {
  if (word && word !== 'off') fail(L('skl herdr, or skl herdr off', 'skl herdr или skl herdr off'));
  const was = state();
  const done = (text, more) => ({ data: { state: state(), ...more }, say: () => console.log(text) });
  if (word) {
    if (was === 'none' || was === 'off') return done(L('There is no Skills tab in Herdr', 'Вкладки «Скиллы» в Herdr нет'));
    if (!on.apply) return done(`${L('The Skills tab leaves Herdr, the skills stay', 'Вкладка «Скиллы» уйдёт из Herdr, скиллы останутся')}\n${again()}`);
    exclusive(take);
    return done(L('Done: the tab is gone', 'Готово: вкладки больше нет'), { applied: true });
  }
  if (was === 'none')
    fail(L('The tab stands in the window of herdr-kit, and it is not on this computer: https://github.com/KirillSachkov/herdr-kit', 'Вкладка живёт в окне herdr-kit, а его на этом компьютере нет: https://github.com/KirillSachkov/herdr-kit'));
  if (was === 'on') return done(L('The Skills tab stands in Herdr, at the top right', 'Вкладка «Скиллы» стоит в Herdr, справа вверху'));
  if (!on.apply)
    return done(
      `${was === 'old' ? L('The Skills tab in Herdr will be updated', 'Вкладка «Скиллы» в Herdr обновится') : L('Herdr gets a Skills tab, beside Files and Changes: the skills of the open thread’s project, the global ones and the whole library', 'В Herdr появится вкладка «Скиллы», рядом с файлами и изменениями: скиллы проекта из открытого треда, глобальные и вся библиотека')}\n${again()}`,
    );
  exclusive(put);
  return done(L('Done: the Skills tab is at the top right of the window', 'Готово: вкладка «Скиллы» справа вверху окна'), { applied: true });
}
