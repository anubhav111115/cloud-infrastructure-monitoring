# Phase 3.2 Implementation Checklist

- [ ] Inspect existing frontend and backend architecture (completed)
- [ ] Identify API endpoints, response structures, RBAC permissions (completed)
- [ ] Create reusable **MonitoringSourceIndicator** component (pending)
- [ ] Add **ManualSyncButton** component with RBAC handling (pending)
- [ ] Upgrade **Dashboard.jsx**:
  - [ ] Display KPIs (servers total, online/offline, services totals, status counts, incidents) (pending)
  - [ ] Show last synchronization timestamp (pending)
  - [ ] Show monitoring source indicator (pending)
  - [ ] Add manual refresh button (pending)
  - [ ] Loading skeletons, error/empty states (pending)
- [ ] Upgrade **Servers.jsx**:
  - [ ] Table with server fields (hostname, address, OS, status, source, last check, CPU, memory, disk, puppet info) (pending)
  - [ ] Search and filters (hostname, state, source) (pending)
  - [ ] Server detail view (pending)
  - [ ] Loading, error, empty states (pending)
- [ ] Upgrade **Services.jsx** with similar features (pending)
- [ ] Upgrade **Incidents.jsx** with display and filters (pending)
- [ ] Upgrade **Metrics.jsx** with historical chart and time‑range filter (pending)
- [ ] Extend **api.js** with monitoring endpoints and sync call (pending)
- [ ] Write Vitest unit/integration tests for all new UI components (pending)
- [ ] Write Playwright E2E tests for navigation and monitoring pages (pending)
- [ ] Run full frontend test suite and fix failures (pending)
- [ ] Run backend Jest tests (already passing) (pending verification after changes)
- [ ] Perform production Vite build (pending)
- [ ] Generate documentation files (dashboard, server, service, incident, metrics, testing, API integration, known limitations, final report) (pending)
- [ ] Final verification and reporting (pending)

*All tasks will be addressed sequentially, with tests run after each implementation block.*