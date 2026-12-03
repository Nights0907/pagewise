import {projectGallery} from './project-gallery.js';
import {sharedTitleTransition} from './shared-title.js';

export function projectChoice(title, details, onSelect, thumbnail) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'project-card';

  const icon = document.createElement('span');
  icon.className = 'project-card-icon';
  icon.setAttribute('aria-hidden', 'true');
  const cover = document.createElement('span');
  cover.className = 'project-card-cover';
  cover.setAttribute('aria-hidden', 'true');
  cover.append(icon);
  if (thumbnail) {
    const photo = document.createElement('img');
    photo.alt = '';
    photo.decoding = 'async';
    photo.addEventListener('error', () => photo.remove(), {once: true});
    photo.src = thumbnail;
    cover.append(photo);
  }
  const content = document.createElement('span');
  content.className = 'project-card-content';
  const name = document.createElement('strong');
  name.textContent = title;
  const meta = document.createElement('small');
  meta.textContent = details;
  content.append(name, meta);
  const arrow = document.createElement('span');
  arrow.className = 'project-card-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '›';
  button.append(cover, content, arrow);
  button.addEventListener('click', onSelect);
  return button;
}

export function projectNavigation({api, onSelect}) {
  const dialog = document.getElementById('ppt-projects');
  const cards = document.getElementById('ppt-project-list');
  const gallery = projectGallery(cards);
  const form = document.getElementById('ppt-project-create');
  const name = document.getElementById('project-name');
  const message = document.getElementById('ppt-project-status');

  let activeId = 'default';
  let pending = false;
  let openRevision = 0;
  function status(text, failed = false) {
    message.textContent = text;
    message.classList.toggle('error', failed);
  }

  async function task(action, progress) {
    if (pending) return;
    pending = true;
    const controls = dialog.querySelectorAll('button, input');
    controls.forEach(control => { control.disabled = true; });
    status(progress);
    try {
      await action();
      status('');
    } catch (error) {
      status(error.message, true);
    } finally {
      pending = false;
      controls.forEach(control => { control.disabled = false; });
    }
  }

  async function select(project, source) {
    await sharedTitleTransition(source, async () => {
      await onSelect(project);
      activeId = project.id;
      form.reset();
      dialog.close();
    }, () => {
      const workspace = document.getElementById('workspace');
      return workspace && !workspace.hidden
        ? document.getElementById('ppt-project-name')
        : document.getElementById('ppt-welcome-title');
    });
  }

  async function open() {
    if (dialog.open) return;
    const revision = ++openRevision;
    status('正在载入项目…');
    cards.replaceChildren();
    dialog.showModal();
    try {
      const projects = await api('/projects');
      if (!dialog.open || revision !== openRevision || pending) return;
      gallery.show(projects.map(project => {
        const card = projectChoice(project.name, `${project.pageCount} 页 PPT`, event => task(() => select(project, event.currentTarget), '正在打开项目…'), project.thumbnail);
        if (project.id === activeId) card.setAttribute('aria-current', 'true');
        return card;
      }));
      status('');
    } catch (error) {
      if (dialog.open && revision === openRevision && !pending) status(error.message, true);
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const projectName = name.value.trim();
    if (!projectName) {
      status('请输入项目名称。', true);
      name.focus();
      return;
    }
    task(async () => {
      const project = await api('/projects', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: projectName})});
      await select(project);
      document.dispatchEvent(new Event('new-project-opened'));
    }, '正在创建项目…');
  });
  dialog.querySelector('.project-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  return {open, select, active: () => activeId};
}

