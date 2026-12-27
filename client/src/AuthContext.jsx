import { createContext, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api("/auth/me")
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const finish = (d) => {
    setToken(d.token);
    setUser(d.user);
  };
  const login = async (email, password) => finish(await api("/auth/login", { method: "POST", body: { email, password } }));
  const signup = async (name, email, password) =>
    finish(await api("/auth/signup", { method: "POST", body: { name, email, password } }));
  const logout = () => {
    setToken(null);
    setUser(null);
  };
  const saveProfile = async (payload) => {
    const d = await api("/auth/profile", { method: "PUT", body: payload });
    setUser(d.user);
    return d.user;
  };

  return <Ctx.Provider value={{ user, loading, login, signup, logout, saveProfile }}>{children}</Ctx.Provider>;
}
