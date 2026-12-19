import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { callApi, errorMessage, SESSION_EXPIRED } from "./api.ts";
import { DiaryPage } from "./pages/DiaryPage.tsx";
import { DirectorPage } from "./pages/DirectorPage.tsx";
import { ListPage } from "./pages/ListPage.tsx";
import { ListsPage } from "./pages/ListsPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { MoviePage } from "./pages/MoviePage.tsx";
import { SearchPage } from "./pages/SearchPage.tsx";
import tmdbLogo from "./tmdb.svg";

type Session =
  | { status: "checking" }
  | { status: "guest" }
  | { status: "user"; username: string };

export function App() {
  const [session, setSession] = useState<Session>({ status: "checking" });

  useEffect(() => {
    const showLogin = () => setSession({ status: "guest" });
    window.addEventListener(SESSION_EXPIRED, showLogin);

    callApi<{ username: string }>("GET", "/auth/me")
      .then(({ username }) => setSession({ status: "user", username }))
      .catch(showLogin);

    return () => window.removeEventListener(SESSION_EXPIRED, showLogin);
  }, []);

  async function logOut() {
    try {
      await callApi("POST", "/auth/logout");
      setSession({ status: "guest" });
    } catch (err) {
      window.alert(`You are still logged in. ${errorMessage(err)}`);
    }
  }

  if (session.status === "checking") return null;

  if (session.status === "guest") {
    return (
      <LoginPage
        onLogin={(username) => setSession({ status: "user", username })}
      />
    );
  }

  return (
    <>
      <header className="site-header">
        <Link to="/" className="logo">
          ReelTaste
        </Link>
        <nav>
          <NavLink to="/">Search</NavLink>
          <NavLink to="/diary">Diary</NavLink>
          <NavLink to="/lists">Lists</NavLink>
        </nav>
        <div className="account">
          <span>{session.username}</span>
          <button type="button" className="link-button" onClick={() => void logOut()}>
            Log out
          </button>
        </div>
      </header>

      <main>
        <Routes>
          <Route path="/" element={<SearchPage />} />
          <Route path="/movies/:id" element={<MoviePage />} />
          <Route path="/diary" element={<DiaryPage />} />
          <Route path="/lists" element={<ListsPage />} />
          <Route path="/lists/:id" element={<ListPage />} />
          <Route path="/directors/:id" element={<DirectorPage />} />
          <Route path="*" element={<h1>Page not found</h1>} />
        </Routes>
      </main>

      <footer className="site-footer">
        <h2>Credits</h2>
        <a href="https://www.themoviedb.org">
          <img src={tmdbLogo} alt="TMDB" width="166" height="12" />
        </a>
        <p>
          This website uses TMDB and the TMDB APIs but is not endorsed,
          certified, or otherwise approved by TMDB. Ratings from{" "}
          <a href="https://grouplens.org/datasets/movielens/">MovieLens</a>.
        </p>
      </footer>
    </>
  );
}