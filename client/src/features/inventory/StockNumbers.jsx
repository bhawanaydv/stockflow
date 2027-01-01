import { formatUnits } from './format.js';

const NUMBERS = { available: 'Available', onHand: 'On hand', reserved: 'Reserved', damaged: 'Damaged' };

export function StockNumbers({ stock }) {
  return (
    <dl aria-label="Stock" className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {Object.entries(NUMBERS).map(([field, label]) => (
        <div key={field} className="flex gap-1.5">
          <dt className="text-slate-600">{label}</dt>
          <dd className="font-semibold text-slate-900">{formatUnits(stock[field])}</dd>
        </div>
      ))}
    </dl>
  );
}
