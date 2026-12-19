import { type FormEvent, useState } from "react";
import { callApi, errorMessage } from "../api.ts";

export function LoginPage({ onLogin }: { onLogin: (username: string) => void }) {
  const [isNew, setIsNew] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const user = await callApi<{ username: string }>(
        "POST",
        isNew ? "/auth/register" : "/auth/login",
        { username, password },
      );
      onLogin(user.username);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <main className="login">
      <h1 className="logo">ReelTaste</h1>
      <p>Keep a film diary. Find out what your taste looks like.</p>

      <form onSubmit={(event) => void submit(event)}>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            pattern="[A-Za-z0-9_]{3,30}"
            title="3 to 30 letters, numbers or underscores"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={isNew ? "new-password" : "current-password"}
            minLength={8}
            maxLength={128}
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit">{isNew ? "Create account" : "Log in"}</button>
      </form>

      <button
        type="button"
        className="link-button"
        onClick={() => {
          setIsNew(!isNew);
          setError("");
        }}
      >
        {isNew ? "I already have an account" : "Create an account"}
      </button>
    </main>
  );
}