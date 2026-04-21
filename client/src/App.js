import { useEffect, useState } from "react";
import axios from "axios";
import "./App.css";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  ResponsiveContainer
} from "recharts";
import AuthScreen from "./components/AuthScreen";
import CalendarView from "./components/CalendarView";
import TaskCard from "./components/TaskCard";
import TaskModal from "./components/TaskModal";
import {
  emptyTaskForm,
  formatDeadline,
  getDeadlineStatus,
  getTimeLeft,
  normalizeAnalytics,
  priorityWeight,
  taskFormFromTask
} from "./utils";

const API_BASE_URL = "http://localhost:5000/api";
const STORAGE_TOKEN_KEY = "taskflow-token";

const api = axios.create({
  baseURL: API_BASE_URL
});

const navigationItems = [
  { id: "dashboard", label: "Огляд" },
  { id: "tasks", label: "Задачі" },
  { id: "calendar", label: "Календар" },
  { id: "analytics", label: "Аналітика" },
  { id: "notifications", label: "Нагадування" },
  { id: "archived", label: "Архів" }
];

function App() {
  const [token, setToken] = useState(() => localStorage.getItem(STORAGE_TOKEN_KEY) || "");
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  const [tasks, setTasks] = useState([]);
  const [archivedTasks, setArchivedTasks] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [activeView, setActiveView] = useState("dashboard");
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [taskForm, setTaskForm] = useState(emptyTaskForm());

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("deadline");
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState(null);


  const authConfig = (overrideToken = token) => ({
    headers: {
      Authorization: `Bearer ${overrideToken}`
    }
  });

  const clearSession = () => {
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    setToken("");
    setUser(null);
    setTasks([]);
    setArchivedTasks([]);
    setAnalytics(null);
    setNotifications([]);
    setActiveView("dashboard");
  };

  const generateNotifications = (taskList) => {
    const list = [];

    taskList
        .filter((task) => task.status !== "done")
        .forEach((task) => {
          const deadlineStatus = getDeadlineStatus(task.deadline);

          if (deadlineStatus === "expired") {
            list.push({ type: "expired", text: `Прострочено: ${task.title}` });
          }

          if (deadlineStatus === "today") {
            list.push({ type: "today", text: `Сьогодні треба закрити: ${task.title}` });
          }

          if (deadlineStatus === "tomorrow") {
            list.push({ type: "tomorrow", text: `На завтра заплановано: ${task.title}` });
          }

          if (task.recurringPattern !== "none") {
            list.push({ type: "high", text: `Повторювана задача активна: ${task.title}` });
          }
        });

    setNotifications(list);
  };

  const loadAppData = async (overrideToken = token) => {
    const [activeTasksResponse, archivedTasksResponse, analyticsResponse] = await Promise.all([
      api.get("/tasks", authConfig(overrideToken)),
      api.get("/tasks?archived=true", authConfig(overrideToken)),
      api.get("/analytics", authConfig(overrideToken))
    ]);

    setTasks(activeTasksResponse.data);
    setArchivedTasks(archivedTasksResponse.data);
    setAnalytics(normalizeAnalytics(analyticsResponse.data));
    generateNotifications(activeTasksResponse.data);
  };

  useEffect(() => {
    let isCancelled = false;

    const bootstrap = async () => {
      if (!token) {
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setErrorMessage("");

      try {
        const meResponse = await api.get("/auth/me", authConfig(token));

        if (isCancelled) {
          return;
        }

        setUser(meResponse.data.user);
        await loadAppData(token);
      } catch (error) {
        if (isCancelled) {
          return;
        }

        clearSession();
        setAuthError("Сесія завершилась або недійсна. Увійди ще раз.");
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    bootstrap();

    return () => {
      isCancelled = true;
    };
  }, [token]);

  const handleAuthField = (key, value) => {
    setAuthForm((current) => ({ ...current, [key]: value }));
  };

  const handleAuthSubmit = async () => {
    setAuthLoading(true);
    setAuthError("");

    try {
      const endpoint = authMode === "login" ? "/auth/login" : "/auth/register";
      const payload =
          authMode === "login"
              ? { email: authForm.email, password: authForm.password }
              : authForm;

      const response = await api.post(endpoint, payload);

      localStorage.setItem(STORAGE_TOKEN_KEY, response.data.token);
      setToken(response.data.token);
      setUser(response.data.user);
      setAuthForm({ name: "", email: "", password: "" });
    } catch (error) {
      setAuthError(error.response?.data?.message || "Не вдалося виконати авторизацію.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (token) {
        await api.post("/auth/logout", {}, authConfig());
      }
    } catch (error) {
      // Session may already be invalid.
    } finally {
      clearSession();
    }
  };

  const refreshData = async () => {
    setIsLoading(true);
    setErrorMessage("");

    try {
      await loadAppData();
    } catch (error) {
      setErrorMessage("Не вдалося оновити дані. Перевір сервер або авторизацію.");
    } finally {
      setIsLoading(false);
    }
  };

  const askDeleteTask = (task) => {
    setTaskToDelete(task);
    setIsDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setTaskToDelete(null);
  };
  const confirmDeleteTask = async () => {
    if (!taskToDelete) {
      return;
    }

    try {
      await api.delete(`/tasks/${taskToDelete.id}`, authConfig());
      closeDeleteModal();
      await refreshData();
    } catch (error) {
      setErrorMessage("Не вдалося видалити задачу.");
    }
  };

  const openCreateModal = () => {
    setEditingTask(null);
    setTaskForm(emptyTaskForm());
    setIsModalOpen(true);
  };


  const startEdit = (task) => {
    setEditingTask(task);
    setTaskForm(taskFormFromTask(task));
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setEditingTask(null);
    setTaskForm(emptyTaskForm());
    setIsModalOpen(false);
  };

  const buildTaskPayload = () => ({
    title: taskForm.title.trim(),
    description: taskForm.description.trim(),
    priority: taskForm.priority,
    status: taskForm.status,
    deadline: taskForm.deadline ? new Date(taskForm.deadline).toISOString() : null,
    labels: taskForm.labelsInput
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    recurringPattern: taskForm.recurringPattern,
    recurringInterval: Number(taskForm.recurringInterval || 1),
    subtasks: taskForm.subtasks
        .map((subtask) => ({
          title: subtask.title.trim(),
          isCompleted: Boolean(subtask.isCompleted)
        }))
        .filter((subtask) => subtask.title)
  });

  const saveTask = async () => {
    if (!taskForm.title.trim()) {
      setErrorMessage("Назва задачі не може бути порожньою.");
      return;
    }

    setIsSaving(true);
    setErrorMessage("");

    try {
      const payload = buildTaskPayload();

      if (editingTask) {
        await api.put(`/tasks/${editingTask.id}`, payload, authConfig());
      } else {
        await api.post("/tasks", payload, authConfig());
      }

      closeModal();
      await refreshData();
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "Не вдалося зберегти задачу.");
    } finally {
      setIsSaving(false);
    }
  };

  const updateStatus = async (taskId, status) => {
    try {
      await api.put(`/tasks/${taskId}`, { status }, authConfig());
      await refreshData();
    } catch (error) {
      setErrorMessage("Не вдалося оновити статус задачі.");
    }
  };

  const archiveTask = async (taskId) => {
    try {
      await api.post(`/tasks/${taskId}/archive`, {}, authConfig());
      await refreshData();
    } catch (error) {
      setErrorMessage("Не вдалося перенести задачу в архів.");
    }
  };

  const restoreTask = async (taskId) => {
    try {
      await api.post(`/tasks/${taskId}/restore`, {}, authConfig());
      await refreshData();
    } catch (error) {
      setErrorMessage("Не вдалося відновити задачу.");
    }
  };
  const deleteTask = async (taskId) => {
    if (!window.confirm("Видалити задачу?")) {
      return;
    }

    try {
      await api.delete(`/tasks/${taskId}`, authConfig());
      await refreshData();
    } catch (error) {
      setErrorMessage("Не вдалося видалити задачу.");
    }
  };
  const deleteTaskForever = async (taskId) => {
    if (!window.confirm("Видалити задачу назавжди?")) {
      return;
    }

    try {
      await api.delete(`/tasks/${taskId}`, authConfig());
      await refreshData();
    } catch (error) {
      setErrorMessage("Не вдалося видалити задачу.");
    }
  };

  const toggleSubtask = async (subtask) => {
    try {
      await api.put(
          `/subtasks/${subtask.id}`,
          { isCompleted: !subtask.isCompleted },
          authConfig()
      );
      await refreshData();
    } catch (error) {
      setErrorMessage("Не вдалося оновити підзадачу.");
    }
  };

  const visibleTasks = tasks
      .filter((task) => {
        const haystack = [task.title, task.description, (task.labels || []).join(" ")]
            .join(" ")
            .toLowerCase();

        return haystack.includes(search.toLowerCase());
      })
      .filter((task) => {
        if (filter === "todo") return task.status === "todo";
        if (filter === "progress") return task.status === "in progress";
        if (filter === "done") return task.status === "done";
        if (filter === "overdue") return getDeadlineStatus(task.deadline) === "expired";
        if (filter === "recurring") return task.recurringPattern !== "none";
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "priority") return priorityWeight[b.priority] - priorityWeight[a.priority];
        if (sortBy === "title") return a.title.localeCompare(b.title, "uk");
        if (sortBy === "status") return a.status.localeCompare(b.status, "uk");
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline) - new Date(b.deadline);
      });

  const overdueTasks = tasks.filter(
      (task) => task.status !== "done" && getDeadlineStatus(task.deadline) === "expired"
  );

  const todayTasks = tasks.filter(
      (task) => task.status !== "done" && getDeadlineStatus(task.deadline) === "today"
  );

  const recurringTasks = tasks.filter((task) => task.recurringPattern !== "none");

  const completionRatio =
      analytics?.subtasks?.total > 0
          ? Math.round((analytics.subtasks.completed / analytics.subtasks.total) * 100)
          : 0;

  if (token && !user && isLoading) {
    return (
        <div className="auth-screen">
          <div className="auth-card">
            <p className="brand-kicker">TaskFlow</p>
            <h1>Відновлюємо сесію</h1>
            <p className="auth-copy">Підключаємо твій простір задач і перевіряємо авторизацію.</p>
          </div>
        </div>
    );
  }

  if (!token || !user) {
    return (
        <AuthScreen
            authMode={authMode}
            authForm={authForm}
            authError={authError}
            authLoading={authLoading}
            onChange={handleAuthField}
            onSubmit={handleAuthSubmit}
            onToggleMode={() => {
              setAuthMode((current) => (current === "login" ? "register" : "login"));
              setAuthError("");
            }}
        />
    );
  }

  return (
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand">
            <p className="brand-kicker"></p>
            <h1>Appexoft TaskManager</h1>
            <p className="brand-subtitle">
              {user.name} , у тебе під рукою задачі, підзадачі, календар, архів і своя особиста база.
            </p>
          </div>

          <nav className="sidebar-nav">
            {navigationItems.map((item) => (
                <button
                    key={item.id}
                    className={activeView === item.id ? "nav-link active" : "nav-link"}
                    onClick={() => setActiveView(item.id)}
                >
                  {item.label}
                </button>
            ))}
          </nav>

          <div className="sidebar-summary">
            <div className="summary-pill">
              <span>Активні</span>
              <strong>{tasks.filter((task) => task.status !== "done").length}</strong>
            </div>
            <div className="summary-pill">
              <span>Повтори</span>
              <strong>{recurringTasks.length}</strong>
            </div>
            <div className="summary-pill">
              <span>Архів</span>
              <strong>{archivedTasks.length}</strong>
            </div>
          </div>

          <button className="logout-button" onClick={handleLogout}>
            Вийти
          </button>
        </aside>

        <main className="main-content">
          <header className="page-header">
            <div>
              <p className="page-caption">Робоча зона</p>
              <h2>{navigationItems.find((item) => item.id === activeView)?.label || "TaskFlow"}</h2>
            </div>

            <button className="primary-button" onClick={openCreateModal}>
              Нова задача
            </button>
          </header>

          {errorMessage && <div className="alert">{errorMessage}</div>}

          {isLoading ? (
              <div className="panel empty-state">
                <h3>Оновлення даних...</h3>
                <p>Підтягуємо задачі, архів і статистику.</p>
              </div>
          ) : (
              <>
                {activeView === "dashboard" && (
                    <>
                      <section className="hero">
                        <div>
                          <p className="hero-kicker">Фокус на сьогодні</p>
                          <h3>Плануй день, закривай задачі та тримай дедлайни на відстані одного кліку.</h3>
                        </div>
                        <div className="hero-metrics">
                          <span>{todayTasks.length} на сьогодні</span>
                          <span>{overdueTasks.length} прострочено</span>
                          <span>{analytics?.archivedCount || 0} в архіві</span>
                        </div>
                      </section>

                      <section className="stats-grid">
                        <div className="stat-card">
                          <span>Всього активних: </span>
                          <strong>{analytics?.total || 0}</strong>
                        </div>
                        <div className="stat-card">
                          <span>Ефективність: </span>
                          <strong>{analytics?.efficiency || 0}%</strong>
                        </div>
                        <div className="stat-card">
                          <span>Підзадачі: </span>
                          <strong>
                            {analytics?.subtasks?.completed || 0}/{analytics?.subtasks?.total || 0}
                          </strong>
                        </div>
                        <div className="stat-card">
                          <span>Повторювані: </span>
                          <strong>{analytics?.recurringActive || 0}</strong>
                        </div>
                      </section>

                      <section className="dashboard-grid">
                        <div className="panel">
                          <div className="panel-header">
                            <h3>Найближчі дедлайни</h3>
                            <span>{todayTasks.length + overdueTasks.length}</span>
                          </div>

                          {[...overdueTasks, ...todayTasks].slice(0, 5).map((task) => (
                              <div key={task.id} className="mini-task">
                                <div>
                                  <strong>{task.title}</strong>
                                  <p>{formatDeadline(task.deadline)}</p>
                                </div>
                                <span className={`tag ${getDeadlineStatus(task.deadline) || "normal"}`}>
                          {getTimeLeft(task.deadline)}
                        </span>
                              </div>
                          ))}

                          {todayTasks.length + overdueTasks.length === 0 && (
                              <p className="muted">На зараз критичних дедлайнів немає.</p>
                          )}
                        </div>

                        <div className="panel">
                          <div className="panel-header">
                            <h3>Прогрес підзадач</h3>
                            <span>{completionRatio}%</span>
                          </div>

                          <div className="progress-track">
                            <div className="progress-value" style={{ width: `${completionRatio}%` }} />
                          </div>

                          <p className="muted">
                            {analytics?.subtasks?.completed || 0} з {analytics?.subtasks?.total || 0} підзадач уже закрито.
                          </p>
                        </div>
                      </section>
                    </>
                )}

                {activeView === "tasks" && (
                    <>
                      <section className="panel toolbar-panel">
                        <input
                            className="search"
                            placeholder="Пошук по назві, опису або мітках"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />

                        <div className="filters">
                          {[
                            ["all", "Усі"],
                            ["todo", "До роботи"],
                            ["progress", "В процесі"],
                            ["done", "Виконані"],
                            ["overdue", "Прострочені"],
                            ["recurring", "Recurring"]
                          ].map(([value, label]) => (
                              <button
                                  key={value}
                                  className={filter === value ? "filter-button active" : "filter-button"}
                                  onClick={() => setFilter(value)}
                              >
                                {label}
                              </button>
                          ))}
                        </div>

                        <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                          <option value="deadline">Сортувати за дедлайном</option>
                          <option value="priority">Сортувати за пріоритетом</option>
                          <option value="title">Сортувати за назвою</option>
                          <option value="status">Сортувати за статусом</option>
                        </select>
                      </section>

                      <section className="task-list">
                        {visibleTasks.length === 0 ? (
                            <div className="panel empty-state">
                              <h3>Нічого не знайдено</h3>
                              <p>Зміни фільтр або створи нову задачу.</p>
                            </div>
                        ) : (
                            visibleTasks.map((task) => (
                                <TaskCard
                                    key={task.id}
                                    task={task}
                                    onStatusChange={updateStatus}
                                    onEdit={startEdit}
                                    onArchive={archiveTask}
                                    onDelete={askDeleteTask}
                                    onToggleSubtask={toggleSubtask}
                                />
                            ))
                        )}
                      </section>
                    </>
                )}

                {activeView === "calendar" && (
                    <CalendarView
                        calendarDate={calendarDate}
                        onNavigate={(direction) => {
                          if (direction === 0) {
                            setCalendarDate(new Date());
                            return;
                          }

                          setCalendarDate(
                              new Date(calendarDate.getFullYear(), calendarDate.getMonth() + direction, 1)
                          );
                        }}
                        tasks={tasks}
                        onEditTask={startEdit}
                    />
                )}

                {activeView === "analytics" && analytics && (
                    <section className="analytics-layout">
                      <div className="panel">
                        <div className="panel-header">
                          <h3>Статуси задач</h3>
                          <span>{analytics.total} активних</span>
                        </div>

                        <div className="chart-box">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                                data={[
                                  { name: "Виконано", value: analytics.completed },
                                  { name: "В процесі", value: analytics.inProgress },
                                  { name: "До роботи", value: analytics.todo },
                                  { name: "Прострочено", value: analytics.overdue }
                                ]}
                            >
                              <XAxis dataKey="name" />
                              <YAxis allowDecimals={false} />
                              <Tooltip />
                              <Bar dataKey="value" radius={[10, 10, 0, 0]}>
                                <Cell fill="#1f8f5f" />
                                <Cell fill="#f0a202" />
                                <Cell fill="#205072" />
                                <Cell fill="#d7263d" />
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      <div className="panel">
                        <div className="panel-header">
                          <h3>Продуктивність</h3>
                          <span>{analytics.efficiency}%</span>
                        </div>

                        <div className="metric-list">
                          <div>
                            <span>Архівовано </span>
                            <strong>{analytics.archivedCount}</strong>
                          </div>
                          <div>
                            <span>Дедлайни сьогодні: </span>
                            <strong>{analytics.dueToday}</strong>
                          </div>
                          <div>
                            <span>Високий пріоритет: </span>
                            <strong>{analytics.highPriority}</strong>
                          </div>
                          <div>
                            <span>Повторювані: </span>
                            <strong>{analytics.recurringActive}</strong>
                          </div>
                          <div>
                            <span>Низький / Середній / Високий: </span>
                            <strong>
                              {analytics.byPriority.low} / {analytics.byPriority.medium} / {analytics.byPriority.high}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </section>
                )}

                {activeView === "notifications" && (
                    <section className="panel">
                      <div className="panel-header">
                        <h3>Нагадування</h3>
                        <span>{notifications.length}</span>
                      </div>

                      {notifications.length === 0 ? (
                          <p className="muted">Все спокійно. Критичних нагадувань немає.</p>
                      ) : (
                          <div className="notification-list">
                            {notifications.map((notification, index) => (
                                <div
                                    key={`${notification.text}-${index}`}
                                    className={`notification ${notification.type}`}
                                >
                                  {notification.text}
                                </div>
                            ))}
                          </div>
                      )}
                    </section>
                )}

                {activeView === "archived" && (
                    <section className="task-list">
                      {archivedTasks.length === 0 ? (
                          <div className="panel empty-state">
                            <h3>Архів порожній</h3>
                            <p>Тут з'являться задачі, які ти сховаєш із активної стрічки.</p>
                          </div>
                      ) : (
                          archivedTasks.map((task) => (
                              <TaskCard
                                  key={task.id}
                                  task={task}
                                  archived
                                  onRestore={restoreTask}
                                  onDeleteForever={deleteTaskForever}
                              />
                          ))
                      )}
                    </section>
                )}
              </>
          )}
        </main>

        <TaskModal
            isOpen={isModalOpen}
            editingTask={editingTask}
            form={taskForm}
            setForm={setTaskForm}
            isSaving={isSaving}
            onClose={closeModal}
            onSave={saveTask}
        />
        {isDeleteModalOpen && (
            <div className="modal-overlay" onClick={closeDeleteModal}>
              <div className="modal" onClick={(event) => event.stopPropagation()}>
                <div className="modal-header">
                  <div>
                    <p className="page-caption">Підтвердження</p>
                    <h3>Видалити задачу?</h3>
                  </div>
                </div>

                <div className="modal-body">
                  <p>
                    Ти дійсно хочеш видалити задачу
                    {taskToDelete ? ` "${taskToDelete.title}"` : ""}?
                  </p>
                </div>

                <div className="modal-actions">
                  <button className="ghost-button" onClick={closeDeleteModal}>
                    Скасувати
                  </button>
                  <button className="danger-button" onClick={confirmDeleteTask}>
                    Видалити
                  </button>
                </div>
              </div>
            </div>
        )}

      </div>
  );
}

export default App;
