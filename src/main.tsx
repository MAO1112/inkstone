import { createRoot } from 'react-dom/client';
import '@fontsource-variable/source-sans-3';
import '@fontsource-variable/source-sans-3/wght-italic.css';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@fontsource-variable/jetbrains-mono';
import 'vditor/dist/index.css';
import './styles/base.css';
import './styles/editor.css';
import { App } from './App';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('root element was not found');

createRoot(rootElement).render(<App />);
