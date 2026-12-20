// Select the desktop router without granting access to native IPC.
require('electron').contextBridge.exposeInMainWorld('electron', {})
