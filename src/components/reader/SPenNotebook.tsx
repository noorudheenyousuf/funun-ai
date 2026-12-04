'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PenTool,
  Highlighter,
  Eraser,
  Undo2,
  Redo2,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  Printer,
  CloudUpload,
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { savePersonalNoteAction } from '@/lib/library/actions';
import { useUI } from '@/components/layout/UIProvider';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';

type DrawTool = 'pen' | 'highlighter' | 'eraser';
type PaperStyle = 'blank' | 'lined' | 'grid';

interface StrokePoint {
  x: number;
  y: number;
  p: number;
}

interface Stroke {
  tool: DrawTool;
  color: string;
  width: number;
  points: StrokePoint[];
}

interface NotebookPageData {
  id: string;
  paper: PaperStyle;
  strokes: Stroke[];
}

interface SPenNotebookProps {
  bookId: string;
  bookSlug: string;
  bookTitleAr: string;
  pageId: string;
  pageNumber: number;
  pageLabel: string;
}

const INK_COLORS = [
  { name: 'Charcoal', value: '#252525' },
  { name: 'Gold', value: '#C5A15D' },
  { name: 'Royal Blue', value: '#1D4ED8' },
  { name: 'Crimson', value: '#B91C1C' },
  { name: 'Amber', value: '#D97706' },
];

const CANVAS_W = 1200;
const CANVAS_H = 1500;

