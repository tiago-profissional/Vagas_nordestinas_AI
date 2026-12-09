import {
  CONTRACT_FILTERS,
  NORDESTE_FIRST_STATES,
  PERIOD_FILTERS,
  SALARY_PRESENCE,
  SENIORITY_FILTERS,
  SORT_OPTIONS,
  WORK_MODE_OPTIONS,
} from "@/app/lib/job-filters";
import "../styles/jobs/AdvancedFilters.css";

function Select({ label, value, onChange, options, empty = "Todos" }) {
  return (
    <label className="job-filters__field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {empty && <option value="">{empty}</option>}
        {options.map(([key, text]) => (
          <option key={key} value={key}>{text}</option>
        ))}
      </select>
    </label>
  );
}

function Text({ label, value, onChange, ...props }) {
  return (
    <label className="job-filters__field">
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} {...props} />
    </label>
  );
}

export function SortSelect({ value, onChange, salary }) {
  const options = Object.entries(SORT_OPTIONS).filter(([key]) => salary || key !== "salary");
  return <Select label="Ordenar por" value={value} onChange={onChange} options={options} empty="" />;
}

export default function AdvancedFilters({ filters, setFilter, facets }) {
  const set = (key) => (value) => setFilter(key, value);
  return (
    <div className="job-filters__grid">
      <Select label="Modalidade" value={filters.mode} onChange={set("mode")} options={Object.entries(WORK_MODE_OPTIONS)} empty="Todas" />
      <Select label="Senioridade" value={filters.seniority} onChange={set("seniority")} options={Object.entries(SENIORITY_FILTERS)} empty="Todas" />
      <Select label="Tipo de contrato" value={filters.employmentType} onChange={set("employmentType")} options={Object.entries(CONTRACT_FILTERS)} />
      <Select label="Estado" value={filters.state} onChange={set("state")} options={NORDESTE_FIRST_STATES.map((uf) => [uf, uf])} />
      <Text label="Cidade" value={filters.city} onChange={set("city")} maxLength={100} placeholder="Ex.: Recife" />
      {facets?.areas?.length > 0 && (
        <Select label="Área" value={filters.area} onChange={set("area")} options={facets.areas.map((a) => [a, a])} empty="Todas" />
      )}
      <Select label="Publicada em" value={filters.period} onChange={set("period")} options={Object.entries(PERIOD_FILTERS)} empty="Qualquer data" />
      <Select label="Fonte" value={filters.source} onChange={set("source")} options={(facets?.sources ?? []).map((s) => [s, s])} empty="Todas" />
      {facets?.salary && (
        <>
          <Text
            label="Salário a partir de (R$)"
            value={filters.minSalary}
            onChange={(value) => setFilter("minSalary", value.replace(/[^0-9]/g, "").replace(/^0+/, "").slice(0, 6))}
            inputMode="numeric"
          />
          <Select label="Informação de salário" value={filters.salary} onChange={set("salary")} options={Object.entries(SALARY_PRESENCE)} />
        </>
      )}
    </div>
  );
}
