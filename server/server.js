const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json());

// Serve static files (so frontend can load images/css from project)
app.use('/static', express.static(path.resolve(__dirname, '..')));

const dataDir = path.resolve(__dirname, '..', 'data');

async function readJSON(filename) {
  const filePath = path.join(dataDir, filename);
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return JSON.parse(content || '[]');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeJSON(filename, data) {
  const filePath = path.join(dataDir, filename);
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

// On startup: if products.json is missing or empty, seed from sample_products.txt (if present)
async function seedProductsFromSample() {
  try {
    const existing = await readJSON('products.json');
    const samplePath = path.join(dataDir, 'sample_products.txt');
    let sample = [];
    try {
      const txt = await fs.readFile(samplePath, 'utf8');
      sample = JSON.parse(txt || '[]');
    } catch (err) {
      if (err.code === 'ENOENT') {
        // no sample file, nothing to merge
        return;
      }
      console.warn('Failed to read sample_products.txt:', err.message);
      return;
    }
    if (!Array.isArray(sample) || sample.length === 0) return;
    // Merge: add samples whose id is not present
    const existingById = {};
    if (Array.isArray(existing)) {
      existing.forEach(p => { if (p && p.id) existingById[String(p.id)] = true; });
    }
    const toAdd = sample.filter(s => s && s.id && !existingById[String(s.id)]);
    if (toAdd.length === 0) {
      console.log('No new sample products to add.');
      return;
    }
    const merged = Array.isArray(existing) ? existing.concat(toAdd) : toAdd;
    await writeJSON('products.json', merged);
    console.log(`Merged ${toAdd.length} sample products into products.json`);
  } catch (err) {
    console.warn('Error checking products.json for seeding:', err.message);
  }
}

// User registration (带重复检查) 与登录接口
app.post('/api/users', async (req, res) => {
  const newUser = req.body || {};
  if (!newUser.username || !newUser.password) {
    return res.status(400).json({ error: 'username and password required' });
  }
  try {
    const users = await readJSON('users.json');
    if (users.find((u) => u.username === newUser.username)) {
      return res.status(409).json({ error: '用户已存在' });
    }
    newUser.id = newUser.id || Date.now().toString();
    newUser.role = newUser.role || 'user';
    users.push(newUser);
    await writeJSON('users.json', users);
    const safeUser = Object.assign({}, newUser);
    delete safeUser.password;
    res.status(201).json(safeUser);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 简单登录接口（演示用，密码明文匹配）
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'missing username or password' });
  try {
    const users = await readJSON('users.json');
    const user = users.find((u) => u.username === username && u.password === password);
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const safeUser = { id: user.id, username: user.username, role: user.role };
    res.json(safeUser);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 用户信息更新接口（支持密码修改时校验旧密码）
app.put('/api/users/:id', async (req, res) => {
  const { id } = req.params;
  const updates = req.body || {};

  try {
    const users = await readJSON('users.json');
    const userIndex = users.findIndex(u => u.id === id);

    if (userIndex === -1) {
      return res.status(404).json({ error: '用户不存在' });
    }

    const user = users[userIndex];

    // 如果要修改密码，需要校验旧密码
    if (updates.password) {
      if (!updates.oldPassword) {
        return res.status(400).json({ error: '修改密码时必须提供旧密码' });
      }
      if (user.password !== updates.oldPassword) {
        return res.status(401).json({ error: '旧密码不正确' });
      }
    }

    // 更新用户信息（排除敏感字段）
    if (updates.nickname !== undefined) {
      user.nickname = updates.nickname;
    }
    if (updates.password) {
      user.password = updates.password;
    }

    // 保存更新
    await writeJSON('users.json', users);

    // 返回安全的用户信息（不包含密码）
    const safeUser = {
      id: user.id,
      username: user.username,
      nickname: user.nickname || user.username,
      role: user.role
    };

    res.json(safeUser);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Generic endpoints for simple JSON resources
app.get('/api/:resource', async (req, res) => {
  const { resource } = req.params;
  try {
    const data = await readJSON(`${resource}.json`);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/:resource', async (req, res) => {
  const { resource } = req.params;
  try {
    const items = await readJSON(`${resource}.json`);
    const newItem = req.body;
    // assign id if missing
    if (!newItem.id) {
      newItem.id = Date.now().toString();
    }
    items.push(newItem);
    await writeJSON(`${resource}.json`, items);
    res.status(201).json(newItem);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Replace entire resource (useful for saving full cart)
app.put('/api/:resource', async (req, res) => {
  const { resource } = req.params;
  try {
    const data = req.body;
    if (!Array.isArray(data)) {
      return res.status(400).json({ error: 'Body must be an array' });
    }
    await writeJSON(`${resource}.json`, data);
    res.json({ success: true, length: data.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/:resource/:id', async (req, res) => {
  const { resource, id } = req.params;
  try {
    const items = await readJSON(`${resource}.json`);
    const idx = items.findIndex((it) => String(it.id) === String(id));
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    // merge fields (allow partial updates like { approved: true } or { featured: true })
    items[idx] = Object.assign({}, items[idx], req.body);
    await writeJSON(`${resource}.json`, items);
    res.json(items[idx]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/:resource/:id', async (req, res) => {
  const { resource, id } = req.params;
  try {
    let items = await readJSON(`${resource}.json`);
    const newItems = items.filter((it) => String(it.id) !== String(id));
    await writeJSON(`${resource}.json`, newItems);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Increment visit counter (simple)
app.post('/api/visits/increment', async (req, res) => {
  try {
    const visits = await readJSON('visits.json');
    let counter = (visits[0] && visits[0].count) || 0;
    counter = Number(counter) + 1;
    await writeJSON('visits.json', [{ count: counter }]);
    res.json({ count: counter });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Simple health route
app.get('/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Local data server running on http://localhost:${PORT}`);
  console.log(`Static files served under /static (project root)`);
});

// 专用 comments POST：自动补充 id 与 createdAt（比通用接口更友好）
// 放在文件末尾以不覆盖已有路由
app.post('/api/comments', async (req, res) => {
  try {
    const comments = await readJSON('comments.json');
    const newComment = Object.assign({}, req.body || {});
    if (!newComment.id) newComment.id = Date.now().toString();
    if (!newComment.createdAt) newComment.createdAt = new Date().toISOString();
    // 默认未审核，管理员在后台批准后才显示（可由前端决定）
    if (typeof newComment.approved === 'undefined') newComment.approved = false;
    comments.push(newComment);
    await writeJSON('comments.json', comments);
    res.status(201).json(newComment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Seed sample products if needed (non-blocking)
seedProductsFromSample().catch((err) => console.warn('seedProductsFromSample error:', err && err.message));

