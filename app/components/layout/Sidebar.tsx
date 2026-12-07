"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import toast from "react-hot-toast";

import {
  BriefcaseBusiness,
  FileText,
  GitCompareArrows,
  LogOut,
  Mail,
  Plus,
  Sparkles,
  UserRound,
} from "lucide-react";

import { logoutFromNext } from "@/app/features/portal/services/auth/authApi.js";

const menuItems = [
  { label: "Meu Currículo", href: "/dashboard", icon: FileText },
  {
    label: "Comparar com vaga",
    href: "/dashboard/compare",
    icon: GitCompareArrows,
  },
  { label: "Otimizar currículo", href: "/dashboard/optimize", icon: Sparkles },
  { label: "Carta de apresentação", href: "/dashboard/cover-letter", icon: Mail },
  { label: "Vagas", href: "/portal/jobs", icon: BriefcaseBusiness },
  {
    label: "Minhas Vagas",
    href: "/portal/dashboard",
    icon: BriefcaseBusiness,
  },
  { label: "Criar Nova Vaga", href: "/portal/create-job", icon: Plus },
  {
    label: "Minhas Candidaturas",
    href: "/portal/minhas-candidaturas",
    icon: FileText,
  },
  { label: "Perfil", href: "/portal/profile", icon: UserRound },
  { label: "Sair", href: "/portal/login", icon: LogOut },
];

function isRouteActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === href;
  if (href === "/portal/jobs") {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function logOut() {
    try {
      await logoutFromNext();
    } catch {
      toast.error("Não foi possível confirmar o encerramento da sessão.");
    }
    router.replace("/portal/login");
  }

  return (
    <nav aria-label="Menu principal" className="vn-sidebar">
      <div className="vn-sidebar__list">
        {menuItems.map((item) => {
          const isActive = isRouteActive(pathname, item.href);
          const Icon = item.icon;
          const className = `vn-nav-item ${isActive ? "vn-nav-item--active" : ""}`;
          const content = (
            <>
              <Icon
                aria-hidden="true"
                size={20}
                strokeWidth={1.8}
                className="vn-nav-item__icon"
              />
              <span className="vn-nav-item__label">{item.label}</span>
            </>
          );

          if (item.label === "Sair") {
            return (
              <button
                key={item.href}
                type="button"
                className={className}
                onClick={logOut}
              >
                {content}
              </button>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={className}
            >
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}