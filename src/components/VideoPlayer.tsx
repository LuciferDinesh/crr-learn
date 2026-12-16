"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Subtitles,
  CheckCircle2,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Volume2,
  Volume1,
  VolumeX,
  PictureInPicture2,
  RectangleHorizontal,
  Loader2,
  RefreshCw,
  FileText,
  Download,
} from "lucide-react";

interface VideoPlayerProps {
  courseCode: string;
  lessonTitle: string;
  durationLabel: string;
  lessonType?: "VIDEO" | "ARTICLE" | "RESOURCE" | "QUIZ" | "ASSIGNMENT";
  textContent?: string;
  resourceName?: string;
  resourceDownloadUrl?: string;
  initialSeconds?: number;
  playbackNotice: string | null;
  streamUrl?: string | null;
  captionsUrl?: string | null;
  hasUploadedMedia?: boolean;
  onSaveProgress: (positionSeconds: number, completed?: boolean) => void;
  theaterMode?: boolean;
  onToggleTheater?: () => void;
}

const CAPTIONS = [
  "Welcome to Sir C. R. Reddy College of Engineering — CRR Learn.",
  "Notice how optimal substructure lets us build solutions bottom-up.",
  "Each subproblem result is memoized in O(1) lookup time.",
  "Always verify boundary base cases before submitting your lab code.",
];

