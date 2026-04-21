import {
    formatDeadline,
    getDeadlineStatus,
    getTimeLeft,
    priorityLabels,
    recurringLabels,
    statusLabels
} from "../utils";

function TaskCard({
                      task,
                      archived = false,
                      onStatusChange,
                      onEdit,
                      onArchive,
                      onRestore,
                      onDelete,
                      onDeleteForever,
                      onToggleSubtask
                  }) {
    const deadlineStatus = getDeadlineStatus(task.deadline);
    const completedSubtasks = task.subtasks.filter((subtask) => subtask.isCompleted).length;

    return (
        <article className="task-card">
            <div className="task-card-top">
                <div>
                    <h3>{task.title}</h3>
                    <p className="task-description">{task.description || "Без опису"}</p>
                </div>

                <div className="task-badges">
                    <span className={`priority-chip ${task.priority}`}>{priorityLabels[task.priority]}</span>
                    <span className={`status-chip ${task.status.replace(" ", "-")}`}>
            {statusLabels[task.status]}
          </span>
                    {task.recurringPattern !== "none" && (
                        <span className="recurring-chip">
              {recurringLabels[task.recurringPattern]} x{task.recurringInterval}
            </span>
                    )}
                </div>
            </div>

            <div className="task-meta">
                <span>Дедлайн: {formatDeadline(task.deadline)}</span>
                {!archived && task.deadline && task.status !== "done" && (
                    <span className={`tag ${deadlineStatus || "normal"}`}>
            {deadlineStatus === "expired" && "Прострочено"}
                        {deadlineStatus === "today" && `Залишилось ${getTimeLeft(task.deadline)}`}
                        {deadlineStatus === "tomorrow" && "Дедлайн завтра"}
                        {deadlineStatus === "week" && `До дедлайну ${getTimeLeft(task.deadline)}`}
                        {!deadlineStatus && "Заплановано"}
          </span>
                )}
            </div>

            {(task.labels || []).length > 0 && (
                <div className="label-row">
                    {task.labels.map((label) => (
                        <span key={label} className="label-chip">
              #{label}
            </span>
                    ))}
                </div>
            )}

            {task.subtasks.length > 0 && (
                <div className="subtask-block">
                    <div className="subtask-summary">
                        <strong>Підзадачі</strong>
                        <span>
              {completedSubtasks}/{task.subtasks.length}
            </span>
                    </div>

                    <div className="subtask-list">
                        {task.subtasks.map((subtask) => (
                            <label key={subtask.id} className="subtask-item">
                                <input
                                    type="checkbox"
                                    checked={Boolean(subtask.isCompleted)}
                                    disabled={archived}
                                    onChange={() => onToggleSubtask?.(subtask)}
                                />
                                <span className={subtask.isCompleted ? "subtask-title done" : "subtask-title"}>
                  {subtask.title}
                </span>
                            </label>
                        ))}
                    </div>
                </div>
            )}

            <div className="task-actions">
                {!archived && (
                    <>
                        <button className="ghost-button" onClick={() => onStatusChange(task.id, "todo")}>
                            До роботи
                        </button>
                        <button className="ghost-button" onClick={() => onStatusChange(task.id, "in progress")}>
                            В процесі
                        </button>
                        <button className="success-button" onClick={() => onStatusChange(task.id, "done")}>
                            Виконано
                        </button>
                        <button className="ghost-button" onClick={() => onEdit(task)}>
                            Редагувати
                        </button>
                        <button className="warning-button" onClick={() => onArchive(task.id)}>
                            В архів
                        </button>
                        <button className="danger-button" onClick={() => onDelete(task)}>
                            Видалити
                        </button>
                    </>
                )}

                {archived && (
                    <>
                        <button className="ghost-button" onClick={() => onRestore(task.id)}>
                            Відновити
                        </button>
                        <button className="danger-button" onClick={() => onDeleteForever(task.id)}>
                            Видалити назавжди
                        </button>
                    </>
                )}
            </div>
        </article>
    );
}

export default TaskCard;