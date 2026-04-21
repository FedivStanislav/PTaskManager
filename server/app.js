const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const app = express();
const PORT = 5000;
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "taskflow.sqlite");
const LEGACY_FILE = path.join(DATA_DIR, "tasks.json");
const SESSION_TTL_DAYS = 30;

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);

app.use(cors());
app.use(express.json());

const allowedStatuses = new Set(["todo", "in progress", "done"]);
const allowedPriorities = new Set(["low", "medium", "high"]);
const allowedRecurringPatterns = new Set(["none", "daily", "weekly", "monthly"]);

function nowIso() {
    return new Date().toISOString();
}

function safeJsonParse(value, fallback) {
    try {
        return JSON.parse(value);
    } catch (error) {
        return fallback;
    }
}

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    const [salt, hash] = String(storedHash || "").split(":");

    if (!salt || !hash) {
        return false;
    }

    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(derived, "hex"));
}

function createToken() {
    return crypto.randomBytes(32).toString("hex");
}

function addRecurringOffset(dateString, pattern, interval) {
    if (!dateString) {
        return null;
    }

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
        return null;
    }

    if (pattern === "daily") {
        date.setDate(date.getDate() + interval);
    }

    if (pattern === "weekly") {
        date.setDate(date.getDate() + interval * 7);
    }

    if (pattern === "monthly") {
        date.setMonth(date.getMonth() + interval);
    }

    return date.toISOString();
}

function getDeadlineStatus(deadline) {
    if (!deadline) {
        return null;
    }

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const target = new Date(deadline);
    const targetDay = new Date(target);
    targetDay.setHours(0, 0, 0, 0);

    const diffDays = Math.round((targetDay - today) / (1000 * 60 * 60 * 24));

    if (target < now) {
        return "expired";
    }

    if (diffDays === 0) {
        return "today";
    }

    if (diffDays === 1) {
        return "tomorrow";
    }

    if (diffDays <= 7) {
        return "week";
    }

    return null;
}

function run(sql, ...params) {
    return db.prepare(sql).run(...params);
}

function get(sql, ...params) {
    return db.prepare(sql).get(...params);
}

function all(sql, ...params) {
    return db.prepare(sql).all(...params);
}

function serializeLabels(labels) {
    return JSON.stringify(labels || []);
}

function normalizeSubtasks(items) {
    if (!Array.isArray(items)) {
        return [];
    }

    return items
        .map((item) => {
            if (typeof item === "string") {
                return { title: item.trim(), isCompleted: false };
            }

            return {
                title: String(item?.title || "").trim(),
                isCompleted: Boolean(item?.isCompleted)
            };
        })
        .filter((item) => item.title);
}

function sanitizeTaskInput(body, options = {}) {
    const { partial = false } = options;
    const payload = {};

    if (!partial || body.title !== undefined) {
        const title = String(body.title || "").trim();

        if (!title) {
            throw new Error("Task title is required");
        }

        payload.title = title;
    }

    if (body.description !== undefined || !partial) {
        payload.description = String(body.description || "").trim();
    }

    if (body.priority !== undefined || !partial) {
        const priority = body.priority || "medium";

        if (!allowedPriorities.has(priority)) {
            throw new Error("Invalid priority");
        }

        payload.priority = priority;
    }

    if (body.status !== undefined || !partial) {
        const status = body.status || "todo";

        if (!allowedStatuses.has(status)) {
            throw new Error("Invalid status");
        }

        payload.status = status;
    }

    if (body.deadline !== undefined || !partial) {
        if (!body.deadline) {
            payload.deadline = null;
        } else {
            const parsed = new Date(body.deadline);

            if (Number.isNaN(parsed.getTime())) {
                throw new Error("Invalid deadline");
            }

            payload.deadline = parsed.toISOString();
        }
    }

    if (body.labels !== undefined || !partial) {
        const labels = Array.isArray(body.labels)
            ? body.labels
                .map((label) => String(label).trim())
                .filter(Boolean)
                .slice(0, 12)
            : [];

        payload.labels = [...new Set(labels)];
    }

    if (body.recurringPattern !== undefined || !partial) {
        const recurringPattern = body.recurringPattern || "none";

        if (!allowedRecurringPatterns.has(recurringPattern)) {
            throw new Error("Invalid recurring pattern");
        }

        payload.recurringPattern = recurringPattern;
    }

    if (body.recurringInterval !== undefined || !partial) {
        const recurringInterval = Number(body.recurringInterval || 1);

        if (!Number.isInteger(recurringInterval) || recurringInterval < 1 || recurringInterval > 365) {
            throw new Error("Invalid recurring interval");
        }

        payload.recurringInterval = recurringInterval;
    }

    if (body.subtasks !== undefined || !partial) {
        payload.subtasks = normalizeSubtasks(body.subtasks);
    }

    return payload;
}

