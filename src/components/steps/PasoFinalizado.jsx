import { useState } from 'react'
import { enviarCorreoConfirmacionCursos } from '../../lib/registroExterno'

export default function PasoFinalizado({
  docente,
  resultado,
  onActualizarEmailStatus,
  onVolverAInicio,
}) {
  const [reenviando, setReenviando] = useState(false)
  const cursos = Array.isArray(resultado?.cursosConFolio) ? resultado.cursosConFolio : []
  const emailStatus = resultado?.emailStatus

  async function reintentarCorreo() {
    if (!docente?.email || !docente?.nombre_completo || cursos.length === 0) return
    setReenviando(true)
    const status = await enviarCorreoConfirmacionCursos({
      email: docente.email,
      nombre: docente.nombre_completo,
      cursos,
    })
    setReenviando(false)
    onActualizarEmailStatus?.(status)
  }

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8 text-center">
      <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-green-100 flex items-center justify-center text-2xl">
        ✓
      </div>
      <h2 className="font-display text-xl font-semibold text-itd-navy mb-2">
        ¡Inscripción registrada!
      </h2>
      <p className="text-sm text-itd-navyDark/60 mb-5">
        Puedes revisar tus cursos activos en cualquier momento en la pestaña &ldquo;Mis cursos&rdquo;.
      </p>

      {cursos.length > 0 && (
        <div className="text-left space-y-2.5 mb-5 max-w-xl mx-auto">
          {cursos.map((c, idx) => (
            <div
              key={c.curso_id || `${c.nombre}-${idx}`}
              className="rounded-xl border border-itd-navy/15 bg-itd-sand/40 px-4 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-sm text-itd-navyDark">{c.nombre}</p>
                {c.folio_personal && (
                  <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded bg-itd-navy text-white">
                    Folio: {c.folio_personal}
                  </span>
                )}
              </div>
              <p className="text-xs text-itd-navyDark/65 mt-1">
                {c.fechas} · {c.horario} · {c.lugar}
              </p>
            </div>
          ))}
        </div>
      )}

      {emailStatus && (
        <div className="max-w-xl mx-auto mb-6 text-left">
          {emailStatus.ok ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900">
              📧 Comprobante enviado por correo a{' '}
              <strong className="font-mono">{emailStatus.enviadoA || docente?.email}</strong>.
            </div>
          ) : (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 space-y-2">
              <p className="font-medium">
                ⚠️ Tu inscripción SÍ quedó guardada con tu folio, pero no se pudo enviar el
                comprobante por correo a{' '}
                <strong className="font-mono">{docente?.email}</strong>.
              </p>
              {emailStatus.errorMsg && (
                <p className="text-xs text-amber-900/85">
                  Detalle del servicio de correo: <strong>{emailStatus.errorMsg}</strong>
                </p>
              )}
              {cursos.length > 0 && (
                <button
                  type="button"
                  onClick={reintentarCorreo}
                  disabled={reenviando}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                >
                  {reenviando ? 'Reintentando…' : '🔄 Reintentar envío de correo'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <button
        onClick={onVolverAInicio}
        className="rounded-lg bg-itd-navy text-white px-6 py-2.5 text-sm font-medium hover:bg-itd-navyDark"
      >
        Ver mis cursos
      </button>
    </div>
  )
}
