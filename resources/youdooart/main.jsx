import { createRoot } from 'react-dom/client';
import Workspace from './components/Workspace';
import Home from './components/HomeView';
import Canvas from './components/CanvasView';
import Skills from './components/SkillsView';
import { ArtiView, AssetsView, ProfileView, ProjectsView, SchedulesView } from './components/SidePages';
import { ensureSession } from './lib/auth';
import './app/globals.css';
import './app/art.css';
import './app/home.css';
import './app/skills.css';
import './app/pages.css';
import './app/tools.css';
import './app/canvas.css';
import './app/canvas-tools.css';
import './app/model.css';
import './app/modal.css';
import './app/workspace.css';

const pages = { home: Home, canvas: Canvas, skills: Skills, arti: ArtiView,
  'asset-library': AssetsView, profile: ProfileView, projects: ProjectsView, schedules: SchedulesView };
const Page = pages[document.body.dataset.page];
const root = createRoot(document.getElementById('workspace'));
ensureSession().then(user => {
  if (user) root.render(<Workspace><Page /></Workspace>);
}).catch(error => root.render(<p>{error.message}</p>));
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