function ensureSchema() {
    db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      deadline TEXT,
      labels_json TEXT NOT NULL DEFAULT '[]',
      archived_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT,
      recurring_pattern TEXT NOT NULL DEFAULT 'none',
      recurring_interval INTEGER NOT NULL DEFAULT 1,
      recurring_parent_id INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subtasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      is_completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );
  `);
}

async function readLegacyTasks() {
    try {
        const raw = await fsp.readFile(LEGACY_FILE, "utf-8");
        const parsed = safeJsonParse(raw, []);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function createSession(userId) {
    const token = createToken();
    const createdAt = nowIso();
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    run(
        `INSERT INTO sessions (user_id, token, created_at, expires_at)
     VALUES (?, ?, ?, ?)`,
        userId,
        token,
        createdAt,
        expiresAt
    );

    return token;
}

function publicUser(userRow) {
    return {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        createdAt: userRow.created_at
    };
}

function authMiddleware(req, res, next) {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
        return res.status(401).json({ message: "Authorization required" });
    }

    const session = get(
        `SELECT sessions.user_id, sessions.expires_at, users.id, users.name, users.email, users.created_at
     FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.token = ?`,
        token
    );

    if (!session) {
        return res.status(401).json({ message: "Invalid session" });
    }

    if (new Date(session.expires_at) < new Date()) {
        run("DELETE FROM sessions WHERE token = ?", token);
        return res.status(401).json({ message: "Session expired" });
    }

    req.user = publicUser(session);
    req.sessionToken = token;
    next();
}

function replaceSubtasks(taskId, subtasks) {
    run("DELETE FROM subtasks WHERE task_id = ?", taskId);

    const createdAt = nowIso();
    const statement = db.prepare(
        `INSERT INTO subtasks (task_id, title, is_completed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)`
    );

    for (const subtask of subtasks) {
        statement.run(taskId, subtask.title, subtask.isCompleted ? 1 : 0, createdAt, createdAt);
    }
}

function fetchTasksForUser(userId, options = {}) {
    const { archived = false } = options;

    const taskRows = all(
        `SELECT *
     FROM tasks
     WHERE user_id = ? AND archived_at IS ${archived ? "NOT NULL" : "NULL"}
     ORDER BY
       CASE WHEN deadline IS NULL THEN 1 ELSE 0 END,
       deadline ASC,
       created_at DESC`,
        userId
    );

    if (taskRows.length === 0) {
        return [];
    }

    const taskIds = taskRows.map((row) => row.id);
    const placeholders = taskIds.map(() => "?").join(", ");
    const subtaskRows = all(
        `SELECT * FROM subtasks WHERE task_id IN (${placeholders}) ORDER BY id ASC`,
        ...taskIds
    );

    const subtasksByTaskId = new Map();

    for (const row of subtaskRows) {
        const existing = subtasksByTaskId.get(row.task_id) || [];

        existing.push({
            id: row.id,
            title: row.title,
            isCompleted: Boolean(row.is_completed),
            createdAt: row.created_at,
            updatedAt: row.updated_at
        });

        subtasksByTaskId.set(row.task_id, existing);
    }

    return taskRows.map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        priority: row.priority,
        status: row.status,
        deadline: row.deadline,
        labels: safeJsonParse(row.labels_json, []),
        archivedAt: row.archived_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        completedAt: row.completed_at,
        recurringPattern: row.recurring_pattern,
        recurringInterval: row.recurring_interval,
        recurringParentId: row.recurring_parent_id,
        subtasks: subtasksByTaskId.get(row.id) || []
    }));
}

function getTaskForUser(taskId, userId) {
    return get(
        `SELECT *
     FROM tasks
     WHERE id = ? AND user_id = ?`,
        taskId,
        userId
    );
}

function createTaskForUser(userId, payload) {
    const createdAt = nowIso();
    const result = run(
        `INSERT INTO tasks (
      user_id,
      title,
      description,
      priority,
      status,
      deadline,
      labels_json,
      archived_at,
      created_at,
      updated_at,
      completed_at,
      recurring_pattern,
      recurring_interval,
      recurring_parent_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL)`,
        userId,
        payload.title,
        payload.description || "",
        payload.priority || "medium",
        payload.status || "todo",
        payload.deadline || null,
        serializeLabels(payload.labels || []),
        createdAt,
        createdAt,
        payload.status === "done" ? createdAt : null,
        payload.recurringPattern || "none",
        payload.recurringInterval || 1
    );

    const taskId = Number(result.lastInsertRowid);
    replaceSubtasks(taskId, payload.subtasks || []);

    return fetchTasksForUser(userId, { archived: false }).find((task) => task.id === taskId);
}

function createNextRecurringTask(taskRow) {
    if (!taskRow || taskRow.recurring_pattern === "none") {
        return;
    }

    const nextDeadline = addRecurringOffset(
        taskRow.deadline,
        taskRow.recurring_pattern,
        taskRow.recurring_interval
    );
    const createdAt = nowIso();

    const result = run(
        `INSERT INTO tasks (
      user_id,
      title,
      description,
      priority,
      status,
      deadline,
      labels_json,
      archived_at,
      created_at,
      updated_at,
      completed_at,
      recurring_pattern,
      recurring_interval,
      recurring_parent_id
    ) VALUES (?, ?, ?, ?, 'todo', ?, ?, NULL, ?, ?, NULL, ?, ?, ?)`,
        taskRow.user_id,
        taskRow.title,
        taskRow.description,
        taskRow.priority,
        nextDeadline,
        taskRow.labels_json,
        createdAt,
        createdAt,
        taskRow.recurring_pattern,
        taskRow.recurring_interval,
        taskRow.recurring_parent_id || taskRow.id
    );

    const newTaskId = Number(result.lastInsertRowid);
    const subtasks = all("SELECT title FROM subtasks WHERE task_id = ?", taskRow.id);

    replaceSubtasks(
        newTaskId,
        subtasks.map((subtask) => ({
            title: subtask.title,
            isCompleted: false
        }))
    );
}

async function importLegacyTasksForFirstUser(userId) {
    const hasExistingTasks = get("SELECT id FROM tasks LIMIT 1");

    if (hasExistingTasks) {
        return;
    }

    const legacyTasks = await readLegacyTasks();

    for (const legacy of legacyTasks) {
        const payload = sanitizeTaskInput(
            {
                title: legacy.title || "Legacy task",
                description: legacy.description || "",
                priority: legacy.priority || "medium",
                status: legacy.status || "todo",
                deadline: legacy.deadline || null,
                labels: legacy.labels || [],
                recurringPattern: legacy.recurringPattern || "none",
                recurringInterval: legacy.recurringInterval || 1,
                subtasks: legacy.subtasks || []
            },
            { partial: false }
        );

        createTaskForUser(userId, payload);
    }
}

ensureSchema();

app.post("/api/auth/register", async (req, res) => {
    try {
        const name = String(req.body.name || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");

        if (!name || !email || !password) {
            return res.status(400).json({ message: "Name, email and password are required" });
        }

        if (password.length < 6) {
            return res.status(400).json({ message: "Password must be at least 6 characters" });
        }

        const existing = get("SELECT id FROM users WHERE email = ?", email);

        if (existing) {
            return res.status(409).json({ message: "Email already registered" });
        }

        const createdAt = nowIso();
        const result = run(
            `INSERT INTO users (name, email, password_hash, created_at)
       VALUES (?, ?, ?, ?)`,
            name,
            email,
            hashPassword(password),
            createdAt
        );

        const userId = Number(result.lastInsertRowid);
        await importLegacyTasksForFirstUser(userId);

        const user = get("SELECT * FROM users WHERE id = ?", userId);
        const token = createSession(userId);

        res.status(201).json({
            token,
            user: publicUser(user)
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to register user" });
    }
});

app.post("/api/auth/login", (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const user = get("SELECT * FROM users WHERE email = ?", email);

    if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(401).json({ message: "Invalid email or password" });
    }

    const token = createSession(user.id);

    res.json({
        token,
        user: publicUser(user)
    });
});

app.post("/api/auth/logout", authMiddleware, (req, res) => {
    run("DELETE FROM sessions WHERE token = ?", req.sessionToken);
    res.json({ success: true });
});

app.get("/api/auth/me", authMiddleware, (req, res) => {
    res.json({ user: req.user });
});

app.get("/api/tasks", authMiddleware, (req, res) => {
    const archived = req.query.archived === "true";
    res.json(fetchTasksForUser(req.user.id, { archived }));
});

app.post("/api/tasks", authMiddleware, (req, res) => {
    try {
        const payload = sanitizeTaskInput(req.body);
        const task = createTaskForUser(req.user.id, payload);
        res.status(201).json(task);
    } catch (error) {
        res.status(400).json({ message: error.message || "Invalid task payload" });
    }
});

app.put("/api/tasks/:id", authMiddleware, (req, res) => {
    try {
        const taskId = Number(req.params.id);
        const existingTask = getTaskForUser(taskId, req.user.id);

        if (!existingTask) {
            return res.status(404).json({ message: "Task not found" });
        }

        const updates = sanitizeTaskInput(req.body, { partial: true });
        const nextStatus = updates.status || existingTask.status;
        const completedAt =
            nextStatus === "done"
                ? existingTask.completed_at || nowIso()
                : null;

        run(
            `UPDATE tasks
       SET title = ?,
           description = ?,
           priority = ?,
           status = ?,
           deadline = ?,
           labels_json = ?,
           updated_at = ?,
           completed_at = ?,
           recurring_pattern = ?,
           recurring_interval = ?
       WHERE id = ? AND user_id = ?`,
            updates.title ?? existingTask.title,
            updates.description ?? existingTask.description,
            updates.priority ?? existingTask.priority,
            nextStatus,
            updates.deadline !== undefined ? updates.deadline : existingTask.deadline,
            serializeLabels(updates.labels ?? safeJsonParse(existingTask.labels_json, [])),
            nowIso(),
            completedAt,
            updates.recurringPattern ?? existingTask.recurring_pattern,
            updates.recurringInterval ?? existingTask.recurring_interval,
            taskId,
            req.user.id
        );

        if (updates.subtasks !== undefined) {
            replaceSubtasks(taskId, updates.subtasks);
        }

        const refreshedTask = getTaskForUser(taskId, req.user.id);

        if (existingTask.status !== "done" && nextStatus === "done") {
            createNextRecurringTask(refreshedTask);
        }

        const task = fetchTasksForUser(req.user.id, {
            archived: Boolean(refreshedTask.archived_at)
        }).find((item) => item.id === taskId);

        res.json(task);
    } catch (error) {
        res.status(400).json({ message: error.message || "Invalid task payload" });
    }
});

app.post("/api/tasks/:id/archive", authMiddleware, (req, res) => {
    const taskId = Number(req.params.id);
    const task = getTaskForUser(taskId, req.user.id);

    if (!task) {
        return res.status(404).json({ message: "Task not found" });
    }

    run(
        `UPDATE tasks SET archived_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
        nowIso(),
        nowIso(),
        taskId,
        req.user.id
    );

    res.json({ success: true });
});

