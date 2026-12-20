import type { QualityPreset } from './mediaQuality';

const codecs = ['h264', 'vp8', 'vp9', 'av1'] as const;
type Codec = typeof codecs[number];
const selected = new Map<string, Codec>();
const loading = new Map<string, Promise<void>>();
const key = (p: QualityPreset, screen: boolean) => p.id + (screen ? '-screen' : '-camera');

async function choose(p: QualityPreset, screen: boolean): Promise<Codec | undefined> {
  const media = navigator.mediaCapabilities;
  const send = RTCRtpSender.getCapabilities('video')?.codecs ?? [];
  const receive = RTCRtpReceiver.getCapabilities('video')?.codecs ?? [];
  const scores = await Promise.all(codecs.map(async codec => {
    const mime = 'video/' + codec;
    if (![send, receive].every(list => list.some(c => c.mimeType.toLowerCase() === mime))) return 0;
    const video = { ...p.resolution, contentType: mime, framerate: p.frameRate,
      bitrate: screen ? p.screenBitrate : p.cameraBitrate };
    try {
      const [enc, dec] = await Promise.all([
        media.encodingInfo({ type: 'webrtc', video }), media.decodingInfo({ type: 'webrtc', video }),
      ]);
      if (!enc.supported || !dec.supported || !enc.smooth || !dec.smooth) return 0;
      // Avoid software AV1/VP9 encoding just because the decoder is accelerated.
      if (!enc.powerEfficient && (codec === 'vp9' || codec === 'av1')) return 0;
      return (enc.powerEfficient ? 2 : 0) + (dec.powerEfficient ? 1 : 0);
    } catch { return 0; }
  }));
  const best = Math.max(...scores);
  return best ? codecs[scores.indexOf(best)] : undefined;
}

// Probe before screen capture. Awaiting a probe in the click handler can lose user activation.
export function warmVideoCodecs(p: QualityPreset) {
  return Promise.all([true, false].map(screen => {
    const id = key(p, screen);
    if (!loading.has(id)) loading.set(id, choose(p, screen).then(codec => {
      if (codec) selected.set(id, codec);
    }).catch(() => {}));
    return loading.get(id);
  }));
}

export function publishCodec(p: QualityPreset, screen: boolean) {
  const videoCodec = selected.get(key(p, screen));
  if (!videoCodec || videoCodec === 'vp8') return {};
  return { videoCodec, backupCodec: { codec: 'vp8' as const },
    ...(screen && videoCodec !== 'h264' ? { scalabilityMode: 'L1T1' as const } : {}) };
}

function prioritize(t: RTCRtpTransceiver, codec: Codec) {
  const caps = RTCRtpReceiver.getCapabilities('video')?.codecs;
  if (!caps?.length) return;
  const rank = (c: RTCRtpCodec) => {
    if (c.mimeType.toLowerCase() !== 'video/' + codec) return 4;
    if (codec !== 'h264') return 0;
    const fmt = c.sdpFmtpLine ?? '';
    if (!fmt.includes('packetization-mode=1')) return 3;
    if (/profile-level-id=4d00/i.test(fmt)) return 0;
    if (/profile-level-id=4200/i.test(fmt)) return 1;
    return 2;
  };
  // Retain every original codec, profile and repair mechanism (RTX, RED, FEC).
  t.setCodecPreferences([...caps].sort((a,b) => rank(a) - rank(b)));
}

export function preferPublisherProfile(t: RTCRtpTransceiver) {
  try { prioritize(t, 'h264'); } catch { /* browser defaults */ }
}

export function preferVideoCodecs(pc: RTCPeerConnection, p: QualityPreset, screen?: MediaStreamTrack | null) {
  try {
    for (const t of pc.getTransceivers()) {
      if (t.receiver.track.kind !== 'video' || t.receiver.track.readyState === 'ended') continue;
      const codec = selected.get(key(p, !!screen && t.sender.track === screen));
      if (!codec) continue;
      try { prioritize(t, codec); } catch { /* browser defaults */ }
    }
  } catch { /* older WebRTC implementation */ }
}
