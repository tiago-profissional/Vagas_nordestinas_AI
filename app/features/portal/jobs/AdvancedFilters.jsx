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

// Um filtro e, embaixo, a opção de manter as vagas que não dizem nada sobre ele.
function WithUnknown({ filters, setFilter, name, flag, ...select }) {
  const chosen = Boolean(filters[name]);
  return (
    <div className="job-filters__group">
      <Select value={filters[name]} onChange={(value) => setFilter(name, value)} {...select} />
      <label className="job-filters__unknown">
        <input
          type="checkbox"
          checked={!chosen || filters[flag]}
          disabled={!chosen}
          onChange={(event) => setFilter(flag, event.target.checked)}
        />
        <span>Incluir vagas que não informam</span>
      </label>
    </div>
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
  const shared = { filters, setFilter };
  return (
    <div className="job-filters__grid">
      <WithUnknown {...shared} name="mode" flag="modeUnknown" label="Modalidade" options={Object.entries(WORK_MODE_OPTIONS)} empty="Todas" />
      <WithUnknown {...shared} name="seniority" flag="seniorityUnknown" label="Senioridade" options={Object.entries(SENIORITY_FILTERS)} empty="Todas" />
      <WithUnknown {...shared} name="employmentType" flag="contractUnknown" label="Tipo de contrato" options={Object.entries(CONTRACT_FILTERS)} />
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
