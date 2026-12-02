"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LanguageCode } from "@/context/LanguageContext";
import type { ChatMessage, TriageResult } from "@/types";
import { EMPTY_PROFILE, hasProfile, type Profile } from "@/lib/risk";
import { toUiError, type UiError } from "@/lib/errors";
import { scanPrescription } from "@/lib/localScan";
import { addHistory, historyEnabled } from "@/lib/history";
import {
  absoluteAudioUrl,
  checkHealth,
  makeSessionId,
  postAllergies,
  postImage,
  postRerender,
  postReset,
  postText,
  type Capabilities,
  type Slot,
  type TriageTextResponse,
} from "@/lib/nlp";

export const MAX_INPUT_CHARS = 2000; // mirrors MAX_INPUT_CHARS in nlp-backend/config.py
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // mirrors MAX_IMAGE_BYTES
export const ACCEPTED_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export type Phase = "idle" | "collecting" | "done";
export type Busy = null | "sending" | "rerendering";
export type BackendStatus = "checking" | "online" | "offline";

export interface Attachment {
  name: string;
  size: number;
  type: string;
  preview: string | null;
  status: "reading" | "done" | "error";
  allergies: string[];
  medications: string[];
  error?: UiError;
  /** "device": read in this browser (OCR), nothing uploaded. "server": read by the backend's vision model. */
  mode: "device" | "server";
  /** Device OCR progress. */
  stage?: "loading" | "reading";
  progress?: number;
}

const SLOTS: Slot[] = ["symptoms", "duration", "severity"];
const uid = () => Math.random().toString(36).slice(2, 10);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * All conversation state and every call to the NLP backend live here, so the
 * UI components stay presentational. Server-side slot state is keyed by
 * `sessionId`; the client mirrors the slots the server reports back.
 */
