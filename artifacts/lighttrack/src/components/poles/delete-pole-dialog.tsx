import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useDeletePole } from '@workspace/api-client-react';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { sameOrigin } from '@/lib/auth';
import { apiMessage, handleAuthError, invalidatePoleCaches } from '@/lib/poles';

export function DeletePoleDialog({ code, onOpenChange, onDeleted }: { code: string | null; onOpenChange: (o: boolean) => void; onDeleted?: (code: string) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const del = useDeletePole({ request: sameOrigin });
  const [err, setErr] = useState<string | null>(null);

  const confirm = () => {
    if (!code) return;
    setErr(null);
    del.mutate({ code }, {
      onSuccess: () => {
        invalidatePoleCaches(qc, code);
        toast({ title: `${code} removed`, description: 'The pole is archived from the active registry. Its history is retained.' });
        onOpenChange(false);
        onDeleted?.(code);
      },
      onError: (e) => { if (!handleAuthError(qc, e)) setErr(apiMessage(e, 'The pole could not be deleted.')); },
    });
  };

  return (
    <AlertDialog open={!!code} onOpenChange={(o) => { if (!del.isPending) { setErr(null); onOpenChange(o); } }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete pole {code}?</AlertDialogTitle>
          <AlertDialogDescription>
            The pole will be removed from the active registry and its QR page will show it as archived. The record and any associated complaint history are retained in the archive, and the pole ID will never be reused.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {err && <p className="rounded-lg bg-[#D9534F]/8 px-3 py-2 text-sm text-[#B23B37]" role="alert">{err}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={del.isPending} data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
          <button onClick={confirm} disabled={del.isPending} data-testid="button-confirm-delete"
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#D9534F] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#c3443f] disabled:opacity-70">
            {del.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {del.isPending ? 'Deleting...' : 'Delete pole'}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
