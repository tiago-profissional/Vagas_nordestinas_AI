import { useEffect, useState } from "react";
import { useNavigate } from "../shared/navigation/router";
import toast from "react-hot-toast";
import { createJobApi, getMyCompanyApi } from "../services/jobs/jobsApi.js";

import "../styles/admin/createjob.css";

const EMPTY_FORM = {
  title: "",
  company: "",
  city: "",
  state: "",
  work_mode: "remote",
  employment_type: "full_time",
  salary_min: "",
  salary_max: "",
  url: "",
  description: "",
};

export default function CreateJob({ onCancel }) {
  const navigate = useNavigate();

  const [form, setForm] = useState(EMPTY_FORM);

  const [submitting, setSubmitting] = useState(false);
  const [companyName, setCompanyName] = useState("");
  // Só quem é de uma empresa (e com a candidatura pelo portal disponível) vê a opção.
  const [canReceive, setCanReceive] = useState(false);
  const [acceptsApplications, setAcceptsApplications] = useState(true);

  // Quem é de uma empresa já começa com o nome dela no campo (continua editável: o nome
  // digitado em cada vaga é o que aparece na busca).
  useEffect(() => {
    let active = true;
    getMyCompanyApi()
      .then((result) => {
        const name = result?.company?.name || "";
        if (!active || !name) return;
        setCompanyName(name);
        setCanReceive(result?.portal_apply_available === true);
        setForm((prev) => (prev.company ? prev : { ...prev, company: name }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function setField(name, value) {
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  }

  function normalizeSalary(value) {
    if (value === "") {
      return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
  }

  async function createJob(payload) {
    return createJobApi(payload);
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (submitting) {
      return;
    }

    if (
      !form.title.trim() ||
      !form.company.trim() ||
      !form.city.trim() ||
      !form.state.trim()
    ) {
      toast.error("Preencha todos os campos obrigatórios (*)");
      return;
    }

    const salaryMin = normalizeSalary(form.salary_min);
    const salaryMax = normalizeSalary(form.salary_max);

    if (form.salary_min !== "" && salaryMin === null) {
      toast.error("O salário mínimo precisa ser um número.");
      return;
    }

    if (form.salary_max !== "" && salaryMax === null) {
      toast.error("O salário máximo precisa ser um número.");
      return;
    }

    if (
      salaryMin !== null &&
      salaryMax !== null &&
      salaryMin > salaryMax
    ) {
      toast.error(
        "O salário mínimo não pode ser maior que o salário máximo."
      );
      return;
    }

    const applyUrl = form.url.trim();

    if (applyUrl && !/^https?:\/\//i.test(applyUrl)) {
      toast.error(
        "O link de candidatura precisa começar com http:// ou https://"
      );
      return;
    }

    const payload = {
      title: form.title.trim(),
      company: form.company.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      work_mode: form.work_mode,
      employment_type: form.employment_type,
      salary_min: salaryMin,
      salary_max: salaryMax,
      description: form.description.trim(),
      // Só envia o link se foi preenchido
      ...(applyUrl ? { url: applyUrl } : {}),
      ...(canReceive ? { accepts_applications: acceptsApplications } : {}),
    };

    const loadingToast = toast.loading("Publicando vaga...");

    try {
      setSubmitting(true);

      const createdJob = await createJob(payload);
      toast.dismiss(loadingToast);

      toast.success(
        `Vaga "${createdJob?.title || form.title}" publicada com sucesso!`
      );

      setForm(EMPTY_FORM);

      setTimeout(() => {
        if (typeof onCancel === "function") {
          onCancel();
        } else {
          navigate("/dashboard");
        }
      }, 700);
    } catch (error) {
      toast.dismiss(loadingToast);

      if (
        error instanceof TypeError &&
        error.message === "Failed to fetch"
      ) {
        toast.error(
          "Não foi possível acessar o servidor do portal. Tente novamente."
        );
        return;
      }

      toast.error(error?.message || "Erro ao criar vaga");
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancel() {
    if (typeof onCancel === "function") {
      onCancel();
      return;
    }

    navigate("/dashboard");
  }

  return (
    <>
      <div className="cj-page">
        <div className="cj-card">
          <h2 className="cj-title">Cadastrar Vaga</h2>

          <form className="cj-form" onSubmit={handleSubmit}>
            <div className="cj-grid">
              <div className="cj-field">
                <label className="cj-label">Título*</label>

                <input
                  className="cj-input"
                  value={form.title}
                  onChange={(e) =>
                    setField("title", e.target.value)
                  }
                  placeholder="Ex: Auxiliar administrativo"
                  required
                />
              </div>

              <div className="cj-field">
                <label className="cj-label">Empresa*</label>

                <input
                  className="cj-input"
                  value={form.company}
                  onChange={(e) =>
                    setField("company", e.target.value)
                  }
                  placeholder="Ex: Minha empresa"
                  required
                />
                {companyName && (
                  <small>
                    Esta vaga fica na empresa {companyName}, e todos os membros dela podem gerenciá-la.
                  </small>
                )}
              </div>

              <div className="cj-field">
                <label className="cj-label">Cidade*</label>

                <input
                  className="cj-input"
                  value={form.city}
                  onChange={(e) =>
                    setField("city", e.target.value)
                  }
                  placeholder="Ex: Recife"
                  required
                />
              </div>

              <div className="cj-field">
                <label className="cj-label">Estado*</label>

                <input
                  className="cj-input"
                  value={form.state}
                  onChange={(e) =>
                    setField("state", e.target.value)
                  }
                  placeholder="Ex: CE"
                  required
                />
              </div>

              <div className="cj-field">
                <label className="cj-label">Modalidade*</label>

                <select
                  className="cj-input"
                  value={form.work_mode}
                  onChange={(e) =>
                    setField("work_mode", e.target.value)
                  }
                >
                  <option value="remote">Remoto</option>
                  <option value="onsite">Presencial</option>
                  <option value="hybrid">Híbrido</option>
                </select>
              </div>

              <div className="cj-field">
                <label className="cj-label">Tipo de contrato*</label>

                <select
                  className="cj-input"
                  value={form.employment_type}
                  onChange={(e) =>
                    setField("employment_type", e.target.value)
                  }
                >
                  <option value="full_time">Tempo integral</option>
                  <option value="part_time">Meio período</option>
                  <option value="pj">PJ</option>
                  <option value="internship">Estágio</option>
                </select>
              </div>

              <div className="cj-field">
                <label className="cj-label">Salário mín. (R$)</label>

                <input
                  className="cj-input"
                  type="number"
                  min="0"
                  value={form.salary_min}
                  onChange={(e) =>
                    setField("salary_min", e.target.value)
                  }
                  placeholder="5000"
                />
              </div>

              <div className="cj-field">
                <label className="cj-label">Salário máx. (R$)</label>

                <input
                  className="cj-input"
                  type="number"
                  min="0"
                  value={form.salary_max}
                  onChange={(e) =>
                    setField("salary_max", e.target.value)
                  }
                  placeholder="7000"
                />
              </div>

              <div className="cj-field cj-field-full">
                <label className="cj-label">
                  Link para candidatura (opcional)
                </label>

                <input
                  className="cj-input"
                  type="url"
                  value={form.url}
                  onChange={(e) =>
                    setField("url", e.target.value)
                  }
                  placeholder="https://empresa.com/vagas/123"
                />
              </div>

              {canReceive && (
                <div className="cj-field cj-field-full">
                  <label className="cj-check">
                    <input
                      type="checkbox"
                      checked={acceptsApplications}
                      onChange={(e) => setAcceptsApplications(e.target.checked)}
                    />
                    <span>Receber candidaturas pelo portal</span>
                  </label>
                  <small>
                    Quem se candidatar envia, com autorização, uma cópia do currículo confirmado à empresa{" "}
                    {companyName}. Dá para desligar quando quiser; o link acima, se houver, continua aparecendo.
                  </small>
                </div>
              )}

              <div className="cj-field cj-field-full">
                <label className="cj-label">Descrição</label>

                <textarea
                  className="cj-textarea"
                  value={form.description}
                  onChange={(e) =>
                    setField("description", e.target.value)
                  }
                  placeholder="Detalhes da vaga..."
                  rows={5}
                />
              </div>
            </div>

            <div className="cj-actions">
              <button
                type="button"
                className="cj-btn cj-btn-ghost"
                onClick={handleCancel}
                disabled={submitting}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="cj-btn cj-btn-primary"
                disabled={submitting}
              >
                {submitting ? "Publicando..." : "Publicar Vaga"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}