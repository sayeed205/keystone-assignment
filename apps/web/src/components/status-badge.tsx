import type { CheckoutStatus } from '@keystone/contracts';
import { Badge } from '@/components/ui/badge';

const statusClasses: Record<CheckoutStatus, string> = {
  INITIATED: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  RESERVED: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  SUCCEEDED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  FAILED: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  ABANDONED: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  EXPIRED: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
};

export function CheckoutStatusBadge({ status }: { status: CheckoutStatus }) {
  return (
    <Badge variant="outline" className={statusClasses[status]}>
      {status}
    </Badge>
  );
}
