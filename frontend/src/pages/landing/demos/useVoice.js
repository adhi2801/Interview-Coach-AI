import { useCallback, useEffect, useRef, useState } from "react";

const Recognition = typeof window === "undefined" ? null : window.SpeechRecognition || window.webkitSpeechRecognition;
const LIMIT_MS = 30_000;

export const canListen = Boolean(Recognition);

// Listens until stop() or 30 seconds. status: idle | asking | listening |
// done | denied | quiet (nothing heard) | failed. `level` is a ref holding
// loudness 0..1 for the drawing; it never causes a render.
export function useVoice() {
  const [state, setState] = useState({ status: "idle", text: "", seconds: 0 });
  const level = useRef(0);
  const session = useRef(null);

  const release = useCallback(() => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    clearTimeout(s.limit);
    cancelAnimationFrame(s.frame);
    s.stream?.getTracks().forEach((t) => t.stop());
    s.audio?.close();
    level.current = 0;
  }, []);
  useEffect(() => () => { session.current?.recognition.abort(); release(); }, [release]);

  // Loudness needs its own microphone stream. Phones give the microphone to
  // one listener at a time, so there the line moves with the words instead.
  const meter = useCallback(async (s) => {
    if (window.matchMedia("(pointer: coarse)").matches || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session.current !== s) { stream.getTracks().forEach((t) => t.stop()); return; }
      s.stream = stream;
      s.audio = new AudioContext();
      const analyser = s.audio.createAnalyser();
      analyser.fftSize = 512;
      s.audio.createMediaStreamSource(stream).connect(analyser);
      const wave = new Float32Array(analyser.fftSize);
      const read = () => {
        analyser.getFloatTimeDomainData(wave);
        let sum = 0;
        for (const v of wave) sum += v * v;
        level.current = Math.min(1, Math.sqrt(sum / wave.length) * 7);
        s.frame = requestAnimationFrame(read);
      };
      read();
    } catch { /* the words still arrive; only the line stays calm */ }
  }, []);

  const start = useCallback(() => {
    if (!Recognition || session.current) return;
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language?.startsWith("en") ? navigator.language : "en-US";
    const s = { recognition, from: 0, to: 0, text: "", problem: null, limit: 0, frame: 0 };
    session.current = s;
    setState({ status: "asking", text: "", seconds: 0 });

    recognition.onstart = () => {
      setState({ status: "listening", text: "", seconds: 0 });
      s.limit = setTimeout(() => recognition.stop(), LIMIT_MS);
      meter(s);
    };
    // The clock runs from the first sound of speech to the last words heard,
    // so thinking before you start doesn't count as speaking slowly.
    recognition.onspeechstart = () => { s.from ||= performance.now(); };
    recognition.onresult = (e) => {
      s.from ||= performance.now();
      s.to = performance.now();
      s.text = [...e.results].map((r) => r[0].transcript.trim()).join(" ");
      if (!s.stream) { level.current = 0.8; setTimeout(() => { if (!s.stream) level.current = 0.1; }, 220); }
      setState({ status: "listening", text: s.text, seconds: 0 });
    };
    recognition.onerror = (e) => { s.problem = e.error; };
    recognition.onend = () => {
      if (session.current !== s) return;
      release();
      const blocked = s.problem === "not-allowed" || s.problem === "service-not-allowed";
      const status = s.text ? "done" : blocked ? "denied" : !s.problem || s.problem === "no-speech" ? "quiet" : "failed";
      setState({ status, text: s.text, seconds: (s.to - s.from) / 1000 });
    };
    try { recognition.start(); } catch { release(); setState({ status: "failed", text: "", seconds: 0 }); }
  }, [meter, release]);

  const stop = useCallback(() => session.current?.recognition.stop(), []);
  const reset = useCallback(() => setState({ status: "idle", text: "", seconds: 0 }), []);
  return { ...state, level, start, stop, reset };
}
