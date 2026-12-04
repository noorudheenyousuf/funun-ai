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
type EraserMode = 'stroke' | 'area';
type EraserSize = 'sm' | 'md' | 'lg';
type PaperStyle = 'blank' | 'lined' | 'grid';

const ERASER_RADII: Record<EraserSize, number> = {
  sm: 14,
  md: 26,
  lg: 44,
};

function isSPenButtonPressed(e: React.PointerEvent<HTMLCanvasElement>): boolean {
  if (e.pointerType !== 'pen') return false;
  return (
    (e.buttons & 32) !== 0 ||
    (e.buttons & 2) !== 0 ||
    e.button === 5 ||
    e.button === 2
  );
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) ** 2 + (py - y1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return (px - projX) ** 2 + (py - projY) ** 2;
}

function doesEraserHitStroke(
  pt: StrokePoint,
  prevPt: StrokePoint,
  stroke: Stroke,
  radius: number
): boolean {
  if (stroke.tool === 'eraser') return false;
  const strokeHalfW =
    stroke.tool === 'highlighter' ? stroke.width * 2.5 : stroke.width * 0.6;
  const hitRadiusSq = (radius + strokeHalfW) ** 2;

  for (let i = 0; i < stroke.points.length; i++) {
    const p1 = stroke.points[i];
    if (pointToSegmentDistSq(p1.x, p1.y, prevPt.x, prevPt.y, pt.x, pt.y) <= hitRadiusSq) {
      return true;
    }
    if (i > 0) {
      const p0 = stroke.points[i - 1];
      if (
        pointToSegmentDistSq(pt.x, pt.y, p0.x, p0.y, p1.x, p1.y) <= hitRadiusSq ||
        pointToSegmentDistSq(prevPt.x, prevPt.y, p0.x, p0.y, p1.x, p1.y) <= hitRadiusSq
      ) {
        return true;
      }
    }
  }
  return false;
}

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
  const [undoStack, setUndoStack] = useState<Stroke[][]>([]);
  const [redoStack, setRedoStack] = useState<Stroke[][]>([]);
  const [tool, setTool] = useState<DrawTool>('pen');
  const [eraserMode, setEraserMode] = useState<EraserMode>('stroke');
  const [eraserSize, setEraserSize] = useState<EraserSize>('md');
  const [sPenButtonErase, setSPenButtonErase] = useState(true);
  const [eraserCursor, setEraserCursor] = useState<{
    xPct: number;
    yPct: number;
  } | null>(null);
  const [color, setColor] = useState('#252525');
  const [thickness, setThickness] = useState(3);
  const [zoom, setZoom] = useState(100);
  const [syncing, setSyncing] = useState(false);
  const [synced, setSynced] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkLayerRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const strokeErasingRef = useRef(false);
  const preEraseSnapshotRef = useRef<Stroke[] | null>(null);
  const didEraseAnyRef = useRef(false);
  const lastErasePtRef = useRef<StrokePoint | null>(null);
  const activeStrokeRef = useRef<Stroke | null>(null);

  const currentPage = pages[pageIdx] || pages[0];
  const eraserRadius = ERASER_RADII[eraserSize];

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
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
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
          ? stroke.width * 2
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

      // Composite ink onto an offscreen canvas so area-eraser never erases paper lines
      if (!inkLayerRef.current) {
        inkLayerRef.current = document.createElement('canvas');
        inkLayerRef.current.width = CANVAS_W;
        inkLayerRef.current.height = CANVAS_H;
      }
      const inkCanvas = inkLayerRef.current;
      const inkCtx = inkCanvas.getContext('2d');
      if (!inkCtx) return;

      inkCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      for (const s of currentPage.strokes) {
        renderStroke(inkCtx, s);
      }
      if (extraStroke) {
        renderStroke(inkCtx, extraStroke);
      }
      ctx.drawImage(inkCanvas, 0, 0);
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

  const updateEraserCursor = (e: React.PointerEvent<HTMLCanvasElement>, show: boolean) => {
    if (!show) {
      setEraserCursor(null);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setEraserCursor({ xPct, yPct });
  };

  const eraseStrokesAt = (pt: StrokePoint, prevPt: StrokePoint) => {
    setPages((prev) =>
      prev.map((p, idx) => {
        if (idx !== pageIdx) return p;
        const remaining = p.strokes.filter(
          (s) => !doesEraserHitStroke(pt, prevPt, s, eraserRadius)
        );
        if (remaining.length !== p.strokes.length) {
          didEraseAnyRef.current = true;
          return { ...p, strokes: remaining };
        }
        return p;
      })
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sPenErase = sPenButtonErase && isSPenButtonPressed(e);
    const isErasing = tool === 'eraser' || sPenErase;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);

    if (isErasing && (eraserMode === 'stroke' || sPenErase)) {
      strokeErasingRef.current = true;
      preEraseSnapshotRef.current = currentPage.strokes;
      didEraseAnyRef.current = false;
      lastErasePtRef.current = pt;
      updateEraserCursor(e, true);
      eraseStrokesAt(pt, pt);
      return;
    }

    drawingRef.current = true;
    if (isErasing) updateEraserCursor(e, true);
    activeStrokeRef.current = {
      tool: isErasing ? 'eraser' : tool,
      color,
      width: isErasing ? eraserRadius : thickness,
      points: [pt, pt],
    };
    redrawCanvas(activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sPenErase = sPenButtonErase && isSPenButtonPressed(e);
    const showRing = tool === 'eraser' || sPenErase;
    updateEraserCursor(e, showRing);

    if (strokeErasingRef.current) {
      const pt = getCanvasPoint(e);
      const prevPt = lastErasePtRef.current ?? pt;
      lastErasePtRef.current = pt;
      eraseStrokesAt(pt, prevPt);
      return;
    }

    if (!drawingRef.current || !activeStrokeRef.current) return;
    const pt = getCanvasPoint(e);
    activeStrokeRef.current.points.push(pt);
    redrawCanvas(activeStrokeRef.current);
  };

  const finishStroke = () => {
    if (strokeErasingRef.current) {
      strokeErasingRef.current = false;
      lastErasePtRef.current = null;
      if (didEraseAnyRef.current && preEraseSnapshotRef.current) {
        const snapshot = preEraseSnapshotRef.current;
        setUndoStack((u) => [...u, snapshot]);
        setRedoStack([]);
      }
      preEraseSnapshotRef.current = null;
      didEraseAnyRef.current = false;
      setEraserCursor(null);
      return;
    }

    if (!drawingRef.current || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    drawingRef.current = false;
    activeStrokeRef.current = null;
    const snapshot = currentPage.strokes;
    setUndoStack((u) => [...u, snapshot]);
    setRedoStack([]);
    setPages((prev) =>
      prev.map((p, idx) =>
        idx === pageIdx ? { ...p, strokes: [...p.strokes, finished] } : p
      )
    );
  };

  const handleUndo = () => {
    if (undoStack.length > 0) {
      const prevSnapshot = undoStack[undoStack.length - 1];
      setUndoStack((u) => u.slice(0, -1));
      setRedoStack((r) => [...r, currentPage.strokes]);
      setPages((prev) =>
        prev.map((p, idx) => (idx === pageIdx ? { ...p, strokes: prevSnapshot } : p))
      );
      return;
    }
    if (currentPage.strokes.length === 0) return;
    const last = currentPage.strokes[currentPage.strokes.length - 1];
    setRedoStack((r) => [...r, currentPage.strokes]);
    setPages((prev) =>
      prev.map((p, idx) =>
        idx === pageIdx ? { ...p, strokes: p.strokes.filter((s) => s !== last) } : p
      )
    );
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextSnapshot = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, currentPage.strokes]);
    setPages((prev) =>
      prev.map((p, idx) => (idx === pageIdx ? { ...p, strokes: nextSnapshot } : p))
    );
  };

  const handleClearPage = () => {
    if (currentPage.strokes.length > 0) {
      setUndoStack((u) => [...u, currentPage.strokes]);
    }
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
    setUndoStack([]);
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
            disabled={undoStack.length === 0 && currentPage.strokes.length === 0}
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

      {/* Easy Eraser Options Bar (shown when Eraser is selected) */}
      {tool === 'eraser' && (
        <div className="rounded-2xl border border-[#C49A3A]/35 bg-[#FFFDF7] dark:bg-surface px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-muted-foreground">
              {locale === 'ar' ? 'نوع الممحاة:' : 'Eraser:'}
            </span>
            <div className="inline-flex rounded-xl border border-border bg-background p-0.5">
              {(
                [
                  { id: 'stroke', label: locale === 'ar' ? 'مسح الخط كاملًا' : 'Stroke' },
                  { id: 'area', label: locale === 'ar' ? 'مسح جزئي' : 'Area' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEraserMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                    eraserMode === m.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <span className="font-semibold text-muted-foreground ms-1">
              {locale === 'ar' ? 'الحجم:' : 'Size:'}
            </span>
            <div className="inline-flex rounded-xl border border-border bg-background p-0.5">
              {(
                [
                  { id: 'sm', label: 'S' },
                  { id: 'md', label: 'M' },
                  { id: 'lg', label: 'L' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setEraserSize(s.id)}
                  className={`px-2.5 py-1 rounded-lg font-mono font-bold transition-colors ${
                    eraserSize === s.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSPenButtonErase((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border font-semibold transition-colors ${
              sPenButtonErase
                ? 'border-[#C49A3A]/50 bg-[#C49A3A]/15 text-primary-strong'
                : 'border-border bg-background text-muted-foreground'
            }`}
          >
            <span>{locale === 'ar' ? 'زر القلم للمسح:' : 'S Pen Button:'}</span>
            <span>{sPenButtonErase ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      )}

      {/* S Pen Ready Drawing Canvas (touch-action: none prevents accidental scrolling while writing) */}
      <div className="rounded-2xl border border-border bg-muted p-3 sm:p-5 overflow-auto max-h-[75vh]">
        <div
          style={{ width: `${zoom}%`, minWidth: '100%' }}
          className="relative mx-auto transition-[width] duration-150"
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onPointerLeave={() => {
              setEraserCursor(null);
              if (strokeErasingRef.current || drawingRef.current) finishStroke();
            }}
            onContextMenu={(e) => e.preventDefault()}
            style={{ touchAction: 'none' }}
            className={`w-full h-auto rounded-xl shadow-sm border border-border bg-white ${
              tool === 'eraser' ? 'cursor-none' : 'cursor-crosshair'
            }`}
          />
          {eraserCursor && (
            <div
              aria-hidden="true"
              style={{
                left: `${eraserCursor.xPct}%`,
                top: `${eraserCursor.yPct}%`,
                width: `${(eraserRadius * 2 * 100) / CANVAS_W}%`,
                aspectRatio: '1 / 1',
              }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-strong bg-primary/15 shadow-xs"
            />
          )}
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
              setUndoStack([]);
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
              setUndoStack([]);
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
