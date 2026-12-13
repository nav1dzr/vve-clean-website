import { Link } from 'react-router-dom';

type Source = { bookingId: string } | { requestId: string };

export default function QuotationSourceActions(source: Source) {
  const query = new URLSearchParams(source).toString();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Link to={'/quotations/new?' + query} className="inline-flex min-h-11 items-center rounded-lg border border-sky-300 bg-white px-3 text-sm font-semibold text-sky-800 hover:bg-sky-50">
        Create quotation
      </Link>
      <Link to={'/quotations?' + query} className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 underline underline-offset-2">
        Quotation history
      </Link>
    </div>
  );
}
