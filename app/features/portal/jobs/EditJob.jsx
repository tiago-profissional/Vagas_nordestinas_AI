import { useEffect, useState } from "react";
import { useParams, useNavigate } from "../shared/navigation/router";
import toast from "react-hot-toast";
import {
  getJobById,
  getJobsByUser,
  getMyCompanyApi,
  updateJobApi,
  deleteJobApi,
} from "../services/jobs/jobsApi";
import "../styles/admin/EditJob.css";
import JobSidebar from "./JobSidebar.jsx";
import JobSidebarSearch from "./JobSidebarSearch.jsx";
import DeleteModal from "./delete.jsx";

export default function EditJob() {
  const navigate = useNavigate();
  const { id } = useParams();

  const [jobs, setJobs] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");

  const [formData, setFormData] = useState({
    title: "",
    company: "",
    city: "",
    state: "",
    work_mode: "",
    employment_type: "",
    salary_min: "",
    salary_max: "",
    url: "",
    description: "",
  });

  const [canReceive, setCanReceive] = useState(false);
  const [companyLabel, setCompanyLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    async function loadJob() {
      try {
        setLoading(true);
        setError("");

        const [job, jobsResult, companyResult] = await (id
          ? Promise.all([getJobById(id), getJobsByUser(), getMyCompanyApi().catch(() => null)])
          : Promise.reject(new Error("ID da vaga não encontrado.")));
        // A opção só aparece em vaga de empresa, com a candidatura pelo portal disponível.
        setCanReceive(Boolean(job?.company_id) && companyResult?.portal_apply_available === true);
        setCompanyLabel(companyResult?.company?.name || "");

        setFormData({
          title: job?.title || "",
          company: job?.company || "",
          city: job?.city || "",
          state: job?.state || "",
          work_mode: job?.work_mode || "",
          employment_type: job?.employment_type || "",
          salary_min: job?.salary_min ?? "",
          salary_max: job?.salary_max ?? "",
          url: job?.url || "",
          description: job?.description || "",
          accepts_applications: job?.accepts_applications === true,
        });

        setJobs(jobsResult.data);
      } catch (error) {
        toast.error(error.message || "Erro ao carregar vaga.");
        setError(error.message || "Erro ao carregar vaga.");
      } finally {
        setLoading(false);
      }
    }

    loadJob();
  }, [id]);

  function handleChange(e) {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (!formData.title || !formData.company || !formData.city || !formData.state) {
      toast.error("Preencha os campos obrigatórios.");
      setError("Preencha os campos obrigatórios.");
      return;
    }

    const loadingToast = toast.loading("Salvando alterações...");

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      await updateJobApi(id, formData);

      toast.dismiss(loadingToast);
      toast.success("Vaga atualizada com sucesso!");
      setSuccess("Vaga atualizada com sucesso!");

      setTimeout(() => {
        navigate("/dashboard");
      }, 1200);
    } catch (error) {
      toast.dismiss(loadingToast);
      const message = error?.message || "Erro ao atualizar vaga.";
      toast.error(message);
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    const loadingToast = toast.loading("Deletando vaga...");

    try {
      setDeleting(true);
      setError("");
      setSuccess("");

      await deleteJobApi(id);

      toast.dismiss(loadingToast);
      toast.success("Vaga deletada com sucesso!");
      setShowDeleteModal(false);
      navigate("/dashboard");
    } catch (error) {
      toast.dismiss(loadingToast);
      const message = error?.message || "Erro ao deletar vaga.";
      toast.error(message);
      setError(message);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <>
        <div className="editjob-page">
          <div className="editjob-page__inner">
            <h1 className="editjob-page__title">Editar Vaga</h1>
            <p className="editjob-page__loading">Carregando vaga...</p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="editjob-page">
        <div className="editjob-page__inner">
          <h1 className="editjob-page__title">Editar Vaga</h1>

          <div className="editjob-layout">
            <aside className="editjob-layout__sidebar">
              <div className="editjob-layout__search">
                <JobSidebarSearch
                  searchTerm={searchTerm}
                  setSearchTerm={setSearchTerm}
                />
              </div>

              <div className="editjob-layout__list">
                <JobSidebar
                  jobs={jobs}
                  currentJobId={id}
                  searchTerm={searchTerm}
                />
              </div>
            </aside>

            <section className="editjob-layout__main">
              <div className="editjob-form-card">
                <h2 className="editjob-form-card__title">Editar Vaga</h2>

                <form onSubmit={handleSubmit} className="editjob-form-grid">
                  <div className="editjob-field">
                    <label>Título da vaga*</label>
                    <input
                      type="text"
                      name="title"
                      value={formData.title}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="editjob-field">
                    <label>Empresa*</label>
                    <input
                      type="text"
                      name="company"
                      value={formData.company}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="editjob-field">
                    <label>Cidade*</label>
                    <input
                      type="text"
                      name="city"
                      value={formData.city}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="editjob-field">
                    <label>Estado*</label>
                    <input
                      type="text"
                      name="state"
                      value={formData.state}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="editjob-field">
                    <label>Modalidade</label>
                    <select
                      name="work_mode"
                      value={formData.work_mode}
                      onChange={handleChange}
                    >
                      <option value="">Selecione</option>
                      <option value="remote">Remoto</option>
                      <option value="hybrid">Híbrido</option>
                      <option value="onsite">Presencial</option>
                    </select>
                  </div>

                  <div className="editjob-field">
                    <label>Tipo de contrato</label>
                    <select
                      name="employment_type"
                      value={formData.employment_type}
                      onChange={handleChange}
                    >
                      <option value="">Selecione</option>
                      <option value="full_time">Tempo integral</option>
                      <option value="part_time">Meio período</option>
                      <option value="pj">PJ</option>
                      <option value="internship">Estágio</option>
                    </select>
                  </div>

                  <div className="editjob-field">
                    <label>Salário mínimo</label>
                    <input
                      type="number"
                      name="salary_min"
                      value={formData.salary_min}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="editjob-field">
                    <label>Salário máximo</label>
                    <input
                      type="number"
                      name="salary_max"
                      value={formData.salary_max}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="editjob-field editjob-field--full">
                    <label>Link para candidatura</label>
                    <input
                      type="url"
                      name="url"
                      value={formData.url}
                      onChange={handleChange}
                      placeholder="https://empresa.com/vagas/123"
                    />
                  </div>

                  {canReceive && (
                    <div className="editjob-field editjob-field--full">
                      <label className="editjob-check">
                        <input
                          type="checkbox"
                          checked={formData.accepts_applications === true}
                          onChange={(e) =>
                            setFormData((prev) => ({ ...prev, accepts_applications: e.target.checked }))
                          }
                        />
                        <span>Receber candidaturas pelo portal</span>
                      </label>
                      <small>
                        Quem se candidatar envia, com autorização, uma cópia do currículo confirmado à empresa{" "}
                        {companyLabel}. Desligar não apaga o que já foi enviado.
                      </small>
                    </div>
                  )}

                  <div className="editjob-field editjob-field--full">
                    <label>Descrição</label>
                    <textarea
                      name="description"
                      value={formData.description}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="editjob-actions">
                    <button
                      type="button"
                      className="editjob-btn editjob-btn--cancel"
                      onClick={() => navigate(-1)}
                      disabled={saving || deleting}
                    >
                      Cancelar
                    </button>

                    <button
                      type="button"
                      className="editjob-btn editjob-btn--delete"
                      onClick={() => setShowDeleteModal(true)}
                      disabled={saving || deleting}
                    >
                      Excluir
                    </button>

                    <button
                      type="submit"
                      className="editjob-btn editjob-btn--save"
                      disabled={saving || deleting}
                    >
                      {saving ? "Salvando..." : "Salvar Alterações"}
                    </button>
                  </div>
                </form>
              </div>
            </section>
          </div>
        </div>
      </div>

      <DeleteModal
        show={showDeleteModal}
        onCancel={() => setShowDeleteModal(false)}
        onConfirm={handleDelete}
      />
    </>
  );
}