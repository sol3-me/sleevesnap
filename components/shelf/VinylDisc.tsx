import { useEffect, useRef } from 'react';
import type { CoverColours } from '../../lib/shelf/colour';
import { paintVinyl } from '../../lib/shelf/paint';
import { PLAIN_VINYL } from '../../lib/shelf/settings';
import type { VinylLook } from '../../types';

interface VinylDiscProps {
  look?: VinylLook;
  /** The colours of the label in the middle, which come from the sleeve. */
  label: CoverColours;
  isSpinning?: boolean;
  /** How finely it's drawn. Shrinking it a lot in the browser makes the grooves shimmer. */
  pixels?: number;
  className?: string;
}

/** A pressing's vinyl, drawn exactly as it is on the shelf. */
export function VinylDisc({ look = PLAIN_VINYL, label, isSpinning = false, pixels = 420, className = '' }: VinylDiscProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { kind, main, second } = look;
  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, pixels, pixels);
    context.imageSmoothingQuality = 'high';
    context.drawImage(paintVinyl({ kind, main, second }, { main: label.main, accent: label.accent }), 0, 0, pixels, pixels);
  }, [kind, main, second, label.main, label.accent, pixels]);

  return (
    <canvas
      ref={canvasRef}
      width={pixels}
      height={pixels}
      aria-hidden="true"
      className={`block rounded-full ${isSpinning ? 'animate-spin-slow motion-reduce:animate-none' : ''} ${className}`}
    />
  );
}
