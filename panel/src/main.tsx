import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './theme';
import './styles.css';
import { Nothing, Shell } from './shell';
import { Provider } from './store';

createRoot(document.getElementById('root')!).render(
  <StrictMode><Provider empty={why => <Nothing why={why} />}><Shell /></Provider></StrictMode>,
);
