import React, { useRef, useState } from 'react';
import { KickflipEngine } from '../game/engine';

interface MobileControlsProps {
  engine: KickflipEngine | null;
}

export const MobileControls: React.FC<MobileControlsProps> = ({ engine }) => {
  const joyRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);
  const camPointerId = useRef<number | null>(null);
  const lastCam = useRef({ x: 0, y: 0 });

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el || !engine) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    // joyX: -1..1 (right positive), joyY: -1..1 (up/forward positive)
    engine.setMobileJoystick(dx / maxR, -dy / maxR);
  };

  return (
    <>
      {/* Upper-screen touch drag zone for camera orbit */}
      <div
        className="fixed inset-x-0 top-14 bottom-48 z-10 touch-none"
        onPointerDown={(e) => {
          camPointerId.current = e.pointerId;
          lastCam.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (camPointerId.current !== e.pointerId || !engine) return;
          const dx = e.clientX - lastCam.current.x;
          const dy = e.clientY - lastCam.current.y;
          lastCam.current = { x: e.clientX, y: e.clientY };
          engine.rotateCameraBy(dx * 1.4, dy * 1.4);
        }}
        onPointerUp={(e) => {
          if (camPointerId.current === e.pointerId) camPointerId.current = null;
        }}
        onPointerCancel={(e) => {
          if (camPointerId.current === e.pointerId) camPointerId.current = null;
        }}
      />

      {/* Left Virtual Joystick */}
      <div
        ref={joyRef}
        className="fixed bottom-6 left-5 z-20 w-32 h-32 rounded-full bg-[#111111]/70 border-2 border-[#F4F1E8]/35 flex items-center justify-center touch-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          joyPointerId.current = e.pointerId;
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (joyPointerId.current === e.pointerId) {
            updateJoystick(e.clientX, e.clientY);
          }
        }}
        onPointerUp={(e) => {
          if (joyPointerId.current === e.pointerId) {
            joyPointerId.current = null;
            setKnob({ x: 0, y: 0 });
            engine?.setMobileJoystick(0, 0);
          }
        }}
        onPointerCancel={() => {
          joyPointerId.current = null;
          setKnob({ x: 0, y: 0 });
          engine?.setMobileJoystick(0, 0);
        }}
      >
        <div
          className="w-12 h-12 rounded-full bg-[#D92332] border-2 border-[#F4F1E8]"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Right Action & Trick Pad */}
      <div className="fixed bottom-5 right-5 z-20 flex flex-col items-end gap-2 touch-none">
        <div className="flex gap-2">
          <button
            type="button"
            onPointerDown={() => engine?.triggerMobileTrick('kickflip')}
            className="w-12 h-11 bg-[#111111]/85 border border-[#F4F1E8]/35 text-[#F4F1E8] font-display font-bold text-xs active:bg-[#D92332]"
          >
            KICK
          </button>
          <button
            type="button"
            onPointerDown={() => engine?.triggerMobileTrick('heelflip')}
            className="w-12 h-11 bg-[#111111]/85 border border-[#F4F1E8]/35 text-[#F4F1E8] font-display font-bold text-xs active:bg-[#D92332]"
          >
            HEEL
          </button>
          <button
            type="button"
            onPointerDown={() => engine?.triggerMobileTrick('shoveit')}
            className="w-12 h-11 bg-[#111111]/85 border border-[#F4F1E8]/35 text-[#F4F1E8] font-display font-bold text-xs active:bg-[#D92332]"
          >
            SHUV
          </button>
          <button
            type="button"
            onPointerDown={() => engine?.triggerMobileTrick('spin360')}
            className="w-12 h-11 bg-[#111111]/85 border border-[#F4F1E8]/35 text-[#F4F1E8] font-display font-bold text-xs active:bg-[#D92332]"
          >
            360
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={() => engine?.setMobileHold('manual', true)}
            onPointerUp={() => engine?.setMobileHold('manual', false)}
            onPointerLeave={() => engine?.setMobileHold('manual', false)}
            className="w-14 h-12 bg-[#303030]/90 border border-[#F4F1E8]/30 text-[#F4F1E8] font-display font-bold text-xs active:bg-[#D92332]"
          >
            MANU
          </button>
          <button
            type="button"
            onPointerDown={() => engine?.setMobileHold('grind', true)}
            onPointerUp={() => engine?.setMobileHold('grind', false)}
            onPointerLeave={() => engine?.setMobileHold('grind', false)}
            className="w-14 h-12 bg-[#303030]/90 border border-[#F4F1E8]/30 text-[#F4F1E8] font-display font-bold text-xs active:bg-[#D92332]"
          >
            GRIND
          </button>
          <button
            type="button"
            onPointerDown={() => engine?.setMobileHold('sprint', true)}
            onPointerUp={() => engine?.setMobileHold('sprint', false)}
            onPointerLeave={() => engine?.setMobileHold('sprint', false)}
            className="w-14 h-12 bg-[#111111]/90 border border-[#F4F1E8]/40 text-[#F4F1E8] font-display font-bold text-xs active:bg-[#D92332]"
          >
            BOOST
          </button>
          <button
            type="button"
            onPointerDown={() => engine?.triggerMobileTrick('ollie')}
            className="w-16 h-16 bg-[#D92332] border-2 border-[#F4F1E8] text-[#F4F1E8] font-display font-extrabold text-sm active:scale-95"
          >
            OLLIE
          </button>
        </div>
      </div>
    </>
  );
};
