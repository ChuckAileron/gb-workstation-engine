import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './style.css';
import './workspace.css';
import './designer.css';
import './designer-overrides.css';
import './sprite-editor.css';
import './pixel-converter/pixel-converter.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
);
