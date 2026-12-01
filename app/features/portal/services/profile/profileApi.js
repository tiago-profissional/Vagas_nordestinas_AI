import {
  clearLocalAuthUser,
  fetchAuthSession,
  hasAuthSession,
  requestNextAuth,
} from "../auth/authApi.js";

export async function ensureAuthToken() {
  return hasAuthSession();
}

async function usersRequest(path, options = {}) {
  const { method = "GET", body, signal } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const response = await fetch(`/api/users${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined || isFormData
        ? {}
        : { "Content-Type": "application/json" }),
    },
    ...(body === undefined
      ? {}
      : { body: isFormData ? body : JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.message || data?.error || "Não foi possível concluir a operação.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function fetchUserProfile() {
  const session = await fetchAuthSession();
  if (!session) {
    const error = new Error("Sessão inválida ou expirada.");
    error.status = 401;
    throw error;
  }
  return session.data;
}

export async function updateUserProfile(profileData) {
  const data = await requestNextAuth("profile", {
    method: "PUT",
    body: profileData,
  });
  return data.data;
}

export async function uploadUserAvatar(file) {
  const formData = new FormData();
  formData.append("avatar", file);
  return usersRequest("/profile/avatar", {
    method: "POST",
    body: formData,
  });
}

export async function deleteUserAccount() {
  const data = await usersRequest("/account", { method: "DELETE" });
  clearLocalAuthUser();
  return data;
}

export async function fetchAllUsersForAdmin() {
  const response = await usersRequest("/admin/all");
  return response.users;
}

export async function changeUserRoleByAdmin(userId, newRole) {
  return usersRequest(`/admin/role/${encodeURIComponent(String(userId))}`, {
    method: "PATCH",
    body: { role: newRole },
  });
}
