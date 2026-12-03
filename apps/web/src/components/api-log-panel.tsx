import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { type ApiExchangeLog, clearApiLogs, subscribeApiLogs } from '@/lib/api';

export function ApiLogPanel() {
  const [entries, setEntries] = useState<ApiExchangeLog[]>([]);

  useEffect(() => subscribeApiLogs(setEntries), []);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="text-base">HTTP Activity Log</CardTitle>
          <CardDescription>Live API responses, status codes, and conflict errors</CardDescription>
        </div>
        {entries.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clearApiLogs}>
            <Trash2 className="mr-1.5 size-3.5" />
            Clear
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Trigger any mutation (create, reserve, payment, expire) to inspect the live response.
          </p>
        ) : (
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {entries.map((entry) => (
              <div key={entry.id} className="rounded-lg border bg-muted/40 p-2.5 text-xs">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono">
                    <Badge variant={entry.ok ? 'secondary' : 'destructive'}>{entry.status}</Badge>
                    <span className="font-semibold">{entry.method}</span>
                    <span className="text-muted-foreground">{entry.path}</span>
                  </div>
                  <span className="text-muted-foreground">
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
      </CardContent>
    </Card>
  );
}
