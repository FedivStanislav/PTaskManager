const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// 🔥 база (поки масив)
let tasks = [
    {
        id: 1,
        title: "Вивчити Node.js",
        description: "Пройти базу",
        priority: "medium",
        deadline: "2026-04-10",
        status: "todo"
    },
    {
        id: 2,
        title: "Зробити проект",
        description: "React + Node",
        priority: "high",
        deadline: "2026-04-15",
        status: "in progress"
    }
];

// 🟢 отримати всі задачі
app.get("/api/tasks", (req, res) => {
    res.json(tasks);
});

// 🟢 додати задачу
app.post("/api/tasks", (req, res) => {
    const { title, description, priority, deadline } = req.body;

    if (!title) {
        return res.status(400).json({ message: "Title is required" });
    }

    const newTask = {
        id: Date.now(),
        title,
        description: description || "",
        priority: priority || "low",
        deadline: deadline || null,
        status: "todo"
    };

    tasks.push(newTask);
    res.json(newTask);
});

// 🟡 оновити статус
app.put("/api/tasks/:id", (req, res) => {
    const taskId = parseInt(req.params.id);
    const { status } = req.body;

    const task = tasks.find(t => t.id === taskId);

    if (!task) {
        return res.status(404).json({ message: "Task not found" });
    }

    task.status = status;
    res.json(task);
});

// 🔴 видалити задачу
app.delete("/api/tasks/:id", (req, res) => {
    const taskId = parseInt(req.params.id);

    const index = tasks.findIndex(t => t.id === taskId);

    if (index === -1) {
        return res.status(404).json({ message: "Task not found" });
    }

    const deletedTask = tasks.splice(index, 1);

    res.json(deletedTask);
});

// 📊 аналітика
app.get("/api/analytics", (req, res) => {
    const total = tasks.length;

    const completed = tasks.filter(t => t.status === "done").length;
    const inProgress = tasks.filter(t => t.status === "in progress").length;
    const todo = tasks.filter(t => t.status === "todo").length;

    const efficiency = total === 0 ? 0 : (completed / total) * 100;

    res.json({
        total,
        completed,
        inProgress,
        todo,
        efficiency: efficiency.toFixed(2)
    });
});

// 🚀 запуск сервера
const PORT = 5000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});