app.post("/api/tasks/:id/restore", authMiddleware, (req, res) => {
    const taskId = Number(req.params.id);
    const task = getTaskForUser(taskId, req.user.id);

    if (!task) {
        return res.status(404).json({ message: "Task not found" });
    }

    run(
        `UPDATE tasks SET archived_at = NULL, updated_at = ? WHERE id = ? AND user_id = ?`,
        nowIso(),
        taskId,
        req.user.id
    );

    res.json({ success: true });
});

app.delete("/api/tasks/:id", authMiddleware, (req, res) => {
    const taskId = Number(req.params.id);
    const task = getTaskForUser(taskId, req.user.id);

    if (!task) {
        return res.status(404).json({ message: "Task not found" });
    }

    run("DELETE FROM tasks WHERE id = ? AND user_id = ?", taskId, req.user.id);
    res.json({ success: true });
});

app.put("/api/subtasks/:id", authMiddleware, (req, res) => {
    const subtaskId = Number(req.params.id);
    const subtask = get(
        `SELECT subtasks.*, tasks.user_id
     FROM subtasks
     JOIN tasks ON tasks.id = subtasks.task_id
     WHERE subtasks.id = ?`,
        subtaskId
    );

    if (!subtask || subtask.user_id !== req.user.id) {
        return res.status(404).json({ message: "Subtask not found" });
    }

    const title =
        req.body.title !== undefined ? String(req.body.title || "").trim() : subtask.title;

    if (!title) {
        return res.status(400).json({ message: "Subtask title is required" });
    }

    const isCompleted =
        req.body.isCompleted !== undefined ? Boolean(req.body.isCompleted) : Boolean(subtask.is_completed);

    run(
        `UPDATE subtasks
     SET title = ?, is_completed = ?, updated_at = ?
     WHERE id = ?`,
        title,
        isCompleted ? 1 : 0,
        nowIso(),
        subtaskId
    );

    res.json({ success: true });
});

