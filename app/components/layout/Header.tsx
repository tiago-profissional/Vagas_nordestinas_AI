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

// Os mesmos itens do menu lateral do /dashboard. "also" = telas que fazem parte de cada um.
const RESUME_LINKS = [
  { href: "/dashboard", label: "Meu currículo", also: ["/dashboard/review", "/dashboard/versions", "/dashboard/profile"] },
  { href: "/dashboard/compare", label: "Comparar com vaga", also: ["/dashboard/compare-resume"] },
  { href: "/dashboard/optimize", label: "Otimizar currículo", also: [] as string[] },
  { href: "/dashboard/cover-letter", label: "Carta", also: [] as string[] },
];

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
  const [resumeOpen, setResumeOpen] = useState(false);
  const resumeRef = useRef<HTMLDivElement>(null);
  const resumeButtonRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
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
    pathname === "/portal/empresa" ||
    pathname.startsWith("/portal/create-job") ||
    pathname.startsWith("/portal/edit-job");
  const aiResumeActive =
    pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const isCurrent = (link: (typeof RESUME_LINKS)[number]) =>
    pathname === link.href || link.also.includes(pathname);

  function closeMenus() {
    setMenuOpen(false);
    setAccountOpen(false);
    setResumeOpen(false);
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

  // Menu do celular: o foco entra nele ao abrir e Esc devolve ao botão.
  useEffect(() => {
    if (!menuOpen) return;
    navRef.current?.querySelector("a")?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      hamburgerRef.current?.focus();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [menuOpen]);

  // Menu "AI Resume" (janelas estreitas): fecha ao clicar fora ou com Esc.
  useEffect(() => {
    if (!resumeOpen) return;
    function handleClick(event: MouseEvent) {
      if (!resumeRef.current?.contains(event.target as Node)) setResumeOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setResumeOpen(false);
      resumeButtonRef.current?.focus();
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [resumeOpen]);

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
          ref={navRef}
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

          {RESUME_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`${menuLinkClass(isCurrent(link))} is-resume`}
              aria-current={isCurrent(link) ? "page" : undefined}
              onClick={closeMenus}
            >
              {link.label}
            </Link>
          ))}

          {/* Quando os quatro não cabem na linha, o CSS troca os links por este menu. */}
          <div
            className="vne-header__group"
            ref={resumeRef}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setResumeOpen(false);
            }}
          >
            <button
              ref={resumeButtonRef}
              type="button"
              className={`${menuLinkClass(aiResumeActive)} vne-header__group-btn`}
              aria-expanded={resumeOpen}
              aria-controls="menu-ai-resume"
              onClick={() => setResumeOpen((current) => !current)}
            >
              AI Resume <span aria-hidden="true">▾</span>
            </button>
            {resumeOpen && (
              <ul id="menu-ai-resume" className="vne-header__group-menu">
                {RESUME_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className={`vne-header__account-item ${isCurrent(link) ? "active" : ""}`}
                      aria-current={isCurrent(link) ? "page" : undefined}
                      onClick={closeMenus}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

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
          ref={hamburgerRef}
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
