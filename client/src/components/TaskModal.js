import { recurringLabels } from "../utils";

function TaskModal({ isOpen, editingTask, form, setForm, isSaving, onClose, onSave }) {
    if (!isOpen) {
        return null;
    }

    const updateField = (key, value) => {
        setForm((current) => ({ ...current, [key]: value }));
    };

    const updateSubtask = (index, key, value) => {
        setForm((current) => ({
            ...current,
            subtasks: current.subtasks.map((subtask, subtaskIndex) =>
                subtaskIndex === index ? { ...subtask, [key]: value } : subtask
            )
        }));
    };

    const addSubtask = () => {
        setForm((current) => ({
            ...current,
            subtasks: [...current.subtasks, { title: "", isCompleted: false }]
        }));
    };

    const removeSubtask = (index) => {
        setForm((current) => ({
            ...current,
            subtasks: current.subtasks.filter((_, subtaskIndex) => subtaskIndex !== index)
        }));
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal modal-wide" onClick={(event) => event.stopPropagation()}>
                <div className="modal-header">
                    <div>
                        <p className="page-caption">Редактор задачі</p>
                        <h3>{editingTask ? "Оновити задачу" : "Створити задачу"}</h3>
                    </div>

                    <button className="icon-button" onClick={onClose}>
                        x
                    </button>
                </div>

                <div className="modal-body">
                    <label>
                        Назва
                        <input
                            value={form.title}
                            onChange={(event) => updateField("title", event.target.value)}
                            placeholder="Наприклад, підготувати план тижня"
                        />
                    </label>

                    <label>
                        Опис
                        <textarea
                            rows={4}
                            value={form.description}
                            onChange={(event) => updateField("description", event.target.value)}
                            placeholder="Контекст, деталі, примітки"
                        />
                    </label>

                    <div className="form-grid">
                        <label>
                            Пріоритет
                            <select
                                value={form.priority}
                                onChange={(event) => updateField("priority", event.target.value)}
                            >
                                <option value="low">Низький</option>
                                <option value="medium">Середній</option>
                                <option value="high">Високий</option>
                            </select>
                        </label>

                        <label>
                            Статус
                            <select
                                value={form.status}
                                onChange={(event) => updateField("status", event.target.value)}
                            >
                                <option value="todo">До роботи</option>
                                <option value="in progress">В процесі</option>
                                <option value="done">Виконано</option>
                            </select>
                        </label>
                    </div>

                    <div className="form-grid">
                        <label>
                            Дедлайн
                            <input
                                type="datetime-local"
                                value={form.deadline}
                                onChange={(event) => updateField("deadline", event.target.value)}
                            />
                        </label>

                        <label>
                            Мітки
                            <input
                                value={form.labelsInput}
                                onChange={(event) => updateField("labelsInput", event.target.value)}
                                placeholder="work, study, health"
                            />
                        </label>
                    </div>

                    <div className="form-grid">
                        <label>
                            Повторюваність
                            <select
                                value={form.recurringPattern}
                                onChange={(event) => updateField("recurringPattern", event.target.value)}
                            >
                                {Object.entries(recurringLabels).map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label>
                            Інтервал
                            <input
                                type="number"
                                min="1"
                                max="365"
                                value={form.recurringInterval}
                                onChange={(event) => updateField("recurringInterval", event.target.value)}
                                disabled={form.recurringPattern === "none"}
                            />
                        </label>
                    </div>

                    <div className="subtask-editor">
                        <div className="panel-header">
                            <h3>Підзадачі</h3>
                            <button className="ghost-button" onClick={addSubtask}>
                                Додати підзадачу
                            </button>
                        </div>

                        {form.subtasks.length === 0 ? (
                            <p className="muted">Тут можна розбити велику задачу на менші кроки.</p>
                        ) : (
                            <div className="subtask-editor-list">
                                {form.subtasks.map((subtask, index) => (
                                    <div key={`${subtask.id || "new"}-${index}`} className="subtask-row">
                                        <input
                                            value={subtask.title}
                                            onChange={(event) => updateSubtask(index, "title", event.target.value)}
                                            placeholder={`Підзадача ${index + 1}`}
                                        />

                                        <label className="subtask-check">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(subtask.isCompleted)}
                                                onChange={(event) =>
                                                    updateSubtask(index, "isCompleted", event.target.checked)
                                                }
                                            />
                                            Завершено
                                        </label>

                                        <button className="danger-button" onClick={() => removeSubtask(index)}>
                                            Прибрати
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="modal-actions">
                    <button className="ghost-button" onClick={onClose}>
                        Скасувати
                    </button>
                    <button className="primary-button" onClick={onSave} disabled={isSaving}>
                        {isSaving ? "Збереження..." : editingTask ? "Оновити" : "Створити"}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default TaskModal;