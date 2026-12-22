/** Tên gợi ý từ User-Agent, có thể thiếu hoặc không chính xác. */
export function loginDevice(agent: string | null) {
  if (!agent) return 'Không rõ thiết bị';
  const browser =
    /Edg(e|A|iOS)?\//i.test(agent) ? 'Edge' :
    /OPR\/|OPiOS\//i.test(agent) ? 'Opera' :
    /SamsungBrowser\//i.test(agent) ? 'Samsung Internet' :
    /Coc_Coc_Browser\//i.test(agent) ? 'Cốc Cốc' :
    /Firefox\/|FxiOS\//i.test(agent) ? 'Firefox' :
    /Chrome\/|CriOS\//i.test(agent) ? 'Chrome' :
    /Safari\//i.test(agent) ? 'Safari' : null;
  const device =
    /iPad|Macintosh.+Mobile\//i.test(agent) ? 'iPad' :
    /iPhone|iPod/i.test(agent) ? 'iPhone' :
    /Android/i.test(agent) ? 'Android' :
    /Windows/i.test(agent) ? 'Windows' :
    /CrOS/i.test(agent) ? 'ChromeOS' :
    /Macintosh|Mac OS X/i.test(agent) ? 'macOS' :
    /Linux/i.test(agent) ? 'Linux' : null;
  return [browser, device].filter(Boolean).join(' · ') || 'Không rõ thiết bị';
}
