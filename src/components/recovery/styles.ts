/** Lock and setup screens are always dark; Settings follows the chosen theme. */
export interface RecoveryStyles {
  field: string;
  primary: string;
  secondary: string;
  label: string;
  note: string;
  problem: string;
}
export const dark: RecoveryStyles = {
  field:
    'mt-1 block w-full rounded-lg border border-slate-600/50 bg-slate-700/50 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50',
  primary:
    'w-full rounded-lg bg-amber-500/90 px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40',
  secondary: 'w-full py-2 text-sm text-indigo-300 hover:text-indigo-200 disabled:opacity-40',
  label: 'block text-sm text-slate-300',
  note: 'text-sm text-slate-400',
  problem: 'text-sm text-red-400',
};
export const themed: RecoveryStyles = {
  field:
    'mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent-gold disabled:opacity-50',
  primary:
    'w-full rounded-lg bg-accent-gold px-4 py-2.5 text-sm font-semibold text-background disabled:cursor-not-allowed disabled:opacity-40',
  secondary: 'w-full py-2 text-sm text-text-secondary underline disabled:opacity-40',
  label: 'block text-sm text-text-primary',
  note: 'text-sm text-text-secondary',
  problem: 'text-sm text-red-500',
};
