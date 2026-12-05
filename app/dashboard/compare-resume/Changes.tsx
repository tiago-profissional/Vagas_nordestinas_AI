import type { ProfileChange } from "../../lib/resume-profile";

export default function Changes({ changes }: { changes: ProfileChange[] }) {
  if (!changes.length) return <p>Nenhuma mudança.</p>;
  return (
    <>
      {changes.map((change) => (
        <div className="review__change" key={change.field}>
          <h3>{change.label}</h3>
          <div><strong>Antes</strong><p>{change.before || "(vazio)"}</p></div>
          <div><strong>Depois</strong><p>{change.after || "(vazio)"}</p></div>
        </div>
      ))}
    </>
  );
}
