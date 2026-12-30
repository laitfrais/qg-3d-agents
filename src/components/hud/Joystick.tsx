"use client";

import { useEffect, useRef, useState } from "react";
import { joystick } from "@/lib/joystick";

const SIZE = 110;
const TRAVEL = 34;

/** Walking on a touch screen: push up to go forward, sideways to step aside. */
export function Joystick() {
  const pointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const release = () => {
    pointer.current = null;
    joystick.x = 0;
    joystick.y = 0;
    setKnob({ x: 0, y: 0 });
  };

  useEffect(
    () => () => {
      joystick.x = 0;
      joystick.y = 0;
    },
    [],
  );

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointer.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    const scale = Math.min(1, TRAVEL / (Math.hypot(dx, dy) || 1));
    joystick.x = (dx * scale) / TRAVEL;
    joystick.y = (dy * scale) / TRAVEL;
    setKnob({ x: dx * scale, y: dy * scale });
  };

  return (
    <div
      role="application"
      aria-label="Joystick de déplacement"
      data-label-avoid
      className="pointer-events-auto absolute bottom-[calc(var(--qg-nav)+12px)] left-[max(12px,env(safe-area-inset-left))] z-20 flex touch-none select-none items-center justify-center rounded-full border border-white/50 bg-[#f6f1e7]/55 shadow-sm backdrop-blur-md [-webkit-touch-callout:none] kb:hidden"
      style={{ width: SIZE, height: SIZE }}
      onPointerDown={(event) => {
        if (pointer.current !== null) return;
        event.preventDefault();
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event);
      }}
      onPointerMove={move}
      onPointerUp={(event) => event.pointerId === pointer.current && release()}
      onPointerCancel={(event) => event.pointerId === pointer.current && release()}
      onLostPointerCapture={(event) => event.pointerId === pointer.current && release()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span
        aria-hidden
        className="pointer-events-none h-12 w-12 rounded-full border border-black/10 bg-[#f6f1e7] shadow-md"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}
