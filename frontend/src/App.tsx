import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { callApi, SESSION_EXPIRED } from "./api.ts";
import { DiaryPage } from "./pages/DiaryPage.tsx";
import { DirectorPage } from "./pages/DirectorPage.tsx";
import { ListPage } from "./pages/ListPage.tsx";
import { ListsPage } from "./pages/ListsPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { MoviePage } from "./pages/MoviePage.tsx";
import { SearchPage } from "./pages/SearchPage.tsx";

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
    await callApi("POST", "/auth/logout");
    setSession({ status: "guest" });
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
          <button type="button" className="link-button" onClick={logOut}>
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
        This product uses the <a href="https://www.themoviedb.org">TMDB</a> API
        but is not endorsed or certified by TMDB. Ratings from{" "}
        <a href="https://grouplens.org/datasets/movielens/">MovieLens</a>.
      </footer>
    </>
  );
}