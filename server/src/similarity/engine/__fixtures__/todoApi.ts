/**
 * One assignment ("finish the routes of a todo API") as students hand it in: the starter file
 * everyone gets, eight solutions written independently of each other, and a copy of the first
 * one disguised by renaming, reordering, reformatting and new comments.
 */
export const STARTER = `// Todo API: finish the routes below. Run with node server.js, test with npm test.
const express = require('express');
const morgan = require('morgan');
const { validateEnv } = require('./lib/env');

const app = express();
app.use(express.json());
app.use(morgan('dev'));

const config = validateEnv({
  port: { type: 'number', default: 3000 },
  logLevel: { type: 'string', default: 'info' },
  rateLimit: { type: 'number', default: 100, max: 1000 },
});

// Counts requests per address and answers 429 when there are too many
const hits = new Map();
app.use((req, res, next) => {
  const entry = hits.get(req.ip) || { count: 0, resetAt: Date.now() + 60000 };
  if (Date.now() > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = Date.now() + 60000;
  }
  entry.count += 1;
  hits.set(req.ip, entry);
  if (entry.count > config.rateLimit) {
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), level: config.logLevel });
});

// Unexpected errors end up here
app.use((err, req, res, next) => {
  console.error(err.stack);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

if (require.main === module) {
  app.listen(config.port, () => {
    console.log('Listening on port ' + config.port);
  });
}

module.exports = app;
`;

