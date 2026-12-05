import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { OAUTH_MESSAGES } from "./oauthMessages.js";
import "../styles/auth/SocialLogin.css";

const NAMES = { google: "Google", github: "GitHub" };

/** Botões de login social. Sem provedor configurado no servidor, não aparece nada. */
export default function SocialLogin({ link = false }) {
  const [state, setState] = useState({ providers: [], linked: [] });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/oauth", { signal: controller.signal, credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (Array.isArray(data?.providers)) setState({ providers: data.providers, linked: data.linked ?? [] });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("oauth");
    if (!result || !Object.hasOwn(OAUTH_MESSAGES, result)) return;
    const show = result === "linked" ? toast.success : toast.error;
    show(OAUTH_MESSAGES[result], { id: `oauth-${result}` });
  }, []);

  if (!state.providers.length) return null;

  return (
    <div className="social-login">
      <p className="social-login__title">{link ? "Contas conectadas" : "ou"}</p>
      {state.providers.map((provider) => {
        if (link && state.linked.includes(provider)) {
          return <p key={provider} className="social-login__done">{NAMES[provider]} conectado ✓</p>;
        }
        const href = `/api/oauth/${provider}/start?${link ? "link=1" : "next=/portal/profile"}`;
        return (
          <a key={provider} className="social-login__button" href={href}>
            {link ? "Conectar" : "Entrar com"} {NAMES[provider]}
          </a>
        );
      })}
    </div>
  );
}
