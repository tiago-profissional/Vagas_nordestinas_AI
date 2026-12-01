import { clearSharedSessionCookie } from "../../../../lib/portal";

export async function requestNextAuth(action, options = {}) {
  const { method = "GET", body, signal } = options;
  const response = await fetch(`/api/auth/${encodeURIComponent(action)}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.message || "Não foi possível concluir a solicitação.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function fetchAuthSession(options = {}) {
  try {
    return await requestNextAuth("session", options);
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function storeAuthUser(user) {
  try {
    localStorage.removeItem("token");
    localStorage.setItem("user", JSON.stringify(user));
  } catch {
    // The in-memory auth state still works when local storage is unavailable.
  }
  clearSharedSessionCookie();
  window.dispatchEvent(new CustomEvent("auth:changed", { detail: user }));
}

export function hasAuthSession() {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(localStorage.getItem("user") || localStorage.getItem("token"));
  } catch {
    return false;
  }
}

export function clearLocalAuthUser() {
  try {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
  } catch {
    // Continue clearing the legacy cookie and updating in-memory state.
  }
  clearSharedSessionCookie();
  window.dispatchEvent(new Event("auth:changed"));
}

export async function logoutFromNext() {
  try {
    await requestNextAuth("logout", { method: "POST" });
  } finally {
    clearLocalAuthUser();
  }
}
