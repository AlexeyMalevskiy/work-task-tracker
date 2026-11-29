'use strict';

const icons = {
  brand: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m7.5 12 3 3 6-6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.2m0 3h.01"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16 9"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  flag: '<path d="M5 21V4c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  edit: '<path d="m14 6 4 4M4 20l4.6-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/>',
  inbox: '<path d="m3 12 3-7h12l3 7v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6Z"/><path d="M3 12h5l2 3h4l2-3h5"/>'
};

const stages = new Map([
  ['todo', 'К выполнению'],
  ['doing', 'В работе'],
  ['review', 'На проверке'],
  ['done', 'Готово']
]);
const priorities = {
  high: { label: 'Высокий', order: 0 },
  normal: { label: 'Средний', order: 1 },
  low: { label: 'Низкий', order: 2 }
};
const scopes = {
  all: 'Все задачи',
  today: 'Задачи на сегодня',
  overdue: 'Просроченные задачи',
  done: 'Выполненные задачи',
  doing: 'Задачи в работе'
};
const longDate = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
const shortDateWithYear = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const byId = id => document.getElementById(id);
const workspace = byId('workspace');
const search = byId('search');
const priorityFilter = byId('filter-priority');
const stageFilter = byId('filter-stage');
const dueFilter = byId('filter-due');
const taskDialog = byId('task-dialog');
const deleteDialog = byId('delete-dialog');
const form = byId('task-form');

let tasks = [];
let scope = 'all';
let view = readPreference();
let today = '';
let editingId = null;
let draggingId = null;
let loading = true;
let loadFailed = false;
let saving = false;
let noticeTimer;

function readPreference() {
  try {
    if (localStorage.getItem('work-task-view') === 'list') return 'list';
  } catch { /* The board is available without a stored preference. */ }
  return 'board';
}

function addIcon(container, name) {
  container.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
}

function element(tag, className = '', label) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (label !== undefined) result.textContent = label;
  return result;
}

function actionButton(label, iconName, action, className = '') {
  const button = element('button', className);
  button.type = 'button';
  button.dataset.action = action;
  if (iconName) {
    addIcon(button, iconName);
    button.title = label;
    button.setAttribute('aria-label', label);
  } else {
    button.textContent = label;
  }
  return button;
}

