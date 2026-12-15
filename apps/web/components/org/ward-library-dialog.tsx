'use client';

import {
  STANDARD_WARD_LIBRARY,
  normalizeWardName,
  wardNameExistsAmong,
} from '@bridge-hive/domain';
import { ArrowRight, Check, Layers, Plus, Search } from 'lucide-react';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';

import {
  createWardsBatchAction,
  type CreatedWardRow,
} from '@/app/actions/locations';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';

import type { WardUnitOption } from './ward-unit-selector';

type LocationOption = { id: string; name: string };

export function WardLibraryDialog({
  slug,
  locations,
  wards,
  defaultLocationId = '',
  canManage = true,
  triggerLabel = '+ Add from ward library',
  compactTrigger = true,
  triggerTone = 'navy',
  onCreated,
  autoSelectSingle = true,
}: {
  slug: string;
  locations: LocationOption[];
  wards: WardUnitOption[];
  defaultLocationId?: string;
  canManage?: boolean;
  triggerLabel?: string;
  compactTrigger?: boolean;
  triggerTone?: 'gold' | 'navy';
  /** Called with newly created wards; parent should merge into local wards state. */
  onCreated?: (created: CreatedWardRow[], autoSelectWardId: string | null) => void;
  /** When exactly one new ward is added, return its id for auto-select. */
  autoSelectSingle?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [locationId, setLocationId] = useState(defaultLocationId);
  const [selected, setSelected] = useState<string[]>([]);
  const [customName, setCustomName] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [pending, startTransition] = useTransition();

  const savedNames = useMemo(
    () =>
      wards
        .filter((ward) => ward.locationId === locationId)
        .map((ward) => ward.name),
    [wards, locationId],
  );

  const filteredLibrary = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return [...STANDARD_WARD_LIBRARY];
    return STANDARD_WARD_LIBRARY.filter((label) =>
      label.toLowerCase().includes(q),
    );
  }, [libraryQuery]);

  function resetForm(nextLocation = defaultLocationId) {
    setLocationId(nextLocation);
    setSelected([]);
    setCustomName('');
    setCustomError(null);
    setLibraryQuery('');
  }

  function toggleLabel(label: string) {
    if (wardNameExistsAmong(label, savedNames)) return;
    setSelected((prev) =>
      prev.includes(label)
        ? prev.filter((item) => item !== label)
        : [...prev, label],
    );
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) resetForm(defaultLocationId || locationId);
  }

  function handleSave() {
    if (!locationId) {
      toast.error('Select a location first.');
      return;
    }

    const trimmedCustom = normalizeWardName(customName);
    if (customName && !trimmedCustom) {
      setCustomError('Ward / unit name cannot be blank.');
      return;
    }
    if (trimmedCustom && wardNameExistsAmong(trimmedCustom, savedNames)) {
      setCustomError(
        `“${trimmedCustom}” is already saved for this location.`,
      );
      return;
    }
    if (
      trimmedCustom &&
      selected.some((label) =>
        label.toLowerCase() === trimmedCustom.toLowerCase(),
      )
    ) {
      setCustomError('That custom name is already selected above.');
      return;
    }

    const names = [...selected];
    if (trimmedCustom) names.push(trimmedCustom);

    if (names.length === 0) {
      toast.error('Select at least one ward / unit to add.');
      return;
    }

    setCustomError(null);
    startTransition(async () => {
      const result = await createWardsBatchAction({
        slug,
        locationId,
        names,
      });

      if (result.error && !result.created?.length) {
        toast.error(result.error);
        return;
      }

      const created = result.created ?? [];
      const autoSelectWardId =
        autoSelectSingle && created.length === 1 ? created[0].id : null;

      if (created.length > 0) {
        toast.success(
          created.length === 1
            ? `Added “${created[0].name}”`
            : `Added ${created.length} wards / units`,
        );
      } else if (result.skippedNames?.length) {
        toast.error('Those ward / unit names are already saved for this location.');
        return;
      }

      onCreated?.(created, autoSelectWardId);
      setOpen(false);
      resetForm(locationId);
    });
  }

  if (!canManage) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={compactTrigger ? 'link' : triggerTone === 'gold' ? 'honey' : 'default'}
          size={compactTrigger ? 'sm' : 'lg'}
          data-bh-cta={compactTrigger ? 'link' : triggerTone}
          className={cn(
            compactTrigger
              ? 'h-auto px-0 py-0 text-xs font-medium text-bh-teal-strong transition-colors hover:text-[#071d30]'
              : cn(
                  'group relative min-h-11 justify-between gap-3 overflow-hidden rounded-xl px-3.5 font-semibold transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
                  triggerTone === 'gold'
                    ? 'border-0 bg-[#e4b334] text-[#071d30] shadow-[0_10px_22px_rgba(228,179,52,0.38)] hover:bg-[#f0c14d] hover:shadow-[0_14px_28px_rgba(228,179,52,0.48)]'
                    : 'border border-white/10 bg-[#071d30] text-white shadow-[0_12px_28px_rgba(7,29,48,0.28)] hover:bg-[#0a283c] hover:shadow-[0_16px_32px_rgba(7,29,48,0.36)]',
                ),
          )}
        >
          {compactTrigger ? (
            triggerLabel
          ) : (
            <>
              <span className="inline-flex items-center gap-2.5">
                <span
                  className={cn(
                    'grid h-7 w-7 place-items-center rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]',
                    triggerTone === 'gold'
                      ? 'bg-[#071d30] text-[#e4b334]'
                      : 'bg-[#e4b334] text-[#071d30]',
                  )}
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />
                </span>
                {triggerLabel.replace(/^\+\s*/, '')}
              </span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden
              />
            </>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent
        className={cn(
          'left-1/2 top-1/2 flex max-h-[min(92dvh,44rem)] w-[min(100vw-1rem,36rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-0 overflow-hidden rounded-[1.35rem] border-[#16384f]/15 bg-gradient-to-b from-white via-[#f8fbfd] to-[#eef5fa] p-0 shadow-[0_28px_64px_rgba(7,29,48,0.22)] sm:max-w-xl',
        )}
      >
        <div className="relative shrink-0 border-b border-[#16384f]/10 px-5 pb-4 pt-5 pr-12 sm:px-6 sm:pt-6">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#16a6b6]/55 to-transparent"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-[#e4b334]/18 blur-2xl"
          />
          <div className="relative flex items-start gap-3">
            <span className="mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_10px_22px_rgba(228,179,52,0.35)] ring-1 ring-white/50">
              <Layers className="h-5 w-5" strokeWidth={2.4} aria-hidden />
            </span>
            <div className="min-w-0 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#0a5f69]">
                Organization library
              </p>
              <DialogTitle className="text-[1.2rem] font-semibold tracking-[-0.02em] text-[#071d30] sm:text-[1.3rem]">
                Ward / unit library
              </DialogTitle>
              <DialogDescription className="text-[0.9rem] leading-relaxed text-[#4a6270]">
                Choose standard healthcare units for a location. Names stay
                private to your organization.
              </DialogDescription>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          <div className="space-y-2">
            <Label
              htmlFor="ward-library-location"
              className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0a5f69]"
            >
              Location
            </Label>
            <Select
              id="ward-library-location"
              value={locationId}
              onChange={(e) => {
                setLocationId(e.target.value);
                setSelected([]);
                setCustomError(null);
              }}
              className="h-11 rounded-xl border-[#16384f]/15 bg-white shadow-[0_8px_18px_rgba(7,29,48,0.04)]"
            >
              <option value="">Select location…</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label
                htmlFor="ward-library-search"
                className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0a5f69]"
              >
                Standard units
              </Label>
              <span
                className={cn(
                  'inline-flex min-w-[5.5rem] items-center justify-center rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums',
                  selected.length > 0
                    ? 'bg-[#071d30] text-white'
                    : 'bg-[#16384f]/08 text-[#4a6270]',
                )}
              >
                {selected.length} selected
              </span>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8aa0ae]"
                aria-hidden
              />
              <Input
                id="ward-library-search"
                type="search"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
                placeholder={
                  locationId
                    ? 'Search units…'
                    : 'Select a location to browse units'
                }
                disabled={!locationId}
                className="h-11 rounded-xl border-[#16384f]/15 bg-white pl-10 shadow-[0_8px_18px_rgba(7,29,48,0.04)]"
              />
            </div>

            {!locationId ? (
              <p className="rounded-xl border border-dashed border-[#16384f]/15 bg-white/70 px-3.5 py-4 text-center text-sm text-[#4a6270]">
                Choose a location above to enable the unit library.
              </p>
            ) : filteredLibrary.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#16384f]/15 bg-white/70 px-3.5 py-4 text-center text-sm text-[#4a6270]">
                No units match “{libraryQuery.trim()}”.
              </p>
            ) : (
              <ul className="grid max-h-[min(40vh,18rem)] gap-2 overflow-y-auto overscroll-contain pr-0.5 sm:grid-cols-2 sm:max-h-[min(42vh,20rem)]">
                {filteredLibrary.map((label) => {
                  const alreadySaved = wardNameExistsAmong(label, savedNames);
                  const isSelected = selected.includes(label);
                  return (
                    <li key={label}>
                      <button
                        type="button"
                        disabled={alreadySaved}
                        onClick={() => toggleLabel(label)}
                        className={cn(
                          'flex min-h-[3.1rem] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-all duration-200',
                          alreadySaved &&
                            'cursor-not-allowed border-[#16384f]/10 bg-[#f1f5f8] text-[#7a8f9c]',
                          !alreadySaved &&
                            isSelected &&
                            'border-[#16a6b6] bg-[#e8f7f9] text-[#071d30] shadow-[0_8px_18px_rgba(22,166,182,0.14)] ring-1 ring-[#16a6b6]/25',
                          !alreadySaved &&
                            !isSelected &&
                            'border-[#16384f]/12 bg-white text-[#071d30] hover:-translate-y-0.5 hover:border-[#16a6b6]/40 hover:shadow-[0_10px_20px_rgba(7,29,48,0.08)] motion-reduce:hover:translate-y-0',
                        )}
                      >
                        <span className="font-semibold leading-snug tracking-[-0.01em]">
                          {label}
                        </span>
                        {alreadySaved ? (
                          <span className="shrink-0 rounded-full bg-[#16384f]/08 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#6b8290]">
                            Added
                          </span>
                        ) : isSelected ? (
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#087f8c] text-white shadow-sm">
                            <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
                          </span>
                        ) : (
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[#16384f]/15 bg-white text-[#91a8b5]">
                            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2 rounded-2xl border border-[#16384f]/10 bg-white/80 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] sm:p-4">
            <Label
              htmlFor="ward-library-custom"
              className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0a5f69]"
            >
              Custom unit
            </Label>
            <Input
              id="ward-library-custom"
              value={customName}
              onChange={(e) => {
                setCustomName(e.target.value);
                setCustomError(null);
              }}
              placeholder="e.g. Day Surgery Unit"
              disabled={!locationId || pending}
              className="h-11 rounded-xl border-[#16384f]/15 bg-white"
            />
            {customError ? (
              <p className="text-xs font-semibold text-bh-danger" role="alert">
                {customError}
              </p>
            ) : (
              <p className="text-[11px] leading-5 text-[#6b8290]">
                Optional. Duplicates on the same location are blocked
                automatically.
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 border-t border-[#16384f]/10 bg-white/90 px-5 py-3.5 backdrop-blur-sm sm:px-6 sm:py-4">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-center text-[11px] font-medium text-[#6b8290] sm:text-left">
              {selected.length + (customName.trim() ? 1 : 0) > 0
                ? `${selected.length + (customName.trim() ? 1 : 0)} ready to add`
                : 'Select units or add a custom name'}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => setOpen(false)}
                className="h-10 flex-1 rounded-xl sm:flex-none"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={pending || !locationId}
                onClick={handleSave}
                className="h-10 flex-1 rounded-xl bg-[#071d30] px-4 font-semibold text-white shadow-[0_10px_22px_rgba(7,29,48,0.22)] hover:bg-[#0a283c] sm:min-w-[9.5rem] sm:flex-none"
              >
                {pending ? 'Adding…' : 'Add to location'}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