export const HONEST = [
  `let todos = [];
let nextId = 1;

app.get('/todos', (req, res) => {
  res.json(todos);
});

app.get('/todos/:id', (req, res) => {
  const todo = todos.find((t) => t.id === Number(req.params.id));
  if (!todo) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.json(todo);
});

app.post('/todos', (req, res) => {
  const { title } = req.body;
  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }
  const todo = { id: nextId++, title, done: false };
  todos.push(todo);
  res.status(201).json(todo);
});

app.put('/todos/:id', (req, res) => {
  const todo = todos.find((t) => t.id === Number(req.params.id));
  if (!todo) {
    return res.status(404).json({ error: 'Not found' });
  }
  todo.title = req.body.title ?? todo.title;
  todo.done = req.body.done ?? todo.done;
  res.json(todo);
});

app.delete('/todos/:id', (req, res) => {
  const index = todos.findIndex((t) => t.id === Number(req.params.id));
  if (index === -1) {
    return res.status(404).json({ error: 'Not found' });
  }
  todos.splice(index, 1);
  res.status(204).end();
});
`,
  `const store = new Map();
let counter = 0;

function findOr404(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!store.has(id)) {
    res.status(404).send({ message: 'Todo does not exist' });
    return null;
  }
  return store.get(id);
}

app.route('/todos')
  .get((req, res) => res.send([...store.values()]))
  .post((req, res) => {
    if (typeof req.body.title !== 'string' || req.body.title.trim() === '') {
      res.status(400).send({ message: 'A todo needs a title' });
      return;
    }
    counter += 1;
    const item = { id: counter, title: req.body.title.trim(), done: Boolean(req.body.done) };
    store.set(item.id, item);
    res.status(201).send(item);
  });

app.route('/todos/:id')
  .get((req, res) => {
    const item = findOr404(req, res);
    if (item) res.send(item);
  })
  .put((req, res) => {
    const item = findOr404(req, res);
    if (!item) return;
    Object.assign(item, { title: req.body.title || item.title, done: !!req.body.done });
    res.send(item);
  })
  .delete((req, res) => {
    if (findOr404(req, res)) {
      store.delete(parseInt(req.params.id, 10));
      res.sendStatus(204);
    }
  });
`,
  `class TodoList {
  constructor() {
    this.items = {};
    this.last = 0;
  }

  all() {
    return Object.keys(this.items).map((key) => this.items[key]);
  }

  add(title) {
    this.last = this.last + 1;
    this.items[this.last] = { id: this.last, title: title, done: false };
    return this.items[this.last];
  }

  change(id, changes) {
    if (this.items[id] === undefined) {
      throw new Error('missing');
    }
    for (const field of ['title', 'done']) {
      if (changes[field] !== undefined) {
        this.items[id][field] = changes[field];
      }
    }
    return this.items[id];
  }

  remove(id) {
    const existed = id in this.items;
    delete this.items[id];
    return existed;
  }
}

const list = new TodoList();

app.get('/todos', function (request, response) {
  response.status(200).json(list.all());
});

app.get('/todos/:id', function (request, response) {
  const found = list.items[request.params.id];
  if (found) {
    response.status(200).json(found);
  } else {
    response.status(404).json({ error: 'no such todo' });
  }
});

app.post('/todos', function (request, response) {
  if (request.body.title) {
    response.status(201).json(list.add(request.body.title));
  } else {
    response.status(400).json({ error: 'title missing' });
  }
});

app.put('/todos/:id', function (request, response) {
  try {
    response.json(list.change(request.params.id, request.body));
  } catch (e) {
    response.status(404).json({ error: e.message });
  }
});

app.delete('/todos/:id', function (request, response) {
  const code = list.remove(request.params.id) ? 204 : 404;
  response.status(code).end();
});
`,
  `var todos = [];

app.get('/todos', (req, res) => {
  if (req.query.done === 'true') {
    return res.json(todos.filter((x) => x.done));
  }
  return res.json(todos);
});

app.post('/todos', (req, res) => {
  const body = req.body;
  if (!body || !body.title) return res.status(400).json({ error: 'bad request' });
  let max = 0;
  for (let i = 0; i < todos.length; i++) {
    if (todos[i].id > max) max = todos[i].id;
  }
  const created = { id: max + 1, title: body.title, done: false, createdAt: new Date() };
  todos = todos.concat(created);
  return res.status(201).json(created);
});

app.get('/todos/:id', (req, res) => {
  for (const x of todos) {
    if (String(x.id) === req.params.id) return res.json(x);
  }
  return res.status(404).json({ error: 'not found' });
});

app.put('/todos/:id', (req, res) => {
  let changed = null;
  todos = todos.map((x) => {
    if (String(x.id) !== req.params.id) return x;
    changed = { ...x, ...req.body, id: x.id };
    return changed;
  });
  return changed ? res.json(changed) : res.status(404).json({ error: 'not found' });
});

app.delete('/todos/:id', (req, res) => {
  const before = todos.length;
  todos = todos.filter((x) => String(x.id) !== req.params.id);
  return res.status(todos.length < before ? 204 : 404).send();
});
`,
  `const todos = [];
let id = 0;

const lookup = (req, res, next) => {
  const wanted = +req.params.id;
  const todo = todos.find(({ id }) => id === wanted);
  if (!todo) return next(Object.assign(new Error('Todo not found'), { status: 404 }));
  req.todo = todo;
  next();
};

const checkTitle = (req, res, next) => {
  if (!req.body.title) return next(Object.assign(new Error('Title required'), { status: 400 }));
  next();
};

app.get('/todos', (_req, res) => res.json(todos));
app.get('/todos/:id', lookup, (req, res) => res.json(req.todo));
app.post('/todos', checkTitle, (req, res) => {
  const todo = { id: ++id, title: req.body.title, done: false };
  todos.push(todo);
  res.status(201).json(todo);
});
app.put('/todos/:id', lookup, checkTitle, (req, res) => {
  req.todo.title = req.body.title;
  req.todo.done = req.body.done === true;
  res.json(req.todo);
});
app.delete('/todos/:id', lookup, (req, res) => {
  todos.splice(todos.indexOf(req.todo), 1);
  res.sendStatus(204);
});
`,
  `const fs = require('fs/promises');
const FILE = './todos.json';

async function load() {
  try {
    return JSON.parse(await fs.readFile(FILE, 'utf8'));
  } catch {
    return [];
  }
}

async function save(rows) {
  await fs.writeFile(FILE, JSON.stringify(rows, null, 2));
}

app.get('/todos', async (req, res) => {
  res.json(await load());
});

app.get('/todos/:id', async (req, res) => {
  const rows = await load();
  const row = rows.find((r) => r.id == req.params.id);
  row ? res.json(row) : res.status(404).json({ error: 'Not found' });
});

app.post('/todos', async (req, res) => {
  const { title, done = false } = req.body;
  if (!title) return res.status(400).json({ error: 'Missing title' });
  const rows = await load();
  const row = { id: Date.now(), title, done };
  rows.push(row);
  await save(rows);
  res.status(201).json(row);
});

app.put('/todos/:id', async (req, res, next) => {
  try {
    const rows = await load();
    const i = rows.findIndex((r) => r.id == req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Not found' });
    rows[i] = { ...rows[i], ...req.body };
    await save(rows);
    res.json(rows[i]);
  } catch (err) {
    next(err);
  }
});

app.delete('/todos/:id', async (req, res) => {
  const rows = await load();
  const left = rows.filter((r) => r.id != req.params.id);
  if (left.length === rows.length) return res.status(404).json({ error: 'Not found' });
  await save(left);
  res.status(204).end();
});
`,
  `const todoItems = [];
let lastId = 0;

// GET all
app.get('/todos', (req, res) => {
  res.status(200).json(todoItems);
});

// GET one
app.get('/todos/:id', (req, res) => {
  const todoId = parseInt(req.params.id);
  const item = todoItems.find((i) => i.id === todoId);
  if (item === undefined) {
    res.status(404).json({ message: 'Todo not found' });
  } else {
    res.status(200).json(item);
  }
});

// CREATE
app.post('/todos', (req, res) => {
  const title = req.body.title;
  if (title === undefined || title === '') {
    res.status(400).json({ message: 'Title is missing' });
    return;
  }
  lastId++;
  const newItem = {
    id: lastId,
    title: title,
    done: false,
  };
  todoItems.push(newItem);
  res.status(201).json(newItem);
});

// UPDATE
app.put('/todos/:id', (req, res) => {
  const todoId = parseInt(req.params.id);
  const item = todoItems.find((i) => i.id === todoId);
  if (item === undefined) {
    res.status(404).json({ message: 'Todo not found' });
    return;
  }
  if (req.body.title !== undefined) item.title = req.body.title;
  if (req.body.done !== undefined) item.done = req.body.done;
  res.status(200).json(item);
});

// DELETE
app.delete('/todos/:id', (req, res) => {
  const todoId = parseInt(req.params.id);
  const index = todoItems.findIndex((i) => i.id === todoId);
  if (index >= 0) {
    todoItems.splice(index, 1);
    res.status(204).send();
  } else {
    res.status(404).json({ message: 'Todo not found' });
  }
});
`,
  `const router = express.Router();
const db = { rows: [], seq: 1 };

const notFound = (res) => res.status(404).json({ error: 'Todo not found' });
const byId = (id) => db.rows.findIndex((row) => row.id === Number(id));

router.get('/', (req, res) => res.json(db.rows));

router.get('/:id', (req, res) => {
  const at = byId(req.params.id);
  return at === -1 ? notFound(res) : res.json(db.rows[at]);
});

router.post('/', (req, res) => {
  const errors = [];
  if (!req.body.title) errors.push('title is required');
  if (req.body.title && req.body.title.length > 200) errors.push('title is too long');
  if (errors.length > 0) return res.status(400).json({ errors });
  db.rows.push({ id: db.seq, title: req.body.title, done: false });
  db.seq += 1;
  return res.status(201).json(db.rows[db.rows.length - 1]);
});

router.put('/:id', (req, res) => {
  const at = byId(req.params.id);
  if (at === -1) return notFound(res);
  const { title = db.rows[at].title, done = db.rows[at].done } = req.body;
  db.rows[at] = { id: db.rows[at].id, title, done };
  return res.json(db.rows[at]);
});

router.delete('/:id', (req, res) => {
  const at = byId(req.params.id);
  if (at === -1) return notFound(res);
  db.rows.splice(at, 1);
  return res.status(204).end();
});

app.use('/todos', router);
`,
];

