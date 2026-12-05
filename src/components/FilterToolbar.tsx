import { useState } from 'react';
import { countActiveFilters } from '../domain/metrics';
import {
  PRIORITIES,
  WORK_ORDER_STATUSES,
  type DueSortOrder,
  type FilterState,
  type Priority,
  type WorkOrderStatus,
} from '../domain/types';

export interface FilterToolbarProps {
  filters: FilterState;
  knownTowns: readonly string[];
  visibleCount: number;
  totalScopedCount: number;
  onUpdateFilters: (patch: Partial<FilterState>) => void;
  onClearFilters: () => void;
  onExportCsv?: () => void;
}

export function FilterToolbar({
  filters,
  knownTowns,
  visibleCount,
  totalScopedCount,
  onUpdateFilters,
  onClearFilters,
  onExportCsv,
}: FilterToolbarProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const activeFilterCount = countActiveFilters(filters);
  const secondaryFilterCount =
    (filters.town.trim() !== '' ? 1 : 0) +
    (filters.priority !== 'All' ? 1 : 0) +
    (filters.dueSort !== 'none' ? 1 : 0);

  const handleStatusChange = (status: WorkOrderStatus | 'All') => {
    onUpdateFilters({
      status,
      pastDueOnly:
        filters.pastDueOnly &&
        (status === 'Completed' || status === 'Cancelled')
          ? false
          : filters.pastDueOnly,
    });
  };

  const handleTogglePastDue = () => {
    const nextPastDue = !filters.pastDueOnly;
    const incompatibleStatus =
      filters.status === 'Completed' || filters.status === 'Cancelled';
    onUpdateFilters({
      pastDueOnly: nextPastDue,
      status: nextPastDue && incompatibleStatus ? 'All' : filters.status,
    });
  };

  return (
    <section className="filter-toolbar" aria-label="Search and filter work orders">
      <div className="filter-toolbar__primary">
        <div className="filter-search">
          <label htmlFor="wo-search-input" className="sr-only">
            Search work orders by ID, customer, town, issue, or technician
          </label>
          <svg
            className="filter-search__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id="wo-search-input"
            type="search"
            className="aero-input filter-search__input"
            placeholder="Search ID, customer, town, issue, or tech…"
            value={filters.search}
            onChange={(e) => onUpdateFilters({ search: e.target.value })}
          />
          {filters.search !== '' && (
            <button
              type="button"
              className="filter-search__clear"
              aria-label="Clear search query"
              onClick={() => onUpdateFilters({ search: '' })}
            >
              ×
            </button>
          )}
        </div>

        <div className="filter-toolbar__mobile-triggers">
          <button
            type="button"
            className={`aero-btn aero-btn--sm ${
              filters.pastDueOnly ? 'aero-btn--danger' : 'aero-btn--glass'
            } filter-past-due-btn`}
            aria-pressed={filters.pastDueOnly}
            onClick={handleTogglePastDue}
          >
            <span className="status-orb status-orb--past-due" aria-hidden="true" />
            <span>Past Due Only</span>
          </button>

          <button
            type="button"
            className={`aero-btn aero-btn--sm aero-btn--glass filter-drawer-toggle${
              mobileDrawerOpen ? ' is-open' : ''
            }`}
            aria-expanded={mobileDrawerOpen}
            aria-controls="filter-secondary-controls"
            onClick={() => setMobileDrawerOpen((prev) => !prev)}
          >
            <svg
              className="aero-btn__icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            <span>Filters</span>
            {(secondaryFilterCount > 0 || filters.status !== 'All') && (
              <span className="filter-count-badge" aria-label={`${activeFilterCount} active filters`}>
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Mobile quick status chips (always accessible at top on <768px) */}
      <div className="filter-quick-chips" aria-label="Quick status filters">
        <button
          type="button"
          className={`filter-chip${
            filters.status === 'All' && !filters.pastDueOnly
              ? ' filter-chip--active'
              : ''
          }`}
          aria-pressed={filters.status === 'All' && !filters.pastDueOnly}
          onClick={() => onUpdateFilters({ status: 'All', pastDueOnly: false })}
        >
          All
        </button>
        {WORK_ORDER_STATUSES.map((status) => {
          const isActive = filters.status === status && !filters.pastDueOnly;
          return (
            <button
              key={status}
              type="button"
              className={`filter-chip${isActive ? ' filter-chip--active' : ''}`}
              aria-pressed={isActive}
              onClick={() =>
                handleStatusChange(isActive ? 'All' : status)
              }
            >
              {status}
            </button>
          );
        })}
      </div>

      {/* Desktop inline controls + Mobile collapsible frosted drawer */}
      <div
        id="filter-secondary-controls"
        className={`filter-toolbar__controls${
          mobileDrawerOpen ? ' is-open' : ''
        }`}
      >
        <div className="filter-field">
          <label htmlFor="filter-status-select" className="filter-field__label">
            Status
          </label>
          <select
            id="filter-status-select"
            className="aero-select filter-field__select"
            value={filters.status}
            onChange={(e) =>
              handleStatusChange(e.target.value as WorkOrderStatus | 'All')
            }
          >
            <option value="All">All Statuses</option>
            {WORK_ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-town-select" className="filter-field__label">
            Town
          </label>
          <select
            id="filter-town-select"
            className="aero-select filter-field__select"
            value={filters.town}
            onChange={(e) => onUpdateFilters({ town: e.target.value })}
          >
            <option value="">All Towns</option>
            {knownTowns.map((town) => (
              <option key={town} value={town}>
                {town}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-priority-select" className="filter-field__label">
            Priority
          </label>
          <select
            id="filter-priority-select"
            className="aero-select filter-field__select"
            value={filters.priority}
            onChange={(e) =>
              onUpdateFilters({ priority: e.target.value as Priority | 'All' })
            }
          >
            <option value="All">All Priorities</option>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-sort-select" className="filter-field__label">
            Sort by Due
          </label>
          <select
            id="filter-sort-select"
            className="aero-select filter-field__select"
            value={filters.dueSort}
            onChange={(e) =>
              onUpdateFilters({ dueSort: e.target.value as DueSortOrder })
            }
          >
            <option value="none">Unsorted</option>
            <option value="asc">Soonest → Latest</option>
            <option value="desc">Latest → Soonest</option>
          </select>
        </div>

        <div className="filter-toolbar__meta">
          <span className="filter-result-count">
            Showing <strong>{visibleCount}</strong> of {totalScopedCount}
          </span>

          {activeFilterCount > 0 && (
            <button
              type="button"
              className="aero-btn aero-btn--subtle aero-btn--sm"
              onClick={() => {
                onClearFilters();
                setMobileDrawerOpen(false);
              }}
            >
              Clear Filters ({activeFilterCount})
            </button>
          )}

          {onExportCsv && (
            <button
              type="button"
              className="aero-btn aero-btn--glass aero-btn--sm"
              onClick={onExportCsv}
              title="Download CSV of currently visible work orders"
            >
              Export Filtered ({visibleCount})
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
