import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Code2,
  Compass,
  Cpu,
  GripHorizontal,
  Minus,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LABS, getLabById } from '../curriculum/catalog';
import { useCourse } from '../curriculum/state';
import { GPU_PROFILES } from '../sim/gpuProfiles';
import {
  buildFallbackCues,
  getAudioUrlForNode,
  loadNodeTranscript,
} from './audioSync';
import {
  defaultNodeForContext,
  nodeForMisconception,
  resolveCopilotMoment,
  stageGuideNode,
  type MindReaderContext,
} from './mindReader';
import { SiliconPetAvatar } from './SiliconPetAvatar';
import { useCopilotTelemetry } from './telemetryContext';
import type {
  CopilotChoice,
  CopilotTriggerReason,
  PetMood,
  TimedCharCue,
} from './types';

const POS_STORAGE_KEY = 'cuda-lab-pet-pos-v1';
const PREF_STORAGE_KEY = 'cuda-lab-pet-prefs-v1';
const PET_SIZE = 56;

interface PetPrefs {
  autoSpeak: boolean;
  rate: 1 | 1.2;
}

function loadPrefs(): PetPrefs {
  try {
    const raw = window.localStorage.getItem(PREF_STORAGE_KEY);
    if (!raw) return { autoSpeak: true, rate: 1 };
    const parsed = JSON.parse(raw) as Partial<PetPrefs>;
    return {
      autoSpeak: parsed.autoSpeak !== false,
      rate: parsed.rate === 1.2 ? 1.2 : 1,
    };
  } catch {
    return { autoSpeak: true, rate: 1 };
  }
}

function defaultPetCoords(): { x: number; y: number } {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const h = typeof window !== 'undefined' ? window.innerHeight : 800;
  const isNarrow = w < 1024;
  return {
    x: Math.max(12, w - PET_SIZE - 18),
    y: Math.max(12, h - PET_SIZE - (isNarrow ? 76 : 20)),
  };
}

function clampPetCoords(x: number, y: number): { x: number; y: number } {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const h = typeof window !== 'undefined' ? window.innerHeight : 800;
  return {
    x: Math.max(10, Math.min(w - PET_SIZE - 10, x)),
    y: Math.max(10, Math.min(h - PET_SIZE - 10, y)),
  };
}

function loadInitialCoords(): { x: number; y: number } {
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return defaultPetCoords();
    const parsed = JSON.parse(raw) as { x?: number; y?: number };
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return clampPetCoords(parsed.x, parsed.y);
    }
  } catch {
    // ignore
  }
  return defaultPetCoords();
}

function ChoiceIcon({ icon }: { icon?: CopilotChoice['icon'] }) {
  switch (icon) {
    case 'guide':
      return <Compass size={14} />;
    case 'bug':
      return <AlertCircle size={14} />;
    case 'bridge':
      return <Cpu size={14} />;
    case 'ramp':
      return <BookOpen size={14} />;
    case 'code':
      return <Code2 size={14} />;
    case 'next':
      return <ArrowRight size={14} />;
    case 'idea':
    default:
      return <Sparkles size={14} />;
  }
}

