import { BundleType, getBundleType, getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { toast } from 'react-toastify';
import i18n from 'i18next';
import { Invokes } from '../types/invokes';
import { relaunch } from '@tauri-apps/plugin-process';
import { open } from '@tauri-apps/plugin-shell';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { create } from 'zustand';
import { isJobActive, useProcessStore } from './useProcessStore';
import { useUIStore } from './useUIStore';
import { useSettingsStore } from './useSettingsStore';
import { debouncedSave } from './useEditorStore';
import { isVideoExportBusy, useVideoExportStore } from './videoExport';

type UpdatePhase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'installing' | 'failed';

interface UpdateState {
  version: string;
  phase: UpdatePhase;
  progress: number | null;
  update: Update | null;
  installed: boolean;
}

export const useUpdateStore = create<UpdateState>(() => ({
  version: '',
  phase: 'idle',
  progress: null,
  update: null,
  installed: false,
}));

export const openReleases = () => open('https://github.com/lifefortech/RapidRAW-AI/releases');

const fail = (error: unknown) => {
  console.error('Update failed:', error);
  const { update } = useUpdateStore.getState();
  useUpdateStore.setState({ update: null, phase: 'failed', progress: null });
  void update?.close().catch(console.error);
};

export async function downloadUpdate() {
  const { update, phase, installed } = useUpdateStore.getState();
  if (!update || phase !== 'available') return;
  if (!installed) return openReleases();
  useUpdateStore.setState({ phase: 'downloading', progress: null });
  try {
    let total = 0;
    let received = 0;
    await update.download((message) => {
      if (message.event === 'Started') total = message.data.contentLength ?? 0;
      if (message.event === 'Progress' && total) {
        received += message.data.chunkLength;
        const progress = Math.min(99, Math.floor((received / total) * 100));
        if (progress !== useUpdateStore.getState().progress) useUpdateStore.setState({ progress });
      }
    });
    useUpdateStore.setState({ phase: 'ready', progress: null });
  } catch (error) {
    fail(error);
  }
}

export async function checkUpdates(automatic = false) {
  const { phase } = useUpdateStore.getState();
  if (!['idle', 'failed', 'current'].includes(phase) || (automatic && phase !== 'idle')) return;
  useUpdateStore.setState({ phase: 'checking' });
  try {
    const bundle = await getBundleType().catch(() => null);
    const installed =
      (bundle === BundleType.Nsis || bundle === BundleType.App) && (await invoke<boolean>(Invokes.InstalledForUpdates));
    const update = await check({ timeout: 15000 });
    useUpdateStore.setState({ update, installed, phase: update ? 'available' : 'current' });
    const settings = useSettingsStore.getState().appSettings;
    if (automatic && installed && settings?.checkForUpdates !== false && settings?.autoDownloadUpdates) {
      await downloadUpdate();
    }
    if (
      automatic &&
      update &&
      useUpdateStore.getState().update === update &&
      useSettingsStore.getState().appSettings?.checkForUpdates !== false
    ) {
      toast.info(i18n.t('library.splash.newVersionAvailable') + ' ' + update.version, {
        toastId: 'rapidraw-update',
        onClick: () => useUIStore.getState().setUI({ isSettingsOpen: true, settingsCategory: 'general' }),
      });
    }
  } catch (error) {
    fail(error);
  }
}

export function initializeUpdates(automatic: boolean) {
  if (!useUpdateStore.getState().version) {
    void getVersion()
      .then((version) => useUpdateStore.setState({ version }))
      .catch(console.error);
  }
  if (automatic) void checkUpdates(true);
}

export function hasActiveWork({
  activeAiTasks,
  aiJobs,
  jobs,
  externalEditSession,
}: ReturnType<typeof useProcessStore.getState>) {
  return (
    !!externalEditSession ||
    Object.keys(activeAiTasks).length > 0 ||
    !!aiJobs.current ||
    aiJobs.queued > 0 ||
    Object.values(jobs).some((job) => isJobActive(job.status))
  );
}

function updateBlocked() {
  return (
    useUIStore.getState().activeView !== 'library' ||
    hasActiveWork(useProcessStore.getState()) ||
    isVideoExportBusy(useVideoExportStore.getState().status)
  );
}

export async function installUpdate() {
  const { update, phase } = useUpdateStore.getState();
  if (!update || phase !== 'ready' || updateBlocked()) return;
  useUpdateStore.setState({ phase: 'installing' });
  try {
    debouncedSave.flush();
    await invoke(Invokes.FlushPendingWrites);
    if (updateBlocked()) {
      useUpdateStore.setState({ phase: 'ready' });
      return;
    }
    await update.install();
    await relaunch();
  } catch (error) {
    fail(error);
  }
}
