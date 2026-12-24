import React, { useEffect, useRef, useState } from 'react';
import type { TabStop } from '../../lib/shelf/arrange';
import { clamp } from '../../lib/shelf/motion';

interface NavigationProps {
  tabs: TabStop[];
  /** Which record on the shelf is out, or undefined while nobody is browsing. */
  place?: number;
  onGo: (place: number) => void;
}

/** Pressing or dragging along a bar reports which of its `count` parts is under the pointer, once each. */
function useDragAlong(count: number, onPart: (part: number) => void) {
  const last = useRef(-1);
  const move = (event: { currentTarget: HTMLElement; clientX: number }) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const part = clamp(Math.floor(((event.clientX - left) / width) * count), 0, count - 1);
    if (part === last.current) return;
    last.current = part;
    onPart(part);
  };
  return {
    onPointerDown(event: any) {
      event.currentTarget.setPointerCapture(event.pointerId);
      last.current = -1;
      move(event);
    },
    onPointerMove(event: any) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
    },
  };
}

/** The shelf's dividers as a row of tabs. */
export const DividerTabs: React.FC<NavigationProps> = ({ tabs, place, onGo }: NavigationProps) => {
  const current = place === undefined ? undefined : tabs.filter((tab) => !tab.isEmpty && tab.place <= place).at(-1);
  const drag = useDragAlong(tabs.length, (part) => {
    if (!tabs[part].isEmpty) onGo(tabs[part].place);
  });
  return (
    <div
      role="group"
      aria-label="Jump to a divider"
      {...drag}
      className="flex cursor-pointer touch-none select-none border-b border-white/5 bg-vinyl-900 px-1"
    >
      {tabs.map((tab) => (
        <button
          key={tab.text}
          type="button"
          aria-current={tab === current || undefined}
          disabled={tab.isEmpty}
          title={tab.isEmpty ? 'Its only record is on the player' : undefined}
          // The bar handles the pointer, so this is only for the keyboard.
          onClick={(event: { detail: number }) => event.detail === 0 && onGo(tab.place)}
          className={`flex h-12 min-w-0 flex-1 items-center justify-center rounded-b-lg font-bold transition-colors ${
            tabs.length > 20 ? 'text-xs md:text-sm' : 'text-sm'
          } ${tab === current ? 'bg-vinyl-accent text-vinyl-950' : 'text-gray-300 hover:bg-white/10 hover:text-white disabled:text-gray-600'}`}
        >
          {tab.text}
        </button>
      ))}
    </div>
  );
};

interface SpineStripProps extends NavigationProps {
  /** One for each record on the shelf. */
  colours: string[];
  /** The record that's out, for screen readers. */
  current?: string;
}

const STRIP_HEIGHT = 48;
/** Any wider and it stops looking like a spine. */
const WIDEST_SPINE = 28;
const LETTER_WIDTH = 7.5;

/** Where the labels under the strip go. Any that would run into the one before are left out. */
function stripLabels(tabs: TabStop[], count: number, width: number) {
  const labels: Array<{ text: string; left: number }> = [];
  let end = 0;
  for (const { text, place, isEmpty } of tabs) {
    const wide = text.length * LETTER_WIDTH;
    const left = Math.min((place / count) * width, width - wide);
    if (isEmpty || left < end) continue;
    labels.push({ text, left });
    end = left + wide;
  }
  return labels;
}

/** Every spine in miniature, to slide along. */
export const SpineStrip: React.FC<SpineStripProps> = ({ tabs, colours, place, current, onGo }: SpineStripProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const count = colours.length;
  const drag = useDragAlong(count, onGo);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const watching = new ResizeObserver(() => setWidth(canvas.clientWidth));
    watching.observe(canvas);
    return () => watching.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c || !width) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * density;
    canvas.height = STRIP_HEIGHT * density;
    c.scale(density, density);
    const wide = width / count;
    const gap = wide > 3 ? 1 : 0;
    colours.forEach((colour, index) => {
      // The ones around the record that's out stand up a little.
      const lift = place === undefined ? 0 : Math.max(0, 1 - Math.abs(index - place) / 4);
      const tall = 30 + lift * 14;
      c.fillStyle = colour;
      c.fillRect(index * wide, STRIP_HEIGHT - tall, wide - gap + (gap ? 0 : 0.5), tall);
    });
    if (place === undefined || place >= count) return;
    const shown = Math.max(wide, 7);
    const x = clamp((place + 0.5) * wide - shown / 2, 2, width - shown - 2);
    c.fillStyle = '#ffffff';
    c.fillRect(x - 2, 0, shown + 4, STRIP_HEIGHT);
    c.fillStyle = colours[place];
    c.fillRect(x, 2, shown, STRIP_HEIGHT - 4);
  }, [colours, count, place, width]);

  return (
    <div className="border-b border-white/5 bg-vinyl-600 px-3 pb-1 pt-2">
      <div className="mx-auto" style={{ maxWidth: count * WIDEST_SPINE }}>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Jump to a record"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={(place ?? 0) + 1}
          aria-valuetext={current}
          {...drag}
          onKeyDown={(event: KeyboardEvent) => {
            const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            if (!by) return;
            event.preventDefault();
            onGo(clamp((place ?? 0) + by, 0, count - 1));
          }}
          className="cursor-grab touch-none select-none active:cursor-grabbing"
        >
          <canvas ref={canvasRef} className="block w-full" style={{ height: STRIP_HEIGHT }} />
        </div>
        <div aria-hidden="true" className="relative h-5 text-[11px] font-semibold text-gray-200">
          {stripLabels(tabs, count, width).map(({ text, left }) => (
            <span key={text} className="absolute top-1" style={{ left }}>
              {text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
