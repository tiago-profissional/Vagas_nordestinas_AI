import {
  CURRENCIES,
  LANGUAGES,
  LANGUAGE_LEVELS,
  MAX_SALARY,
  SENIORITY_OPTIONS,
} from "@/app/lib/profile-extras";

/** Card #77: campos opcionais e privados de idiomas, senioridade e pretensão. */
export default function ProfileExtrasFields({ form, setForm, onChange }) {
  const languages = form.languages;
  const unused = Object.keys(LANGUAGES).filter((code) => !languages.some((item) => item.code === code));

  function setLanguages(next) {
    setForm((current) => ({ ...current, languages: next }));
  }

  function updateLanguage(index, key, value) {
    setLanguages(languages.map((item, i) => (i === index ? { ...item, [key]: value } : item)));
  }

  return (
    <>
      <label className="vn-profile__field">
        <span>Senioridade <small>(opcional, privado)</small></span>
        <select name="seniority" value={form.seniority} onChange={onChange}>
          <option value="">Prefiro não informar</option>
          {Object.entries(SENIORITY_OPTIONS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>

      <fieldset className="vn-profile__field vn-profile__field--full vn-profile__group">
        <legend>Pretensão salarial mensal <small>(opcional, só você vê)</small></legend>
        <label>
          <span>Mínimo</span>
          <input type="number" name="salaryMin" min="1" max={MAX_SALARY} step="1" value={form.salaryMin} onChange={onChange} />
        </label>
        <label>
          <span>Máximo</span>
          <input type="number" name="salaryMax" min="1" max={MAX_SALARY} step="1" value={form.salaryMax} onChange={onChange} />
        </label>
        <label>
          <span>Moeda</span>
          <select name="salaryCurrency" value={form.salaryCurrency} onChange={onChange}>
            {Object.entries(CURRENCIES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset className="vn-profile__field vn-profile__field--full vn-profile__group">
        <legend>Idiomas <small>(opcional)</small></legend>
        {languages.map((item, index) => (
          <div className="vn-profile__language" key={item.code}>
            <select aria-label="Idioma" value={item.code} onChange={(event) => updateLanguage(index, "code", event.target.value)}>
              {[item.code, ...unused].map((code) => (
                <option key={code} value={code}>{LANGUAGES[code]}</option>
              ))}
            </select>
            <select aria-label={`Nível de ${LANGUAGES[item.code]}`} value={item.level} onChange={(event) => updateLanguage(index, "level", event.target.value)}>
              {Object.entries(LANGUAGE_LEVELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <button type="button" className="vn-profile__button" onClick={() => setLanguages(languages.filter((_, i) => i !== index))}>
              Remover
            </button>
          </div>
        ))}
        {unused.length > 0 && (
          <button type="button" className="vn-profile__button" onClick={() => setLanguages([...languages, { code: unused[0], level: "basico" }])}>
            Adicionar idioma
          </button>
        )}
      </fieldset>
    </>
  );
}
