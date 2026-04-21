export const statusLabels = {
    todo: "До роботи",
    "in progress": "В процесі",
    done: "Виконано"
};

export const priorityLabels = {
    low: "Низький",
    medium: "Середній",
    high: "Високий"
};

export const recurringLabels = {
    none: "Без повтору",
    daily: "Щодня",
    weekly: "Щотижня",
    monthly: "Щомісяця"
};

export const priorityWeight = {
    high: 3,
    medium: 2,
    low: 1
};

export function getDeadlineStatus(deadline) {
    if (!deadline) return null;

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const target = new Date(deadline);
    const targetDay = new Date(target);
    targetDay.setHours(0, 0, 0, 0);

    const diffDays = Math.round((targetDay - today) / (1000 * 60 * 60 * 24));

    if (target < now) return "expired";
    if (diffDays === 0) return "today";
    if (diffDays === 1) return "tomorrow";
    if (diffDays <= 7) return "week";

    return null;
}

export function getTimeLeft(deadline) {
    if (!deadline) return null;

    const diffMs = new Date(deadline) - new Date();

    if (diffMs <= 0) return "Час вийшов";

    const totalMinutes = Math.floor(diffMs / (1000 * 60));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;

    if (days > 0) return `${days} дн ${hours} год`;
    if (hours > 0) return `${hours} год ${minutes} хв`;
    return `${minutes} хв`;
}

export function formatDeadline(deadline) {
    if (!deadline) return "Без дедлайну";

    return new Date(deadline).toLocaleString("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

export function toInputDateTime(value) {
    if (!value) return "";

    const date = new Date(value);
    const timezoneOffset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
}

export function monthLabel(date) {
    return date.toLocaleDateString("uk-UA", {
        month: "long",
        year: "numeric"
    });
}

export function buildCalendarDays(date) {
    const start = new Date(date.getFullYear(), date.getMonth(), 1);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const firstDayIndex = (start.getDay() + 6) % 7;
    const totalCells = Math.ceil((firstDayIndex + end.getDate()) / 7) * 7;

    return Array.from({ length: totalCells }, (_, index) => {
        const cellDate = new Date(start);
        cellDate.setDate(index - firstDayIndex + 1);

        return {
            date: cellDate,
            isCurrentMonth: cellDate.getMonth() === date.getMonth(),
            isToday: cellDate.toDateString() === new Date().toDateString()
        };
    });
}

export function normalizeAnalytics(data) {
    return {
        ...data,
        byPriority: {
            low: data?.byPriority?.low || 0,
            medium: data?.byPriority?.medium || 0,
            high: data?.byPriority?.high || 0
        },
        subtasks: {
            total: data?.subtasks?.total || 0,
            completed: data?.subtasks?.completed || 0
        }
    };
}

export function taskFormFromTask(task) {
    return {
        title: task?.title || "",
        description: task?.description || "",
        priority: task?.priority || "medium",
        status: task?.status || "todo",
        deadline: toInputDateTime(task?.deadline),
        labelsInput: (task?.labels || []).join(", "),
        recurringPattern: task?.recurringPattern || "none",
        recurringInterval: String(task?.recurringInterval || 1),
        subtasks:
            task?.subtasks?.map((subtask) => ({
                id: subtask.id,
                title: subtask.title,
                isCompleted: Boolean(subtask.isCompleted)
            })) || []
    };
}

export function emptyTaskForm() {
    return {
        title: "",
        description: "",
        priority: "medium",
        status: "todo",
        deadline: "",
        labelsInput: "",
        recurringPattern: "none",
        recurringInterval: "1",
        subtasks: []
    };
}