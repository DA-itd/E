// src/components/ModalExpedientePDF.jsx
import { useEffect, useRef, useState } from 'react';

export default function ModalExpedientePDF({ expediente, onCerrar }) {
  const iframeRef = useRef(null);
  const [avisoImpresion, setAvisoImpresion] = useState('');

  useEffect(() => {
    if (!expediente) return undefined;
    setAvisoImpresion('');
    function onKeyDown(e) {
      if (e.key === 'Escape') onCerrar();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expediente, onCerrar]);

  if (!expediente) return null;

  const {
    blobUrl,
    nombreDescarga,
    tituloCurso,
    folio,
    totalIncluidos = 0,
    totalPaginas = 0,
    nombresIncluidos = [],
    omitidos = [],
  } = expediente;

  function intentarImprimir() {
    setAvisoImpresion('');
    try {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {}
    setAvisoImpresion('Usa "Abrir en pestaña nueva" o "Descargar PDF" arriba para imprimir desde tu visor PDF.');
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Expediente del curso en PDF"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 bg-[#1B396A] text-white flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
              <span>🖨️</span>
              <span>Expediente Unificado ({totalIncluidos} {totalIncluidos === 1 ? 'documento' : 'documentos'})</span>
              {totalPaginas > 0 && (
                <span className="text-[11px] font-semibold bg-white/15 px-2 py-0.5 rounded-md">
                  {totalPaginas} {totalPaginas === 1 ? 'página' : 'páginas'}
                </span>
              )}
            </h3>
            {(tituloCurso || folio) && (
              <p className="text-xs text-white/80 mt-0.5 truncate">
                {folio ? `${folio} · ` : ''}{tituloCurso}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="shrink-0 rounded-lg bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors"
            aria-label="Cerrar vista previa"
          >
            ✕ Cerrar
          </button>
        </div>

        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {nombresIncluidos.map((nombre) => (
                <span
                  key={nombre}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md"
                >
                  <span>✓</span>
                  <span>{nombre}</span>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={blobUrl}
                download={nombreDescarga}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-[#1B396A] hover:bg-[#152e55] text-white px-3.5 py-1.5 rounded-lg shadow-2xs transition-colors"
              >
                <span>⬇️</span>
                <span>Descargar PDF</span>
              </a>
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg transition-colors"
              >
                <span>↗️</span>
                <span>Abrir en pestaña nueva</span>
              </a>
              <button
                type="button"
                onClick={intentarImprimir}
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
              >
                <span>🖨️</span>
                <span>Imprimir</span>
              </button>
            </div>
          </div>

          {omitidos.length > 0 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
              <span className="font-bold">Documentos no incluidos en este PDF:</span>{' '}
              <span>{omitidos.join(', ')}.</span>
            </div>
          )}

          {avisoImpresion && (
            <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5">
              {avisoImpresion}
            </p>
          )}
        </div>

        <div className="flex-1 p-3 sm:p-4 bg-slate-100 min-h-0">
          <iframe
            ref={iframeRef}
            src={blobUrl}
            title={nombreDescarga || 'Expediente del curso PDF'}
            className="w-full h-[60vh] sm:h-[68vh] rounded-xl border border-slate-300 bg-white"
          />
        </div>
      </div>
    </div>
  );
}