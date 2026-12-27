const BASE = import.meta.env.VITE_API_URL || "/api";

export const getToken = () => localStorage.getItem("pr_token");
export const setToken = (t) => (t ? localStorage.setItem("pr_token", t) : localStorage.removeItem("pr_token"));

export async function api(path, { method = "GET", body, form } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: payload });
  } catch {
    throw new Error("Cannot reach the backend server. Make sure it is running on port 5000.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Something went wrong. Please try again.");
  return data;
}
