import JSZip from "jszip";

/**
 * CoConstruct's "Download Project Data" ZIP, opened: the estimate (Excel), the Project Data page (HTML),
 * and the files under "Project Files - <job>/". Files are read only when asked for (they can be large).
 */
export type CcZipFile = { name: string; size: number; read: () => Promise<Buffer> };
export type CcZip = { estimate: Buffer | null; estimateName: string | null; html: string | null; files: CcZipFile[] };

export async function openCcZip(bytes: Buffer): Promise<CcZip> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error("The ZIP file could not be opened.");
  }
  let estimate: Buffer | null = null;
  let estimateName: string | null = null;
  let html: string | null = null;
  const files: CcZipFile[] = [];
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const parts = entry.name.split("/");
    const base = parts[parts.length - 1];
    if (!base || base.startsWith(".") || parts.includes("__MACOSX")) continue;
    if (parts.length === 1 && /^estimate\b.*\.xlsx$/i.test(base)) {
      estimate = await entry.async("nodebuffer");
      estimateName = base;
    } else if (parts.length === 1 && /^project data\b.*\.html?$/i.test(base)) {
      html = await entry.async("string");
    } else if (parts.length > 1) {
      // JSZip keeps the uncompressed size privately; the file list only needs it to skip copies.
      const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
      files.push({ name: base, size, read: () => entry.async("nodebuffer") });
    }
  }
  if (!html) throw new Error("This ZIP has no Project Data page. Use the ZIP from CoConstruct's Download Project Data.");
  return { estimate, estimateName, html, files };
}
