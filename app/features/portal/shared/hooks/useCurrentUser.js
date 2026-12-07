import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "../navigation/router";

import { resolveAvatarUrl } from "../../services/profile/avatarUrl.js";
import { fetchUserProfile } from "../../services/profile/profileApi.js";

// Evento disparado pela página de perfil quando os dados ou a foto mudam.
export const PROFILE_UPDATED_EVENT = "profile:updated";

function readStoredUser() {
  try {
    const raw = localStorage.getItem("user");
    const stored = raw ? JSON.parse(raw) : null;

    return stored && typeof stored === "object"
      ? { ...stored, avatar_url: resolveAvatarUrl(stored.avatar_url) }
      : null;
  } catch {
    return null;
  }
}

/**
 * Devolve o usuário logado (ou null) com nome, e-mail e foto vindos do perfil
 * salvo no banco. Atualiza sozinho quando:
 *  - o usuário entra ou sai (o token muda e a rota muda);
 *  - o perfil é salvo ou a foto é trocada (evento "profile:updated");
 *  - outra aba entra ou sai da conta.
 */
export function useCurrentUser() {
  const location = useLocation();
  // Começa vazio, como no servidor, para a primeira renderização ser igual.
  const [user, setUser] = useState(/** @type {Record<string, any> | null} */ (null));
  const lastPath = useRef(undefined);

  useEffect(() => {
    // Só depois de montar o navegador mostra quem estava logado.
    queueMicrotask(() => {
      const stored = readStoredUser();
      if (stored) setUser((current) => current ?? stored);
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const profile = await fetchUserProfile();
      const personal = profile?.personal_data || {};

      setUser((current) => {
        const merged = {
          ...(current || {}),
          id: personal.id || current?.id,
          name: personal.name || current?.name || "",
          email: personal.email || current?.email || "",
          role: personal.role || current?.role,
          avatar_url: personal.avatar_url
            ? resolveAvatarUrl(personal.avatar_url)
            : null,
        };

        try {
          localStorage.setItem("user", JSON.stringify(merged));
        } catch {
          // Mantém a sessão na memória quando o armazenamento local não está disponível.
        }

        return merged;
      });
    } catch (error) {
      if (error?.status === 401) {
        setUser(null);
        try {
          localStorage.removeItem("user");
        } catch {
          // The server session remains the source of truth.
        }
      }
    }
  }, []);

  useEffect(() => {
    if (location.pathname !== lastPath.current) {
      lastPath.current = location.pathname;
      refresh();
    }
  }, [location.pathname, refresh]);

  useEffect(() => {
    function handleAuthChanged(event) {
      const updatedUser = event.detail;
      if (updatedUser && typeof updatedUser === "object") {
        setUser({
          ...updatedUser,
          avatar_url: resolveAvatarUrl(updatedUser.avatar_url),
        });
        return;
      }
      refresh();
    }

    function handleStorage(event) {
      if (event.key === "token" || event.key === "user" || event.key === null) {
        refresh();
      }
    }

    window.addEventListener(PROFILE_UPDATED_EVENT, refresh);
    window.addEventListener("auth:changed", handleAuthChanged);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener(PROFILE_UPDATED_EVENT, refresh);
      window.removeEventListener("auth:changed", handleAuthChanged);
      window.removeEventListener("storage", handleStorage);
    };
  }, [refresh]);

  return user;
}