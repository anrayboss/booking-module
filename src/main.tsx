import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DevCssEditor } from './components/DevCssEditor';
import './styles.css';
import './styles.overrides.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    {import.meta.env.DEV && <DevCssEditor />}
  </StrictMode>
);
