import { REFERENCES, REFERENCES_URL } from '../game/assets';

export default function ReferenceGallery() {
  return (
    <div className="grid refs">
      {REFERENCES.map((r) => (
        <div className="card" key={r.file}>
          <img loading="lazy" src={REFERENCES_URL + r.file} alt={`${r.label} reference`} />
          <b>{r.label}</b>
        </div>
      ))}
    </div>
  );
}
