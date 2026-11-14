import { useEffect, useMemo, useState } from "react";
import JSZip from "jszip";

const MAX_ARCHIVE_BYTES = 30 * 1024 * 1024;
const MAX_ENTRY_BYTES = 12 * 1024 * 1024;
const MAX_ENTRIES = 500;
const TEXT_EXTENSIONS = new Set(["txt", "md", "csv", "json", "xml", "html", "htm", "css", "js", "jsx", "ts", "tsx", "py", "c", "cpp", "h", "hpp", "java", "php", "sql", "sh", "yml", "yaml", "log", "ini", "env", "gitignore"]);
const IMAGE_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp" };
const extensionOf = (name) => String(name || "").split(".").pop().toLowerCase();
const sizeLabel = (size) => size < 1024 ? `${size} B` : size < 1024 ** 2 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 ** 2).toFixed(1)} MB`;

/** Read-only archive inspection: no extracted HTML/script is ever executed. */
export default function ZipArchiveViewer({ url, archiveName = "Archive" }) {
  const [archive, setArchive] = useState(null);
  const [entries, setEntries] = useState([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [content, setContent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    setBusy(true);
    setError("");
    setEntries([]);
    setSelected("");
    setContent(null);
    setArchive(null);
    (async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`Could not open archive (HTTP ${response.status}).`);
        const length = Number(response.headers.get("content-length") || 0);
        if (length > MAX_ARCHIVE_BYTES) throw new Error("Archives larger than 30 MB must be downloaded to inspect.");
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength > MAX_ARCHIVE_BYTES) throw new Error("Archives larger than 30 MB must be downloaded to inspect.");
        const zip = await JSZip.loadAsync(buffer, { checkCRC32: false });
        const list = Object.values(zip.files).filter((entry) => !entry.dir && !entry.name.startsWith("__MACOSX/") && !entry.name.split("/").some((part) => part === ".."));
        if (list.length > MAX_ENTRIES) throw new Error("This archive contains too many files for the browser viewer. Download it instead.");
        if (!disposed) {
          setArchive(zip);
          setEntries(list.map((entry) => ({ name: entry.name, bytes: entry._data?.uncompressedSize ?? 0 })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
        }
      } catch (err) {
        if (!disposed && err?.name !== "AbortError") setError(err.message || "Unable to read this ZIP archive.");
      } finally {
        if (!disposed) setBusy(false);
      }
    })();
    return () => { disposed = true; controller.abort(); };
  }, [url]);

  useEffect(() => {
    let disposed = false;
    let objectUrl = "";
    setContent(null);
    if (!archive || !selected) return undefined;
    setOpening(true);
    (async () => {
      try {
        const entry = archive.file(selected);
        if (!entry) throw new Error("File not found in the archive.");
        if ((entry._data?.uncompressedSize || 0) > MAX_ENTRY_BYTES) throw new Error("This file is larger than the 12 MB preview limit.");
        const ext = extensionOf(selected);
        const isText = TEXT_EXTENSIONS.has(ext);
        const isImage = Boolean(IMAGE_TYPES[ext]);
        const isPdf = ext === "pdf";
        if (isText) {
          const value = await entry.async("string");
          if (!disposed) setContent({ kind: "text", value });
        } else if (isImage || isPdf) {
          const bytes = await entry.async("uint8array");
          if (bytes.byteLength > MAX_ENTRY_BYTES) throw new Error("File exceeds the preview size limit.");
          objectUrl = URL.createObjectURL(new Blob([bytes], { type: isPdf ? "application/pdf" : IMAGE_TYPES[ext] }));
          if (!disposed) setContent({ kind: isPdf ? "pdf" : "image", url: objectUrl });
        } else if (!disposed) {
          setContent({ kind: "download" });
        }
      } catch (err) {
        if (!disposed) setContent({ kind: "error", message: err.message });
      } finally {
        if (!disposed) setOpening(false);
      }
    })();
    return () => { disposed = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [archive, selected]);

  const filtered = useMemo(() => entries.filter((entry) => entry.name.toLowerCase().includes(query.toLowerCase())), [entries, query]);

  const downloadEntry = async () => {
    const entry = archive?.file(selected);
    if (!entry) return;
    try {
      if ((entry._data?.uncompressedSize || 0) > MAX_ENTRY_BYTES) throw new Error("This file is too large for in-browser extraction. Download the ZIP instead.");
      const blob = await entry.async("blob");
      const link = document.createElement("a");
      const objectUrl = URL.createObjectURL(blob);
      link.href = objectUrl;
      link.download = selected.split("/").pop() || "file";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      setContent({ kind: "error", message: err.message });
    }
  };

  if (busy) return <div className="flex h-full items-center justify-center text-sm text-slate-300">Opening ZIP archive…</div>;
  if (error) return <div className="flex h-full items-center justify-center p-6 text-center text-sm text-rose-300">{error}</div>;
  return (
    <div className="flex h-full min-h-0 flex-col text-slate-200 md:flex-row" aria-label={`Files in ${archiveName}`}>
      <aside className="flex max-h-[38%] w-full shrink-0 flex-col border-b border-slate-700 bg-slate-950 md:max-h-none md:w-[340px] md:border-b-0 md:border-r">
        <div className="space-y-2 border-b border-slate-800 p-4">
          <div className="text-sm font-bold">Archive contents <span className="font-normal text-slate-400">({entries.length} files)</span></div>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files inside ZIP" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-violet-400" />
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {filtered.map((entry) => (
            <button key={entry.name} type="button" onClick={() => setSelected(entry.name)} title={entry.name} className={`mb-1 flex w-full flex-col rounded-xl px-3 py-2.5 text-left text-xs transition ${selected === entry.name ? "bg-violet-600/25 text-white" : "text-slate-300 hover:bg-slate-800"}`}>
              <span className="break-all font-semibold">{entry.name}</span>
              <span className="mt-1 text-[11px] text-slate-500">{sizeLabel(entry.bytes)}</span>
            </button>
          ))}
          {!filtered.length && <div className="px-3 py-5 text-xs text-slate-400">No matching files.</div>}
        </div>
      </aside>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        {!selected ? <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-400">Select a file from the archive to preview it.</div> : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 bg-slate-950/60 px-4 py-3">
              <div className="min-w-0 break-all text-xs font-semibold">{selected}</div>
              <button type="button" onClick={downloadEntry} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800">Download file</button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {opening ? <div className="p-6 text-sm text-slate-400">Opening file…</div> : content?.kind === "pdf" ? <iframe title={selected} src={content.url} className="h-full w-full border-0 bg-white" /> : content?.kind === "image" ? <div className="flex h-full items-center justify-center p-5"><img src={content.url} alt={selected} className="max-h-full max-w-full object-contain" /></div> : content?.kind === "text" ? <pre className="whitespace-pre-wrap break-words p-5 font-mono text-xs leading-6 text-slate-100">{content.value || "Empty file."}</pre> : <div className="p-6 text-center text-sm text-slate-400">{content?.kind === "error" ? content.message : "Inline preview is unavailable for this file type. Use Download file to open it in a compatible application."}</div>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
