import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Images, Pipette } from 'lucide-react';
import clsx from 'clsx';
import { Invokes } from '../../../types/invokes';
import { useSettingsStore } from '../../../store/useSettingsStore';
import Button from '../../ui/Button';
import Slider from '../../ui/Slider';

const looks = {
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
export type PortraitMode = { portrait: { look: Look | { reference: Reference }; strength: number } };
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
  const [strength, setStrength] = useState(100);
  const [look, setLook] = useState<Look | 'reference'>('natural');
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
    onSelect({ portrait: { look: style, strength } });
  };

  return (
    <div className="w-72 max-h-[80vh] overflow-y-auto bg-surface/95 p-3 text-sm text-text-primary">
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
            onClick={() => setLook(id)}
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
      <Slider
        label={t('adjustments.color.monochrome.strength')}
        suffix="%"
        min={1}
        max={100}
        step={1}
        defaultValue={100}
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
