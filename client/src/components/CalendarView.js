import { buildCalendarDays, formatDeadline, getDeadlineStatus, monthLabel } from "../utils";

const weekDays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

function CalendarView({ calendarDate, onNavigate, tasks, onEditTask }) {
    const days = buildCalendarDays(calendarDate);

    return (
        <section className="panel calendar-panel">
            <div className="calendar-header">
                <div>
                    <p className="page-caption">Календар дедлайнів</p>
                    <h3>{monthLabel(calendarDate)}</h3>
                </div>

                <div className="calendar-actions">
                    <button className="ghost-button" onClick={() => onNavigate(-1)}>
                        Попередній
                    </button>
                    <button className="ghost-button" onClick={() => onNavigate(0)}>
                        Сьогодні
                    </button>
                    <button className="ghost-button" onClick={() => onNavigate(1)}>
                        Наступний
                    </button>
                </div>
            </div>

            <div className="calendar-grid week-days">
                {weekDays.map((day) => (
                    <div key={day} className="calendar-weekday">
                        {day}
                    </div>
                ))}
            </div>

            <div className="calendar-grid">
                {days.map((day) => {
                    const dayTasks = tasks.filter((task) => {
                        if (!task.deadline) return false;

                        const deadline = new Date(task.deadline);
                        return deadline.toDateString() === day.date.toDateString();
                    });

                    return (
                        <div
                            key={day.date.toISOString()}
                            className={
                                day.isCurrentMonth
                                    ? day.isToday
                                        ? "calendar-cell today"
                                        : "calendar-cell"
                                    : "calendar-cell muted-day"
                            }
                        >
                            <div className="calendar-day-number">{day.date.getDate()}</div>

                            <div className="calendar-task-list">
                                {dayTasks.map((task) => (
                                    <button
                                        key={task.id}
                                        className={`calendar-task-pill ${getDeadlineStatus(task.deadline) || "normal"}`}
                                        onClick={() => onEditTask(task)}
                                    >
                                        <span>{task.title}</span>
                                        <small>{formatDeadline(task.deadline).slice(0, 16)}</small>
                                    </button>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

export default CalendarView;