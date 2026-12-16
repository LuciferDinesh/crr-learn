"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Subtitles,
  CheckCircle2,
  Maximize2,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  PictureInPicture2,
} from "lucide-react";

interface VideoPlayerProps {
  courseCode: string;
  lessonTitle: string;
  durationLabel: string;
  initialSeconds?: number;
  playbackNotice: string | null;
  streamUrl?: string | null;
  captionsUrl?: string | null;
  hasUploadedMedia?: boolean;
  onSaveProgress: (positionSeconds: number, completed?: boolean) => void;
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
  initialSeconds = 862,
  playbackNotice,
  streamUrl,
  captionsUrl,
  hasUploadedMedia = false,
  onSaveProgress,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedSecRef = useRef<number>(-1);

  const [playing, setPlaying] = useState(false);
  const [seconds, setSeconds] = useState(initialSeconds);
  const [nativeDuration, setNativeDuration] = useState(1720);
  const [speed, setSpeed] = useState("1.25x");
  const [quality, setQuality] = useState("1080p");
  const [captionsOn, setCaptionsOn] = useState(true);
  const [muted, setMuted] = useState(false);

  const totalSeconds = hasUploadedMedia && nativeDuration > 0 ? Math.floor(nativeDuration) : 1720;

  useEffect(() => {
    setSeconds(hasUploadedMedia ? 0 : initialSeconds);
    setPlaying(false);
    lastSavedSecRef.current = -1;
  }, [lessonTitle, initialSeconds, hasUploadedMedia, streamUrl]);

  // Simulated lecture ticker ONLY when no uploaded binary video file is attached
  useEffect(() => {
    if (hasUploadedMedia || !playing) return;
    const stepMs = speed === "2x" ? 500 : speed === "1.5x" ? 667 : speed === "1.25x" ? 800 : 1000;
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
  }, [hasUploadedMedia, playing, speed, totalSeconds, onSaveProgress]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const rate = parseFloat(speed.replace("x", "")) || 1;
    vid.playbackRate = rate;
  }, [speed, hasUploadedMedia]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted;
  }, [muted]);

  function fmt(sec: number): string {
    const clean = Math.max(0, Math.floor(sec));
    const m = Math.floor(clean / 60);
    const s = clean % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function togglePlayPause() {
    if (hasUploadedMedia && videoRef.current) {
      if (videoRef.current.paused) {
        void videoRef.current.play();
        setPlaying(true);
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

  const captionIndex = Math.floor(seconds / 6) % CAPTIONS.length;
  const pct = totalSeconds > 0 ? Math.min(100, Math.round((seconds / totalSeconds) * 100)) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.code === "Space") {
          e.preventDefault();
          togglePlayPause();
        } else if (e.code === "ArrowLeft") {
          seekTo(seconds - 10);
        } else if (e.code === "ArrowRight") {
          seekTo(seconds + 10);
        } else if (e.key.toLowerCase() === "m") {
          setMuted((m) => !m);
        } else if (e.key.toLowerCase() === "f") {
          toggleFullscreen();
        }
      }}
      className="flex aspect-video flex-col justify-between overflow-hidden rounded-xl bg-[var(--crr-secondary-dark)] p-4 text-white shadow-sm outline-none sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="rounded-full bg-[var(--crr-primary)] px-2.5 py-0.5 font-semibold">
          {hasUploadedMedia ? "CRR NATIVE VIDEO" : `HLS ${quality}`} · SIGNED STREAM
        </span>
        <span className="text-slate-300">
          {playbackNotice ?? `Saved at ${fmt(seconds)} (${pct}%)`}
        </span>
      </div>

      {hasUploadedMedia && streamUrl ? (
        <div className="relative my-2 flex flex-1 items-center justify-center overflow-hidden rounded-lg bg-black">
          <video
            ref={videoRef}
            src={streamUrl}
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) setNativeDuration(dur);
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
            onClick={() => togglePlayPause()}
            className="max-h-full w-full cursor-pointer object-contain"
          >
            {captionsUrl && captionsOn ? (
              <track kind="subtitles" src={captionsUrl} srcLang="en" label="English" default />
            ) : null}
          </video>
        </div>
      ) : (
        <div className="my-auto flex flex-col items-center justify-center gap-3 text-center">
          <button
            type="button"
            onClick={() => togglePlayPause()}
            aria-label={playing ? "Pause lecture video" : "Play lecture video"}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--crr-primary)] text-white shadow-lg transition hover:bg-[var(--crr-primary-dark)]"
          >
            {playing ? <Pause className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
          </button>
          <div>
            <p className="text-sm font-bold sm:text-base">
              {courseCode} · {lessonTitle}
            </p>
            {captionsOn ? (
              <p className="mx-auto mt-2 max-w-md rounded bg-black/60 px-3 py-1 text-[11px] text-amber-100">
                {CAPTIONS[captionIndex]}
              </p>
            ) : null}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <input
          type="range"
          min={0}
          max={Math.max(1, totalSeconds)}
          value={Math.min(seconds, Math.max(1, totalSeconds))}
          aria-label="Seek lecture timeline"
          onChange={(e) => seekTo(Number(e.target.value))}
          className="h-1.5 w-full cursor-pointer accent-[var(--crr-primary)]"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => togglePlayPause()}
              className="font-semibold hover:text-[var(--crr-primary-soft)]"
            >
              {playing ? "❚❚ Pause" : "▶ Play"}
            </button>
            <button
              type="button"
              onClick={() => seekTo(seconds - 10)}
              title="Rewind 10s"
              className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px]"
            >
              <RotateCcw className="h-3 w-3" /> 10s
            </button>
            <button
              type="button"
              onClick={() => seekTo(seconds + 10)}
              title="Forward 10s"
              className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px]"
            >
              10s <RotateCw className="h-3 w-3" />
            </button>
            <span className="text-slate-300">
              {fmt(seconds)} / {hasUploadedMedia ? fmt(totalSeconds) : durationLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute" : "Mute"}
              className="inline-flex items-center rounded bg-white/10 px-2 py-1 text-[11px]"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setCaptionsOn((c) => !c)}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold ${
                captionsOn ? "bg-[var(--crr-primary)] text-white" : "bg-white/10 text-slate-200"
              }`}
            >
              <Subtitles className="h-3.5 w-3.5" /> CC
            </button>
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => setSpeed(e.target.value)}
              className="rounded bg-white/10 px-2 py-1 text-[11px] font-semibold text-white"
            >
              {["0.75x", "1x", "1.25x", "1.5x", "2x"].map((s) => (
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
                className="rounded bg-white/10 px-2 py-1 text-[11px] font-semibold text-white"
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
                className="inline-flex items-center rounded bg-white/10 px-2 py-1 text-[11px]"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleFullscreen()}
              title="Fullscreen"
              className="inline-flex items-center rounded bg-white/10 px-2 py-1 text-[11px]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onSaveProgress(totalSeconds, true)}
              className="inline-flex items-center gap-1 rounded bg-[var(--crr-success)] px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Complete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
