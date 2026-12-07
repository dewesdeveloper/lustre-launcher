// muteInstaller.cjs — заглушить музыку установщика репака (FitGirl, DODI и другие на Inno Setup
// играют её всё время установки), не трогая громкость системы и других программ.
//
// Как: отдельный скрытый PowerShell с небольшим C#-хелпером (Add-Type) раз в секунду обходит
// дерево процессов установщика (Toolhelp32: setup.exe → Setup.tmp → распаковщики) и через Windows
// Core Audio (IAudioSessionManager2 на всех активных устройствах вывода) ставит «без звука»
// (ISimpleAudioVolume.SetMute) их аудиосессиям — так же, как кнопка в «Микшере громкости».
// Каждую сессию глушим один раз: если игрок сам включит звук в микшере, повторно не трогаем.
// Хелпер завершается вместе с последним процессом установщика; восстанавливать ничего не нужно.
//
// Глушим только процессы из папки установщика и из временной папки (Setup.tmp, ISDone, unarc…).
// Игру, которую установщик запускает в конце («Запустить игру»), не трогаем: она лежит в папке
// установки, а Windows запоминает «без звука» для exe — игра осталась бы немой и дальше.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')

const CS = String.raw`
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class LustreMute {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCo {}

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int Item(int index, out IMMDevice device);
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object obj);
  }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr sessionGuid, int flags, out IntPtr control);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr sessionGuid, int flags, out IntPtr volume);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessions);
  }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int GetSession(int index, out IAudioSessionControl2 session);
  }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(out IntPtr name);
    [PreserveSig] int SetDisplayName(IntPtr name, IntPtr ctx);
    [PreserveSig] int GetIconPath(out IntPtr path);
    [PreserveSig] int SetIconPath(IntPtr path, IntPtr ctx);
    [PreserveSig] int GetGroupingParam(out Guid param);
    [PreserveSig] int SetGroupingParam(IntPtr param, IntPtr ctx);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr client);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr client);
    [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetProcessId(out uint pid);
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float level, IntPtr ctx);
    [PreserveSig] int GetMasterVolume(out float level);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr ctx);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct PROCESSENTRY32 {
    public uint dwSize, cntUsage, th32ProcessID; public IntPtr th32DefaultHeapID;
    public uint th32ModuleID, cntThreads, th32ParentProcessID; public int pcPriClassBase; public uint dwFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
  }
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snap, ref PROCESSENTRY32 e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snap, ref PROCESSENTRY32 e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr h, int flags, StringBuilder name, ref int size);

  static Dictionary<uint, uint> Parents() {
    var map = new Dictionary<uint, uint>();
    IntPtr snap = CreateToolhelp32Snapshot(2, 0);
    if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return map;
    try {
      var e = new PROCESSENTRY32(); e.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
      if (Process32FirstW(snap, ref e)) do { map[e.th32ProcessID] = e.th32ParentProcessID; } while (Process32NextW(snap, ref e));
    } finally { CloseHandle(snap); }
    return map;
  }

  static string ImagePath(uint pid) {
    IntPtr h = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION: хватает и для процессов с правами администратора
    if (h == IntPtr.Zero) return null;
    try { var sb = new StringBuilder(1024); int n = sb.Capacity; return QueryFullProcessImageNameW(h, 0, sb, ref n) ? sb.ToString() : null; }
    finally { CloseHandle(h); }
  }

  static bool Under(string file, string dir) {
    if (string.IsNullOrEmpty(file) || string.IsNullOrEmpty(dir)) return false;
    string d = dir.TrimEnd('\\') + "\\";
    return file.StartsWith(d, StringComparison.OrdinalIgnoreCase);
  }

  /** Сессии всех активных устройств вывода: (pid, id экземпляра, громкость) */
  static void ForEachSession(Action<uint, string, ISimpleAudioVolume> fn) {
    var en = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo();
    IMMDeviceCollection devs;
    if (en.EnumAudioEndpoints(0 /* eRender */, 1 /* DEVICE_STATE_ACTIVE */, out devs) != 0) return;
    int count; devs.GetCount(out count);
    var iid = typeof(IAudioSessionManager2).GUID;
    for (int i = 0; i < count; i++) {
      IMMDevice dev; if (devs.Item(i, out dev) != 0) continue;
      object o; if (dev.Activate(ref iid, 23 /* CLSCTX_ALL */, IntPtr.Zero, out o) != 0) continue;
      IAudioSessionEnumerator sessions; if (((IAudioSessionManager2)o).GetSessionEnumerator(out sessions) != 0) continue;
      int n; sessions.GetCount(out n);
      for (int k = 0; k < n; k++) {
        IAudioSessionControl2 s; if (sessions.GetSession(k, out s) != 0 || s == null) continue;
        uint pid; if (s.GetProcessId(out pid) != 0 || pid == 0) continue;
        string inst; s.GetSessionInstanceIdentifier(out inst);
        fn(pid, inst ?? (pid.ToString() + "#" + i + "#" + k), (ISimpleAudioVolume)s);
      }
    }
  }

  /** Состояние «без звука» у сессий процесса (для проверки): 1 — заглушен, 0 — нет, -1 — сессий нет */
  public static int IsMuted(int pid) {
    int res = -1;
    ForEachSession((p, inst, vol) => { if (p == (uint)pid) { bool m; vol.GetMute(out m); res = m ? (res == 0 ? 0 : 1) : 0; } });
    return res;
  }

  /** Включить/выключить звук сессий процесса (для проверок и отладки) */
  public static void SetMuteFor(int pid, bool mute) {
    ForEachSession((p, inst, vol) => { if (p == (uint)pid) vol.SetMute(mute, IntPtr.Zero); });
  }

  /**
   * Глушить, пока жив кто-то из дерева процессов rootPid (не дольше maxMinutes).
   * allowDirs — откуда процессы глушить (через «|»), denyDir — откуда нет (папка игры).
   */
  public static void Run(int rootPid, string allowDirs, string denyDir, int maxMinutes) {
    var tree = new HashSet<uint>(); tree.Add((uint)rootPid);
    var muted = new HashSet<string>();
    var allow = (allowDirs ?? "").Split(new[] { '|' }, StringSplitOptions.RemoveEmptyEntries);
    var deadline = DateTime.UtcNow.AddMinutes(maxMinutes);
    int gone = 0;
    while (DateTime.UtcNow < deadline) {
      var parents = Parents();
      bool added;
      do {
        added = false;
        foreach (var kv in parents) if (!tree.Contains(kv.Key) && tree.Contains(kv.Value) && kv.Key != kv.Value) { tree.Add(kv.Key); added = true; }
      } while (added);
      tree.RemoveWhere(p => !parents.ContainsKey(p));
      // все процессы установщика закрылись (несколько опросов подряд — на случай перезапуска с правами)
      if (tree.Count == 0) { if (++gone >= 3) return; } else gone = 0;
      if (tree.Count > 0) {
        try {
          ForEachSession((pid, inst, vol) => {
            if (!tree.Contains(pid) || muted.Contains(inst)) return;
            string img = ImagePath(pid);
            bool ok = pid == (uint)rootPid;
            if (!ok && img != null) foreach (var d in allow) if (Under(img, d)) { ok = true; break; }
            if (img != null && Under(img, denyDir)) ok = false;
            if (!ok) return;
            vol.SetMute(true, IntPtr.Zero);
            muted.Add(inst);
            Console.WriteLine("MUTED " + pid + " " + (img ?? ""));
          });
        } catch (Exception ex) { Console.WriteLine("ERR " + ex.Message); }
      }
      Thread.Sleep(1000);
    }
  }
}
`