function localDay(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

function isOverdue(task) {
  return task.stage !== 'done' && !!task.due && task.due < today;
}

function byScope(task) {
  if (scope === 'today') return task.due === today && task.stage !== 'done';
  if (scope === 'overdue') return isOverdue(task);
  if (scope === 'done' || scope === 'doing') return task.stage === scope;
  return true;
}

function updateDate() {
  const now = new Date();
  const day = localDay(now);
  if (today === day) return;
  today = day;
  byId('current-date').dateTime = today;
  byId('current-date').textContent = longDate.format(now);
  render();
}

function getVisibleTasks() {
  const query = search.value.trim().toLocaleLowerCase('ru');
  const inSixDays = new Date(today + 'T12:00:00');
  inSixDays.setDate(inSixDays.getDate() + 6);
  const lastDay = localDay(inSixDays);
  const due = dueFilter.value;

  return tasks.filter(task => {
    if (!byScope(task) ||
        (priorityFilter.value && task.priority !== priorityFilter.value) ||
        (stageFilter.value && task.stage !== stageFilter.value)) return false;
    if (due === 'today' && task.due !== today) return false;
    if (due === 'week' && (!task.due || task.due < today || task.due > lastDay)) return false;
    if (due === 'overdue' && !isOverdue(task)) return false;
    if (due === 'none' && task.due) return false;
    return !query || (task.title + '\n' + task.notes).toLocaleLowerCase('ru').includes(query);
  }).sort((left, right) => {
    const leftDue = left.due || '9999-12-32';
    const rightDue = right.due || '9999-12-32';
    return leftDue.localeCompare(rightDue) ||
      priorities[left.priority].order - priorities[right.priority].order ||
      right.createdAt.localeCompare(left.createdAt);
  });
}

function updateSummary() {
  const counts = {
    all: tasks.length,
    today: tasks.filter(task => task.due === today && task.stage !== 'done').length,
    doing: tasks.filter(task => task.stage === 'doing').length,
    done: tasks.filter(task => task.stage === 'done').length,
    overdue: tasks.filter(isOverdue).length
  };
  for (const [name, count] of Object.entries(counts)) {
    for (const id of ['count-' + name, 'metric-' + name]) {
      const target = byId(id);
      if (target) target.textContent = count;
    }
  }
  const percent = counts.all ? Math.round(counts.done / counts.all * 100) : 0;
  byId('progress-number').textContent = percent + '%';
  byId('progress-bar').value = percent;
  byId('progress-label').textContent = 'Выполнено ' + counts.done + ' из ' + counts.all;
}

function taskHeading(task, withEdit) {
  const heading = element('div', 'task-heading');
  const complete = task.stage === 'done';
  const label = complete ? 'Вернуть в работу' : 'Отметить готовность';
  const toggle = actionButton(label, 'check', 'toggle', 'task-check');
  toggle.setAttribute('aria-pressed', String(complete));
  if (!complete) toggle.replaceChildren();

  const title = actionButton(task.title, '', 'edit', 'task-title');
  heading.append(toggle, title);
  if (withEdit) heading.append(actionButton('Редактировать', 'edit', 'edit', 'icon-button edit-task'));
  return heading;
}

function taskPriority(task) {
  const priority = element('span', 'tag priority-' + task.priority);
  const icon = element('span');
  addIcon(icon, 'flag');
  priority.append(icon, priorities[task.priority].label);
  priority.setAttribute('aria-label', 'Приоритет: ' + priorities[task.priority].label);
  return priority;
}

function taskDeadline(task) {
  const deadline = element('span', 'deadline');
  if (!task.due) {
    deadline.textContent = 'Без срока';
    return deadline;
  }
  const time = element('time');
  const format = task.due.slice(0, 4) === today.slice(0, 4) ? shortDate : shortDateWithYear;
  time.dateTime = task.due;
  time.textContent = format.format(new Date(task.due + 'T12:00:00'));
  const icon = element('span');
  addIcon(icon, 'calendar');
  deadline.append(icon, time);
  if (isOverdue(task)) {
    deadline.classList.add('overdue');
    deadline.title = 'Срок истёк';
    time.textContent = 'Просрочено · ' + time.textContent;
  } else if (task.due === today && task.stage !== 'done') {
    deadline.classList.add('today');
    deadline.title = 'Срок сегодня';
    time.textContent = 'Сегодня';
  }
  return deadline;
}

function renderTask(task, list) {
  const item = element(list ? 'div' : 'article', list ? 'task-row' : 'task-card');
  item.dataset.id = task.id;
  if (task.stage === 'done') item.classList.add('completed');
  if (list) {
    item.append(
      taskHeading(task, false),
      element('span', 'row-stage', stages.get(task.stage)),
      taskPriority(task),
      taskDeadline(task),
      actionButton('Редактировать', 'edit', 'edit', 'icon-button edit-task')
    );
  } else {
    item.draggable = true;
    item.append(taskHeading(task, true));
    if (task.notes) item.append(element('p', 'task-notes', task.notes));
    const meta = element('div', 'task-meta');
    meta.append(taskPriority(task), taskDeadline(task));
    item.append(meta);
  }
  return item;
}

function renderBoard(visibleTasks) {
  const board = element('div', 'board');
  for (const [stage, label] of stages) {
    if ((scope === 'done' || scope === 'doing') && stage !== scope) continue;
    if ((scope === 'today' || scope === 'overdue') && stage === 'done') continue;
    if (stageFilter.value && stage !== stageFilter.value) continue;
    const lane = element('section', 'lane');
    const stageTasks = visibleTasks.filter(task => task.stage === stage);
    lane.dataset.stage = stage;
    lane.setAttribute('aria-label', label);

    const header = element('header', 'lane-header');
    const name = element('h3', 'lane-name');
    name.append(element('span', 'stage-dot'), label);
    header.append(name, element('span', 'lane-count', stageTasks.length),
      actionButton('Добавить в этап «' + label + '»', 'plus', 'add', 'icon-button lane-add'));
    lane.append(header);

    const cards = element('div', 'lane-cards');
    if (stageTasks.length) {
      for (const task of stageTasks) cards.append(renderTask(task, false));
    } else {
      const empty = element('div', 'lane-empty');
      if (stage === 'todo' && tasks.length === 0 && scope === 'all') {
        const icon = element('span');
        addIcon(icon, 'inbox');
        empty.append(icon, actionButton('Добавить первую задачу', '', 'add'));
      } else {
        empty.textContent = 'Нет задач';
      }
      cards.append(empty);
    }
    lane.append(cards);
    board.append(lane);
  }
  return board;
}

function renderList(visibleTasks) {
  const list = element('div', 'list');
  const header = element('div', 'list-head');
  for (const label of ['Задача', 'Этап', 'Приоритет', 'Срок']) header.append(element('span', '', label));
  list.append(header);
  for (const task of visibleTasks) list.append(renderTask(task, true));
  return list;
}

function hasFilters() {
  return !!(search.value.trim() || priorityFilter.value || stageFilter.value || dueFilter.value);
}

function stateMessage(message, action, label) {
  const box = element('div', 'state-message');
  box.append(element('p', '', message));
  if (action) box.append(actionButton(label, '', action, 'button button-secondary'));
  return box;
}

function render() {
  updateSummary();
  byId('view-heading').textContent = scopes[scope];
  document.querySelectorAll('.navigation [data-scope]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.scope === scope));
  });
  document.querySelectorAll('[data-view]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  });
  byId('clear-filters').hidden = !hasFilters();
  for (const select of [priorityFilter, stageFilter, dueFilter]) select.classList.toggle('active', !!select.value);
  workspace.setAttribute('aria-busy', String(loading));

  let content;
  if (loading) content = stateMessage('Загрузка задач…');
  else if (loadFailed) content = stateMessage('Не удалось загрузить задачи.', 'retry', 'Повторить');
  else {
    const visible = getVisibleTasks();
    if (!visible.length && hasFilters()) {
      content = stateMessage('По выбранным фильтрам задач нет.', 'reset', 'Сбросить фильтры');
    } else if (view === 'board') {
      content = renderBoard(visible);
    } else if (visible.length) {
      content = renderList(visible);
    } else {
      content = stateMessage('В этой подборке пока нет задач.', 'add', 'Добавить задачу');
    }
  }
  workspace.replaceChildren(content);
}

function showNotice(message) {
  const notice = byId('notice');
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3200);
}

