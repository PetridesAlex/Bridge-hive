'use client';

import { Building2, Layers } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { WardLibraryDialog } from '@/components/org/ward-library-dialog';
import type { WardUnitOption } from '@/components/org/ward-unit-selector';
import { cn } from '@/lib/utils';

type LocationOption = { id: string; name: string };

export function WardLibraryPanel({
  slug,
  locations,
  wards: initialWards,
  defaultLocationId = '',
  canManageWards,
}: {
  slug: string;
  locations: LocationOption[];
  wards: WardUnitOption[];
  defaultLocationId?: string;
  canManageWards: boolean;
}) {
  const router = useRouter();
  const [wards, setWards] = useState(initialWards);
  const [locationId, setLocationId] = useState(
    defaultLocationId || locations[0]?.id || '',
  );

  const selectedLocation = useMemo(
    () => locations.find((location) => location.id === locationId) ?? null,
    [locations, locationId],
  );

  const locationWards = useMemo(
    () =>
      wards
        .filter((ward) => ward.locationId === locationId)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name)),
    [wards, locationId],
  );

  function handleCreated(
    created: Array<{ id: string; name: string; locationId: string }>,
  ) {
    setWards((prev) => {
      const next = [...prev];
      for (const row of created) {
        if (!next.some((ward) => ward.id === row.id)) {
          next.push({
            id: row.id,
            name: row.name,
            locationId: row.locationId,
          });
        }
      }
      return next;
    });
    if (created[0]?.locationId) setLocationId(created[0].locationId);
    router.refresh();
  }

  if (!locations.length) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-[#16384f]/20 bg-[#071d30] px-6 py-10 text-center text-white shadow-[0_18px_40px_rgba(7,29,48,0.16)]">
        <span
          aria-hidden
          className="pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full bg-[#5ec8ff]/25 blur-2xl"
        />
        <span
          aria-hidden
          className="bh-orb-drift pointer-events-none absolute -bottom-12 right-10 h-24 w-24 rounded-full bg-[#e4b334]/25 blur-2xl"
        />
        <span className="relative mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[#5ec8ff] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_16px_rgba(94,200,255,0.35)]">
          <Layers className="h-4 w-4" strokeWidth={2.4} aria-hidden />
        </span>
        <h2 className="relative mt-3 text-lg font-semibold tracking-tight">
          Ward library
        </h2>
        <p className="relative mx-auto mt-2 max-w-sm text-sm leading-6 text-white/75">
          Add a location first. Units are saved per location and stay private to
          this organization.
        </p>
      </section>
    );
  }

  return (
    <section className="bh-org-enter relative overflow-hidden rounded-2xl border border-[#16384f]/25 bg-white shadow-[0_18px_40px_rgba(7,29,48,0.12)]">
      <header className="relative flex flex-wrap items-start justify-between gap-4 overflow-hidden bg-[#071d30] px-5 py-4 text-white sm:px-6">
        <span
          aria-hidden
          className="pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full bg-[#5ec8ff]/25 blur-2xl"
        />
        <span
          aria-hidden
          className="bh-orb-drift pointer-events-none absolute -bottom-12 right-16 h-24 w-24 rounded-full bg-[#e4b334]/25 blur-2xl"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[linear-gradient(90deg,transparent,#5ec8ff,transparent)]"
        />
        <div className="relative flex min-w-0 max-w-lg items-start gap-3.5">
          <span className="mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#5ec8ff] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_16px_rgba(94,200,255,0.35)]">
            <Layers className="h-5 w-5" strokeWidth={2.4} aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5ec8ff]">
              Standard units
            </p>
            <h2 className="mt-1 text-[20px] font-bold leading-none tracking-[-0.03em] text-white">
              Ward library
            </h2>
            <p className="mt-1.5 text-sm text-white/75">
              Standard units for your locations — private to this organization.
            </p>
          </div>
        </div>
        {canManageWards ? (
          <div className="relative">
            <WardLibraryDialog
              slug={slug}
              locations={locations}
              wards={wards}
              defaultLocationId={locationId}
              compactTrigger={false}
              triggerTone="gold"
              triggerLabel="Add wards"
              onCreated={(created) => handleCreated(created)}
            />
          </div>
        ) : null}
      </header>

      <div className="bg-[linear-gradient(180deg,rgba(22,166,182,0.1)_0%,rgba(232,242,250,0.55)_38%,#ffffff_100%)] px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
        <div
          role="tablist"
          aria-label="Locations"
          className="flex flex-wrap gap-2"
        >
          {locations.map((location) => {
            const count = wards.filter(
              (ward) => ward.locationId === location.id,
            ).length;
            const active = location.id === locationId;
            return (
              <button
                key={location.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLocationId(location.id)}
                className={cn(
                  'group relative min-w-[11.5rem] overflow-hidden rounded-2xl px-4 py-3 text-left transition-[background-color,box-shadow,transform] duration-200 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
                  active
                    ? 'bg-[#071d30] text-white shadow-[0_12px_24px_rgba(7,29,48,0.22)]'
                    : 'bg-white/80 text-bh-text ring-1 ring-[#16384f]/10 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_10px_22px_rgba(7,29,48,0.08)]',
                )}
              >
                <span className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      'mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg',
                      active
                        ? 'bg-[#e4b334] text-[#071d30]'
                        : 'bg-bh-teal-soft text-bh-teal-strong',
                    )}
                  >
                    <Building2 className="h-3.5 w-3.5" strokeWidth={2.3} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold tracking-tight">
                      {location.name}
                    </span>
                    <span
                      className={cn(
                        'mt-0.5 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
                        active
                          ? 'bg-white/12 text-[#5ec8ff]'
                          : 'bg-bh-subtle text-bh-text-muted',
                      )}
                    >
                      {count === 1 ? '1 unit' : `${count} units`}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          aria-label={
            selectedLocation
              ? `Units at ${selectedLocation.name}`
              : 'Location units'
          }
          className="mt-4"
        >
          {locationWards.length === 0 ? (
            <div className="relative overflow-hidden rounded-[1.35rem] border border-[#16384f]/12 bg-gradient-to-b from-white via-[#f7fbfd] to-[#eef6fa] px-6 py-10 text-center shadow-[0_16px_36px_rgba(7,29,48,0.07),inset_0_1px_0_rgba(255,255,255,0.9)]">
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#16a6b6]/50 to-transparent"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -left-10 -top-12 h-28 w-28 rounded-full bg-bh-teal/18 blur-3xl"
              />
              <span
                aria-hidden
                className="bh-orb-drift pointer-events-none absolute -bottom-12 right-4 h-24 w-24 rounded-full bg-[#e4b334]/18 blur-3xl"
              />
              <span className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_12px_24px_rgba(228,179,52,0.38)] ring-1 ring-white/50">
                <Layers className="h-[1.35rem] w-[1.35rem]" strokeWidth={2.4} aria-hidden />
              </span>
              <p className="relative mt-5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#0a5f69]">
                Department coverage
              </p>
              <h3 className="relative mt-2 text-[1.35rem] font-semibold tracking-[-0.03em] text-[#071d30] sm:text-[1.45rem]">
                Set up your first unit
              </h3>
              <p className="relative mx-auto mt-2.5 max-w-[22rem] text-[0.95rem] font-medium leading-relaxed tracking-[-0.01em] text-[#4a6270]">
                <span className="font-semibold text-[#071d30]">
                  {selectedLocation?.name ?? 'This location'}
                </span>{' '}
                has no departments yet. Choose units from the library to route
                shifts with precision.
              </p>
              {canManageWards ? (
                <div className="relative mt-6 flex justify-center">
                  <WardLibraryDialog
                    slug={slug}
                    locations={locations}
                    wards={wards}
                    defaultLocationId={locationId}
                    compactTrigger={false}
                    triggerTone="navy"
                    triggerLabel="Browse unit library"
                    onCreated={(created) => handleCreated(created)}
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {locationWards.map((ward) => (
                <li
                  key={ward.id}
                  className="rounded-full bg-white/90 px-3 py-1.5 text-sm font-medium text-[#071d30] ring-1 ring-[#16384f]/10 shadow-[0_4px_12px_rgba(7,29,48,0.04)]"
                >
                  {ward.name}
                </li>
              ))}
              {canManageWards ? (
                <li className="flex items-center">
                  <WardLibraryDialog
                    slug={slug}
                    locations={locations}
                    wards={wards}
                    defaultLocationId={locationId}
                    compactTrigger
                    triggerLabel="+ Add more"
                    onCreated={(created) => handleCreated(created)}
                  />
                </li>
              ) : null}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
