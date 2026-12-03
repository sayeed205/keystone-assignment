import { ChevronDown, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { type ApiExchangeLog, clearApiLogs, subscribeApiLogs } from '@/lib/api';

export function ApiLogPanel() {
  const [entries, setEntries] = useState<ApiExchangeLog[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => subscribeApiLogs(setEntries), []);

  const latest = entries[0];

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center justify-between px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex flex-1 items-center gap-2.5 text-left text-sm font-medium text-foreground"
        >
          <ChevronDown
            className={`size-4 text-muted-foreground transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
          <span>API activity</span>
          {latest ? (
            <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
              <Badge variant={latest.ok ? 'secondary' : 'destructive'} className="tabular-nums">
                {latest.status}
              </Badge>
              <span className="font-mono">{latest.method}</span>
              <span className="hidden truncate font-mono sm:inline">{latest.path}</span>
            </span>
          ) : (
            <span className="text-xs font-normal text-muted-foreground">No requests yet</span>
          )}
        </button>

        {open && entries.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clearApiLogs}>
            <Trash2 className="mr-1.5 size-3.5" />
            Clear
          </Button>
        )}
      </div>

      {open && (
        <div className="border-t px-4 py-3">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Any create, reserve, or payment action will appear here with its status and JSON.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {entries.map((entry) => (
                <div key={entry.id} className="rounded-lg border bg-muted/40 p-2.5 text-xs">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono">
                      <Badge variant={entry.ok ? 'secondary' : 'destructive'} className="tabular-nums">
                        {entry.status}
                      </Badge>
                      <span className="font-semibold">{entry.method}</span>
                      <span className="text-muted-foreground">{entry.path}</span>
                    </div>
                    <span className="tabular-nums text-muted-foreground">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <pre className="max-h-36 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-foreground/90">
                    {JSON.stringify(entry.payload, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
