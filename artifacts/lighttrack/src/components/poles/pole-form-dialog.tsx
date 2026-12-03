import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { Hash, Loader2, MapPin } from 'lucide-react';
import {
  useCreatePole, useGetPoleOptions, useUpdatePole, getGetPoleOptionsQueryKey,
  type Pole, type PoleUpdateInput,
} from '@workspace/api-client-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { sameOrigin } from '@/lib/auth';
import { apiMessage, handleAuthError, invalidatePoleCaches, useAuthErrorWatch } from '@/lib/poles';
import { LocationPicker } from './pole-map';
import { ErrorPanel } from './bits';

const num = (min: number, max: number, label: string) =>
  z.string().trim().min(1, `${label} is required`)
    .refine((v) => /^-?\d+(\.\d+)?$/.test(v), `${label} must be a decimal number`)
    .refine((v) => Number(v) >= min && Number(v) <= max, `${label} must be between ${min} and ${max}`);

const schema = z.object({
  zone: z.string().min(1, 'Select a zone'),
  ward: z.string().min(1, 'Select a ward'),
  street: z.string().trim().min(1, 'Street / area is required').max(160),
  address: z.string().trim().min(1, 'Full address is required').max(500),
  latitude: num(-90, 90, 'Latitude'),
  longitude: num(-180, 180, 'Longitude'),
  installationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick an installation date'),
  operationalStatus: z.enum(['Active', 'Inactive', 'Under Maintenance'], { message: 'Select a status' }),
  remarks: z.string().max(2000).optional(),
  statusChangeReason: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;
const selectClass = "h-10 w-full rounded-md border border-input bg-white px-3 text-sm text-[#263238] outline-none focus:ring-2 focus:ring-[#164E50]/20 disabled:opacity-60";

function toDefaults(p?: Pole | null): FormValues {
  return {
    zone: p?.zone ?? '', ward: p?.ward ?? '', street: p?.street ?? '', address: p?.address ?? '',
    latitude: p ? String(p.latitude) : '', longitude: p ? String(p.longitude) : '',
    installationDate: p?.installationDate?.slice(0, 10) ?? '',
    operationalStatus: (p?.operationalStatus ?? 'Active') as FormValues['operationalStatus'],
    remarks: p?.remarks ?? '',
    statusChangeReason: '',
  };
}

export function PoleFormDialog({ open, onOpenChange, pole, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; pole?: Pole | null; onSaved?: (p: Pole) => void;
}) {
  const isEdit = !!pole;
  const qc = useQueryClient();
  const { toast } = useToast();
  const opts = useGetPoleOptions({ query: { queryKey: getGetPoleOptionsQueryKey(), enabled: open, staleTime: 60_000 }, request: sameOrigin });
  useAuthErrorWatch(opts.error);
  const create = useCreatePole({ request: sameOrigin });
  const update = useUpdatePole({ request: sameOrigin });
  const pending = create.isPending || update.isPending;
  const inFlight = useRef(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const savedStatus = pole?.operationalStatus;
  const resolverSchema = useMemo(() => schema.superRefine((v, ctx) => {
    if (!savedStatus || v.operationalStatus === savedStatus) return;
    const r = (v.statusChangeReason ?? '').trim();
    if (!r) ctx.addIssue({ code: 'custom', path: ['statusChangeReason'], message: 'A reason is required when changing status' });
    else if (r.length > 1000) ctx.addIssue({ code: 'custom', path: ['statusChangeReason'], message: 'Reason must be 1000 characters or fewer' });
  }), [savedStatus]);
  const form = useForm<FormValues>({ resolver: zodResolver(resolverSchema), defaultValues: toDefaults(pole) });

  useEffect(() => {
    if (open) { form.reset(toDefaults(pole)); setServerError(null); }
  }, [open, pole?.poleCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const zone = form.watch('zone');
  const statusVal = form.watch('operationalStatus');
  const statusChanged = isEdit && statusVal !== savedStatus;
  const latStr = form.watch('latitude');
  const lngStr = form.watch('longitude');
  const lat = latStr.trim() === '' ? null : Number(latStr);
  const lng = lngStr.trim() === '' ? null : Number(lngStr);

  const wards = useMemo(() => (opts.data?.wards ?? []).filter((w) => !zone || w.zone === zone), [opts.data, zone]);
  const statuses = opts.data?.statuses?.length ? opts.data.statuses : ['Active', 'Inactive', 'Under Maintenance'];

  const onSubmit = (v: FormValues) => {
    if (pending || inFlight.current) return;
    inFlight.current = true;
    setServerError(null);
    const data: PoleUpdateInput = {
      zone: v.zone, ward: v.ward, street: v.street.trim(), address: v.address.trim(),
      latitude: Number(v.latitude), longitude: Number(v.longitude),
      installationDate: v.installationDate, operationalStatus: v.operationalStatus,
      remarks: v.remarks?.trim() || undefined,
      ...(statusChanged ? { statusChangeReason: (v.statusChangeReason ?? '').trim() } : {}),
    };
    const onError = (err: unknown) => {
      if (handleAuthError(qc, err)) return;
      setServerError(apiMessage(err, 'The pole could not be saved.'));
    };
    const onSuccess = (saved: Pole) => {
      invalidatePoleCaches(qc, saved.poleCode);
      toast({ title: isEdit ? 'Pole updated' : `Registered ${saved.poleCode}`, description: isEdit ? `${saved.poleCode} saved. Its QR link is unchanged.` : 'Pole ID was assigned automatically and its QR code is ready.' });
      onOpenChange(false);
      onSaved?.(saved);
    };
    const onSettled = () => { inFlight.current = false; };
    if (pole) update.mutate({ code: pole.poleCode, data }, { onSuccess, onError, onSettled });
    else { const { statusChangeReason: _omit, ...createData } = data; void _omit; create.mutate({ data: createData }, { onSuccess, onError, onSettled }); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto p-0">
        <DialogHeader className="sticky top-0 z-10 border-b border-border bg-white px-6 py-4 text-left">
          <DialogTitle className="text-[#164E50]">{isEdit ? `Edit ${pole!.poleCode}` : 'Add New Light Pole'}</DialogTitle>
          <DialogDescription>{isEdit ? 'Update registry details. The pole ID and QR destination never change.' : 'Register a streetlight asset. All fields except remarks are required.'}</DialogDescription>
        </DialogHeader>

        {opts.isLoading ? (
          <div className="space-y-4 p-6">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : opts.isError ? (
          <div className="p-6"><ErrorPanel title="Couldn't load zones and wards" message={apiMessage(opts.error)} onRetry={() => opts.refetch()} retrying={opts.isFetching} /></div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 px-6 pb-6 pt-2" noValidate>
              <div className="flex items-center gap-3 rounded-lg border border-dashed border-[#164E50]/25 bg-[#F4F7F5] px-4 py-3">
                <Hash className="h-4 w-4 text-[#164E50]" />
                <div className="text-sm">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#64716D]">Pole ID</div>
                  {isEdit
                    ? <div className="font-mono font-semibold text-[#164E50]" data-testid="text-form-pole-code">{pole!.poleCode}</div>
                    : <div className="text-[#263238]" data-testid="text-form-pole-code">Auto-assigned on save <span className="text-[#64716D]">(format LP-MH-0000)</span></div>}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={form.control} name="zone" render={({ field }) => (
                  <FormItem><FormLabel>Zone</FormLabel>
                    <FormControl>
                      <select {...field} className={selectClass} data-testid="select-form-zone" disabled={pending}
                        onChange={(e) => { const v = e.target.value; field.onChange(v); const w = form.getValues('ward'); if (w && !opts.data?.wards.some((x) => x.name === w && x.zone === v)) form.setValue('ward', ''); }}>
                        <option value="">Select zone</option>
                        {opts.data?.zones.map((z) => <option key={z} value={z}>{z}</option>)}
                      </select>
                    </FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="ward" render={({ field }) => (
                  <FormItem><FormLabel>Ward</FormLabel>
                    <FormControl>
                      <select {...field} className={selectClass} data-testid="select-form-ward" disabled={pending}
                        onChange={(e) => { const v = e.target.value; field.onChange(v); const w = opts.data?.wards.find((x) => x.name === v); if (w && !form.getValues('zone')) form.setValue('zone', w.zone, { shouldValidate: true }); }}>
                        <option value="">{zone ? 'Select ward' : 'Select ward (sets zone)'}</option>
                        {wards.map((w) => <option key={w.name} value={w.name}>{w.name}</option>)}
                      </select>
                    </FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="street" render={({ field }) => (
                  <FormItem><FormLabel>Street / Area</FormLabel><FormControl><Input placeholder="e.g. Shahid Bhagat Singh Road" {...field} data-testid="input-street" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="installationDate" render={({ field }) => (
                  <FormItem><FormLabel>Installation date</FormLabel><FormControl><Input type="date" max={new Date().toISOString().slice(0, 10)} {...field} data-testid="input-installation-date" /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="address" render={({ field }) => (
                <FormItem><FormLabel>Full address</FormLabel><FormControl><Input placeholder="Near landmark, street, locality, Mumbai" {...field} data-testid="input-address" /></FormControl><FormMessage /></FormItem>
              )} />

              <div>
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[#263238]"><MapPin className="h-4 w-4 text-[#F3A65A]" /> Location</div>
                <LocationPicker lat={lat} lng={lng} onPick={(a, b) => {
                  form.setValue('latitude', String(a), { shouldValidate: true, shouldDirty: true });
                  form.setValue('longitude', String(b), { shouldValidate: true, shouldDirty: true });
                }} />
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <FormField control={form.control} name="latitude" render={({ field }) => (
                    <FormItem><FormLabel>Latitude</FormLabel><FormControl><Input inputMode="decimal" placeholder="18.932200" className="font-mono" {...field} data-testid="input-latitude" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="longitude" render={({ field }) => (
                    <FormItem><FormLabel>Longitude</FormLabel><FormControl><Input inputMode="decimal" placeholder="72.826400" className="font-mono" {...field} data-testid="input-longitude" /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
                <p className="mt-1.5 text-xs text-[#64716D]">If the map does not load, type coordinates manually. Registered coordinates are the official pole location.</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={form.control} name="operationalStatus" render={({ field }) => (
                  <FormItem><FormLabel>Operational status</FormLabel>
                    <FormControl>
                      <select {...field} className={selectClass} data-testid="select-form-status" disabled={pending}
                        onChange={(e) => { field.onChange(e.target.value); if (e.target.value === savedStatus) form.setValue('statusChangeReason', ''); form.clearErrors('statusChangeReason'); }}>
                        {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </FormControl><FormMessage /></FormItem>
                )} />
              </div>
              {statusChanged && (
                <FormField control={form.control} name="statusChangeReason" render={({ field }) => (
                  <FormItem className="rounded-lg border border-[#F3A65A]/40 bg-[#F3A65A]/8 p-3">
                    <FormLabel>Reason for status change <span className="font-normal text-[#64716D]">({savedStatus} to {statusVal})</span></FormLabel>
                    <FormControl><Textarea rows={3} maxLength={1200} placeholder="Why is the status changing?" {...field} value={field.value ?? ''} disabled={pending} data-testid="input-status-change-reason" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              )}
              <FormField control={form.control} name="remarks" render={({ field }) => (
                <FormItem><FormLabel>Remarks <span className="font-normal text-[#64716D]">(optional)</span></FormLabel><FormControl><Textarea rows={3} {...field} data-testid="input-remarks" /></FormControl><FormMessage /></FormItem>
              )} />

              {serverError && <p className="lt-shake rounded-lg bg-[#D9534F]/8 px-3 py-2 text-sm text-[#B23B37]" role="alert" data-testid="text-form-error">{serverError}</p>}

              <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => onOpenChange(false)} disabled={pending} data-testid="button-cancel-pole"
                  className="rounded-lg border border-border px-4 py-2 text-sm font-semibold text-[#263238] transition hover:bg-[#F4F7F5] disabled:opacity-60">Cancel</button>
                <button type="submit" disabled={pending} data-testid="button-save-pole"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#164E50] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#123f41] active:scale-[.98] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3A65A]">
                  {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {pending ? 'Saving...' : isEdit ? 'Save changes' : 'Register pole'}
                </button>
              </div>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
