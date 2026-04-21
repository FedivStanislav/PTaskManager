function AuthScreen({
                        authMode,
                        authForm,
                        authError,
                        authLoading,
                        onChange,
                        onSubmit,
                        onToggleMode
                    }) {
    return (
        <div className="auth-screen">
            <div className="auth-card">
                <p className="brand-kicker">TaskFlow</p>
                <h1>{authMode === "login" ? "Вхід у робочу зону" : "Створи свій простір задач"}</h1>
                <p className="auth-copy">
                    Персональний task manager з календарем, підзадачами, повторюваними задачами та архівом.
                </p>

                {authError && <div className="alert">{authError}</div>}

                <form
                    className="auth-form"
                    onSubmit={(event) => {
                        event.preventDefault();
                        onSubmit();
                    }}
                >
                    {authMode === "register" && (
                        <label>
                            Ім'я
                            <input
                                value={authForm.name}
                                onChange={(event) => onChange("name", event.target.value)}
                                placeholder="Твоє ім'я"
                            />
                        </label>
                    )}

                    <label>
                        Email
                        <input
                            type="email"
                            value={authForm.email}
                            onChange={(event) => onChange("email", event.target.value)}
                            placeholder="name@example.com"
                        />
                    </label>

                    <label>
                        Пароль
                        <input
                            type="password"
                            value={authForm.password}
                            onChange={(event) => onChange("password", event.target.value)}
                            placeholder="Мінімум 6 символів"
                        />
                    </label>

                    <button className="primary-button auth-submit" type="submit" disabled={authLoading}>
                        {authLoading ? "Завантаження..." : authMode === "login" ? "Увійти" : "Зареєструватися"}
                    </button>
                </form>

                <button className="auth-toggle" onClick={onToggleMode}>
                    {authMode === "login"
                        ? "Ще немає акаунта? Створити"
                        : "Вже маєш акаунт? Увійти"}
                </button>
            </div>
        </div>
    );
}

export default AuthScreen;