export function CopilotOverlay() {
  const { state, activeRamp, setActiveRamp, isLabMastered, setCodeViewMode } = useCourse();
  const { telemetry, notifyObservation, getCallbacks } = useCopilotTelemetry();

  const [coords, setCoords] = useState<{ x: number; y: number }>(loadInitialCoords);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [bubbleOpen, setBubbleOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [prefs, setPrefs] = useState<PetPrefs>(loadPrefs);
  const [hasUserGesture, setHasUserGesture] = useState(false);
  const [pupilOffset, setPupilOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Active node & trigger reason
  const [activeNodeId, setActiveNodeId] = useState<string>('home.welcome');
  const [triggerReason, setTriggerReason] = useState<CopilotTriggerReason>('welcome');
  const [shouldAutoPlay, setShouldAutoPlay] = useState<boolean>(false);

  // Audio playback & live word-cue sync state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(10000);
  const [cues, setCues] = useState<TimedCharCue[]>([]);

  // Transient sensory observation state ("Observing · Adjusting slider", "Cheering", etc.)
  const [transientStatus, setTransientStatus] = useState<{
    text: string;
    mood: PetMood;
    until: number;
  } | null>(null);

  const resumeLab =
    LABS.find((l) => l.id === state.lastVisitedLabId) ??
    LABS.find((l) => !isLabMastered(l.id)) ??
    LABS[0];

  const mindCtx: MindReaderContext = useMemo(
    () => ({
      surface: telemetry.surface,
      activeRamp,
      resumeLabId: resumeLab.id,
      labId: telemetry.labId,
      stageIndex: telemetry.stageIndex,
      sandboxMode: telemetry.sandboxMode,
      currentStageDone: telemetry.currentStageDone,
      labMastered: telemetry.labMastered,
      diagnosticCode: telemetry.diagnosticCode,
    }),
    [
      telemetry.surface,
      activeRamp,
      resumeLab.id,
      telemetry.labId,
      telemetry.stageIndex,
      telemetry.sandboxMode,
      telemetry.currentStageDone,
      telemetry.labMastered,
      telemetry.diagnosticCode,
    ]
  );

  const moment = useMemo(
    () => resolveCopilotMoment(activeNodeId, triggerReason, mindCtx),
    [activeNodeId, triggerReason, mindCtx]
  );

  // Persist preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(PREF_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  // Clamp coordinates on viewport resize
  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setCoords((c) => clampPetCoords(c.x, c.y));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Expire transient status pills cleanly
  useEffect(() => {
    if (!transientStatus) return;
    const remaining = Math.max(100, transientStatus.until - Date.now());
    const id = window.setTimeout(() => setTransientStatus(null), remaining);
    return () => window.clearTimeout(id);
  }, [transientStatus]);

  const flashStatus = useCallback((text: string, mood: PetMood, ms = 1800) => {
    setTransientStatus({ text, mood, until: Date.now() + ms });
  }, []);

  // Global DOM sensor: tracks first user gesture (for Web Audio autoplay unlock),
  // subtle eye-tracking toward cursor, and live hardware control interactions!
  const coordsRef = useRef(coords);
  coordsRef.current = coords;

  useEffect(() => {
    const markGesture = () => setHasUserGesture(true);
    const onPointerMove = (e: PointerEvent) => {
      const cx = coordsRef.current.x + PET_SIZE / 2;
      const cy = coordsRef.current.y + PET_SIZE / 2;
      const dx = (e.clientX - cx) / 140;
      const dy = (e.clientY - cy) / 140;
      setPupilOffset({
        x: Math.max(-2.4, Math.min(2.4, dx)),
        y: Math.max(-2.0, Math.min(2.0, dy)),
      });
    };
    const onInput = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('.copilot-overlay-root')) return;
      if (target instanceof HTMLInputElement && target.type === 'range') {
        const label = target.getAttribute('aria-label') || 'parameter slider';
        notifyObservation(`Tuning ${label}`);
      }
    };
    const onClick = (e: MouseEvent) => {
      markGesture();
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('.copilot-overlay-root')) return;
      const btn = target.closest('button');
      if (btn) {
        const txt = (btn.textContent || btn.getAttribute('aria-label') || '').trim().slice(0, 26);
        if (txt) notifyObservation(`Tested "${txt}"`);
      } else if (target.closest('svg')) {
        notifyObservation('Inspecting silicon diagram');
      }
    };

    window.addEventListener('pointerdown', markGesture, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('input', onInput, { passive: true });
    window.addEventListener('click', onClick, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', markGesture);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('input', onInput);
      window.removeEventListener('click', onClick);
    };
  }, [notifyObservation]);

  // React to live control observation pings
  useEffect(() => {
    if (!telemetry.interactionSeq || !telemetry.interactionLabel) return;
    if (!playing) {
      flashStatus(`Observing · ${telemetry.interactionLabel}`, 'observing', 1500);
    }
  }, [telemetry.interactionSeq, telemetry.interactionLabel, playing, flashStatus]);

  // Helper to cue a new pre-recorded node
  const cueNode = useCallback(
    (
      nextNodeId: string,
      reason: CopilotTriggerReason,
      opts?: { autoPlay?: boolean; openBubbleOnDesktop?: boolean; highlightToken?: string }
    ) => {
      setActiveNodeId(nextNodeId);
      setTriggerReason(reason);
      setCurrentTimeMs(0);
      setShouldAutoPlay(Boolean(opts?.autoPlay));
      if (opts?.openBubbleOnDesktop && window.innerWidth >= 1024) {
        setBubbleOpen(true);
      }
      if (opts?.highlightToken) {
        getCallbacks().onHighlightToken?.(opts.highlightToken);
      }
    },
    [getCallbacks]
  );

  // ==================== MIND-READING PROACTIVE TRIGGERS ====================
  const stageEnteredAtRef = useRef<number>(Date.now());
  const prevContextKeyRef = useRef<string>('');
  const nudgedKeyRef = useRef<string>('');

  // Trigger A & B & G: Surface / Lab / Stage / Refresher transitions
  useEffect(() => {
    const key = activeRamp
      ? `ramp:${activeRamp}`
      : telemetry.surface === 'lab'
        ? `lab:${telemetry.labId}:s${telemetry.stageIndex}`
        : `surface:${telemetry.surface}`;

    if (key === prevContextKeyRef.current) return;
    prevContextKeyRef.current = key;
    stageEnteredAtRef.current = Date.now();

    // Auto-tuck bubble on narrow mobile screens when entering a lab or modal so controls stay 100% clear
    if (window.innerWidth < 960 && (telemetry.surface === 'lab' || activeRamp)) {
      setBubbleOpen(false);
    }

    const def = defaultNodeForContext(mindCtx);
    cueNode(def.nodeId, def.reason, {
      autoPlay: prefs.autoSpeak && hasUserGesture,
      openBubbleOnDesktop: !activeRamp,
    });

    if (activeRamp) {
      flashStatus('Observing · Refresher opened', 'observing', 1800);
    } else if (telemetry.surface === 'lab' && telemetry.labId) {
      const lab = getLabById(telemetry.labId);
      flashStatus(
        `Observing · Lab ${lab?.number ?? ''} Stage ${telemetry.stageIndex + 1}`,
        'observing',
        1800
      );
    }
  }, [
    activeRamp,
    telemetry.surface,
    telemetry.labId,
    telemetry.stageIndex,
    mindCtx,
    prefs.autoSpeak,
    hasUserGesture,
    cueNode,
    flashStatus,
  ]);

  // Trigger C: Instant Misconception / Hardware Trap Interception (after 1.2s mount grace window)
  const lastHandledDiagSeqRef = useRef<number>(0);
  useEffect(() => {
    if (
      telemetry.surface !== 'lab' ||
      !telemetry.labId ||
      !telemetry.diagnosticCode ||
      telemetry.diagnosticSeq === lastHandledDiagSeqRef.current
    ) {
      return;
    }
    lastHandledDiagSeqRef.current = telemetry.diagnosticSeq;

    // Skip initial frame-0 diagnostic so the learner hears the 5-year-old story on lab entry
    if (Date.now() - stageEnteredAtRef.current < 1200) return;

    const rescueNode = nodeForMisconception(
      telemetry.labId,
      telemetry.diagnosticCode,
      telemetry.stageIndex
    );
    flashStatus('Spotted it · Hardware trap caught', 'spotted-bug', 3200);
    cueNode(rescueNode, 'spotted-bug', {
      autoPlay: prefs.autoSpeak && hasUserGesture,
      openBubbleOnDesktop: true,
    });
  }, [
    telemetry.surface,
    telemetry.labId,
    telemetry.stageIndex,
    telemetry.diagnosticCode,
    telemetry.diagnosticSeq,
    prefs.autoSpeak,
    hasUserGesture,
    cueNode,
    flashStatus,
  ]);

  // Trigger D1: Flailing detector — many distinct interaction bursts on an unsolved stage
  // means the learner is guessing. Step in with the stage walkthrough before frustration sets in.
  const burstRef = useRef<{ key: string; count: number; lastAt: number }>({ key: '', count: 0, lastAt: 0 });
  useEffect(() => {
    if (
      !telemetry.interactionSeq ||
      telemetry.surface !== 'lab' ||
      !telemetry.labId ||
      telemetry.sandboxMode ||
      telemetry.currentStageDone ||
      activeRamp
    ) {
      return;
    }
    const stageKey = `${telemetry.labId}:s${telemetry.stageIndex}`;
    const b = burstRef.current;
    if (b.key !== stageKey) {
      burstRef.current = { key: stageKey, count: 0, lastAt: 0 };
    }
    const now = Date.now();
    // Collapse continuous slider drags into one "burst" (1.4s quiet gap)
    if (now - burstRef.current.lastAt > 1400) burstRef.current.count += 1;
    burstRef.current.lastAt = now;

    if (burstRef.current.count >= 9 && nudgedKeyRef.current !== stageKey && !playing) {
      nudgedKeyRef.current = stageKey;
      const guide = stageGuideNode(telemetry.labId, telemetry.stageIndex);
      flashStatus('Reading your mind · Let me show you', 'gentle-nudge', 3200);
      cueNode(guide, 'gentle-nudge', {
        autoPlay: prefs.autoSpeak && hasUserGesture,
        openBubbleOnDesktop: true,
      });
    }
  }, [telemetry.interactionSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trigger D2: Hesitation / Idle Mind-Reader (fires once after 19s of no interaction on an unsolved stage)
  useEffect(() => {
    if (
      telemetry.surface !== 'lab' ||
      !telemetry.labId ||
      telemetry.sandboxMode ||
      telemetry.currentStageDone ||
      activeRamp
    ) {
      return;
    }
    const stageKey = `${telemetry.labId}:s${telemetry.stageIndex}`;
    if (nudgedKeyRef.current === stageKey) return;

    const timer = window.setTimeout(() => {
      if (playing) return;
      nudgedKeyRef.current = stageKey;
      const guide = stageGuideNode(telemetry.labId!, telemetry.stageIndex);
      flashStatus('Reading your mind · Quick tip', 'gentle-nudge', 3200);
      cueNode(guide, 'gentle-nudge', {
        autoPlay: prefs.autoSpeak && hasUserGesture,
        openBubbleOnDesktop: true,
      });
    }, 19000);

    return () => window.clearTimeout(timer);
  }, [
    telemetry.surface,
    telemetry.labId,
    telemetry.stageIndex,
    telemetry.sandboxMode,
    telemetry.currentStageDone,
    telemetry.interactionSeq,
    activeRamp,
    playing,
    prefs.autoSpeak,
    hasUserGesture,
    cueNode,
    flashStatus,
  ]);

  // Trigger E: Stage Complete & Lab Mastered Breakthrough Celebration
  const prevStageDoneKeyRef = useRef<string>('');
  useEffect(() => {
    if (telemetry.surface !== 'lab' || !telemetry.labId || !telemetry.currentStageDone || telemetry.sandboxMode) {
      return;
    }
    const solvedKey = `${telemetry.labId}:s${telemetry.stageIndex}:done`;
    if (prevStageDoneKeyRef.current === solvedKey) return;
    prevStageDoneKeyRef.current = solvedKey;

    if (telemetry.stageIndex === 2) {
      flashStatus(`Cheering · Lab mastered`, 'cheering', 3600);
      cueNode(`${telemetry.labId}.aha`, 'solved-aha', {
        autoPlay: prefs.autoSpeak && hasUserGesture,
        openBubbleOnDesktop: true,
      });
    } else {
      flashStatus(`Cheering · Stage ${telemetry.stageIndex + 1} unlocked`, 'cheering', 2800);
    }
  }, [
    telemetry.surface,
    telemetry.labId,
    telemetry.stageIndex,
    telemetry.currentStageDone,
    telemetry.sandboxMode,
    prefs.autoSpeak,
    hasUserGesture,
    cueNode,
    flashStatus,
  ]);

  // Trigger F: First-time SASS / Multi-GPU switch reaction
  const seenSassRef = useRef(false);
  const prevGpuRef = useRef(state.selectedGpuId);
  useEffect(() => {
    if (state.codeViewMode === 'sass' && !seenSassRef.current && telemetry.surface === 'lab') {
      seenSassRef.current = true;
      flashStatus('Observing · Inspecting GPU SASS', 'observing', 2400);
      if (!playing) {
        cueNode('global.sass', 'context-shift', {
          autoPlay: prefs.autoSpeak && hasUserGesture,
        });
      }
    }
  }, [state.codeViewMode, telemetry.surface, playing, prefs.autoSpeak, hasUserGesture, cueNode, flashStatus]);

  useEffect(() => {
    if (state.selectedGpuId !== prevGpuRef.current) {
      prevGpuRef.current = state.selectedGpuId;
      const gpuName = GPU_PROFILES[state.selectedGpuId]?.shortName ?? state.selectedGpuId;
      flashStatus(`Observing · Switched to ${gpuName}`, 'observing', 2200);
    }
  }, [state.selectedGpuId, flashStatus]);

  // ==================== AUDIO & WORD-BY-WORD TRANSCRIPT ENGINE ====================
  useEffect(() => {
    let cancelled = false;
    setCues(buildFallbackCues(moment.text, 10000));

    loadNodeTranscript(moment.nodeId, moment.text).then((payload) => {
      if (cancelled) return;
      setCues(payload.cues);
      if (payload.durationMs > 0) setDurationMs(payload.durationMs);
    });

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.src = getAudioUrlForNode(moment.nodeId);
      audio.playbackRate = prefs.rate;
      audio.currentTime = 0;
      setCurrentTimeMs(0);

      if (shouldAutoPlay && prefs.autoSpeak) {
        const playPromise = audio.play();
        if (playPromise) {
          playPromise
            .then(() => {
              if (!cancelled) setPlaying(true);
            })
            .catch(() => {
              if (!cancelled) setPlaying(false);
            });
        }
      } else {
        setPlaying(false);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [moment.nodeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep playbackRate synced live
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = prefs.rate;
    }
  }, [prefs.rate]);

  // Smooth 30fps playhead sync while audio is playing
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const a = audioRef.current;
      if (a && !a.paused) {
        setCurrentTimeMs(a.currentTime * 1000);
        if (Number.isFinite(a.duration) && a.duration > 0) {
          setDurationMs(a.duration * 1000);
        }
        raf = window.requestAnimationFrame(tick);
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [playing]);

  const togglePlay = () => {
    setHasUserGesture(true);
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      if (a.ended || (durationMs > 0 && a.currentTime * 1000 >= durationMs - 80)) {
        a.currentTime = 0;
        setCurrentTimeMs(0);
      }
      a.playbackRate = prefs.rate;
      a.play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const replayClip = () => {
    setHasUserGesture(true);
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = 0;
    setCurrentTimeMs(0);
    a.playbackRate = prefs.rate;
    a.play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  };

  const seekToMs = (ms: number) => {
    setHasUserGesture(true);
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = Math.max(0, ms / 1000);
    setCurrentTimeMs(ms);
    if (!playing) {
      a.playbackRate = prefs.rate;
      a.play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const handleChoiceClick = (choice: CopilotChoice) => {
    setHasUserGesture(true);
    const cbs = getCallbacks();
    if (choice.highlightToken) {
      cbs.onHighlightToken?.(choice.highlightToken);
    }

    const act = choice.action;
    if (act.kind === 'node') {
      cueNode(act.nodeId, 'choice', {
        autoPlay: true,
        highlightToken: choice.highlightToken,
      });
    } else if (act.kind === 'advance-stage') {
      cbs.onAdvanceStage?.();
    } else if (act.kind === 'open-lab') {
      setActiveRamp(null);
      cbs.onOpenLab?.(act.labId);
    } else if (act.kind === 'open-ramp') {
      setActiveRamp(act.rampId);
    } else if (act.kind === 'close-ramp') {
      setActiveRamp(null);
      cbs.onCloseRamp?.();
    } else if (act.kind === 'toggle-sandbox') {
      cbs.onToggleSandbox?.();
    } else if (act.kind === 'set-code-mode') {
      setCodeViewMode(act.mode);
      cbs.onSetCodeMode?.(act.mode);
      if (act.nodeId) {
        cueNode(act.nodeId, 'choice', { autoPlay: true });
      }
    }
  };

  // ==================== FREE POINTER DRAG ENGINE ====================
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const startDrag = (e: React.PointerEvent<HTMLElement>, toggleOnTap: boolean) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: coords.x,
      origY: coords.y,
      moved: false,
    };
    (e.currentTarget as HTMLElement).dataset.toggleOnTap = toggleOnTap ? '1' : '0';
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    if (!st.moved && Math.hypot(dx, dy) > 5) {
      st.moved = true;
      setIsDragging(true);
    }
    if (st.moved) {
      setCoords(clampPetCoords(st.origX + dx, st.origY + dy));
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    setIsDragging(false);

    if (st.moved) {
      const clamped = clampPetCoords(
        st.origX + (e.clientX - st.startClientX),
        st.origY + (e.clientY - st.startClientY)
      );
      setCoords(clamped);
      try {
        window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(clamped));
      } catch {
        // ignore
      }
    } else if ((e.currentTarget as HTMLElement).dataset.toggleOnTap === '1') {
      setHasUserGesture(true);
      setBubbleOpen((open) => {
        const next = !open;
        if (next && prefs.autoSpeak && !playing && currentTimeMs === 0) {
          // Speak when tapped open for the first time
          window.setTimeout(() => {
            const a = audioRef.current;
            if (a && a.paused) {
              a.playbackRate = prefs.rate;
              a.play().then(() => setPlaying(true)).catch(() => {});
            }
          }, 40);
        }
        return next;
      });
    }
  };

  // ==================== MOOD & OBSERVER STATUS DERIVATION ====================
  const activeMood: PetMood = playing
    ? 'speaking'
    : transientStatus
      ? transientStatus.mood
      : triggerReason === 'spotted-bug'
        ? 'spotted-bug'
        : triggerReason === 'solved-aha'
          ? 'cheering'
          : triggerReason === 'gentle-nudge'
            ? 'gentle-nudge'
            : 'idle';

  const statusText = playing
    ? `Speaking · ${moment.title}`
    : transientStatus
      ? transientStatus.text
      : triggerReason === 'spotted-bug'
        ? 'Spotted it · Caught a trap'
        : triggerReason === 'gentle-nudge'
          ? 'Quick tip · Ready to help'
          : triggerReason === 'solved-aha'
            ? 'Cheering · Breakthrough'
            : telemetry.surface === 'lab' && telemetry.labId
              ? `Observing · Lab ${getLabById(telemetry.labId)?.number ?? ''} Stage ${telemetry.stageIndex + 1}`
              : activeRamp
                ? 'Observing · Visual refresher'
                : 'Observing · Ready to guide';

  // ==================== ADAPTIVE 4-QUADRANT SPEECH BUBBLE GEOMETRY ====================
  const bubbleWidth = Math.min(352, viewport.w - 20);
  const petCenterX = coords.x + PET_SIZE / 2;
  const placeAbove = coords.y > viewport.h * 0.46;
  const bubbleLeft = Math.max(
    10,
    Math.min(viewport.w - bubbleWidth - 10, Math.round(petCenterX - bubbleWidth * 0.78))
  );
  const tailLeft = Math.max(18, Math.min(bubbleWidth - 28, Math.round(petCenterX - bubbleLeft - 6)));
  const placePillLeft = petCenterX > viewport.w * 0.5;

  const activeCueIdx = useMemo(() => {
    if (!playing && currentTimeMs <= 0) return -1;
    for (let i = 0; i < cues.length; i++) {
      if (currentTimeMs >= cues[i].startMs && currentTimeMs <= cues[i].endMs + 40) {
        return i;
      }
    }
    if (playing && cues.length > 0 && currentTimeMs > cues[cues.length - 1].endMs) {
      return cues.length - 1;
    }
    return -1;
  }, [cues, currentTimeMs, playing]);

  const progressPct =
    durationMs > 0 ? Math.min(100, Math.max(0, (currentTimeMs / durationMs) * 100)) : 0;

  return (
    <div className="copilot-overlay-root" aria-label="Interactive ELI5 Voice Copilot">
      <audio
        ref={audioRef}
        preload="auto"
        onEnded={() => {
          setPlaying(false);
          setCurrentTimeMs(durationMs);
        }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />

      {/* Cute Adaptive Speech Bubble */}
      {bubbleOpen && (
        <section
          className={`copilot-bubble ${placeAbove ? 'above' : 'below'} mood-${activeMood}`}
          style={{
            width: bubbleWidth,
            left: bubbleLeft,
            ...(placeAbove
              ? { bottom: viewport.h - coords.y + 12 }
              : { top: coords.y + PET_SIZE + 12 }),
          }}
          aria-live="polite"
        >
          {/* Draggable Status Header */}
          <div
            className="copilot-bubble-head"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              startDrag(e, false);
            }}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div className="copilot-status-pill" title="Drag header or pet to move anywhere">
              <span className={`copilot-sensor-dot mood-${activeMood}`} />
              <span className="copilot-status-text">{statusText}</span>
              <GripHorizontal size={12} style={{ color: 'var(--text-muted)', flexShrink: 0, opacity: 0.6 }} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
              <button
                type="button"
                className="copilot-ctrl-btn"
                onClick={() =>
                  setPrefs((p) => ({ ...p, rate: p.rate === 1 ? 1.2 : 1 }))
                }
                title="Toggle voice speed"
                aria-label={`Playback speed ${prefs.rate}x`}
              >
                <span className="mono" style={{ fontSize: 10.5 }}>{prefs.rate}×</span>
              </button>
              <button
                type="button"
                className={`copilot-ctrl-btn ${prefs.autoSpeak ? 'active' : ''}`}
                onClick={() => {
                  setHasUserGesture(true);
                  setPrefs((p) => {
                    const nextAuto = !p.autoSpeak;
                    if (!nextAuto && audioRef.current) {
                      audioRef.current.pause();
                    }
                    return { ...p, autoSpeak: nextAuto };
                  });
                }}
                title={prefs.autoSpeak ? 'Auto-voice ON (click to mute)' : 'Muted (click for auto-voice)'}
                aria-label={prefs.autoSpeak ? 'Mute automatic voice' : 'Enable automatic voice'}
              >
                {prefs.autoSpeak ? <Volume2 size={13} /> : <VolumeX size={13} />}
              </button>
              <button
                type="button"
                className="copilot-ctrl-btn"
                onClick={() => setBubbleOpen(false)}
                title="Minimize speech bubble"
                aria-label="Minimize speech bubble"
              >
                <Minus size={14} />
              </button>
            </div>
          </div>

          {/* Live Word-Synchronized Transcript */}
          <div className="copilot-transcript-box">
            <div className="copilot-transcript" role="region" aria-label="Synchronized voice transcript">
              {cues.length > 0
                ? cues.map((cue, idx) => {
                    const slice = moment.text.slice(cue.startChar, cue.endChar);
                    const isCurrent = idx === activeCueIdx;
                    const isPast = activeCueIdx >= 0 && idx < activeCueIdx;
                    return (
                      <span
                        key={`${idx}-${cue.startChar}`}
                        className={`copilot-word ${isCurrent ? 'current' : isPast ? 'spoken' : ''}`}
                        onClick={() => seekToMs(cue.startMs)}
                      >
                        {slice}
                      </span>
                    );
                  })
                : moment.text}
            </div>

            {/* Compact Audio Transport & Scrub Bar */}
            <div className="copilot-audio-bar">
              <button
                type="button"
                className={`copilot-play-btn ${playing ? 'playing' : ''}`}
                onClick={togglePlay}
                aria-label={playing ? 'Pause explanation' : 'Listen to explanation'}
              >
                {playing ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
                <span>{playing ? 'Pause' : currentTimeMs > 200 && currentTimeMs < durationMs - 100 ? 'Resume' : 'Listen'}</span>
              </button>

              <div
                className="copilot-scrub-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progressPct)}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  seekToMs(ratio * durationMs);
                }}
              >
                <div className="copilot-scrub-fill" style={{ width: `${progressPct}%` }} />
              </div>

              <button
                type="button"
                className="copilot-ctrl-btn"
                onClick={replayClip}
                title="Replay explanation"
                aria-label="Replay explanation"
              >
                <RotateCcw size={12} />
              </button>
            </div>
          </div>

          {/* Strictly Max 3 Clickable Choices (Zero Typing) */}
          <div className="copilot-choices" role="group" aria-label="Ask Copilot (pick one)">
            {moment.choices.slice(0, 3).map((choice, idx) => (
              <button
                key={`${moment.nodeId}-c${idx}-${choice.label}`}
                type="button"
                className={`copilot-choice-btn ${choice.primary ? 'primary' : ''}`}
                onClick={() => handleChoiceClick(choice)}
              >
                <ChoiceIcon icon={choice.icon} />
                <span style={{ flex: 1, minWidth: 0 }}>{choice.label}</span>
              </button>
            ))}
          </div>

          {/* Cute Directional Speech-Bubble Tail pointing directly at the Silicon Pet */}
          <span
            className={`copilot-bubble-tail ${placeAbove ? 'down' : 'up'}`}
            style={{ left: tailLeft }}
            aria-hidden="true"
          />
        </section>
      )}

      {/* Compact Floating Status Thought-Pill when minimized */}
      {!bubbleOpen && (
        <button
          type="button"
          className={`copilot-mini-pill mood-${activeMood}`}
          style={{
            top: coords.y + 11,
            ...(placePillLeft
              ? { right: viewport.w - coords.x + 8 }
              : { left: coords.x + PET_SIZE + 8 }),
          }}
          onClick={() => {
            setHasUserGesture(true);
            setBubbleOpen(true);
          }}
        >
          <span className={`copilot-sensor-dot mood-${activeMood}`} />
          <span className="copilot-mini-text">{statusText}</span>
        </button>
      )}

      {/* Draggable Movable Overscreen Silicon Pet */}
      <button
        type="button"
        className={`copilot-pet-handle ${isDragging ? 'dragging' : ''}`}
        style={{ left: coords.x, top: coords.y }}
        onPointerDown={(e) => startDrag(e, true)}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        aria-expanded={bubbleOpen}
        aria-label={bubbleOpen ? 'Silicon Copilot pet (drag to move, click to minimize)' : 'Silicon Copilot pet (drag to move, click to open)'}
        title="Drag me anywhere · Tap to toggle speech bubble"
      >
        <SiliconPetAvatar mood={activeMood} pupilOffset={pupilOffset} bubbleOpen={bubbleOpen} />
      </button>
    </div>
  );
}
