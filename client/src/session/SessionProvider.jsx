import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { refreshSession } from "../api/client.js";
import { forgetLastUser, readLastUser, rememberLastUser } from "../offline/store.js";

const SessionContext = createContext(null);

function applyUser(user, offline) {
  if (user) rememberLastUser(user);
  else forgetLastUser();
  return { status: "ready", user, offline: Boolean(offline) };
}

export function SessionProvider({ children }) {
  const [state, setState] = useState(() => {
    const cached = readLastUser();
    return cached ? applyUser(cached, false) : { status: "loading", user: null, offline: false };
  });

  useEffect(() => {
    let active = true;
    refreshSession()
      .then((user) => {
        if (active) setState(applyUser(user, false));
      })
      .catch(() => {
        if (!active) return;
        const cached = readLastUser();
        if (cached) setState(applyUser(cached, true));
        else setState({ status: "error", user: null, offline: true });
      });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      setUser(user) {
        setState(applyUser(user, false));
      },
      async retry() {
        setState({ status: "loading", user: null, offline: false });
        try {
          const user = await refreshSession();
          setState(applyUser(user, false));
        } catch {
          const cached = readLastUser();
          if (cached) setState(applyUser(cached, true));
          else setState({ status: "error", user: null, offline: true });
        }
      },
    }),
    [state],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Сессия не подключена");
  return value;
}
