import { SelectFilter } from '../../components/Filters.jsx';
import { useApi } from '../../hooks/useApi.js';

// Only for roles that may see all warehouses: the API refuses the list to warehouse staff.
// If it cannot be loaded, the page still works; this filter just has no choices.
export function WarehouseFilter({ value, onChange }) {
  const warehouses = useApi('/warehouses').data?.warehouses ?? [];
  const isKnown = !value || warehouses.some(({ id }) => String(id) === value);
  return (
    <SelectFilter label="Warehouse" value={value} onChange={onChange}>
      <option value="">All warehouses</option>
      {!isKnown && <option value={value}>Selected warehouse</option>}
      {warehouses.map(({ id, code, name, isActive }) => (
        <option key={id} value={id}>{code} – {name}{isActive ? '' : ' (inactive)'}</option>
      ))}
    </SelectFilter>
  );
}
