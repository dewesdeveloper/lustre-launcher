// Only request the native backend. Chromium retains its device blocklist and fallback.
module.exports = function configureVideo(app, platform = process.platform) {
  const cli = app.commandLine
  if (platform !== 'win32' || ['lustre-no-gpu', 'lustre-default-video', 'disable-gpu',
    'disable-accelerated-video-encode'].some(key => cli.hasSwitch(key))) return
  const feature = 'D3D12VideoEncodeAccelerator'
  const enabled = cli.getSwitchValue('enable-features')
  if ([enabled, cli.getSwitchValue('disable-features')].some(s => s.includes(feature))) return
  cli.appendSwitch('enable-features', [enabled, feature].filter(Boolean).join(','))
}
