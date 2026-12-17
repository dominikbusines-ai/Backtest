"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, X } from "lucide-react";
import { usePendingScreenshot, type PendingScreenshot } from "@/components/pending-screenshot-provider";
import { chartSrc, optimizeImage, uploadChart } from "@/lib/trade-screenshot";
import { TradeImageViewer, ChartImage } from "@/components/trade-image-viewer";
import { instrumentOptions, selectedInstrument, SEPTEMBER_ROLLOVER } from "@/lib/instruments";
import type { Direction, ResultType, Trade, TradeInput, TradeMode } from "@/lib/types";

const berlinDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });
const today = (now = Date.now()) => berlinDay.format(now);

type FormState = {
  trade_date: string; trade_time: string; trade_mode: TradeMode; instrument: string; timeframe: string; direction: Direction | null;
  entry: string; stop_loss: string; take_profit: string; result_r: string; result_type: ResultType;
  confidence: number | null; context: string; entry_note: string; pre_trade_assessment: string; review_observation: string;
  review_mistake: string; review_invalidation: string; review_illogical: string; mfe: string; mae: string;
};

type StoredDraft = {
  version: 1;
  form: FormState;
  selected: string[];
  manualDate?: boolean;
  touched?: string[]; // Legacy drafts recorded manually changed fields here.
  screenshot: PendingScreenshot;
  addingTag: boolean;
  newTag: string;
};

const DRAFT_STORAGE_PREFIX = "edgelog:trade-draft:v1";

const emptyForm = (): FormState => ({
  trade_date: today(), trade_time: "", trade_mode: "backtest", instrument: "", timeframe: "1m", direction: "long", entry: "", stop_loss: "",
  take_profit: "", result_r: "", result_type: "win", confidence: null, context: "", entry_note: "", pre_trade_assessment: "", review_observation: "",
  review_mistake: "", review_invalidation: "", review_illogical: "", mfe: "", mae: "",
});

const formFromTrade = (trade: Trade): FormState => ({
  trade_date: trade.trade_date, trade_time: trade.trade_time?.slice(0, 5) ?? "", trade_mode: trade.trade_mode, instrument: trade.instrument,
  timeframe: trade.timeframe ?? "", direction: trade.direction, entry: displayNum(trade.entry), stop_loss: displayNum(trade.stop_loss),
  take_profit: displayNum(trade.take_profit), result_r: displayNum(trade.result_r), result_type: trade.result_type, confidence: trade.confidence,
  context: trade.context ?? "", entry_note: trade.entry_note ?? "", review_observation: trade.review_observation ?? "",
  pre_trade_assessment: trade.pre_trade_assessment ?? "",
  review_mistake: trade.review_mistake ?? "", review_invalidation: trade.review_invalidation ?? "", review_illogical: trade.review_illogical ?? "",
  mfe: displayNum(trade.mfe), mae: displayNum(trade.mae),
});

