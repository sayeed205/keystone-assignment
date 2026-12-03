import type { CheckoutStatus } from '@keystone/contracts';
import { Badge } from '@/components/ui/badge';

const statusMeta: Record<CheckoutStatus, { label: string; className: string }> = {
  INITIATED: {
    label: 'Started',
    className: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25',
  },
  RESERVED: {
    label: 'Reserved',
    className: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  },
  SUCCEEDED: {
    label: 'Paid',
    className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  },
  FAILED: {
    label: 'Failed',
    className: 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/25',
  },
  ABANDONED: {
    label: 'Dropped',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  },
  EXPIRED: {
    label: 'Expired',
    className: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/25',
  },
};

export function CheckoutStatusBadge({ status }: { status: CheckoutStatus }) {
  const meta = statusMeta[status];
  return (
    <Badge variant="outline" className={meta.className}>
      {meta.label}
    </Badge>
  );
}