export function SPenNotebook({
  bookId,
  bookSlug,
  bookTitleAr,
  pageId,
  pageNumber,
  pageLabel,
}: SPenNotebookProps) {
  const { locale } = useUI();
  const storageKey = `funun_notebook_v1_${bookSlug}_page_${pageNumber}`;

  const [pages, setPages] = useState<NotebookPageData[]>([
    { id: 'p-1', paper: 'lined', strokes: [] },
  ]);
  const [pageIdx, setPageIdx] = useState(0);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState('#252525');
  const [thickness, setThickness] = useState(3);
  const [zoom, setZoom] = useState(100);
  const [syncing, setSyncing] = useState(false);
  const [synced, setSynced] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const activeStrokeRef = useRef<Stroke | null>(null);

  const currentPage = pages[pageIdx] || pages[0];

  // Load saved local notebook on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPages(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [storageKey]);

  // Persist locally on every stroke update (debounced micro-save)
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(pages));
      } catch {
        // ignore quota errors
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [pages, storageKey]);

  const drawPaperBackground = useCallback(
    (ctx: CanvasRenderingContext2D, paper: PaperStyle) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      if (paper === 'lined') {
        ctx.strokeStyle = '#E6E4DE';
        ctx.lineWidth = 1;
        for (let y = 80; y < CANVAS_H; y += 44) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(CANVAS_W, y);
          ctx.stroke();
        }
        ctx.strokeStyle = '#F2E8D3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(CANVAS_W - 90, 0);
        ctx.lineTo(CANVAS_W - 90, CANVAS_H);
        ctx.stroke();
      } else if (paper === 'grid') {
        ctx.strokeStyle = '#ECEAE4';
        ctx.lineWidth = 1;
        for (let y = 40; y < CANVAS_H; y += 40) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(CANVAS_W, y);
          ctx.stroke();
        }
        for (let x = 40; x < CANVAS_W; x += 40) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, CANVAS_H);
          ctx.stroke();
        }
      }
    },
    []
  );

  const renderStroke = useCallback((ctx: CanvasRenderingContext2D, stroke: Stroke) => {
    if (stroke.points.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (stroke.tool === 'eraser') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.globalAlpha = 1;
    } else if (stroke.tool === 'highlighter') {
      ctx.strokeStyle = stroke.color;
      ctx.globalAlpha = 0.28;
    } else {
      ctx.strokeStyle = stroke.color;
      ctx.globalAlpha = 1;
    }

    for (let i = 1; i < stroke.points.length; i++) {
      const prev = stroke.points[i - 1];
      const curr = stroke.points[i];
      const pressureFactor = Math.max(0.4, Math.min(1.6, curr.p * 1.4 || 1));
      const baseWidth =
        stroke.tool === 'highlighter'
          ? stroke.width * 5
          : stroke.tool === 'eraser'
          ? stroke.width * 6
          : stroke.width;

      ctx.lineWidth = baseWidth * pressureFactor;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.restore();
  }, []);

  const redrawCanvas = useCallback(
    (extraStroke?: Stroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      drawPaperBackground(ctx, currentPage.paper);
      for (const s of currentPage.strokes) {
        renderStroke(ctx, s);
      }
      if (extraStroke) {
        renderStroke(ctx, extraStroke);
      }
    },
    [currentPage, drawPaperBackground, renderStroke]
  );

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
      p: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.7,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    activeStrokeRef.current = {
      tool,
      color,
      width: thickness,
      points: [pt, pt],
    };
    redrawCanvas(activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    const pt = getCanvasPoint(e);
    activeStrokeRef.current.points.push(pt);
    redrawCanvas(activeStrokeRef.current);
  };

  const finishStroke = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    drawingRef.current = false;
    activeStrokeRef.current = null;
    setRedoStack([]);
    setPages((prev) =>
      prev.map((p, idx) =>
        idx === pageIdx ? { ...p, strokes: [...p.strokes, finished] } : p
      )
    );
  };

  const handleUndo = () => {
    if (currentPage.strokes.length === 0) return;
    const last = currentPage.strokes[currentPage.strokes.length - 1];
    setRedoStack((r) => [...r, last]);
    setPages((prev) =>
      prev.map((p, idx) =>
        idx === pageIdx ? { ...p, strokes: p.strokes.slice(0, -1) } : p
      )
    );
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const restored = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setPages((prev) =>
      prev.map((p, idx) =>
        idx === pageIdx ? { ...p, strokes: [...p.strokes, restored] } : p
      )
    );
  };

  const handleClearPage = () => {
    setRedoStack([]);
    setPages((prev) =>
      prev.map((p, idx) => (idx === pageIdx ? { ...p, strokes: [] } : p))
    );
  };

  const handlePaperChange = (paper: PaperStyle) => {
    setPages((prev) =>
      prev.map((p, idx) => (idx === pageIdx ? { ...p, paper } : p))
    );
  };

  const handleAddPage = () => {
    const nextPage: NotebookPageData = {
      id: `p-${Date.now()}`,
      paper: currentPage.paper,
      strokes: [],
    };
    setPages((prev) => [...prev, nextPage]);
    setPageIdx(pages.length);
    setRedoStack([]);
  };

  const handleExportPdf = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const win = window.open('', '_blank', 'width=900,height=1100');
    if (!win) return;
    win.document.write(`
      <html>
        <head><title>${bookTitleAr} — Notebook Page ${pageIdx + 1}</title></head>
        <body style="margin:0;display:flex;justify-content:center;background:#fff;">
          <img src="${dataUrl}" style="max-width:100%;height:auto;" onload="window.print();" />
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleSyncToWorkspace = async () => {
    setSyncing(true);
    const totalStrokes = pages.reduce((sum, p) => sum + p.strokes.length, 0);
    const res = await savePersonalNoteAction({
      bookId,
      pageId,
      title: `Notebook: ${bookTitleAr} (${pageLabel})`,
      content: `Handwritten notebook saved locally (${pages.length} page(s), ${totalStrokes} strokes) for ${bookTitleAr} — ${pageLabel}.`,
      tags: ['notebook', bookTitleAr],
    });
    setSyncing(false);
    if (res.ok) {
      setSynced(true);
      setTimeout(() => setSynced(false), 3000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Samsung Notes Inspired Toolbar */}
      <div className="rounded-2xl border border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-3">
        {/* Drawing Tools */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'pen', icon: PenTool, label: locale === 'ar' ? 'قلم' : 'Pen' },
              { id: 'highlighter', icon: Highlighter, label: locale === 'ar' ? 'تظليل' : 'Highlighter' },
              { id: 'eraser', icon: Eraser, label: locale === 'ar' ? 'ممحاة' : 'Eraser' },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                title={t.label}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background border border-border text-foreground hover:border-primary'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}

          <div className="h-6 w-px bg-border mx-1 hidden sm:block" />

          {/* Ink Colors */}
          <div className="flex items-center gap-1.5">
            {INK_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => {
                  setColor(c.value);
                  if (tool === 'eraser') setTool('pen');
                }}
                aria-label={c.name}
                title={c.name}
                style={{ backgroundColor: c.value }}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  color === c.value && tool !== 'eraser'
                    ? 'border-primary scale-110 ring-2 ring-primary/40'
                    : 'border-border'
                }`}
              />
            ))}
          </div>

          <div className="h-6 w-px bg-border mx-1 hidden sm:block" />

          {/* Thickness */}
          <input
            type="range"
            min={1}
            max={10}
            value={thickness}
            onChange={(e) => setThickness(Number(e.target.value))}
            aria-label="Pen Thickness"
            className="w-20 accent-[#C5A15D]"
          />
        </div>

        {/* Paper, Undo/Redo, Zoom, Export, Sync */}
        <div className="flex flex-wrap items-center gap-1.5">
          <GoldGlassDropdown
            ariaLabel="Paper Background"
            value={currentPage.paper}
            onChange={(val) => handlePaperChange(val as PaperStyle)}
            className="w-28"
            options={[
              { value: 'blank', label: locale === 'ar' ? 'ورقة فارغة' : 'Blank' },
              { value: 'lined', label: locale === 'ar' ? 'مسطرة' : 'Lined' },
              { value: 'grid', label: locale === 'ar' ? 'شبكة' : 'Grid' },
            ]}
          />

          <button
            type="button"
            onClick={handleUndo}
            disabled={currentPage.strokes.length === 0}
            title="Undo"
            className="p-2 rounded-xl border border-border bg-background text-foreground disabled:opacity-40 hover:border-primary"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
            className="p-2 rounded-xl border border-border bg-background text-foreground disabled:opacity-40 hover:border-primary"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(75, z - 15))}
            title="Zoom Out"
            className="p-2 rounded-xl border border-border bg-background text-foreground hover:border-primary"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-mono text-muted-foreground w-9 text-center">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(175, z + 15))}
            title="Zoom In"
            className="p-2 rounded-xl border border-border bg-background text-foreground hover:border-primary"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleClearPage}
            title="Clear Page"
            className="p-2 rounded-xl border border-border bg-background text-muted-foreground hover:text-red-600"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            title="Export PDF / Print"
            className="p-2 rounded-xl border border-border bg-background text-foreground hover:border-primary"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleSyncToWorkspace}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
          >
            {synced ? <Check className="w-3.5 h-3.5" /> : <CloudUpload className="w-3.5 h-3.5" />}
            <span>{synced ? (locale === 'ar' ? 'تمت المزامنة' : 'Synced') : (locale === 'ar' ? 'مزامنة' : 'Sync')}</span>
          </button>
        </div>
      </div>

      {/* S Pen Ready Drawing Canvas (touch-action: none prevents accidental scrolling while writing) */}
      <div className="rounded-2xl border border-border bg-muted p-3 sm:p-5 overflow-auto max-h-[75vh]">
        <div
          style={{ width: `${zoom}%`, minWidth: '100%' }}
          className="mx-auto transition-[width] duration-150"
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            style={{ touchAction: 'none' }}
            className="w-full h-auto rounded-xl shadow-sm border border-border bg-white cursor-crosshair"
          />
        </div>
      </div>

      {/* Multi-Page Bar */}
      <div className="flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pageIdx === 0}
            onClick={() => {
              setPageIdx((i) => Math.max(0, i - 1));
              setRedoStack([]);
            }}
            className="p-2 rounded-xl border border-border bg-surface disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
          </button>
          <span className="font-mono text-muted-foreground">
            {locale === 'ar' ? 'صفحة الدفتر' : 'Notebook Page'} {pageIdx + 1} / {pages.length}
          </span>
          <button
            type="button"
            disabled={pageIdx >= pages.length - 1}
            onClick={() => {
              setPageIdx((i) => Math.min(pages.length - 1, i + 1));
              setRedoStack([]);
            }}
            className="p-2 rounded-xl border border-border bg-surface disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleAddPage}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface hover:border-primary text-xs font-semibold text-foreground"
        >
          <Plus className="w-3.5 h-3.5 text-primary" />
          <span>{locale === 'ar' ? 'صفحة جديدة' : 'New Page'}</span>
        </button>
      </div>
    </div>
  );
}
