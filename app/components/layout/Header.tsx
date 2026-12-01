"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import toast from "react-hot-toast";

import "@/app/features/portal/styles/shared/Header.css";
import { useCurrentUser } from "@/app/features/portal/shared/hooks/useCurrentUser.js";
import { resolveAvatarUrl } from "@/app/features/portal/services/profile/avatarUrl.js";
import { logoutFromNext } from "@/app/features/portal/services/auth/authApi.js";

type PortalUser = {
  name?: string;
  email?: string;
  role?: string;
  avatar_url?: string | null;
};

type HeaderProps = {
  userName?: string;
  userPhoto?: string | null;
  onMenuClick?: () => void;
};

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function UserAvatar({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl: string;
}) {
  const [failedUrl, setFailedUrl] = useState("");

  return (
    <span className="vne-header__avatar" aria-hidden="true">
      {avatarUrl && failedUrl !== avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={avatarUrl}
          src={avatarUrl}
          alt=""
          onError={() => setFailedUrl(avatarUrl)}
        />
      ) : (
        getInitials(name)
      )}
    </span>
  );
}

export default function Header({
  userName,
  userPhoto,
  onMenuClick,
}: HeaderProps) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const user = useCurrentUser() as PortalUser | null;
  const displayName = user?.name || userName || "Minha conta";
  const firstName = displayName.split(/\s+/)[0];
  const avatarUrl = resolveAvatarUrl(user?.avatar_url || userPhoto || "");
  const isRecruiter = user?.role === "recruiter" || user?.role === "admin";
  const isAdmin = user?.role === "admin";
  const supportPath = isAdmin ? "/portal/tickets" : "/portal/relatar-problema";
  const homeActive =
    pathname === "/portal" ||
    pathname === "/portal/" ||
    pathname === "/portal/jobs" ||
    pathname.startsWith("/portal/jobs/");
  const dashboardActive =
    pathname === "/portal/dashboard" ||
    pathname.startsWith("/portal/create-job") ||
    pathname.startsWith("/portal/edit-job");
  const aiResumeActive =
    pathname === "/dashboard" || pathname.startsWith("/dashboard/");

  function closeMenus() {
    setMenuOpen(false);
    setAccountOpen(false);
  }

  async function handleLogout() {
    try {
      await logoutFromNext();
    } catch {
      toast.error("Não foi possível confirmar o encerramento da sessão.");
    }
    closeMenus();
    router.replace("/portal/login");
  }

  useEffect(() => {
    if (!accountOpen) return;

    function handleClick(event: MouseEvent) {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target as Node)
      ) {
        setAccountOpen(false);
      }
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setAccountOpen(false);
    }

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [accountOpen]);

  function menuLinkClass(active: boolean) {
    return `vne-header__nav-link ${active ? "active" : ""}`;
  }

  return (
    <header className="vne-header">
      <div className="vne-header__container">
        <Link
          href="/portal"
          className="vne-header__logo"
          onClick={closeMenus}
          aria-label="Vagas Nordestinas — página inicial"
        >
          <Image
            src="/logo-vagas-nordestinas.png"
            alt="Vagas Nordestinas"
            width={180}
            height={72}
            priority
            className="vne-header__logo-image"
            style={{ width: "100%", height: "100%" }}
          />
        </Link>

        <nav
          id="menu-principal"
          className={`vne-header__nav ${menuOpen ? "is-open" : ""}`}
          aria-label="Navegação principal"
        >
          <Link
            href="/portal/jobs"
            className={menuLinkClass(homeActive)}
            onClick={closeMenus}
          >
            Vagas
          </Link>

          {isRecruiter && (
            <Link
              href="/portal/dashboard"
              className={menuLinkClass(dashboardActive)}
              onClick={closeMenus}
            >
              Dashboard
            </Link>
          )}

          <Link
            href="/dashboard"
            className={menuLinkClass(aiResumeActive)}
            onClick={closeMenus}
          >
            AI Resume
          </Link>

          <div className="vne-header__mobile-icons">
            <Link
              href="/portal/jobs"
              className="vne-header__mobile-search"
              onClick={closeMenus}
            >
              <span aria-hidden="true">⌕</span>
              Buscar vagas
            </Link>

            {onMenuClick && (
              <button
                type="button"
                onClick={() => {
                  closeMenus();
                  onMenuClick();
                }}
              >
                Menu do painel
              </button>
            )}

            {user ? (
              <>
                <Link
                  href="/portal/profile"
                  className="vne-header__mobile-user"
                  onClick={closeMenus}
                >
                  <UserAvatar name={displayName} avatarUrl={avatarUrl} />
                  <span>{displayName}</span>
                </Link>
                <Link
                  href="/portal/minhas-candidaturas"
                  className="vne-header__mobile-login"
                  onClick={closeMenus}
                >
                  Minhas Candidaturas
                </Link>
                <Link
                  href={supportPath}
                  className="vne-header__mobile-login"
                  onClick={closeMenus}
                >
                  {isAdmin ? "Chamados de suporte" : "Relatar problema"}
                </Link>
                <button type="button" onClick={handleLogout}>
                  Sair
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/portal/login"
                  className="vne-header__mobile-login"
                  onClick={closeMenus}
                >
                  Entrar
                </Link>
                <Link
                  href="/portal/signup"
                  className="vne-header__mobile-signup"
                  onClick={closeMenus}
                >
                  Criar conta
                </Link>
              </>
            )}
          </div>
        </nav>

        <div className="vne-header__actions">
          <Link
            href="/portal/jobs"
            className="vne-header__icon-btn"
            aria-label="Buscar vagas"
          >
            <span aria-hidden="true">⌕</span>
          </Link>

          {user ? (
            <div className="vne-header__account" ref={accountRef}>
              <button
                type="button"
                className="vne-header__account-btn"
                onClick={() => setAccountOpen((current) => !current)}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                aria-label={`Menu da conta de ${displayName}`}
              >
                <UserAvatar name={displayName} avatarUrl={avatarUrl} />
                <span className="vne-header__account-name">{firstName}</span>
              </button>

              {accountOpen && (
                <div className="vne-header__account-menu" role="menu">
                  <div className="vne-header__account-info">
                    <strong>{displayName}</strong>
                    {user.email && <span>{user.email}</span>}
                  </div>
                  <Link
                    href="/portal/profile"
                    className="vne-header__account-item"
                    role="menuitem"
                    onClick={closeMenus}
                  >
                    Meu perfil
                  </Link>
                  <Link
                    href="/portal/minhas-candidaturas"
                    className="vne-header__account-item"
                    role="menuitem"
                    onClick={closeMenus}
                  >
                    Minhas candidaturas
                  </Link>
                  {isAdmin && (
                    <Link
                      href="/portal/admin/users"
                      className="vne-header__account-item"
                      role="menuitem"
                      onClick={closeMenus}
                    >
                      Gerenciar usuários
                    </Link>
                  )}
                  <Link
                    href={supportPath}
                    className="vne-header__account-item"
                    role="menuitem"
                    onClick={closeMenus}
                  >
                    {isAdmin ? "Chamados de suporte" : "Relatar problema"}
                  </Link>
                  <button
                    type="button"
                    className="vne-header__account-item"
                    role="menuitem"
                    onClick={handleLogout}
                  >
                    Sair
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link
                href="/portal/login"
                className="vne-header__login-btn"
                onClick={closeMenus}
              >
                Entrar
              </Link>
              <Link
                href="/portal/signup"
                className="vne-header__signup-btn"
                onClick={closeMenus}
              >
                Criar conta
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className={`vne-header__hamburger ${menuOpen ? "is-active" : ""}`}
          onClick={() => setMenuOpen((current) => !current)}
          aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
          aria-expanded={menuOpen}
          aria-controls="menu-principal"
        >
          <Image src="/menu_hamburger.svg" alt="" width={24} height={24} />
        </button>
      </div>
    </header>
  );
}
