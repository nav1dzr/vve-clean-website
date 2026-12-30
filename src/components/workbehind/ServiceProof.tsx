import { ShieldCheck } from 'lucide-react';
import GoogleBadge from '../GoogleBadge';

// Same owner-approved wording as the calculator. Do not embed a dated review count.
export default function ServiceProof() {
  return (
    <div className="wbo-proof">
      <div className="wbo-proof__checks">
        <ShieldCheck size={19} aria-hidden="true" />
        <span>£5m public liability insurance</span>
        <span>DBS-checked cleaners</span>
      </div>
      <GoogleBadge variant="inline" />
    </div>
  );
}