const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`

/** Скрипт PowerShell: собрать хелпер и выполнить команду над ним */
function script(body) {
  return [
    '$ErrorActionPreference = "Stop"',
    `Add-Type -TypeDefinition @'\n${CS}\n'@`,
    body,
  ].join('\r\n')
}

function runScript(body, { wait = false, onLine } = {}) {
  if (process.platform !== 'win32') return Promise.resolve({ code: null, out: '' })
  const file = path.join(os.tmpdir(), `lustre-mute-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.ps1`)
  try {
    // BOM: Windows PowerShell 5.1 без него читает кириллицу в путях как ANSI
    fs.writeFileSync(file, '﻿' + script(body), 'utf8')
  } catch (e) { return Promise.resolve({ code: null, out: '', error: e.message }) }
  return new Promise((resolve) => {
    let child
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', file], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (e) {
      fs.promises.rm(file, { force: true }).catch(() => {})
      resolve({ code: null, out: '', error: e.message })
      return
    }
    let out = ''
    const onData = (d) => {
      const text = d.toString()
      out += text
      if (onLine) for (const line of text.split(/\r?\n/)) if (line.trim()) onLine(line.trim())
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    const done = (code) => {
      // файл скрипта нужен только на время компиляции, но удаляем по завершении: так проще
      fs.promises.rm(file, { force: true }).catch(() => {})
      resolve({ code, out })
    }
    child.on('error', () => done(null))
    child.on('exit', (code) => done(code))
    if (!wait) resolve({ code: null, out: '', child })
  })
}

/**
 * Заглушить звук установщика с PID pid и его дочерних процессов, пока они работают.
 * installerPath — сам установщик (его папка — источник «своих» процессов),
 * targetDir — папка установки игры (процессы оттуда не глушим).
 * Ничего не ждёт: хелпер работает сам и закрывается вместе с установщиком.
 */
function muteInstallerAudio({ pid, installerPath, targetDir, maxMinutes = 360 } = {}) {
  const root = Number(pid) || 0
  if (!root || process.platform !== 'win32') return
  const allow = [installerPath ? path.dirname(path.resolve(installerPath)) : '', os.tmpdir()]
    .filter(Boolean).map((d) => d.replace(/[\\/]+$/, '')).join('|')
  const deny = targetDir ? path.resolve(targetDir) : ''
  // установщик игры в папке, куда ставится игра (редко) — папку игры важнее не задеть
  void runScript(`[LustreMute]::Run(${root}, ${q(allow)}, ${q(deny)}, ${Math.max(1, Math.floor(maxMinutes))})`, {
    onLine: (line) => { if (/^(MUTED|ERR)/.test(line) || /exception|error/i.test(line)) console.log('[MuteInstaller]', line) },
  }).catch(() => {})
}

/** Для проверки: заглушены ли аудиосессии процесса (1 / 0 / -1 — сессий нет) */
async function isProcessMuted(pid) {
  const res = await runScript(`Write-Output ('STATE:' + [LustreMute]::IsMuted(${Number(pid) || 0}))`, { wait: true })
  const m = /STATE:(-?\d+)/.exec(res.out || '')
  return m ? Number(m[1]) : null
}

module.exports = { muteInstallerAudio, isProcessMuted, _runScript: runScript }
