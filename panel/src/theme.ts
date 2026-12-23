// The theme follows the system until the person chooses one; the choice stays in this browser.
export type Theme = 'auto' | 'light' | 'dark';
export const theme = (): Theme => (localStorage.getItem('skl-theme') as Theme) || 'auto';
export function setTheme(next: Theme) {
  if (next === 'auto') localStorage.removeItem('skl-theme');
  else localStorage.setItem('skl-theme', next);
  apply();
}
const system = matchMedia('(prefers-color-scheme: dark)');
export const isDark = () => (theme() === 'auto' ? system.matches : theme() === 'dark');
export const apply = () => void (document.documentElement.dataset.theme = isDark() ? 'dark' : 'light');
system.addEventListener('change', apply);
apply();