export function useTriage(language: LanguageCode) {
  const [sessionId, setSessionId] = useState(makeSessionId);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [slots, setSlots] = useState<Partial<Record<Slot, string | null>>>({});
  const [awaiting, setAwaiting] = useState<Slot | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [busy, setBusy] = useState<Busy>(null);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [notice, setNotice] = useState<UiError | null>(null);
  const [backend, setBackend] = useState<BackendStatus>("checking");
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [lastVia, setLastVia] = useState<ChatMessage["via"]>("text");
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const profileRef = useRef(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const abortRef = useRef<AbortController | null>(null);
  const imageAbortRef = useRef<AbortController | null>(null);
  const lastFailedRef = useRef<{ text: string; via: ChatMessage["via"]; display?: string } | null>(null);
  const promptAudioRef = useRef<HTMLAudioElement | null>(null);
  const langRef = useRef(language);
  const messagesRef = useRef(messages);
  useEffect(() => {
    langRef.current = language;
    messagesRef.current = messages;
  });

  // ── Backend reachability ────────────────────────────────────────────────
  const recheck = useCallback(async () => {
    setBackend((b) => (b === "online" ? b : "checking"));
    // A sleeping free-tier server can take ~a minute to wake, so the manual retry waits longer.
    const caps = await checkHealth(60_000);
    if (caps) setCapabilities(caps);
    setBackend(caps ? "online" : "offline");
    return !!caps;
  }, []);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const caps = await checkHealth();
      if (!alive) return;
      if (caps) setCapabilities(caps);
      setBackend(caps ? "online" : "offline");
    };
    run();
    const id = setInterval(run, 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      imageAbortRef.current?.abort();
      promptAudioRef.current?.pause();
    },
    []
  );

  // ── Applying a response ─────────────────────────────────────────────────
  const apply = useCallback(
    (data: TriageTextResponse, via: ChatMessage["via"], userTexts: string[]) => {
      const nextSlots: Partial<Record<Slot, string | null>> = {};
      for (const s of SLOTS) nextSlots[s] = data.slots?.[s] ?? null;

      if (data.status === "needs_info") {
        const slot = (SLOTS.find((s) => s === data.missing_slots?.[0]) ?? null) as Slot | null;
        setSlots(nextSlots);
        setAwaiting(slot);
        setPhase("collecting");
        // Read-aloud of follow-up questions is handled by the shared speaker (Conversation.tsx).
        setMessages((m) => [...m, { id: uid(), role: "assistant", text: data.message, slot: slot ?? undefined }]);
        return;
      }

      const res: TriageResult = {
        status: data.status,
        severity: data.severity,
        requires_doctor: data.requires_doctor,
        message: data.message,
        responseLanguage: data.response_language,
        englishText: data.response_language !== "en" ? data.message_en : undefined,
        translationQuality: data.translation_quality,
        audioUrl: absoluteAudioUrl(data.audio_url),
        slotsDisplay: data.slots_display,
        // The backend resets its slots after a finished round; keep what we last knew if it sent none.
        slots: Object.values(nextSlots).some(Boolean) ? nextSlots : slots,
        redFlags: data.red_flags ?? [],
        allergies: data.allergies ?? [],
        createdAt: Date.now(),
        profile: hasProfile(profileRef.current) ? profileRef.current : undefined,
        inputs: userTexts,
      };
      setSlots(res.slots);
      setAwaiting(null);
      setResult(res);
      setPhase("done");
      if (historyEnabled()) {
        addHistory({ id: uid(), createdAt: res.createdAt, language: data.response_language, inputs: userTexts, result: res });
        window.dispatchEvent(new Event("cureroute:history"));
      }
    },
    [slots]
  );

  // ── Sending a turn ──────────────────────────────────────────────────────
  const send = useCallback(
    async (raw?: string, via: ChatMessage["via"] = "text", display?: string) => {
      if (busy) return; // guards double submits
      const text = (raw ?? draft).trim();
      if (!text) {
        setError({ key: "emptyInput" });
        return;
      }
      if (text.length > MAX_INPUT_CHARS) {
        setError({ key: "tooLong", vars: { max: MAX_INPUT_CHARS } });
        return;
      }
      setError(null);
      setNotice(null);
      lastFailedRef.current = null;
      const userMsg: ChatMessage = { id: uid(), role: "user", text: display ?? text, via };
      setMessages((m) => [...m, userMsg]);
      if (raw === undefined || raw === draft) setDraft("");
      setBusy("sending");
      setLastVia(via);
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const data = await postText(sessionId, text, langRef.current, via === "voice", ctrl.signal);
        setBackend("online");
        const userTexts = [...messagesRef.current.filter((m) => m.role === "user").map((m) => m.text)];
        apply(data, via, userTexts);
      } catch (e) {
        // Roll back the optimistic message and give the text back so nothing typed is lost.
        setMessages((m) => m.filter((x) => x.id !== userMsg.id));
        if (via !== "quick") setDraft((d) => (d.trim() ? d : text));
        let ue = toUiError(e);
        // A lite server has no translation model: say so plainly for Indian-script input.
        if (ue?.key === "errUnavailable" && /[ऀ-ൿ]/.test(text)) ue = { key: "errNeedsEnglish", detail: ue.detail };
        if (ue) {
          if (ue.key === "errOffline") setBackend("offline");
          lastFailedRef.current = { text, via, display };
          setError(ue);
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
        setBusy(null);
      }
    },
    [busy, draft, sessionId, apply]
  );

  const retry = useCallback(() => {
    const last = lastFailedRef.current;
    if (!last) return;
    if (last.via !== "quick") setDraft("");
    void send(last.text, last.via, last.display);
  }, [send]);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  // ── Language switch after a finished result: re-translate it server-side ─
  const shownLangRef = useRef(language);
  useEffect(() => {
    if (shownLangRef.current === language) return;
    shownLangRef.current = language;
    if (phase !== "done" || !result) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    // State updates happen asynchronously (after the effect), not inside the effect body.
    Promise.resolve()
      .then(() => {
        setBusy("rerendering");
        setNotice(null);
        return postRerender(sessionId, language, lastVia === "voice", ctrl.signal);
      })
      .then((data) => {
        setResult((prev) =>
          prev
            ? {
                ...prev,
                message: data.message,
                responseLanguage: data.response_language,
                englishText: data.response_language !== "en" ? data.message_en : undefined,
                translationQuality: data.translation_quality,
                audioUrl: absoluteAudioUrl(data.audio_url),
                slotsDisplay: data.slots_display ?? prev.slotsDisplay,
              }
            : prev
        );
      })
      .catch((e) => {
        const ue = toUiError(e);
        if (ue) setNotice({ key: "rerenderFailed", detail: ue.detail });
      })
      .finally(() => {
        if (abortRef.current !== ctrl) return; // a newer request owns the busy state
        abortRef.current = null;
        setBusy(null);
      });
  }, [language, phase, result, sessionId, lastVia]);

  // ── Resetting ───────────────────────────────────────────────────────────
  const clearConversation = useCallback(() => {
    abortRef.current?.abort();
    promptAudioRef.current?.pause();
    setMessages([]);
    setSlots({});
    setAwaiting(null);
    setResult(null);
    setPhase("idle");
    setError(null);
    setNotice(null);
    lastFailedRef.current = null;
  }, []);

  /** Full restart: forget the server session (and the allergies read from any attachment). */
  const restart = useCallback(() => {
    clearConversation();
    imageAbortRef.current?.abort();
    void postReset(sessionId);
    setSessionId(makeSessionId());
    setAttachment(null);
    setProfile(EMPTY_PROFILE);
  }, [clearConversation, sessionId]);

  /** Start another assessment but keep the server session, so prescription allergies still apply. */
  const checkAnother = useCallback(() => {
    clearConversation();
    setDraft("");
  }, [clearConversation]);

  // ── Prescription attachment → /api/triage/image ─────────────────────────
  const attach = useCallback(
    async (file: File) => {
      setError(null);
      if (!ACCEPTED_FILE_TYPES.includes(file.type)) {
        setError({ key: "fileType" });
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError({ key: "fileSize" });
        return;
      }
      let dataUrl: string;
      try {
        dataUrl = await readFileAsDataUrl(file);
      } catch {
        setError({ key: "fileRead" });
        return;
      }
      const base: Attachment = {
        name: file.name,
        size: file.size,
        type: file.type,
        preview: file.type.startsWith("image/") ? dataUrl : null,
        status: "reading",
        allergies: [],
        medications: [],
        // Use the server's vision model when it has one; otherwise read it here in the browser.
        mode: capabilities?.vision ? "server" : "device",
      };
      setAttachment(base);
      imageAbortRef.current?.abort();
      const ctrl = new AbortController();
      imageAbortRef.current = ctrl;
      if (base.mode === "device") {
        try {
          const res = await scanPrescription(
            file,
            langRef.current,
            (stage, progress) => setAttachment((a) => (a && a.status === "reading" ? { ...a, stage, progress } : a)),
            ctrl.signal
          );
          if (ctrl.signal.aborted) return;
          setAttachment({ ...base, status: "done", allergies: res.allergies, medications: res.medications });
          if (res.allergies.length || res.medications.length) void postAllergies(sessionId, res.allergies, res.medications);
        } catch (e) {
          if (ctrl.signal.aborted) return;
          setAttachment({ ...base, status: "error", error: { key: "attachFailed", detail: e instanceof Error ? e.message : undefined } });
        }
        return;
      }
      try {
        const res = await postImage(sessionId, dataUrl, ctrl.signal);
        setAttachment({ ...base, status: "done", allergies: res.allergies ?? [], medications: res.medications ?? [] });
      } catch (e) {
        const ue = toUiError(e);
        if (ue) setAttachment({ ...base, status: "error", error: ue });
      }
    },
    [sessionId, capabilities]
  );

  /** Remove a wrongly read allergy/medicine (OCR mistakes) and update the server session. */
  const dropFinding = useCallback(
    (kind: "allergies" | "medications", value: string) => {
      if (!attachment) return;
      const next = { ...attachment, [kind]: attachment[kind].filter((x) => x !== value) };
      setAttachment(next);
      void postAllergies(sessionId, next.allergies, next.medications);
    },
    [sessionId, attachment]
  );

  /** Removing a prescription must also drop its allergies from the server session. */
  const removeAttachment = useCallback(() => {
    const draftNow = draft;
    restart();
    setDraft(draftNow);
  }, [draft, restart]);

  return {
    sessionId,
    draft,
    setDraft,
    messages,
    slots,
    awaiting,
    phase,
    busy,
    result,
    error,
    setError,
    notice,
    setNotice,
    backend,
    capabilities,
    recheck,
    attachment,
    profile,
    setProfile,
    send,
    retry,
    cancel,
    restart,
    checkAnother,
    attach,
    dropFinding,
    removeAttachment,
  };
}

export type TriageController = ReturnType<typeof useTriage>;
