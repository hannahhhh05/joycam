import { useShop } from '@shop/kit';

const PRICE_OPTIONS = [
  { id: 'low', label: 'Tier I' },
  { id: 'mid', label: 'Tier II' },
  { id: 'high', label: 'Tier III' },
];

export default function Filters() {
  const { filters, toggleFilter, results } = useShop();
  return (
    <aside className="filters" aria-label="Filters">
      <p className="filters-title">Refine</p>
      {PRICE_OPTIONS.map((option) => (
        <button
          key={option.id}
          data-jc={'filter-' + option.id}
          data-jc-label={'"' + option.label + '" filter'}
          data-jc-role="filter"
          aria-pressed={filters.includes(option.id)}
          className={filters.includes(option.id) ? 'chip is-on' : 'chip'}
          onClick={() => toggleFilter(option.id)}
        >
          {option.label}
        </button>
      ))}
      <button
        data-jc="filter-stock"
        data-jc-label="Stock filter"
        data-jc-role="filter"
        aria-pressed={filters.includes('stock')}
        className={filters.includes('stock') ? 'chip is-on' : 'chip'}
        onClick={() => toggleFilter('stock')}
      >
        In rotation
      </button>
      <span className="filters-count">{results.length}</span>
    </aside>
  );
}
