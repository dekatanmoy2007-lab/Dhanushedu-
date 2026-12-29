import { useEffect, useRef, useState } from 'react';
import { Loader2, ZoomIn, ZoomOut, RotateCcw, AlertCircle } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfInlineViewerProps {
  src: string;
  title?: string;
  className?: string;
  protectedView?: boolean;
}

interface PdfPageCanvasProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  containerWidth: number;
  zoom: number;
  protectedView?: boolean;
  onVisible: (pageNumber: number) => void;
}

function PdfPageCanvas({
  pdf,
  pageNumber,
  containerWidth,
  zoom,
  protectedView,
  onVisible,
}: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);
  const [aspectRatio, setAspectRatio] = useState(1.414);
  const [rendered, setRendered] = useState(false);

  // Lazy-render pages near the viewport so page 1 opens instantly even for large PDFs.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const renderObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShouldRender(true);
            break;
          }
        }
      },
      { rootMargin: '600px 0px' },
    );

    const visibleObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            onVisible(pageNumber);
          }
        }
      },
      { threshold: 0.35 },
    );

    renderObserver.observe(el);
    visibleObserver.observe(el);
    return () => {
      renderObserver.disconnect();
      visibleObserver.disconnect();
    };
  }, [pageNumber, onVisible]);

  useEffect(() => {
    if (!shouldRender || containerWidth <= 0) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    const renderPage = async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        setAspectRatio(baseViewport.height / Math.max(1, baseViewport.width));

        const targetCssWidth = Math.max(240, Math.floor(containerWidth * zoom));
        const scale = targetCssWidth / Math.max(1, baseViewport.width);
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }

        renderTask = page.render({
          canvas,
          viewport: page.getViewport({ scale: scale * dpr }),
        });

        await renderTask.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch (err) {
        // Ignore expected render cancellations when zooming quickly or unmounting
        if (err && typeof err === 'object' && 'name' in err && err.name === 'RenderingCancelledException') {
          return;
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore cancellation errors
        }
      }
    };
  }, [pdf, pageNumber, containerWidth, zoom, shouldRender]);

  const placeholderWidth = Math.max(240, Math.floor(containerWidth * zoom));
  const placeholderHeight = Math.round(placeholderWidth * aspectRatio);

  return (
    <div
      ref={wrapperRef}
      style={{ minHeight: rendered ? undefined : Math.min(placeholderHeight, 900) }}
      className="relative mx-auto flex items-center justify-center bg-white shadow-sm border border-slate-200 rounded-md overflow-hidden"
    >
      {!rendered && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-50 text-xs text-slate-400">
          Page {pageNumber}
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={`block max-w-none ${protectedView ? 'pointer-events-none select-none' : ''}`}
      />
    </div>
  );
}

export function PdfInlineViewer({
  src,
  title = 'PDF Document',
  className = 'h-[65vh]',
  protectedView = false,
}: PdfInlineViewerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const updateWidth = () => {
      const inner = Math.max(260, el.clientWidth - 24);
      setContainerWidth(inner);
    };

    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setNumPages(0);
    setCurrentPage(1);

    const loadingTask = pdfjsLib.getDocument({ url: src });

    loadingTask.promise
      .then((doc) => {
        if (!active) {
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Unable to render PDF pages directly.');
        setLoading(false);
      });

    return () => {
      active = false;
      void loadingTask.destroy();
    };
  }, [src]);

  const zoomOut = () => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100));
  const zoomIn = () => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100));
  const resetZoom = () => setZoom(1);

  return (
    <div
      className={`flex flex-col rounded-lg border border-slate-200 bg-slate-100 overflow-hidden ${className}`}
      onContextMenu={protectedView ? (e) => e.preventDefault() : undefined}
    >
      {/* Inline PDF Toolbar */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-white border-b border-slate-200 text-xs">
        <span className="font-mono font-medium text-slate-700 tabular-nums whitespace-nowrap">
          {numPages > 0 ? `Page ${currentPage} of ${numPages}` : title}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={zoomOut}
            disabled={zoom <= 0.75 || !pdfDoc}
            title="Zoom out"
            aria-label="Zoom out"
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <ZoomOut size={14} />
          </button>
          <span className="font-mono text-[11px] font-medium text-slate-700 w-11 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={zoomIn}
            disabled={zoom >= 2.5 || !pdfDoc}
            title="Zoom in"
            aria-label="Zoom in"
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <ZoomIn size={14} />
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              onClick={resetZoom}
              title="Reset zoom"
              aria-label="Reset zoom"
              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Rendered Pages */}
      <div ref={scrollRef} className="flex-1 overflow-auto p-3 space-y-3">
        {loading && (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 size={22} className="animate-spin text-[#1D4ED8]" />
            <span>Opening PDF directly...</span>
          </div>
        )}

        {!loading && error && (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center gap-3 p-4 text-center">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <AlertCircle size={15} />
              <span>{error} Showing browser fallback below.</span>
            </div>
            <iframe
              src={protectedView ? `${src}#toolbar=0&navpanes=0` : src}
              title={title}
              className="w-full h-[50vh] rounded-lg border border-slate-200 bg-white"
            />
          </div>
        )}

        {!loading &&
          !error &&
          pdfDoc &&
          containerWidth > 0 &&
          Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNum) => (
            <PdfPageCanvas
              key={`${pageNum}-${zoom}`}
              pdf={pdfDoc}
              pageNumber={pageNum}
              containerWidth={containerWidth}
              zoom={zoom}
              protectedView={protectedView}
              onVisible={setCurrentPage}
            />
          ))}
      </div>
    </div>
  );
}
