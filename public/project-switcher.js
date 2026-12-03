export function projectSwitcher(workspaces) {
  const root = document.getElementById('project-switcher');
  const trigger = document.getElementById('project-switch-trigger');
  const label = document.getElementById('project-switch-label');
  const panel = document.getElementById('project-switch-panel');
  const items = document.getElementById('project-switch-items');
  const knowledgeItems = document.getElementById('knowledge-history');
  const manage = document.getElementById('project-switch-manage');
  const status = document.getElementById('project-switch-status');
  let openTimer, closeTimer, workspace, revision = 0;

  function close(focus = false) {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    revision++;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (focus) trigger.focus();
  }

  async function open() {
    clearTimeout(closeTimer);
    if (!panel.hidden) return;
    const config = workspaces[workspace];
    const requested = ++revision;
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    items.replaceChildren();
    knowledgeItems.hidden = !config.knowledge;
    manage.hidden = !config.manage;
    status.textContent = '正在载入…';
    try {
      const records = await config.load();
      if (requested !== revision) return;
      if (!config.knowledge) {
        if (!records.length) status.textContent = '暂无项目';
        for (const record of records) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'project-switch-option';
          button.textContent = config.name(record);
          if (config.active() === record.id) button.setAttribute('aria-current', 'true');
          button.onclick = async () => {
            const selectedFrom = revision;
            button.disabled = true;
            status.textContent = '正在打开…';
            try {
              await config.select(record);
              if (selectedFrom === revision) close(true);
            } catch (error) {
              if (selectedFrom === revision) status.textContent = error.message;
            } finally {
              button.disabled = false;
            }
          };
          items.append(button);
        }
      }
      if (config.knowledge || records.length) status.textContent = '';
    } catch (error) {
      if (requested === revision) status.textContent = error.message;
    }
  }

  root.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(closeTimer);
    if (panel.hidden) openTimer = setTimeout(open, 120);
  });
  root.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(openTimer);
    closeTimer = setTimeout(() => close(panel.contains(document.activeElement)), 300);
  });
  trigger.addEventListener('click', () => { if (panel.hidden) open(); else close(); });
  trigger.addEventListener('project-chosen', () => close());
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(true); }
  });
  root.addEventListener('focusout', event => { if (event.relatedTarget && !root.contains(event.relatedTarget)) close(); });
  document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) close(); });
  manage.onclick = () => {
    close(true);
    workspaces[workspace].manage();
  };
  return value => {
    close();
    workspace = value;
    const config = workspaces[value];
    label.textContent = config.label;
    manage.textContent = config.manageLabel || '';
  };
}
