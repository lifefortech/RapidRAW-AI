import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Images, Pipette, CircleOff, ScanFace, Scan, CloudSun } from 'lucide-react';
import clsx from 'clsx';
import { Invokes } from '../../../types/invokes';
import { useSettingsStore } from '../../../store/useSettingsStore';
import Button from '../../ui/Button';
import Slider from '../../ui/Slider';

const regions = { off: CircleOff, subject: Scan, people: ScanFace, sky: CloudSun };
type Zones = keyof typeof regions;

const looks = {
  daily: ['#48747c', '#f1d797'],
  natural: ['#bc947b', '#f4e4ce'],
  pearl: ['#b7adbc', '#fff7f4'],
  french: ['#6f4036', '#e3b387'],
  airy: ['#98b5bd', '#ecf4ec'],
  cream: ['#ceb08a', '#fff1d0'],
  film: ['#575642', '#dda273'],
  forest: ['#274e4a', '#b9c598'],
  sunset: ['#a34c41', '#ffcd85'],
  mono: ['#444444', '#e8e8e8'],
} as const;

type Look = keyof typeof looks;
type Reference = Record<'brightness' | 'contrast' | 'temperature' | 'tint' | 'saturation' | 'blacks', number>;
export type PortraitMode = {
  portrait: { look: Look | { reference: Reference }; strength: number; zones: Zones; labels: Record<string, string> };
};

export function zoneProgress(mode: PortraitMode, t: TFunction) {
  const zone = mode.portrait.zones;
  if (zone === 'off') return;
  const message =
    zone === 'people'
      ? t('library.aiJobs.kinds.faceMask')
      : zone === 'sky'
        ? t('library.aiJobs.kinds.skyMask')
        : t('library.aiJobs.kinds.foregroundMask');
  return toast.loading(message);
}
type Apply = (mode: PortraitMode) => void;
const storageKey = 'portrait.reference.v1';

function savedReference(): Reference | null {
  const saved = localStorage.getItem(storageKey);
  return saved ? JSON.parse(saved) : null;
}

function PortraitMenu({
  onSelect,
  count,
  hideContextMenu,
}: {
  onSelect: Apply;
  count: number;
  hideContextMenu(): void;
}) {
  const { t } = useTranslation();
  const [strength, setStrength] = useState(70);
  const [zones, setZones] = useState<Zones>('off');
  const labels = {
    subject: t('masks.types.subject'),
    background: t('modals.collage.background'),
    skin: t('contextMenus.portrait.skin'),
    eyes: t('contextMenus.portrait.eyes'),
    hair: t('editor.masks.settings.faceParts.hair'),
    sky: t('masks.types.sky'),
  };
  const zoneTitles = {
    off: t('settings.processing.colorManagement.modeOff'),
    subject: labels.subject,
    people: t('contextMenus.portrait.people'),
    sky: labels.sky,
  };
  const details = {
    off: [],
    people: [labels.skin, labels.eyes, labels.hair, labels.background],
    subject: [labels.subject, labels.background],
    sky: [labels.sky],
  };
  const [look, setLook] = useState<Look | 'reference'>('daily');
  const [reference] = useState(savedReference);

  const learn = async () => {
    hideContextMenu();
    try {
      const formats = useSettingsStore.getState().supportedTypes;
      const pick = (title: string) =>
        open({
          title,
          multiple: false,
          filters: formats
            ? [
                {
                  name: t('ui.imagePicker.filterLabel'),
                  extensions: [...formats.raw, ...formats.nonRaw],
                },
              ]
            : undefined,
        });
      const before = await pick(t('contextMenus.portrait.before'));
      if (!before) return;
      const after = await pick(t('contextMenus.portrait.after'));
      if (!after) return;
      if (before === after) {
        toast.error(t('contextMenus.portrait.same'));
        return;
      }
      const grade = await invoke<Reference>(Invokes.PortraitReference, { before, after });
      localStorage.setItem(storageKey, JSON.stringify(grade));
      toast.success(t('contextMenus.portrait.saved'));
    } catch (err) {
      toast.error(t('contextMenus.toasts.failedApplyAuto', { err }));
    }
  };

  const apply = () => {
    const style = look === 'reference' ? reference && { reference } : look;
    if (!style) return;
    hideContextMenu();
    onSelect({ portrait: { look: style, strength, zones, labels } });
  };

  return (
    <div className="w-80 max-w-[95vw] max-h-[80vh] overflow-y-auto bg-surface/95 p-3 text-sm text-text-primary">
      <div className="mb-3 flex items-center justify-between font-medium">
        {t('contextMenus.portrait.title')}
        <span className="flex items-center gap-1.5 text-xs text-text-secondary">
          <Images size={14} />
          {count}
        </span>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-1">
        {([...Object.keys(looks), 'reference'] as (Look | 'reference')[]).map((id) => (
          <button
            key={id}
            disabled={id === 'reference' && !reference}
            aria-pressed={look === id}
            onClick={() => {
              setLook(id);
              if (id === 'mono' || (id === 'reference' && reference?.saturation === -100)) setStrength(100);
            }}
            className={clsx(
              'flex items-center gap-2 rounded-md px-2 py-2 text-xs disabled:opacity-40',
              look === id ? 'bg-accent/15 text-accent' : 'hover:bg-card-active',
            )}
          >
            {id === 'reference' ? (
              <Pipette size={16} />
            ) : (
              <span
                className="size-4 shrink-0 rounded-full"
                style={{ background: `linear-gradient(135deg, ${looks[id][0]} 50%, ${looks[id][1]} 50%)` }}
              />
            )}
            <span className="truncate" data-tooltip={t(`contextMenus.portrait.${id}`)}>
              {t(`contextMenus.portrait.${id}`)}
            </span>
          </button>
        ))}
      </div>
      <fieldset className="mb-3 border-t border-text-secondary/15 pt-2">
        <legend className="pr-2 text-xs text-text-secondary">{t('contextMenus.portrait.zones')}</legend>
        <div className="grid grid-cols-4 gap-1">
          {(Object.keys(regions) as Zones[]).map((id) => {
            const Icon = regions[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={zones === id}
                onClick={() => setZones(id)}
                data-tooltip={zoneTitles[id]}
                className={clsx(
                  'flex min-w-0 flex-col items-center gap-1 rounded-md px-1 py-2 text-xs focus-visible:outline-accent',
                  zones === id ? 'bg-accent/15 text-accent' : 'hover:bg-card-active',
                )}
              >
                <Icon size={16} />
                <span className="max-w-full truncate">{zoneTitles[id]}</span>
              </button>
            );
          })}
        </div>
        {zones !== 'off' && <p className="mt-2 text-xs text-text-secondary">{details[zones].join(' · ')}</p>}
      </fieldset>
      <Slider
        label={t('adjustments.color.monochrome.strength')}
        suffix="%"
        min={1}
        max={100}
        step={1}
        defaultValue={70}
        value={strength}
        onChange={(e) => setStrength(Math.round(Number(e.target.value)))}
      />
      <div className="mt-3 flex items-center justify-between gap-2">
        <button className="text-xs text-text-secondary hover:text-accent" onClick={learn}>
          {t('contextMenus.portrait.learn')}
        </button>
        <Button onClick={apply}>{t('editor.snapshots.apply')}</Button>
      </div>
    </div>
  );
}

export const portraitMenu = (onSelect: Apply, count = 1) => [
  { customComponent: PortraitMenu, customProps: { onSelect, count } },
];
