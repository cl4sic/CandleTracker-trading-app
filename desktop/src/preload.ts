import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

type MenuActionCallback = (action: string) => void;

contextBridge.exposeInMainWorld('candleTrackerDesktop', {
  platform: process.platform,
  onMenuAction: (callback: MenuActionCallback): (() => void) => {
    const listener = (_event: IpcRendererEvent, action: unknown) => {
      if (typeof action === 'string') {
        callback(action);
      }
    };
    ipcRenderer.on('candletracker:menu-action', listener);
    return () => {
      ipcRenderer.removeListener('candletracker:menu-action', listener);
    };
  },
});
