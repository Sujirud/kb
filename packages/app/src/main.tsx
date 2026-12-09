import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import './styles.css';

createRoot(document.querySelector('[data-app]')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
