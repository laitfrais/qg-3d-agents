"use client";

import { createElement, useRef, useState } from "react";
import { Download, File as FileIcon, FileArchive, FileAudio, FileCode, FileSpreadsheet, FileText, FileVideo, Pause, Play } from "lucide-react";
import { formatDuration, formatSize, isImage, type ThreadAttachment } from "@/lib/chat";

function iconFor(mime: string, name: string) {
  if (mime.startsWith("audio/")) return FileAudio;
  if (mime.startsWith("video/")) return FileVideo;
  if (/zip|compressed|tar|rar|7z|java-archive/.test(mime) || /\.(zip|jar|7z|rar|gz)$/i.test(name)) return FileArchive;
  if (/sheet|excel|csv/.test(mime)) return FileSpreadsheet;
  if (/[/+](json|javascript|xml)$|x-python|x-java/.test(mime) || /\.(ts|tsx|js|py|java|json|sh|sql|yml|yaml)$/i.test(name)) return FileCode;
  if (mime.startsWith("text/") || /pdf|word|document/.test(mime)) return FileText;
  return FileIcon;
}

function downloadHref(url: string): string {
  return url.startsWith("/api/") ? `${url}?download=1` : url;
}

export function FileChip({ file, onDark }: { file: ThreadAttachment; onDark: boolean }) {
  return (
    <a
      data-chat-file
      href={downloadHref(file.url)}
      download={file.name}
      target={file.url.startsWith("/api/") ? undefined : "_blank"}
      rel="noreferrer"
      title={`Télécharger ${file.name}`}
      className={`flex w-64 max-w-full items-center gap-2 rounded-xl border px-2.5 py-2 ${
        onDark ? "border-white/20 bg-white/10 hover:bg-white/20" : "border-black/10 bg-[#f6f1e7] hover:bg-[#efe6d4]"
      }`}
    >
      {createElement(iconFor(file.mime, file.name), { className: "h-6 w-6 shrink-0" })}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{file.name}</span>
        <span className="block text-[11px] opacity-65">{formatSize(file.size) || "Fichier"}</span>
      </span>
      <Download className="h-4 w-4 shrink-0 opacity-70" />
    </a>
  );
}

export function AudioPlayer({ src, durationMs, onDark }: { src: string; durationMs: number | null; onDark: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [measured, setMeasured] = useState(0);
  // Les webm de MediaRecorder annoncent une durée infinie : la durée enregistrée prime.
  const total = durationMs ? durationMs / 1000 : measured;
  const measure = () => {
    const value = audio.current?.duration ?? 0;
    if (Number.isFinite(value)) setMeasured(value);
  };
  return (
    <div data-chat-audio className={`flex w-64 max-w-full items-center gap-2 rounded-full px-2 py-1.5 ${onDark ? "bg-white/10" : "bg-[#f6f1e7]"}`}>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onLoadedMetadata={measure}
        onDurationChange={measure}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setAt(0)}
      />
      <button
        type="button"
        aria-label={playing ? "Pause" : "Écouter la note vocale"}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full mobile:h-11 mobile:w-11 ${onDark ? "bg-[#f6f1e7] text-[#2a2118]" : "bg-[#2a2118] text-[#f6f1e7]"}`}
        onClick={() => {
          const element = audio.current;
          if (!element) return;
          if (element.paused) void element.play().catch(() => setPlaying(false));
          else element.pause();
        }}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>
      <input
        type="range"
        aria-label="Position dans la note vocale"
        min={0}
        max={total || 1}
        step={0.1}
        value={Math.min(at, total || 1)}
        onChange={(event) => {
          if (audio.current) audio.current.currentTime = Number(event.target.value);
          setAt(Number(event.target.value));
        }}
        className="h-1 min-w-0 flex-1 accent-[#d6a23e] mobile:h-11"
      />
      <span className="shrink-0 pr-1 text-[11px] tabular-nums">{formatDuration((playing || at > 0 ? at : total) * 1000)}</span>
    </div>
  );
}

export function Attachment({
  file,
  onDark,
  body,
  onZoom,
  onLoad,
}: {
  file: ThreadAttachment;
  onDark: boolean;
  body: string;
  onZoom: (file: ThreadAttachment) => void;
  onLoad: () => void;
}) {
  if (isImage(file.mime)) {
    return (
      <button type="button" className="block max-w-full" onClick={() => onZoom(file)} title="Agrandir">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-chat-image src={file.url} alt={file.name} onLoad={onLoad} className="max-h-56 max-w-full rounded-xl object-contain" />
      </button>
    );
  }
  if (file.mime.startsWith("audio/")) {
    return (
      <div>
        <AudioPlayer src={file.url} durationMs={file.durationMs} onDark={onDark} />
        {file.transcript && !body.includes(file.transcript) ? (
          <p className="mt-0.5 px-2 text-[11px] italic opacity-75">{file.transcript}</p>
        ) : null}
      </div>
    );
  }
  if (file.mime.startsWith("video/")) {
    return (
      <div className="space-y-1">
        <video src={file.url} controls preload="metadata" onLoadedMetadata={onLoad} className="max-h-56 max-w-full rounded-xl" />
        <FileChip file={file} onDark={onDark} />
      </div>
    );
  }
  return <FileChip file={file} onDark={onDark} />;
}