async function loadTasks() {
  loading = true;
  render();
  try {
    tasks = await window.tracker.list();
    loadFailed = false;
  } catch {
    loadFailed = true;
  } finally {
    loading = false;
    render();
  }
}

function setFormError(message) {
  const error = byId('form-error');
  error.hidden = !message;
  error.textContent = message;
}

function openForm(stage, task) {
  if (loading || loadFailed) {
    showNotice('Задачи пока недоступны.');
    return;
  }
  if (taskDialog.open || saving) return;
  editingId = task?.id ?? null;
  form.reset();
  setFormError('');
  form.elements.title.setCustomValidity('');
  byId('dialog-title').textContent = task ? 'Редактировать задачу' : 'Новая задача';
  byId('save-task').textContent = task ? 'Сохранить' : 'Добавить';
  byId('delete-task').hidden = !task;
  form.elements.title.value = task?.title ?? '';
  form.elements.notes.value = task?.notes ?? '';
  form.elements.stage.value = task?.stage ?? stage ?? stageFilter.value ?? 'todo';
  if (!form.elements.stage.value) form.elements.stage.value = 'todo';
  form.elements.priority.value = task?.priority ?? (priorityFilter.value || 'normal');
  form.elements.due.value = task?.due ?? (scope === 'today' ? today : '');
  taskDialog.showModal();
}

async function changeTask(action, data, success) {
  if (saving) return false;
  saving = true;
  byId('save-task').disabled = true;
  byId('delete-task').disabled = true;
  try {
    tasks = await window.tracker.change(action, data);
    render();
    if (success) showNotice(success);
    return true;
  } catch {
    const message = 'Не удалось сохранить изменение. Попробуйте ещё раз.';
    if (taskDialog.open) setFormError(message);
    else showNotice(message);
    return false;
  } finally {
    saving = false;
    byId('save-task').disabled = false;
    byId('delete-task').disabled = false;
  }
}

function resetFilters() {
  search.value = '';
  for (const select of [priorityFilter, stageFilter, dueFilter]) select.value = '';
  render();
}