const num = (value: string) => value.trim() === "" ? null : Number(value);
const displayNum = (value: number | null) => value === null ? "" : String(value);
export function BacktestForm({ initialTrade }: { initialTrade?: Trade }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const { screenshot: pendingScreenshot, setScreenshot: setPendingScreenshot, clearScreenshot: clearPendingScreenshot } = usePendingScreenshot();
  const draftKey = `${DRAFT_STORAGE_PREFIX}:${initialTrade ? `edit:${initialTrade.id}` : "new"}`;
  const initialForm = useMemo(() => initialTrade ? formFromTrade(initialTrade) : emptyForm(), [initialTrade]);
  const [formState, setForm] = useState<FormState>(initialForm);
  const [manualDate, setManualDate] = useState(Boolean(initialTrade));
  const [contractNow, setContractNow] = useState(() => Date.now());
  const form = useMemo(() => ({ ...formState, trade_date: manualDate ? formState.trade_date : today(contractNow), instrument: selectedInstrument(formState, initialTrade, new Date(contractNow)) }), [formState, initialTrade, contractNow, manualDate]);
  const instruments = instrumentOptions(form.trade_mode, new Date(contractNow));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const now = Date.now();
      setContractNow(now);
      clearTimeout(timer);
      const delay = now < SEPTEMBER_ROLLOVER ? Math.min(60_000, SEPTEMBER_ROLLOVER - now + 1) : 60_000;
      timer = setTimeout(refresh, Math.min(delay, 60_000 - (now % 60_000) + 1));
    };
    timer = setTimeout(refresh, 0);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearTimeout(timer); window.removeEventListener("focus", refresh); window.removeEventListener("pageshow", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  const [selected, setSelected] = useState<string[]>(initialTrade?.tags.map((tag) => tag.id) ?? []);
  const [editedScreenshot, setEditedScreenshot] = useState<PendingScreenshot>({
    path: initialTrade?.screenshot_url ?? "",
    preview: initialTrade?.screenshot_signed_url ?? "",
    fileName: "",
  });
  const [isDragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const uploadRequest = useRef<AbortController | null>(null);
  useEffect(() => () => uploadRequest.current?.abort(), []);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [addingTag, setAddingTag] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [draftHydrated, setDraftHydrated] = useState(false);
  const screenshot = initialTrade ? editedScreenshot : pendingScreenshot;
  const { path: screenshotPath, fileName } = screenshot;
  const preview = screenshotPath ? chartSrc(screenshotPath) : screenshot.preview;
  const incomplete = !screenshotPath && Boolean(fileName || preview);
  const blocked = uploading || saving;

  function updateScreenshot(update: Partial<PendingScreenshot>) {
    if (initialTrade) setEditedScreenshot((current) => ({ ...current, ...update }));
    else setPendingScreenshot((current) => ({ ...current, ...update }));
  }

  function removeScreenshot() {
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    setPendingFile(null);
    if (initialTrade) setEditedScreenshot({ path: "", preview: "", fileName: "", removed: true });
    else clearPendingScreenshot();
    if (inputRef.current) inputRef.current.value = "";
    setMessage(null);
  }


  useEffect(() => {
    let draft: Partial<StoredDraft> | null = null;
    try {
      const stored = window.localStorage.getItem(draftKey);
      if (stored) draft = JSON.parse(stored) as Partial<StoredDraft>;
    } catch {
      try { window.localStorage.removeItem(draftKey); } catch { /* Browser storage may be unavailable. */ }
    }
    const restoreFrame = window.requestAnimationFrame(() => {
      if (draft?.version === 1 && draft.form) {
        const restoredForm = { ...initialForm, ...draft.form };
        if (!initialTrade) restoredForm.timeframe = "1m";
        const changedDate = draft.manualDate ?? (Array.isArray(draft.touched) && draft.touched.includes("trade_date"));
        setManualDate(Boolean(initialTrade || (changedDate && restoredForm.trade_date)));
        setForm(restoredForm);
        if (Array.isArray(draft.selected)) setSelected(draft.selected.filter((value): value is string => typeof value === "string"));
        if (typeof draft.addingTag === "boolean") setAddingTag(draft.addingTag);
        if (typeof draft.newTag === "string") setNewTag(draft.newTag);
        if (draft.screenshot && typeof draft.screenshot.path === "string" && typeof draft.screenshot.preview === "string" && typeof draft.screenshot.fileName === "string") {
          const saved = draft.screenshot;
          if (saved.path) saved.preview = chartSrc(saved.path);
          else if (saved.preview.startsWith("blob:")) {
            saved.fileName ||= "Screenshot";
            saved.preview = "";
          }
          if (initialTrade) {
            if (saved.path || saved.fileName || saved.removed || !initialTrade.screenshot_url) setEditedScreenshot(saved);
          } else setPendingScreenshot(saved);
        }
      }
      setDraftHydrated(true);
    });
    return () => window.cancelAnimationFrame(restoreFrame);
  }, [draftKey, initialForm, initialTrade, setPendingScreenshot]);

  useEffect(() => {
    if (!draftHydrated) return;
    const draft: StoredDraft = {
      version: 1,
      form,
      selected,
      manualDate,
      screenshot,
      addingTag,
      newTag,
    };
    try { window.localStorage.setItem(draftKey, JSON.stringify(draft)); }
    catch { /* An unavailable draft cache must not interrupt a successful upload. */ }
  }, [addingTag, manualDate, draftHydrated, draftKey, form, newTag, screenshot, selected]);

  const noTrade = form.result_type === "no_trade";
  const plannedRr = useMemo(() => {
    if (noTrade) return null;
    const entry = num(form.entry); const stop = num(form.stop_loss); const tp = num(form.take_profit);
    if (entry === null || stop === null || tp === null || entry === stop) return null;
    return Math.abs((tp - entry) / (entry - stop));
  }, [form.entry, form.stop_loss, form.take_profit, noTrade]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (key === "trade_date") setManualDate(true);
    setForm((current) => ({ ...current, [key]: value }));
  }
  function updateResultType(result_type: ResultType) {
    setForm((current) => result_type === "no_trade"
      ? { ...current, result_type, direction: null, confidence: null, entry: "", stop_loss: "", take_profit: "", result_r: "" }
      : { ...current, result_type, direction: current.direction ?? "long" });
  }

  async function handleFile(file?: File) {
    if (!file || blocked || uploadRequest.current) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { setMessage({ type: "error", text: "Bitte PNG, JPG oder WebP auswählen." }); return; }
    const controller = new AbortController();
    uploadRequest.current = controller;
    setPendingFile(file);
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    const localPreview = URL.createObjectURL(file);
    setUploading(true); setMessage(null);
    updateScreenshot({ path: "", fileName: file.name || "Screenshot", preview: localPreview, removed: false });
    try {
      const optimized = await optimizeImage(file);
      if (controller.signal.aborted) return;
      const path = await uploadChart(optimized, undefined, controller.signal);
      if (controller.signal.aborted) return;
      setPendingFile(null);
      updateScreenshot({ path, preview: chartSrc(path) });
      URL.revokeObjectURL(localPreview);
      setMessage({ type: "ok", text: "Bild hochgeladen." });
    } catch (error) {
      if (!controller.signal.aborted) setMessage({ type: "error", text: error instanceof Error ? error.message : "Bild konnte nicht hochgeladen werden." });
    } finally {
      uploadRequest.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  }

  async function save() {
    if (blocked || uploadRequest.current || incomplete) return;
    if (!form.trade_date || !form.instrument.trim()) { setMessage({ type: "error", text: "Datum und Instrument sind erforderlich." }); return; }
    const instrument = selectedInstrument(form, initialTrade);
    if (!instrument) { setMessage({ type: "error", text: "Bitte ein Instrument aus der Liste auswählen." }); return; }
    setSaving(true); setMessage(null);
    const body: TradeInput = {
      trade_date: manualDate ? form.trade_date : today(), trade_time: form.trade_time || null, trade_mode: form.trade_mode, instrument, timeframe: initialTrade ? form.timeframe.trim() || null : "1m",
      direction: noTrade ? null : form.direction, entry: noTrade ? null : num(form.entry), stop_loss: noTrade ? null : num(form.stop_loss),
      take_profit: noTrade ? null : num(form.take_profit), planned_rr: noTrade ? null : plannedRr,
      result_r: noTrade ? null : num(form.result_r), result_type: form.result_type, confidence: noTrade ? null : form.confidence, context: form.context.trim() || null,
      entry_note: form.entry_note.trim() || null, review_observation: form.review_observation.trim() || null,
      pre_trade_assessment: form.pre_trade_assessment.trim() || null,
      review_mistake: noTrade ? null : form.review_mistake.trim() || null, review_invalidation: noTrade ? null : form.review_invalidation.trim() || null,
      review_illogical: noTrade ? form.review_illogical.trim() || null : null,
      screenshot_url: screenshotPath || null, mfe: num(form.mfe), mae: num(form.mae), tag_ids: selected,
    };
    try {
      const response = await fetch(initialTrade ? `/api/trades/${initialTrade.id}` : "/api/trades", { method: initialTrade ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, remove_screenshot: screenshot.removed === true }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      try { window.localStorage.removeItem(draftKey); } catch { /* A successful save must not fail because browser storage is unavailable. */ }
      if (body.trade_mode === "live") {
        const savedId = initialTrade?.id ?? data.id;
        // Saving has finished. The separate check must never turn an AI outage into a save error.
        setDraftHydrated(false);
        if (!initialTrade) { setManualDate(false); setForm(emptyForm()); clearPendingScreenshot(); }
        router.push(`/trades/${savedId}?mistake_check=${crypto.randomUUID()}`);
        router.refresh();
        return;
      }
      if (initialTrade) { router.push(`/trades/${initialTrade.id}`); router.refresh(); return; }
      setDraftHydrated(false);
      setForm(emptyForm()); setSelected([]); setManualDate(false); clearPendingScreenshot();
      setContractNow(Date.now());
      setAddingTag(false); setNewTag("");
      window.setTimeout(() => setDraftHydrated(true), 0);
      setMessage({ type: "ok", text: "Eintrag gespeichert. Das Formular ist bereit für den nächsten Backtest." });
    } catch (error) { setMessage({ type: "error", text: error instanceof Error ? error.message : "Trade konnte nicht gespeichert werden." }); }
    finally { setSaving(false); }
  }


  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_370px]">
      <div className="space-y-6">
        <section className="panel p-4 sm:p-5 lg:p-6">
          <h2 className="text-sm font-semibold">Pre-Trade-Bewertung <span className="font-normal text-zinc-600">· optional</span></h2>
          <p className="mt-1 text-xs text-zinc-500">Vor dem Entry festhalten: Welche Bestätigungen benötigen Sie für Ihre Trendannahme?</p>
          <label className="mt-4 block">
            <span className="label">Was brauche ich, damit ich vom Trend überzeugt bin?</span>
            <textarea className="field min-h-40 resize-y py-3" maxLength={5000} value={form.pre_trade_assessment} onChange={(event) => update("pre_trade_assessment", event.target.value)} />
          </label>
        </section>
        <div onDragEnter={(e) => { e.preventDefault(); setDragging(true); }} onDragOver={(e) => e.preventDefault()} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); void handleFile(e.dataTransfer.files[0]); }} className={`panel relative min-h-52 overflow-hidden border-dashed transition ${isDragging ? "border-lime bg-lime/[0.04]" : "hover:border-lime/40"}`}>
          {preview && <ChartImage src={preview} alt="Ausgewählter Chart-Screenshot" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
          {preview && <div className="absolute left-3 top-3 z-20"><TradeImageViewer src={preview} alt="Ausgewählter Chart-Screenshot" compact /></div>}
          {(preview || screenshotPath || fileName) && <button type="button" onClick={removeScreenshot} disabled={blocked} className="absolute right-3 top-3 z-20 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-ink/90 px-3 py-2 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-50" aria-label="Screenshot entfernen"><X className="h-3.5 w-3.5" /> Entfernen</button>}
          <button type="button" onClick={() => inputRef.current?.click()} disabled={blocked} className={`relative z-10 flex min-h-52 w-full flex-col items-center justify-center p-5 text-center sm:p-8 ${(preview || screenshotPath) ? "pt-20 sm:pt-20" : ""}`}>
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-ink/90 text-zinc-400">{uploading ? <Loader2 className="h-5 w-5 animate-spin text-lime" /> : <ImagePlus className="h-5 w-5" />}</span>
            <span className="text-base font-semibold">{uploading ? "Bild wird hochgeladen…" : fileName || (initialTrade ? "Screenshot ersetzen" : "Chart Screenshot hochladen")}</span>
            <span className="mt-2 text-xs text-zinc-500">PNG, JPG oder WebP ablegen · große Bilder werden optimiert</span>
          </button>
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void handleFile(file); }} />
        </div>

        <section className="panel p-4 sm:p-5 lg:p-6">
          <div className="mb-5"><p className="text-sm font-semibold">Trade-Daten</p></div>
          <div className="mb-5"><span className="label">Art des Eintrags</span><div className="segments">{(["backtest", "live"] as const).map((value) => <button key={value} type="button" aria-pressed={form.trade_mode === value} onClick={() => update("trade_mode", value)} className={`rounded-lg px-3 py-3 text-left transition ${form.trade_mode === value ? "text-lime" : "text-zinc-500 hover:text-zinc-300"}`}><span className="block text-xs font-bold">{value === "backtest" ? "Backtest" : "Live Trade"}</span><span className="mt-1 block text-[10px] font-normal text-zinc-600">{value === "backtest" ? "Simulierter Trade" : "Echter Trade"}</span></button>)}</div></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label><span className="label">Datum</span><input className="field" type="date" value={form.trade_date} onChange={(e) => update("trade_date", e.target.value)} /></label>
            <label><span className="label">Uhrzeit</span><input className="field" type="time" value={form.trade_time} onChange={(e) => update("trade_time", e.target.value)} /></label>
            <label><span className="label">Instrument</span><select className="field" value={form.instrument} onChange={(e) => update("instrument", e.target.value)}><option value="" disabled>Bitte auswählen</option>{form.instrument && !instruments.includes(form.instrument) && <option value={form.instrument} disabled>{form.instrument} · gespeichert</option>}{instruments.map((instrument) => <option key={instrument} value={instrument}>{instrument}</option>)}</select></label>
            <label><span className="label">Timeframe</span><input className={`field ${initialTrade ? "" : "text-zinc-500"}`} readOnly={!initialTrade} value={form.timeframe} onChange={(e) => update("timeframe", e.target.value)} /></label>
            <div className={`sm:col-span-2 ${noTrade ? "opacity-40" : ""}`}><span className="label">Richtung</span><div className="segments">{(["long", "short"] as const).map((value) => <button key={value} type="button" disabled={noTrade} onClick={() => update("direction", value)} className={`h-11 rounded-md text-xs font-bold uppercase transition disabled:cursor-not-allowed ${form.direction === value ? value === "long" ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400" : "text-zinc-600"}`}>{value}</button>)}</div></div>
            <label className={noTrade ? "opacity-40" : ""}><span className="label">Confidence</span><div className="flex h-11 gap-1">{[1,2,3,4,5].map((value) => <button key={value} type="button" disabled={noTrade} onClick={() => update("confidence", value)} className={`flex-1 rounded-full border text-xs font-semibold disabled:cursor-not-allowed ${form.confidence === value ? "border-lime/50 bg-lime/10 text-lime" : "border-line text-zinc-500"}`}>{value}</button>)}</div></label>
            <label><span className="label">Ergebnis</span><select className="field" value={form.result_type} onChange={(e) => updateResultType(e.target.value as ResultType)}><option value="win">Gewinn</option><option value="loss">Verlust</option><option value="breakeven">Break-even</option><option value="no_trade">Kein Trade</option></select></label>
            <label className={noTrade ? "opacity-40" : ""}><span className="label">Entry</span><input className="field disabled:cursor-not-allowed" disabled={noTrade} type="number" step="any" value={form.entry} onChange={(e) => update("entry", e.target.value)} /></label>
            <label className={noTrade ? "opacity-40" : ""}><span className="label">Stop Loss</span><input className="field disabled:cursor-not-allowed" disabled={noTrade} type="number" step="any" value={form.stop_loss} onChange={(e) => update("stop_loss", e.target.value)} /></label>
            <label className={noTrade ? "opacity-40" : ""}><span className="label">Take Profit</span><input className="field disabled:cursor-not-allowed" disabled={noTrade} type="number" step="any" value={form.take_profit} onChange={(e) => update("take_profit", e.target.value)} /></label>
            <label><span className="label">Geplantes R:R</span><input className="field" readOnly value={plannedRr === null ? "" : plannedRr.toFixed(2)} placeholder="Wird berechnet" /></label>
          </div>
        </section>

        <section className="panel p-4 sm:p-5 lg:p-6">
          <div className="mb-5"><p className="text-sm font-semibold">Nachträgliche Auswertung <span className="font-normal text-zinc-600">· optional</span></p><p className="mt-1 text-xs text-zinc-600">Eigene Erkenntnisse werden später gesammelt in der Analyse angezeigt.</p></div>
          <div className={`grid gap-4 ${noTrade ? "lg:grid-cols-2" : "lg:grid-cols-3"}`}>
            <label><span className="label">Was ist aufgefallen?</span><textarea className="field min-h-32 resize-y py-3" maxLength={5000} value={form.review_observation} onChange={(e) => update("review_observation", e.target.value)} /></label>
            {noTrade ? <label><span className="label">Was erschien unlogisch?</span><textarea className="field min-h-32 resize-y py-3" maxLength={5000} value={form.review_illogical} onChange={(e) => update("review_illogical", e.target.value)} /></label> : <><label><span className="label">Was wurde missachtet?</span><textarea className="field min-h-32 resize-y py-3" maxLength={5000} value={form.review_mistake} onChange={(e) => update("review_mistake", e.target.value)} /></label><label><span className="label">Was entkräftet den Entry?</span><textarea className="field min-h-32 resize-y py-3" maxLength={5000} value={form.review_invalidation} onChange={(e) => update("review_invalidation", e.target.value)} /></label></>}
          </div>
        </section>


      </div>

      <aside className="space-y-6 xl:sticky xl:top-24 xl:self-start">
        <section className="panel p-4 sm:p-5"><p className="mb-4 text-sm font-semibold">Notizen</p><label><span className="label">Marktkontext <i className="normal-case tracking-normal">optional</i></span><textarea className="field min-h-32 resize-y py-3" value={form.context} onChange={(e) => update("context", e.target.value)} /></label><label className="mt-4 block"><span className="label">{noTrade ? "Warum kein Entry" : "Warum Entry?"} <i className="normal-case tracking-normal">optional</i></span><textarea className="field min-h-24 resize-y py-3" value={form.entry_note} onChange={(e) => update("entry_note", e.target.value)} /></label></section>
        <section className="panel p-4 sm:p-5"><label className={noTrade ? "opacity-40" : ""}><span className="label">Tatsächliches Ergebnis in R</span><input className="field text-lg font-bold disabled:cursor-not-allowed" disabled={noTrade} type="number" step="any" value={form.result_r} onChange={(e) => update("result_r", e.target.value)} /></label></section>
        {incomplete && !uploading && <div role="alert" className="rounded-xl border border-amber-400/30 p-3 text-xs leading-5 text-amber-200">
          Bild noch nicht hochgeladen. Bitte erneut auswählen oder die Auswahl aufheben.
          <div className="flex flex-wrap gap-3">
            <button type="button" className="min-h-11 font-semibold text-lime" onClick={() => pendingFile ? void handleFile(pendingFile) : inputRef.current?.click()}>{pendingFile ? "Upload wiederholen" : "Bild auswählen"}</button>
            <button type="button" className="min-h-11 underline" onClick={() => {
              removeScreenshot();
              if (initialTrade?.screenshot_url) setEditedScreenshot({ path: initialTrade.screenshot_url, preview: chartSrc(initialTrade.screenshot_url), fileName: "" });
            }}>{initialTrade?.screenshot_url ? "Bisheriges Bild behalten" : "Ohne Bild fortfahren"}</button>
          </div>
        </div>}
        {message && <div role="status" className={`rounded-xl border p-3 text-xs ${message.type === "ok" ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-400" : "border-rose-500/20 bg-rose-500/5 text-rose-400"}`}>{message.text}</div>}
        <button type="button" onClick={() => void save()} disabled={blocked || incomplete} className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-lime text-sm font-extrabold text-ink transition hover:bg-[#c5ff5b] disabled:cursor-not-allowed disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}{initialTrade ? "Änderungen speichern" : noTrade ? "Kein Trade speichern" : form.trade_mode === "live" ? "Live Trade speichern" : "Backtest speichern"}</button>
        <p className="text-center text-[11px] leading-5 text-zinc-500">{form.trade_mode === "live" ? "Nach dem Speichern öffnet sich der Trade mit automatischer KI-Fehlerprüfung (Anthropic API-Guthaben)." : !initialTrade ? "Nach dem Speichern ist das Formular direkt bereit." : ""}</p>
      </aside>
    </div>
  );
}
