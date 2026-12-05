import { WORK_ORDER_STATUSES } from './domain/types';

export default function App() {
  return (
    <main className="app-shell">
      <h1>DailyFiber</h1>
      <p>Field Operations Work Order Management — Slice 1 Scaffold</p>
      <p>Configured workflow statuses: {WORK_ORDER_STATUSES.join(' → ')}</p>
    </main>
  );
}
