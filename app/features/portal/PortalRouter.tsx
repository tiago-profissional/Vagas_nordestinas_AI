"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import About from "./shared/About.jsx";
import AdminUsers from "./admin/AdminUsers.jsx";
import AiResume from "./resume/AiResume.jsx";
import CreateJob from "./jobs/CreateJob.jsx";
import DashboardJobs from "./jobs/dashboard.jsx";
import EditJob from "./jobs/EditJob.jsx";
import Footer from "./shared/Footer.jsx";
import Headers from "./shared/Headers.jsx";
import ForgotPassword from "./auth/ForgotPassword.jsx";
import Home from "./jobs/Home.jsx";
import Login from "./auth/Login.jsx";
import MinhasCandidaturas from "./profile/applications/MyApplications.jsx";
import NotFound from "./shared/NotFound.jsx";
import Profile from "./profile/Profile.jsx";
import RelatarProblema from "./support/relatar-problema/RelatarProblema";
import SupportWidget from "./support/SupportWidget.jsx";
import Tickets from "./support/TicketsPage";
import Signup from "./auth/Signup.jsx";
import TermsUseScreen from "./legal/TermsUseScreen.jsx";
import PrivacyPolicyScreen from "./legal/PrivacyPolicyScreen.jsx";
import ResetPassword from "./auth/ResetPassword.jsx";
import ToastProvider from "./shared/ToastProvider.jsx";
import { Navigate, useNavigate } from "./shared/navigation/router";
import { fetchJobs } from "./services/jobs/jobsApi.js";
import { fetchAuthSession } from "./services/auth/authApi.js";

type PortalUser = {
  role?: string;
  [key: string]: unknown;
};

export default function PortalRouter() {
  const navigate = useNavigate();
  const pathname = usePathname().replace(/^\/portal/, "") || "/";
  const [user, setUser] = useState<PortalUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [jobs, setJobs] = useState<unknown[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [errorJobs, setErrorJobs] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let latestRequest = 0;

    async function syncUser() {
      const requestId = ++latestRequest;
      setAuthReady(false);
      try {
        const session = await fetchAuthSession();
        if (!active || requestId !== latestRequest) return;
        const sessionUser =
          session?.user &&
          typeof session.user === "object" &&
          !Array.isArray(session.user)
            ? (session.user as PortalUser)
            : null;
        setUser(sessionUser);
        try {
          if (sessionUser) {
            localStorage.setItem("user", JSON.stringify(sessionUser));
          } else {
            localStorage.removeItem("user");
          }
          localStorage.removeItem("token");
        } catch {
          // Server-side session verification does not depend on local storage.
        }
      } catch {
        if (!active || requestId !== latestRequest) return;
        setUser(null);
        try {
          localStorage.removeItem("user");
          localStorage.removeItem("token");
        } catch {
          // Server-side session verification does not depend on local storage.
        }
      } finally {
        if (active && requestId === latestRequest) setAuthReady(true);
      }
    }

    void syncUser();
    window.addEventListener("auth:changed", syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      active = false;
      window.removeEventListener("auth:changed", syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, []);

  const isJobsPage = pathname === "/" || pathname === "/jobs" || /^\/jobs\/[^/]+$/.test(pathname);

  useEffect(() => {
    if (!isJobsPage) return;

    const controller = new AbortController();
    async function loadJobs() {
      setLoadingJobs(true);
      setErrorJobs(null);
      try {
        setJobs(await fetchJobs({ signal: controller.signal }));
      } catch (error) {
        if (controller.signal.aborted) return;
        setJobs([]);
        setErrorJobs(error instanceof Error ? error.message : "Erro ao carregar vagas");
      } finally {
        if (!controller.signal.aborted) setLoadingJobs(false);
      }
    }

    void loadJobs();
    return () => controller.abort();
  }, [isJobsPage]);

  let page: ReactNode;
  let requiredRoles: string[] | null = null;
  let protectedRoute = false;

  if (pathname === "/" || pathname === "/jobs" || /^\/jobs\/[^/]+$/.test(pathname)) {
    page = <Home jobs={jobs} loadingJobs={loadingJobs} errorJobs={errorJobs} />;
  } else if (pathname === "/signup") {
    page = <Signup onSignup={setUser} />;
  } else if (pathname === "/login") {
    page = <Login onLogin={setUser} />;
  } else if (pathname === "/profile") {
    protectedRoute = true;
    page = <Profile />;
  } else if (pathname === "/user" || pathname === "/curriculo") {
    page = <Navigate to="/profile" replace />;
  } else if (pathname === "/minhas-candidaturas") {
    protectedRoute = true;
    page = <MinhasCandidaturas />;
  } else if (pathname === "/ai-resume") {
    page = <AiResume />;
  } else if (pathname === "/about") {
    page = <About />;
  } else if (pathname === "/forgot-password") {
    page = <ForgotPassword />;
  } else if (pathname === "/reset-password") {
    page = <ResetPassword />;
  } else if (pathname === "/relatar-problema") {
    page = <RelatarProblema />;
  } else if (pathname === "/support") {
    page = <Navigate to="/relatar-problema" replace />;
  } else if (pathname === "/footer") {
    page = (
      <>
        <Headers />
        <Footer />
      </>
    );
  } else if (pathname === "/termos-de-uso") {
    page = <TermsUseScreen />;
  } else if (pathname === "/politica-de-privacidade") {
    page = <PrivacyPolicyScreen />;
  } else if (pathname === "/dashboard") {
    protectedRoute = true;
    requiredRoles = ["recruiter", "admin"];
    page = <DashboardJobs />;
  } else if (pathname === "/create-job") {
    protectedRoute = true;
    requiredRoles = ["recruiter", "admin"];
    page = <CreateJob onCancel={() => navigate("/dashboard")} />;
  } else if (/^\/edit-job\/[^/]+$/.test(pathname)) {
    protectedRoute = true;
    requiredRoles = ["recruiter", "admin"];
    page = <EditJob />;
  } else if (pathname === "/admin") {
    page = <Navigate to="/admin/users" replace />;
  } else if (pathname === "/admin/users") {
    protectedRoute = true;
    requiredRoles = ["admin"];
    page = <AdminUsers />;
  } else if (pathname === "/tickets") {
    protectedRoute = true;
    requiredRoles = ["admin"];
    page = <Tickets />;
  } else {
    page = <NotFound />;
  }

  if (protectedRoute && !authReady) {
    page = <p role="status">Verificando sessão...</p>;
  } else if (protectedRoute && !user) {
    page = <Navigate to="/login" replace />;
  } else if (requiredRoles && user && !requiredRoles.includes(user.role || "")) {
    page = <Navigate to="/profile" replace />;
  }

  return (
    <>
      <ToastProvider />
      {page}
      <SupportWidget />
    </>
  );
}
