import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Agentation } from 'agentation';
import { App } from './App';
import { DevCssEditor } from './components/DevCssEditor';
import { initAnalytics } from './utils/analytics';
import './styles.css';
import './styles.overrides.css';

initAnalytics();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    {import.meta.env.DEV && <DevCssEditor />}
    {import.meta.env.DEV && <Agentation endpoint="http://localhost:4747" />}
  </StrictMode>
);
