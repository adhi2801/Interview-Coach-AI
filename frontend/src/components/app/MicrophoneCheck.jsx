// frontend/src/components/app/MicrophoneCheck.jsx
//
// Pick the microphone for voice answers (saved on this device) and watch a
// live input level. Used in Settings and on the mic check before an
// interview. Nothing is recorded: the level comes straight from an
// AnalyserNode, and the stream is released on stop and on unmount.

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { readMicDevice, writeMicDevice } from "../../lib/preferences";

export default function MicrophoneCheck({ autoStart = false, onHeard }) {
  const [devices, setDevices] = useState(null);
  const [deviceId, setDeviceId] = useState(readMicDevice());
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const streamRef = useRef(null), ctxRef = useRef(null), frameRef = useRef(null);

  const listDevices = useCallback(() => {
    navigator.mediaDevices?.enumerateDevices()
      .then((all) => setDevices(all.filter((d) => d.kind === "audioinput")))
      .catch(() => setDevices([]));
  }, []);
  useEffect(listDevices, [listDevices]);

  const stop = useCallback(() => {
    setTesting(false);
    setLevel(0);
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    if (ctxRef.current && ctxRef.current.state !== "closed") ctxRef.current.close();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  // The caller learns once the mic has picked up speech-level sound.
  const heardRef = useRef(false);

  async function start() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia(deviceId ? { audio: { deviceId: { exact: deviceId } } } : { audio: true });
      streamRef.current = stream;
      listDevices(); // names appear once permission is granted
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        const next = Math.min(1, peak / 90);
        setLevel(next);
        if (next > 0.25 && !heardRef.current) { heardRef.current = true; onHeard?.(); }
        frameRef.current = requestAnimationFrame(tick);
      };
      tick();
      setTesting(true);
    } catch {
      setError("Microphone access was blocked or the device isn't available. Allow it in your browser and try again.");
    }
  }

  // Started once on mount when asked (the mic check page); Settings waits
  // for a click, since opening Settings shouldn't prompt for the mic.
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => { if (autoStart) startRef.current(); }, [autoStart]);

  function choose(id) {
    setDeviceId(id);
    writeMicDevice(id);
    if (testing) stop();
  }

  return (
    <>
      <label className="block">
        <span className="text-[15px] opacity-85">Microphone for voice answers (saved on this device)</span>
        <select value={deviceId} onChange={(e) => choose(e.target.value)}
          className="mt-1.5 block w-full max-w-md rounded-lg border border-current/40 bg-transparent px-3 py-3 text-[17px] [&>option]:text-[canvastext]">
          <option value="">Browser default</option>
          {(devices || []).filter((d) => d.deviceId).map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>
          ))}
        </select>
      </label>
      {devices?.some((d) => !d.label) && <p className="mt-1.5 text-[15px] opacity-85">Names appear after you allow microphone access, for example by testing it.</p>}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button type="button" onClick={testing ? stop : start}
          className="flex items-center gap-2 rounded-full border border-current/40 px-5 py-2.5 text-[16px] font-medium transition-colors hover:bg-current/10">
          {testing ? <><Square size={12} aria-hidden="true" /> Stop test</> : <><Mic size={13} aria-hidden="true" /> Test microphone</>}
        </button>
        <div className="h-3 min-w-0 flex-1 max-w-72 overflow-hidden rounded-full bg-current/15" role="meter" aria-label="Input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
          <div className="h-full bg-emerald-400 transition-[width] duration-75" style={{ width: `${level * 100}%` }} />
        </div>
      </div>
      <p className="mt-2 text-[15px] opacity-85">{testing ? "Speak and the bar should move." : "Nothing is recorded during a test."}</p>
      {error && <p role="alert" className="mt-2 text-[15px] font-medium">{error}</p>}
    </>
  );
}
