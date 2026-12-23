"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { clipStore, shortVersion } from "@/lib/voice";

function useClip(id: string) {
  const [clip, setClip] = useState<Blob>();
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    void clipStore(id).then(blob => { if (active && blob) setClip(blob); }).catch(() => {});
    return () => { active = false; };
  }, [id]);
  useEffect(() => {
    if (!clip) return;
    const url = URL.createObjectURL(clip);
    const frame = requestAnimationFrame(() => setSrc(url));
    return () => { cancelAnimationFrame(frame); URL.revokeObjectURL(url); };
  }, [clip]);
  return { clip, setClip, src: clip ? src : "" };
}

export function VoicePlayback({ id, transcript }: { id: string; transcript: string }) {
  const { src } = useClip(id);
  return <div className="mt-4 space-y-3 text-sm">
    {src ? <audio className="w-full" controls preload="metadata" src={src} /> :
      <p className="text-xs text-zinc-400">Audio nur im ursprünglichen Browser verfügbar.</p>}
    <div><h4 className="font-semibold text-lime">Kurzfassung</h4>
      <p className="mt-1 whitespace-pre-wrap break-words leading-6">{shortVersion(transcript)}</p></div>
    <details><summary className="cursor-pointer py-2 text-zinc-400">Transkript</summary>
      <p className="whitespace-pre-wrap break-words leading-6">{transcript}</p></details>
  </div>;
}

export function Recorder({ id, disabled, hasText, onBusy, onText, onClip }: {
  id: string; disabled: boolean; hasText: boolean; onBusy: (busy: boolean) => void;
  onText: (text: string) => boolean; onClip: (present: boolean) => void;
}) {
  const { clip, setClip, src } = useClip(id);
  const [state, setState] = useState("idle");
  const [hint, setHint] = useState("");
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const worker = useRef<Worker | null>(null);
  const alive = useRef(true);
  const timer = useRef<number>(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearInterval(timer.current);
      worker.current?.terminate();
      recorder.current?.stream.getTracks().forEach(track => track.stop());
    };
  }, []);

  function finish(message = "") {
    clearInterval(timer.current);
    worker.current?.terminate();
    worker.current = null;
    if (!alive.current) return;
    setHint(message); setState("idle"); onBusy(false);
  }

  async function convert(blob: Blob) {
    onBusy(true); setState("processing"); setHint("Sprachmodell laden …");
    try {
      const context = new OfflineAudioContext(1, 1, 16000);
      const decoded = await context.decodeAudioData(await blob.arrayBuffer());
      if (!alive.current) return;
      const samples = decoded.getChannelData(0);
      if (!samples.some(v => Math.abs(v) > 0.003)) return finish("Kein Ton erkannt.");
      const job = new Worker("/voice-worker.js", { type: "module" });
      worker.current = job;
      job.onerror = () => finish("Sprachmodell nicht verfügbar. Bitte erneut versuchen.");
      job.onmessage = ({ data }) => {
        if (data.progress) { setHint("Lokal transkribieren …"); return; }
        if (data.error) return finish("Sprachmodell nicht geladen. Verbindung prüfen und erneut versuchen.");
        if (!data.text) return finish("Keine Sprache erkannt.");
        finish(onText(data.text) ? "" : "Zu wenig Platz. Bitte Notiz kürzen und erneut versuchen.");
      };
      job.postMessage(samples);
    } catch { finish("Audio konnte nicht verarbeitet werden."); }
  }

  async function start() {
    onBusy(true); setState("asking"); setHint("Mikrofon …");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (!alive.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const mic = new MediaRecorder(stream, { audioBitsPerSecond: 48000 });
      recorder.current = mic;
      const pieces: Blob[] = [];
      mic.ondataavailable = event => { if (event.data.size) pieces.push(event.data); };
      mic.onstop = async () => {
        clearInterval(timer.current);
        mic.stream.getTracks().forEach(t => t.stop());
        if (!pieces.length) return finish("Keine Aufnahme erhalten.");
        const blob = new Blob(pieces, { type: pieces[0].type || mic.mimeType });
        try { await clipStore(id, blob); }
        catch { return finish("Lokaler Speicher nicht verfügbar."); }
        if (!alive.current) return;
        setClip(blob); onClip(true);
        await convert(blob);
      };
      mic.start(); setSeconds(0); setState("recording"); setHint("");
      const startTime = Date.now();
      timer.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        setSeconds(elapsed);
        if (elapsed >= 300 && mic.state === "recording") mic.stop();
      }, 500);
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      finish("Mikrofon nicht verfügbar. Bitte Zugriff prüfen.");
    }
  }

  if (state === "recording") return <button type="button" className="flex min-h-11 items-center gap-2 text-sm text-rose-400" onClick={() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }}><Square size={16} fill="currentColor" /> Stopp · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,"0")} / 5:00</button>;
  if (state !== "idle") return <div className="flex min-w-0 items-center text-xs text-lime" role="status">{hint}
    {state === "processing" && <button type="button" className="p-3" aria-label="Transkription abbrechen" onClick={() => finish()}><X size={16} /></button>}</div>;
  return <div className="flex min-w-0 flex-1 items-center gap-1">
    {!clip && !hasText && <button type="button" aria-label="Sprachnotiz aufnehmen" title="Sprachnotiz aufnehmen" disabled={disabled}
      onClick={() => void start()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lime hover:bg-white/5"><Mic size={19} /></button>}
    {clip && !hint && <audio controls src={src} className="h-9 min-w-0 flex-1" />}
    {hint && <span role="alert" className="text-xs text-amber-300">{hint}</span>}
    {clip && !hasText && <>
      <button type="button" disabled={disabled} className="min-h-11 text-xs text-lime" onClick={() => void convert(clip)}>Transkribieren</button>
      <button type="button" disabled={disabled} className="p-2" aria-label="Aufnahme verwerfen" onClick={async () => {
        if (!confirm("Aufnahme verwerfen?")) return;
        await clipStore(id,null); setClip(undefined); onClip(false); setHint("");
      }}><X size={16} /></button></>}
  </div>;
}
