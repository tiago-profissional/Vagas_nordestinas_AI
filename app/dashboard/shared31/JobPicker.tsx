"use client";

import { useState } from "react";

import { Button } from "../../components/ui/Button";

type Job = { id: string; title: string; company: string };

/** Vaga vinda de ?job= (página de comparar) ou escolhida por busca. */
export const jobFromUrl = () => {
  if (typeof window === "undefined") return "";
  const id = new URLSearchParams(window.location.search).get("job") ?? "";
  return /^(mysql|recruiter)-[1-9]\d{0,9}$/.test(id) ? id : "";
};

export default function JobPicker({ selected, onSelect }: { selected: { id: string; label: string } | null; onSelect: (job: { id: string; label: string } | null) => void }) {
  const [search, setSearch] = useState("");
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [message, setMessage] = useState("");

  async function find(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      const response = await fetch(`/portal/api/database-jobs?${new URLSearchParams({ search, page: "1" })}`);
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.jobs)) throw new Error();
      setJobs(data.jobs.slice(0, 8));
    } catch {
      setMessage("Não foi possível buscar vagas agora.");
    }
  }

  if (selected) {
    return (
      <p>
        <strong>{selected.label}</strong>{" "}
        <Button size="sm" variant="secondary" onClick={() => onSelect(null)}>Trocar vaga</Button>
      </p>
    );
  }
  return (
    <div className="vn-stack">
      <form className="f31__row" onSubmit={find}>
        <label>Buscar vaga por cargo ou empresa<input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100} /></label>
        <Button type="submit" size="sm">Buscar</Button>
      </form>
      {message && <p role="alert">{message}</p>}
      {jobs?.length === 0 && <p>Nenhuma vaga encontrada.</p>}
      <div className="f31__row">
        {jobs?.map((job) => (
          <Button key={job.id} size="sm" variant="secondary" onClick={() => onSelect({ id: job.id, label: `${job.title} · ${job.company}` })}>
            {job.title} · {job.company}
          </Button>
        ))}
      </div>
    </div>
  );
}
