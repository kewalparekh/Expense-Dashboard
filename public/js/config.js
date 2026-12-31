// Easy settings. Edit here to change how the dashboard behaves.
export const CONFIG = {
  locale: 'en-CA',
  currency: 'CAD',
  income: '#14b8a6',
  expense: '#fb7185',
  colors: ['#6366f1', '#14b8a6', '#f59e0b', '#fb7185', '#0ea5e9', '#a78bfa', '#84cc16', '#ec4899', '#94a3b8'],
  yearColors: ['#cbd5e1', '#38bdf8', '#6366f1'],        // oldest to newest year in the utilities charts
  utilities: { category: /utilit/i, items: [{ name: 'Gas', re: /gas/i }, { name: 'Electricity', re: /electric|hydro|power/i }] },
  activeDays: { monthly: 45, quarterly: 105, yearly: 386 }, // a recurring item counts as current if charged this recently
  savings: /invest|saving/i,                                 // categories that count as money saved, not spent
  ignoreTypes: /transfer/i                                  // Type values that are left out completely
};
