import { useTranslation } from 'react-i18next';
import {
  useUpdateStore,
  checkUpdates,
  downloadUpdate,
  installUpdate,
  openReleases,
  hasActiveWork,
} from '../../../store/useUpdateStore';
import { useProcessStore } from '../../../store/useProcessStore';
import { useUIStore } from '../../../store/useUIStore';
import { useVideoExportStore, isVideoExportBusy } from '../../../store/videoExport';
import Button from '../../ui/Button';
import SettingItem from './SettingItem';

export default function SoftwareUpdate({ pendingSettings }: { pendingSettings: boolean }) {
  const { t } = useTranslation();
  const { version, phase, progress, update, installed } = useUpdateStore();
  const busy = useProcessStore(hasActiveWork);
  const editing = useUIStore((s) => s.activeView !== 'library');
  const video = useVideoExportStore((s) => isVideoExportBusy(s.status));
  const blocked = pendingSettings || busy || editing || video;
  const ready = phase === 'ready';
  const status =
    phase === 'failed'
      ? t('settings.general.updateFailed')
      : phase === 'current'
        ? t('library.splash.latestVersion')
        : ready && blocked
          ? t('settings.general.updateBusy')
          : phase === 'downloading'
            ? t('settings.general.downloadingUpdate') + (progress === null ? '…' : ' ' + progress + '%')
            : update?.body?.slice(0, 500);
  return (
    <SettingItem
      stacked
      label={t('library.splash.version', { version }) + (update ? ' → ' + update.version : '')}
      description={status}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={['checking', 'installing', 'downloading'].includes(phase) || (ready && blocked)}
          onClick={() => (ready ? installUpdate() : update ? downloadUpdate() : checkUpdates())}
        >
          {ready || phase === 'installing'
            ? t('settings.general.installUpdate')
            : update
              ? t('library.splash.downloadVersion', { version: update.version })
              : t('settings.general.checkForUpdates') + (phase === 'checking' ? '…' : '')}
        </Button>
        {(!update || installed) && (
          <button type="button" className="text-accent hover:underline" onClick={openReleases}>
            {t('settings.general.releases')} ↗
          </button>
        )}
      </div>
    </SettingItem>
  );
}
