import { useState } from "react";
import { Link, useNavigate } from "../shared/navigation/router";
import toast from "react-hot-toast";
import {
  requestNextAuth,
  storeAuthUser,
} from "../services/auth/authApi.js";
import Headers from "../shared/Headers.jsx";
import SocialLogin from "./SocialLogin.jsx";
import "../styles/auth/Signup.css";

function Login({ onLogin }) {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const clearFields = () => {
    setEmail("");
    setPassword("");
  };

  const handleLogin = async (e) => {
    e.preventDefault();

    if (!email || !password) {
      toast.error("Por favor, preencha e-mail e senha.");
      return;
    }

    setLoading(true);

    try {
      const data = await requestNextAuth("login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      if (!data?.user) {
        throw new Error("A API não retornou os dados da conta.");
      }

      storeAuthUser(data.user);
      onLogin?.(data.user);

      toast.success("Login realizado com sucesso!");
      clearFields();
      navigate(
        ["recruiter", "admin"].includes(data.user.role)
          ? "/dashboard"
          : "/profile"
      );
    } catch (error) {
      toast.error(error.message || "Não foi possível conectar ao servidor.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Headers />
      <div className="auth-page">
        <form className="auth-form-card" onSubmit={handleLogin}>
        <div className="auth-header">
          <h2 className="auth-title">Entrar</h2>
          <p className="auth-subtitle">Acesse sua conta</p>
          <div className="auth-underline"></div>
        </div>

        <div className="auth-inputs">
          <div className="auth-input-wrapper">
            <input
              className="auth-input"
              type="email"
              placeholder="E-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="auth-input-wrapper">
            <input
              className="auth-input"
              type="password"
              placeholder="Senha"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </div>

        <div className="auth-forgot-password">
          Esqueceu a senha?{" "}
          <Link to="/forgot-password">
            Clique aqui
          </Link>
        </div>

        <button
          type="submit"
          className="auth-main-submit"
          disabled={loading}
        >
          {loading ? "Aguarde..." : "Entrar"}
        </button>

        <SocialLogin />

        <p className="auth-bottom-text">
          Ainda não tem uma conta?{" "}
          <Link to="/signup" className="auth-bottom-link">
            Criar conta
          </Link>
        </p>
        </form>
      </div>
    </>
  );
}

export default Login;