app.get("/api/calendar", authMiddleware, (req, res) => {
    const month = String(req.query.month || "").trim();
    const tasks = fetchTasksForUser(req.user.id).filter((task) => task.deadline);

    if (!month) {
        return res.json(tasks);
    }

    const [year, monthNumber] = month.split("-").map(Number);

    if (!year || !monthNumber) {
        return res.status(400).json({ message: "Month must be in YYYY-MM format" });
    }

    const filtered = tasks.filter((task) => {
        const date = new Date(task.deadline);
        return date.getFullYear() === year && date.getMonth() === monthNumber - 1;
    });

    res.json(filtered);
});

app.get("/api/analytics", authMiddleware, (req, res) => {
    const activeTasks = fetchTasksForUser(req.user.id);
    const archivedTasks = fetchTasksForUser(req.user.id, { archived: true });

    const total = activeTasks.length;
    const completed = activeTasks.filter((task) => task.status === "done").length;
    const inProgress = activeTasks.filter((task) => task.status === "in progress").length;
    const todo = activeTasks.filter((task) => task.status === "todo").length;
    const overdue = activeTasks.filter(
        (task) => task.status !== "done" && getDeadlineStatus(task.deadline) === "expired"
    ).length;
    const dueToday = activeTasks.filter(
        (task) => task.status !== "done" && getDeadlineStatus(task.deadline) === "today"
    ).length;
    const highPriority = activeTasks.filter(
        (task) => task.status !== "done" && task.priority === "high"
    ).length;
    const recurringActive = activeTasks.filter((task) => task.recurringPattern !== "none").length;
    const subtaskTotal = activeTasks.reduce((sum, task) => sum + task.subtasks.length, 0);
    const subtaskCompleted = activeTasks.reduce(
        (sum, task) => sum + task.subtasks.filter((subtask) => subtask.isCompleted).length,
        0
    );
    const efficiency = total === 0 ? 0 : (completed / total) * 100;

    res.json({
        total,
        completed,
        inProgress,
        todo,
        overdue,
        dueToday,
        highPriority,
        archivedCount: archivedTasks.length,
        recurringActive,
        efficiency: Number(efficiency.toFixed(2)),
        byPriority: {
            low: activeTasks.filter((task) => task.priority === "low").length,
            medium: activeTasks.filter((task) => task.priority === "medium").length,
            high: activeTasks.filter((task) => task.priority === "high").length
        },
        subtasks: {
            total: subtaskTotal,
            completed: subtaskCompleted
        }
    });
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
