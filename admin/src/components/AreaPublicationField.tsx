import { useId } from 'react';
import { PUBLICATION_AREAS as AREAS } from '../lib/areaPublication';

type Props = {
  value: string;
  original: string;
  fieldClass: string;
  onChange: (choice: string) => void;
};

export default function AreaPublicationField({ value, original, fieldClass, onChange }: Props) {
  const id = useId();
  const existingLabel = original && !AREAS.some(area => area.tag === original) ? original : '';
  const selected = AREAS.find(area => area.tag === value);
  return (
    <div className="mt-3">
      <label htmlFor={id} className="block font-semibold text-navy-950">Also show on a local page</label>
      <select id={id} aria-describedby={id + '-help'} className={fieldClass}
        value={selected?.tag ?? ''} onChange={event => onChange(event.target.value || existingLabel)}>
        <option value="">No local page{existingLabel && ' · keep existing area note'}</option>
        {AREAS.map(area => <option key={area.tag} value={area.tag}>{area.name}</option>)}
      </select>
      <p id={id + '-help'} className="mt-1 text-sm text-navy-700">
        Choose only the neighbourhood where this job took place and where you have permission to show it.
        {' '}Use the same area for both photos in a pair. This applies only to published gallery items.
        {existingLabel && ' Choosing an area replaces the previous area note when you save.'}
      </p>
      {selected && <p className="mt-1 text-sm font-semibold text-navy-900" role="status">
        Once saved, this item can appear on the {selected.name} page as soon as it is in the public gallery.
      </p>}
    </div>
  );
}
