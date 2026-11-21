'use client';

import { animate } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

export default function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const [pulsing, setPulsing] = useState(false);
  const prevValue = useRef(value);
  const valueRef = useRef(value);
  valueRef.current = value;

  // Si la preferencia cambia a reduce a mitad de un pulso, el número no queda
  // escalado y el transform se resetea inmediatamente.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setPulsing(false);
        setDisplay(valueRef.current);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (prevValue.current === value) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      setPulsing(false);
      prevValue.current = value;
      return;
    }

    const controls = animate(prevValue.current, value, {
      duration: 0.6,
      ease: 'easeOut',
      onUpdate: (v) => setDisplay(Math.round(v)),
    });

    setPulsing(true);
    const pulseTimeout = setTimeout(() => setPulsing(false), 600);

    prevValue.current = value;
    return () => {
      controls.stop();
      clearTimeout(pulseTimeout);
    };
  }, [value]);

  return (
    <span
      style={{
        display: 'inline-block',
        transition: 'transform 0.2s ease, color 0.2s ease',
        transform: pulsing ? 'scale(1.25)' : 'scale(1)',
        color: pulsing ? 'var(--accent-xp)' : 'inherit',
      }}
    >
      {display}
    </span>
  );
}