export function VideoPlayer({
  courseCode,
  lessonTitle,
  durationLabel,
  lessonType = "VIDEO",
  textContent,
  resourceName,
  resourceDownloadUrl,
  initialSeconds = 862,
  playbackNotice,
  streamUrl,
  captionsUrl,
  hasUploadedMedia = false,
  onSaveProgress,
  theaterMode = false,
  onToggleTheater,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSecRef = useRef<number>(-1);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(initialSeconds);
  const [nativeDuration, setNativeDuration] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [speed, setSpeed] = useState("1x");
  const [quality, setQuality] = useState("1080p");
  const [captionsOn, setCaptionsOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [hoverSec, setHoverSec] = useState<number | null>(null);
  const [hoverLeftPct, setHoverLeftPct] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const isReadingLesson =
    (lessonType === "ARTICLE" || lessonType === "RESOURCE") && !hasUploadedMedia;

  const fallbackTotal = 1720;
  const totalSeconds =
    hasUploadedMedia && nativeDuration > 0 ? Math.floor(nativeDuration) : fallbackTotal;

  useEffect(() => {
    setSeconds(hasUploadedMedia ? 0 : initialSeconds);
    setNativeDuration(0);
    setBufferedPct(0);
    setPlaying(false);
    setBuffering(false);
    setMediaError(null);
    lastSavedSecRef.current = -1;
  }, [lessonTitle, initialSeconds, hasUploadedMedia, streamUrl]);

  useEffect(() => {
    function handleFs() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", handleFs);
    return () => document.removeEventListener("fullscreenchange", handleFs);
  }, []);

  // Simulated lecture ticker ONLY when no uploaded video file is attached
  useEffect(() => {
    if (hasUploadedMedia || isReadingLesson || !playing) return;
    const rate = parseFloat(speed.replace("x", "")) || 1;
    const stepMs = Math.max(250, Math.round(1000 / rate));
    const timer = setInterval(() => {
      setSeconds((prev) => {
        const next = Math.min(totalSeconds, prev + 1);
        if (next % 5 === 0) {
          onSaveProgress(next, next >= totalSeconds);
        }
        return next;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [hasUploadedMedia, isReadingLesson, playing, speed, totalSeconds, onSaveProgress]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const rate = parseFloat(speed.replace("x", "")) || 1;
    vid.playbackRate = rate;
  }, [speed, hasUploadedMedia, streamUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted;
    vid.volume = muted ? 0 : volume;
  }, [muted, volume, streamUrl]);

  function fmt(sec: number): string {
    const clean = Math.max(0, Math.floor(sec));
    const h = Math.floor(clean / 3600);
    const m = Math.floor((clean % 3600) / 60);
    const s = clean % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function togglePlayPause() {
    if (hasUploadedMedia && videoRef.current) {
      if (videoRef.current.paused) {
        setMediaError(null);
        void videoRef.current
          .play()
          .then(() => setPlaying(true))
          .catch(() => {
            setPlaying(false);
            setMediaError("Browser blocked playback or stream could not start. Click Play to retry.");
          });
      } else {
        videoRef.current.pause();
        setPlaying(false);
        onSaveProgress(Math.floor(videoRef.current.currentTime), false);
      }
      return;
    }
    const nextPlaying = !playing;
    setPlaying(nextPlaying);
    if (!nextPlaying) onSaveProgress(seconds, false);
  }

  function seekTo(nextSec: number) {
    const clamped = Math.max(0, Math.min(totalSeconds, nextSec));
    setSeconds(clamped);
    if (hasUploadedMedia && videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
    onSaveProgress(clamped, clamped >= totalSeconds);
  }

  function toggleFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
  }

  function togglePiP() {
    const vid = videoRef.current;
    if (!vid || typeof vid.requestPictureInPicture !== "function") return;
    void vid.requestPictureInPicture().catch(() => {});
  }

  function retryStream() {
    setMediaError(null);
    setBuffering(true);
    if (videoRef.current) {
      videoRef.current.load();
      void videoRef.current
        .play()
        .then(() => {
          setPlaying(true);
          setBuffering(false);
        })
        .catch(() => setBuffering(false));
    }
  }

  function handleBarClickOrMove(clientX: number, commitSeek: boolean) {
    const bar = progressBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = Math.round(ratio * Math.max(1, totalSeconds));
    setHoverLeftPct(ratio * 100);
    setHoverSec(targetSec);
    if (commitSeek) seekTo(targetSec);
  }

  if (isReadingLesson) {
    return (
      <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--crr-secondary)] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <span className="rounded bg-[var(--crr-primary)] px-2 py-0.5 text-[10px] font-bold uppercase">
              {lessonType}
            </span>
            <h2 className="text-sm font-bold">{courseCode} · {lessonTitle}</h2>
          </div>
          <div className="flex items-center gap-2">
            {resourceDownloadUrl ? (
              <a
                href={resourceDownloadUrl}
                className="inline-flex items-center gap-1 rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" /> {resourceName || "Download Notes"}
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => onSaveProgress(100, true)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--crr-success)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Mark Complete
            </button>
          </div>
        </div>
        <div className="min-h-[280px] max-h-[460px] overflow-auto bg-[var(--crr-bg-canvas)] p-5 text-xs leading-relaxed text-[var(--crr-text-primary)]">
          {textContent ? (
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--crr-text-primary)]">
              {textContent}
            </pre>
          ) : (
            <div className="flex h-48 flex-col items-center justify-center gap-2 text-center text-[var(--crr-text-muted)]">
              <FileText className="h-8 w-8 text-[var(--crr-primary)]" />
              <p className="font-semibold text-[var(--crr-secondary)]">
                Reading / Resource Module: {lessonTitle}
              </p>
              <p>Use the Resources tab or Download button above to inspect attached study materials.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const captionIndex = Math.floor(seconds / 6) % CAPTIONS.length;
  const pct = totalSeconds > 0 ? Math.min(100, (seconds / totalSeconds) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={(e) => {
        if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) return;
        const key = e.key.toLowerCase();
        if (e.code === "Space" || key === "k") {
          e.preventDefault();
          togglePlayPause();
        } else if (e.code === "ArrowLeft" || key === "j") {
          seekTo(seconds - 10);
        } else if (e.code === "ArrowRight" || key === "l") {
          seekTo(seconds + 10);
        } else if (key === "m") {
          setMuted((m) => !m);
        } else if (key === "c") {
          setCaptionsOn((c) => !c);
        } else if (key === "f") {
          toggleFullscreen();
        }
      }}
      className="group relative flex aspect-video w-full flex-col justify-between overflow-hidden rounded-xl bg-black text-white shadow-md outline-none select-none"
    >
      {/* Main Video Surface */}
      {hasUploadedMedia && streamUrl ? (
        <video
          ref={videoRef}
          src={streamUrl}
          playsInline
          preload="auto"
          onLoadStart={() => {
            setMediaError(null);
            setBuffering(true);
          }}
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration;
            if (Number.isFinite(dur) && dur > 0) setNativeDuration(dur);
            setBuffering(false);
          }}
          onCanPlay={() => setBuffering(false)}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => {
            setPlaying(true);
            setBuffering(false);
            setMediaError(null);
          }}
          onPause={() => setPlaying(false)}
          onProgress={(e) => {
            const vid = e.currentTarget;
            if (vid.duration > 0 && vid.buffered.length > 0) {
              const end = vid.buffered.end(vid.buffered.length - 1);
              setBufferedPct(Math.min(100, (end / vid.duration) * 100));
            }
          }}
          onTimeUpdate={(e) => {
            const cur = Math.floor(e.currentTarget.currentTime);
            setSeconds(cur);
            if (cur > 0 && cur % 5 === 0 && cur !== lastSavedSecRef.current) {
              lastSavedSecRef.current = cur;
              onSaveProgress(cur, cur >= Math.floor(e.currentTarget.duration || cur));
            }
          }}
          onEnded={() => {
            setPlaying(false);
            onSaveProgress(totalSeconds, true);
          }}
          onError={() => {
            setBuffering(false);
            setPlaying(false);
            setMediaError(
              "Could not load this lecture video stream. Click Retry or re-upload an MP4/WebM file in Teacher Studio.",
            );
          }}
          onClick={() => togglePlayPause()}
          onDoubleClick={() => toggleFullscreen()}
          className="h-full w-full cursor-pointer bg-black object-contain"
        >
          {captionsUrl && captionsOn ? (
            <track kind="subtitles" src={captionsUrl} srcLang="en" label="English" default />
          ) : null}
        </video>
      ) : (
        <div
          onClick={() => togglePlayPause()}
          onDoubleClick={() => toggleFullscreen()}
          className="flex h-full w-full cursor-pointer flex-col items-center justify-center bg-gradient-to-br from-[var(--crr-secondary-dark)] via-[#0B1930] to-black px-6 text-center"
        >
          <p className="text-sm font-bold tracking-wide text-slate-200 sm:text-base">
            {courseCode} · {lessonTitle}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            CRR Learn Interactive Lecture Stream ({durationLabel})
          </p>
          {captionsOn ? (
            <p className="mx-auto mt-3 max-w-md rounded bg-black/75 px-3 py-1.5 text-xs text-amber-100">
              {CAPTIONS[captionIndex]}
            </p>
          ) : null}
        </div>
      )}

      {/* Center YouTube-Style Big Play / Buffering / Error Overlay */}
      {buffering && !mediaError ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <Loader2 className="h-12 w-12 animate-spin text-[var(--crr-primary)]" />
        </div>
      ) : null}

      {mediaError ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0F2342]/90 px-6 text-center">
          <p className="max-w-md text-xs font-medium text-amber-100 sm:text-sm">{mediaError}</p>
          <button
            type="button"
            onClick={() => retryStream()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--crr-primary)] px-4 py-2 text-xs font-bold text-white shadow hover:bg-[var(--crr-primary-dark)]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry Video
          </button>
        </div>
      ) : !playing && !buffering ? (
        <button
          type="button"
          onClick={() => togglePlayPause()}
          aria-label="Play lecture video"
          className="absolute top-1/2 left-1/2 z-10 flex h-14 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl bg-[var(--crr-primary)]/95 text-white shadow-xl transition hover:scale-105 hover:bg-[var(--crr-primary)]"
        >
          <Play className="ml-0.5 h-7 w-7 fill-current" />
        </button>
      ) : null}

      {/* Top Gradient Header Bar (YouTube Title Overlay in CRR Navy) */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-[#0F2342]/90 via-[#0F2342]/50 to-transparent px-3.5 pt-3 pb-6 text-[11px] transition-opacity duration-200 ${
          playing ? "opacity-0 group-hover:opacity-100" : "opacity-100"
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="rounded bg-[var(--crr-primary)] px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">
            {hasUploadedMedia ? "CRR NATIVE VIDEO" : `HLS ${quality}`}
          </span>
          <span className="truncate font-semibold text-white">{courseCode} · {lessonTitle}</span>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <span className="hidden text-slate-200 sm:inline">
            {playbackNotice ?? `Saved at ${fmt(seconds)}`}
          </span>
          <button
            type="button"
            onClick={() => onSaveProgress(totalSeconds, true)}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--crr-success)] px-2.5 py-1 text-[10px] font-bold text-white shadow hover:brightness-110"
          >
            <CheckCircle2 className="h-3 w-3" /> Complete
          </button>
        </div>
      </div>

      {/* Bottom YouTube-Style Gradient Control Chrome */}
      <div
        className={`absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#0F2342]/95 via-[#0F2342]/75 to-transparent px-3 pt-8 pb-2.5 transition-opacity duration-200 ${
          playing ? "opacity-0 group-hover:opacity-100 focus-within:opacity-100" : "opacity-100"
        }`}
      >
        {/* Interactive YouTube Seek Bar with CRR Orange Track */}
        <div
          ref={progressBarRef}
          role="slider"
          aria-label="Seek lecture timeline"
          aria-valuemin={0}
          aria-valuemax={Math.max(1, totalSeconds)}
          aria-valuenow={Math.min(seconds, Math.max(1, totalSeconds))}
          tabIndex={0}
          onMouseMove={(e) => handleBarClickOrMove(e.clientX, false)}
          onMouseLeave={() => setHoverSec(null)}
          onClick={(e) => handleBarClickOrMove(e.clientX, true)}
          className="group/bar relative mb-2.5 flex h-3 w-full cursor-pointer items-center"
        >
          {hoverSec !== null ? (
            <span
              style={{ left: `${hoverLeftPct}%` }}
              className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded bg-[#0F2342] px-1.5 py-0.5 text-[10px] font-semibold text-white shadow"
            >
              {fmt(hoverSec)}
            </span>
          ) : null}
          <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/bar:h-1.5">
            <div
              className="absolute inset-y-0 left-0 bg-white/40"
              style={{ width: `${bufferedPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[var(--crr-primary)]"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div
            className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 scale-0 rounded-full bg-[var(--crr-primary)] ring-2 ring-white transition-transform group-hover/bar:scale-100"
            style={{ left: `${pct}%` }}
          />
        </div>

        {/* Bottom Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => togglePlayPause()}
              aria-label={playing ? "Pause lecture video" : "Play lecture video"}
              className="rounded p-1 text-white hover:text-[var(--crr-primary-soft)]"
            >
              {playing ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={() => seekTo(seconds - 10)}
              title="Rewind 10s (J)"
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" /> 10
            </button>
            <button
              type="button"
              onClick={() => seekTo(seconds + 10)}
              title="Forward 10s (L)"
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
            >
              10 <RotateCw className="h-3.5 w-3.5" />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Unmute" : "Mute"}
                className="rounded p-1 text-white hover:bg-white/10"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : volume < 0.5 ? (
                  <Volume1 className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                aria-label="Volume"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  if (v > 0 && muted) setMuted(false);
                }}
                className="hidden h-1 w-16 cursor-pointer accent-[var(--crr-primary)] sm:block"
              />
            </div>

            <span className="font-mono text-[11px] text-slate-200">
              {fmt(seconds)} / {hasUploadedMedia && nativeDuration > 0 ? fmt(totalSeconds) : durationLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setCaptionsOn((c) => !c)}
              title="Subtitles/Captions (C)"
              className={`rounded px-1.5 py-1 text-[11px] font-semibold hover:bg-white/10 ${
                captionsOn
                  ? "border-b-2 border-[var(--crr-primary)] text-white"
                  : "text-slate-300"
              }`}
            >
              <Subtitles className="h-4 w-4" />
            </button>
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => setSpeed(e.target.value)}
              className="rounded bg-white/10 px-1.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
            >
              {["0.5x", "0.75x", "1x", "1.25x", "1.5x", "1.75x", "2x"].map((s) => (
                <option key={s} value={s} className="text-black">
                  {s}
                </option>
              ))}
            </select>
            {!hasUploadedMedia ? (
              <select
                aria-label="Stream quality"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
                className="rounded bg-white/10 px-1.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                {["1080p", "720p", "480p"].map((q) => (
                  <option key={q} value={q} className="text-black">
                    {q}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => togglePiP()}
                title="Picture in Picture"
                className="rounded p-1 text-slate-200 hover:bg-white/10 hover:text-white"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}
            {onToggleTheater ? (
              <button
                type="button"
                onClick={onToggleTheater}
                title={theaterMode ? "Default View" : "Theater Mode"}
                className={`hidden rounded p-1 hover:bg-white/10 lg:inline-flex ${
                  theaterMode ? "text-[var(--crr-primary-soft)]" : "text-slate-200"
                }`}
              >
                <RectangleHorizontal className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => toggleFullscreen()}
              title="Fullscreen (F)"
              className="rounded p-1 text-slate-200 hover:bg-white/10 hover:text-white"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
