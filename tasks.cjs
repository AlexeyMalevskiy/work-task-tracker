const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const stages = new Set(['todo', 'doing', 'review', 'done']);
const priorities = new Set(['high', 'normal', 'low']);

function validDate(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= '1900-01-01' &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

function cleanTask(input) {
  if (!input || typeof input.title !== 'string' ||
      typeof input.notes !== 'string' || !stages.has(input.stage) ||
      !priorities.has(input.priority) || (input.due !== '' && !validDate(input.due))) {
    throw new Error('Некорректные данные задачи.');
  }
  const title = input.title.trim();
  if (!title || title.length > 120 || input.notes.length > 2000) {
    throw new Error('Проверьте название и описание задачи.');
  }
  return {
    title,
    notes: input.notes.trim(),
    stage: input.stage,
    priority: input.priority,
    due: input.due
  };
}

class TaskStore {
  constructor(location) {
    this.location = location;
    this.pending = Promise.resolve();
  }

  async read() {
    try {
      const items = JSON.parse(await fs.readFile(this.location, 'utf8'));
      if (!Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string')) {
        throw new Error('Файл задач повреждён.');
      }
      return items;
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  async list() {
    await this.pending;
    return this.read();
  }

  change(action, data) {
    const work = this.pending.then(async () => {
      const items = await this.read();
      const index = items.findIndex(task => task.id === data?.id);
      const now = new Date().toISOString();

      if (action === 'add') {
        items.unshift({
          ...cleanTask(data),
          id: randomUUID(),
          previousStage: 'todo',
          createdAt: now,
          updatedAt: now
        });
      } else {
        if (index < 0) throw new Error('Задача не найдена.');
        const task = items[index];
        if (action === 'delete') {
          items.splice(index, 1);
        } else if (action === 'edit' || action === 'stage' || action === 'toggle') {
          const fields = action === 'edit' ? cleanTask(data) : { ...task };
          if (action === 'stage') {
            if (!stages.has(data.stage)) throw new Error('Неизвестный этап.');
            fields.stage = data.stage;
          }
          if (action === 'toggle') {
            fields.stage = task.stage === 'done' ? (task.previousStage || 'todo') : 'done';
          }
          items[index] = {
            ...task,
            ...fields,
            previousStage: fields.stage === 'done' && task.stage !== 'done'
              ? task.stage : task.previousStage,
            updatedAt: now
          };
        } else {
          throw new Error('Неизвестное действие.');
        }
      }

      await fs.mkdir(path.dirname(this.location), { recursive: true });
      const temporary = this.location + '.' + randomUUID() + '.tmp';
      try {
        await fs.writeFile(temporary, JSON.stringify(items, null, 2), { flag: 'wx', flush: true });
        await fs.rename(temporary, this.location);
      } finally {
        await fs.rm(temporary, { force: true }).catch(() => {});
      }
      return items;
    });
    this.pending = work.catch(() => {});
    return work;
  }
}

module.exports = { TaskStore };