for (const icon of document.querySelectorAll('[data-icon]')) addIcon(icon, icon.dataset.icon);
search.addEventListener('input', render);
for (const select of [priorityFilter, stageFilter, dueFilter]) select.addEventListener('change', render);
byId('clear-filters').addEventListener('click', resetFilters);
form.elements.title.addEventListener('input', () => form.elements.title.setCustomValidity(''));

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.scope) {
    scope = button.dataset.scope;
    stageFilter.value = '';
    render();
    return;
  }
  if (button.dataset.view) {
    view = button.dataset.view;
    try { localStorage.setItem('work-task-view', view); } catch { /* Preference is optional. */ }
    render();
    return;
  }

  const action = button.dataset.action;
  const task = tasks.find(item => item.id === button.closest('[data-id]')?.dataset.id);
  if (action === 'add') {
    const defaultStage = scope === 'done' || scope === 'doing' ? scope : undefined;
    openForm(button.closest('[data-stage]')?.dataset.stage || defaultStage);
  } else if (action === 'edit' && task) {
    openForm(task.stage, task);
  } else if (action === 'toggle' && task) {
    const message = task.stage === 'done' ? 'Задача возвращена на прежний этап' : 'Задача выполнена';
    const changed = await changeTask('toggle', { id: task.id }, message);
    if (changed) {
      const next = workspace.querySelector('[data-id="' + CSS.escape(task.id) + '"] [data-action="toggle"]');
      (next || document.querySelector('.new-task')).focus();
    }
  } else if (action === 'close' && !saving) {
    taskDialog.close();
  } else if (action === 'confirm-delete') {
    const name = tasks.find(item => item.id === editingId)?.title;
    byId('delete-description').textContent = name ?? '';
    deleteDialog.returnValue = '';
    deleteDialog.showModal();
  } else if (action === 'reset') {
    resetFilters();
    search.focus();
  } else if (action === 'retry') {
    loadTasks();
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const fields = new FormData(form);
  if (!String(fields.get('title')).trim()) {
    form.elements.title.setCustomValidity('Введите название задачи.');
    form.elements.title.reportValidity();
    return;
  }
  setFormError('');
  const action = editingId ? 'edit' : 'add';
  const saved = await changeTask(action, { ...Object.fromEntries(fields), id: editingId },
    editingId ? 'Изменения сохранены' : 'Задача добавлена');
  if (saved) taskDialog.close();
});

taskDialog.addEventListener('cancel', event => {
  if (saving) event.preventDefault();
});
deleteDialog.addEventListener('close', async () => {
  if (deleteDialog.returnValue !== 'delete') return;
  if (await changeTask('delete', { id: editingId }, 'Задача удалена')) taskDialog.close();
});

workspace.addEventListener('dragstart', event => {
  const card = event.target.closest('.task-card');
  if (!card || saving) {
    event.preventDefault();
    return;
  }
  draggingId = card.dataset.id;
  event.dataTransfer.setData('text/plain', draggingId);
  event.dataTransfer.effectAllowed = 'move';
  card.classList.add('dragging');
});

function clearDrag() {
  draggingId = null;
  workspace.querySelectorAll('.drop-target, .dragging').forEach(item => {
    item.classList.remove('drop-target', 'dragging');
  });
}

workspace.addEventListener('dragover', event => {
  if (!draggingId) return;
  const lane = event.target.closest('.lane');
  if (!lane) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  workspace.querySelector('.drop-target:not([data-stage="' + lane.dataset.stage + '"])')?.classList.remove('drop-target');
  lane.classList.add('drop-target');
});
workspace.addEventListener('dragleave', event => {
  const lane = event.target.closest('.lane');
  if (lane && !(event.relatedTarget instanceof Node && lane.contains(event.relatedTarget))) {
    lane.classList.remove('drop-target');
  }
});
workspace.addEventListener('drop', async event => {
  const target = event.target.closest('.lane');
  if (!target || !draggingId) return;
  event.preventDefault();
  const task = tasks.find(item => item.id === draggingId);
  const stage = target.dataset.stage;
  clearDrag();
  if (task && task.stage !== stage) {
    await changeTask('stage', { id: task.id, stage }, 'Этап изменён');
  }
});
workspace.addEventListener('dragend', clearDrag);

document.addEventListener('keydown', event => {
  if (event.ctrlKey && !event.shiftKey && !event.altKey && event.code === 'KeyN') {
    event.preventDefault();
    openForm();
  }
});

updateDate();
loadTasks();
setInterval(updateDate, 15000);
