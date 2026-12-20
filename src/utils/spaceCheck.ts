import { parseStorage, REPACK_RATIO } from './installEstimate';

// Проверка места ПЕРЕД загрузкой. Во время установки на диске лежат сразу скачанная раздача
// и распакованная из неё игра (у репаков игра ещё и больше раздачи — они сжаты), поэтому
// «70 ГБ» из требований на пике превращаются в 150+ ГБ. Раньше нехватку замечали только
// после загрузки, перед установкой: часы скачивания впустую и непонятно, куда делось место.

interface SpacePlan {
  downloadDrive: string;
  gamesDrive: string;
  downloadFree: number | null;
  gamesFree: number | null;
  sameVolume: boolean;
}

export interface SpaceShortage {
  /** диск, где не хватает, например «C:» */
  drive: string;
  need: number;
  free: number;
  /** сколько займёт игра после установки, когда скачанные файлы удалятся */
  installed: number;
  download: number;
}

const GB = 1024 ** 3;

/** «64,9 ГБ», «820 МБ», «1,2 ТБ» */
export function formatBytesRu(bytes: number): string {
  if (bytes >= 1024 * GB) return `${(bytes / (1024 * GB)).toFixed(1).replace('.', ',')} ТБ`;
  if (bytes >= GB) return `${(bytes / GB).toFixed(bytes >= 100 * GB ? 0 : 1).replace('.', ',')} ГБ`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} МБ`;
}

/** Место из требований игры («Место на диске»): большее из минимальных и рекомендуемых */
function requirementsBytes(game: any): number | null {
  const sizes = ((game?.requirements || []) as { storage?: string }[]).map((r) => parseStorage(r.storage) || 0);
  const best = Math.max(0, ...sizes);
  return best > 0 ? best : null;
}

/**
 * Хватит ли места на загрузку и установку. null — хватает или оценить нельзя
 * (не Electron, неизвестен размер раздачи, ОС не ответила про свободное место).
 */
export async function checkSpaceForDownload(game: any, sourceSize: string | undefined, kind: string): Promise<SpaceShortage | null> {
  const electron = (window as any).electron;
  if (!electron?.diskSpacePlan) return null;
  const download = parseStorage(sourceSize);
  if (!download) return null;
  // Игра после установки: из требований, а если их нет — раздача × степень сжатия репака.
  // Меньше самой раздачи она не бывает (архив распаковывается минимум в свой размер).
  const installed = Math.max(download, requirementsBytes(game) ?? Math.round(download * REPACK_RATIO));

  let plan: SpacePlan;
  try {
    plan = await electron.diskSpacePlan(kind);
  } catch {
    return null;
  }
  if (!plan) return null;

  if (plan.sameVolume) {
    // один диск: на пике лежат и раздача, и распакованная игра
    const need = download + installed;
    if (plan.gamesFree !== null && plan.gamesFree < need) {
      return { drive: plan.gamesDrive, need, free: plan.gamesFree, installed, download };
    }
    return null;
  }
  if (plan.downloadFree !== null && plan.downloadFree < download) {
    return { drive: plan.downloadDrive, need: download, free: plan.downloadFree, installed, download };
  }
  if (plan.gamesFree !== null && plan.gamesFree < installed) {
    return { drive: plan.gamesDrive, need: installed, free: plan.gamesFree, installed, download };
  }
  return null;
}

/** Текст предупреждения для диалога */
export function shortageMessage(s: SpaceShortage): string {
  return (
    `На диске ${s.drive} может не хватить места: для загрузки и установки нужно примерно ${formatBytesRu(s.need)}, ` +
    `а свободно ${formatBytesRu(s.free)}.\n\n` +
    `Во время установки на диске лежат и скачанная раздача (${formatBytesRu(s.download)}), и распакованная игра ` +
    `(~${formatBytesRu(s.installed)}). После установки скачанные файлы удалятся, и игра займёт около ${formatBytesRu(s.installed)}.\n\n` +
    'Освободите место или выберите другой диск в Настройках → Хранилище.'
  );
}