/** HONEST[0] with everything renamed, its routes in another order, new comments and layout. */
export const DISGUISED = `/* My task server */
let myTasks = [];
let idCounter = 1;

// removes a task from the list
app.delete('/todos/:id', (request, response) => {
  const position = myTasks.findIndex((task) => task.id === Number(request.params.id));
  if (position === -1) { return response.status(404).json({ error: "Task missing" }); }
  myTasks.splice(position, 1);
  response.status(204).end();
});

// makes a new task
app.post('/todos', (request, response) => {
  const { title } = request.body;
  if (!title) { return response.status(400).json({ error: "Please send a title" }); }
  const task = { id: idCounter++, title, done: false };
  myTasks.push(task);
  response.status(201).json(task);
});

app.get('/todos', (request, response) => { response.json(myTasks); });

app.get('/todos/:id', (request, response) => {
  const task = myTasks.find((item) => item.id === Number(request.params.id));
  if (!task) { return response.status(404).json({ error: "Task missing" }); }
  response.json(task);
});

// edits a task
app.put('/todos/:id', (request, response) => {
  const task = myTasks.find((item) => item.id === Number(request.params.id));
  if (!task) { return response.status(404).json({ error: "Task missing" }); }
  task.title = request.body.title ?? task.title;
  task.done = request.body.done ?? task.done;
  response.json(task);
});
`;
