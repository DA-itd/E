import { useEffect, useRef, useState } from 'react'
import { DOMINIO_PERMITIDO } from '../lib/supabaseClient'
import { formatearRangoFechas, formatearHora } from '../lib/formatoFechas'
import {
  ESTADOS_MEXICO,
  NIVELES_ACADEMICOS,
  enviarConfirmacionRegistroExterno,
  esCorreoInstitucionalITD,
  registrarParticipanteExterno,
  validarCurp,
  validarEmailFormato,
} from '../lib/registroExterno'

export default function RegistroExternoModal({
  abierto,
  cursos = [],
  cursoInicialId = '',
  onCerrar,
  onRegistroCompletado,
}) {
  const [cursoId, setCursoId] = useState('')
  const [nombreCompleto, setNombreCompleto] = useState('')
  const [curp, setCurp] = useState('')
  const [email, setEmail] = useState('')
  const [telefono, setTelefono] = useState('')
  const [institucion, setInstitucion] = useState('')
  const [estado, setEstado] = useState('')
  const [genero, setGenero] = useState('')
  const [niveles, setNiveles] = useState([])
  const [enviando, setEnviando] = useState(false)
  const [reenviandoCorreo, setReenviandoCorreo] = useState(false)
  const [error, setError] = useState('')
  const [confirmacion, setConfirmacion] = useState(null)

  const prevAbiertoRef = useRef(false)
  const scrollContainerRef = useRef(null)

  function limpiarCamposFormulario() {
    setNombreCompleto('')
    setCurp('')
    setEmail('')
    setTelefono('')
    setInstitucion('')
    setEstado('')
    setGenero('')
    setNiveles([])
    setError('')
  }

  // Solo reiniciar confirmación y limpiar campos cuando el modal pasa de cerrado a abierto
  useEffect(() => {
    const recienAbierto = abierto && !prevAbiertoRef.current
    prevAbiertoRef.current = abierto
    if (!recienAbierto) return

    limpiarCamposFormulario()
    setConfirmacion(null)
    if (cursoInicialId && cursos.some((c) => c.id === cursoInicialId)) {
      setCursoId(cursoInicialId)
    } else if (cursos.length === 1) {
      setCursoId(cursos[0].id)
    } else {
      setCursoId('')
    }
    setTimeout(() => {
      scrollContainerRef.current?.scrollTo({ top: 0 })
    }, 0)
  }, [abierto, cursos, cursoInicialId])

  // Mantener sincronizado el curso seleccionado si la lista cambia en segundo plano, sin borrar la confirmación
  useEffect(() => {
    if (!abierto) return
    setCursoId((prev) => {
      if (cursoInicialId && cursos.some((c) => c.id === cursoInicialId)) {
        return prev || cursoInicialId
      }
      if (prev && cursos.some((c) => c.id === prev)) return prev
      if (cursos.length === 1) return cursos[0].id
      return ''
    })
  }, [abierto, cursos, cursoInicialId])

  if (!abierto) return null

  const correoEsITD = esCorreoInstitucionalITD(email)
  const cursoSeleccionado = cursos.find((c) => c.id === cursoId) || null

  function toggleNivel(n) {
    setNiveles((prev) => {
      if (prev.includes(n)) return prev.filter((x) => x !== n)
      if (prev.length >= 2) return prev
      return [...prev, n]
    })
  }

  function reiniciarFormularioParaOtro() {
    limpiarCamposFormulario()
    setConfirmacion(null)
    setTimeout(() => {
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    }, 0)
  }

  async function manejarEnvio(e) {
    e.preventDefault()
    setError('')

    if (!cursoSeleccionado) {
      return setError('Selecciona el curso al que deseas registrarte.')
    }
    if ((cursoSeleccionado.cupo_disponible ?? 1) <= 0) {
      return setError('Este curso ya no tiene cupo disponible.')
    }
    if (nombreCompleto.trim().length < 4) {
      return setError('Ingresa tu nombre completo tal como aparecerá en tu constancia.')
    }
    if (!validarCurp(curp)) {
      return setError(
        'El CURP no tiene un formato válido (18 caracteres). Verifica tu fecha de nacimiento, sexo, estado y homoclave.'
      )
    }
    if (!validarEmailFormato(email)) {
      return setError('Ingresa un correo electrónico válido.')
    }
    if (esCorreoInstitucionalITD(email)) {
      return setError(
        `No se permiten correos @${DOMINIO_PERMITIDO} en este formulario. Cierra esta ventana e inicia sesión con el botón "Continuar con Google".`
      )
    }
    const telDigitos = telefono.replace(/\D/g, '')
    if (telDigitos.length > 0 && telDigitos.length < 10) {
      return setError('Si ingresas teléfono WhatsApp, debe tener 10 dígitos (o déjalo vacío).')
    }
    if (institucion.trim().length < 2) {
      return setError('Indica tu Tecnológico, institución o dependencia de procedencia.')
    }
    if (!estado) {
      return setError('Selecciona el estado de la República de donde nos acompañas.')
    }
    if (!genero) {
      return setError('Selecciona tu género.')
    }
    if (niveles.length === 0) {
      return setError('Selecciona al menos un nivel académico (máximo 2).')
    }

    setEnviando(true)
    const resp = await registrarParticipanteExterno({
      curso: cursoSeleccionado,
      nombreCompleto,
      curp,
      email,
      institucion,
      estado,
      telefono: telDigitos,
      genero,
      niveles,
    })
    setEnviando(false)

    if (!resp.ok) {
      setError(resp.errorMsg || 'No se pudo completar tu registro.')
      return
    }

    const nombreMayus = nombreCompleto.trim().toUpperCase()
    const emailLimpio = email.trim().toLowerCase()
    const procedenciaTexto = `${institucion.trim().toUpperCase()} (${estado})`

    setConfirmacion({
      ...resp.resultado,
      participanteNombre: nombreMayus,
      participanteEmail: emailLimpio,
      procedencia: procedenciaTexto,
      curso: cursoSeleccionado,
      emailStatus: resp.emailStatus || null,
    })
    limpiarCamposFormulario()
    setTimeout(() => {
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    }, 30)
    onRegistroCompletado?.(resp.resultado, cursoSeleccionado, nombreMayus, resp.emailStatus)
  }

  async function reenviarComprobanteCorreo() {
    if (!confirmacion || reenviandoCorreo) return
    setReenviandoCorreo(true)
    const status = await enviarConfirmacionRegistroExterno({
      email: confirmacion.participanteEmail,
      nombre: confirmacion.participanteNombre,
      curso: confirmacion.curso,
      resultado: confirmacion,
    })
    setReenviandoCorreo(false)
    setConfirmacion((prev) => (prev ? { ...prev, emailStatus: status } : prev))
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-registro-externo"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
        {/* Cabecera */}
        <div className="bg-[#1B396A] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              Participantes Externos / Otros Estados
            </p>
            <h3 id="titulo-registro-externo" className="font-serif text-lg sm:text-xl font-bold mt-0.5">
              Registro a Curso sin Cuenta Institucional
            </h3>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="text-white/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-lg px-2.5 py-1 text-sm font-bold transition cursor-pointer"
            aria-label="Cerrar ventana"
          >
            ✕
          </button>
        </div>

        <div ref={scrollContainerRef} className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {confirmacion ? (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-600 text-white text-2xl flex items-center justify-center mx-auto shadow-xs">
                  ✓
                </div>
                <h4 className="font-serif text-xl font-bold text-emerald-950">
                  {confirmacion.ya_inscrito
                    ? 'Ya contabas con un registro activo'
                    : '¡Registro completado con éxito!'}
                </h4>
                <p className="text-xs sm:text-sm text-emerald-900/80">
                  Tus datos han sido integrados al sistema de Actualización Docente del ITD.
                  Guarda o toma captura de tu folio de inscripción para tu asistencia y constancia.
                </p>
              </div>

              {confirmacion.folio_personal && (
                <div className="rounded-xl border-2 border-[#1B396A]/20 bg-[#F0F5FA] p-4 text-center">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Folio personal de inscripción
                  </p>
                  <p className="font-mono text-xl sm:text-2xl font-black text-[#1B396A] mt-1 tracking-wide">
                    {confirmacion.folio_personal}
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs sm:text-sm text-slate-700">
                <p>
                  <strong>Participante:</strong> {confirmacion.participanteNombre}
                </p>
                <p>
                  <strong>Correo:</strong> {confirmacion.participanteEmail}
                </p>
                <p>
                  <strong>Procedencia:</strong> {confirmacion.procedencia}
                </p>
                <hr className="border-slate-200 my-2" />
                <p>
                  <strong>Curso:</strong> {confirmacion.curso_nombre || confirmacion.curso?.nombre}
                </p>
                {(confirmacion.fecha_inicio || confirmacion.curso?.fecha_inicio) && (
                  <p>
                    <strong>Fechas:</strong>{' '}
                    {formatearRangoFechas(
                      confirmacion.fecha_inicio || confirmacion.curso?.fecha_inicio,
                      confirmacion.fecha_fin || confirmacion.curso?.fecha_fin
                    )}
                  </p>
                )}
                {(confirmacion.horario || confirmacion.curso?.horario) && (
                  <p>
                    <strong>Horario:</strong> {confirmacion.horario || confirmacion.curso?.horario}
                  </p>
                )}
                {(confirmacion.lugar || confirmacion.curso?.lugar) && (
                  <p>
                    <strong>Lugar:</strong> {confirmacion.lugar || confirmacion.curso?.lugar}
                  </p>
                )}
              </div>

              {/* Estado del envío de correo y botón de reenvío */}
              {confirmacion.emailStatus?.ok ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    📧 Comprobante enviado a <strong>{confirmacion.participanteEmail}</strong>. Si no lo ves en unos minutos, revisa tu carpeta de <strong>Spam o Correo no deseado</strong>.
                  </span>
                  <button
                    type="button"
                    disabled={reenviandoCorreo}
                    onClick={reenviarComprobanteCorreo}
                    className="shrink-0 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-800 px-3 py-1.5 font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    {reenviandoCorreo ? 'Enviando…' : '🔄 Reenviar'}
                  </button>
                </div>
              ) : confirmacion.emailStatus?.omitido ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    📧 ¿Quieres recibir el comprobante de inscripción en <strong>{confirmacion.participanteEmail}</strong>?
                  </span>
                  <button
                    type="button"
                    disabled={reenviandoCorreo}
                    onClick={reenviarComprobanteCorreo}
                    className="shrink-0 rounded-lg bg-[#1B396A] hover:bg-[#122748] text-white px-3 py-1.5 font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    {reenviandoCorreo ? 'Enviando…' : '📧 Enviar comprobante'}
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    ⚠️ Tu inscripción quedó registrada, pero no se pudo enviar el correo ({confirmacion.emailStatus?.errorMsg || 'error del servicio de correo'}).
                  </span>
                  <button
                    type="button"
                    disabled={reenviandoCorreo}
                    onClick={reenviarComprobanteCorreo}
                    className="shrink-0 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    {reenviandoCorreo ? 'Reintentando…' : '🔄 Reintentar correo'}
                  </button>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={reiniciarFormularioParaOtro}
                  className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-4 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Registrar a otra persona externa
                </button>
                <button
                  type="button"
                  onClick={onCerrar}
                  className="rounded-xl bg-[#1B396A] hover:bg-[#122748] text-white px-5 py-2.5 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  Regresar a la pantalla principal
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={manejarEnvio} className="space-y-4">
              {/* Aviso estricto de dominio ITD */}
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 leading-relaxed">
                <strong>Importante:</strong> Este registro es <strong>exclusivo para personas externas al ITD</strong> (otros Tecnológicos, instituciones o estados). Si cuentas con correo{' '}
                <span className="font-mono font-bold">@{DOMINIO_PERMITIDO}</span>, debes cerrar esta ventana e ingresar con el botón{' '}
                <strong>«Continuar con Google»</strong>.
              </div>

              {/* Selección del curso activado */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  1. Curso habilitado para participantes externos *
                </label>
                {cursos.length === 0 ? (
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                    No hay cursos habilitados para registro externo en este momento.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {cursos.map((c) => {
                      const seleccionado = cursoId === c.id
                      const sinCupo = (c.cupo_disponible ?? 1) <= 0
                      const horarioTxt =
                        c.hora_inicio && c.hora_fin
                          ? `${formatearHora(c.hora_inicio)} a ${formatearHora(c.hora_fin)} hrs`
                          : c.horario || 'Horario por confirmar'
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={sinCupo}
                          onClick={() => setCursoId(c.id)}
                          className={`w-full text-left rounded-xl border p-3.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            seleccionado
                              ? 'border-[#1B396A] bg-[#F0F5FA] ring-2 ring-[#1B396A]/15'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                {c.folio && (
                                  <span className="font-mono text-[10px] font-bold bg-slate-200/80 text-slate-700 px-1.5 py-0.5 rounded">
                                    {c.folio}
                                  </span>
                                )}
                                {c.tipo && (
                                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                                    {c.tipo}
                                  </span>
                                )}
                                {c.horas && (
                                  <span className="text-[10px] font-semibold text-slate-500">
                                    {c.horas} hrs
                                  </span>
                                )}
                              </div>
                              <p className="font-bold text-sm text-[#1B396A] leading-snug">
                                {c.nombre}
                              </p>
                              <p className="text-xs text-slate-600 mt-1">
                                📅 {formatearRangoFechas(c.fecha_inicio, c.fecha_fin)} · ⏰ {horarioTxt}
                              </p>
                              {(c.instructor || c.lugar) && (
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {c.instructor ? `👨‍🏫 ${c.instructor}` : ''}
                                  {c.instructor && c.lugar ? ' · ' : ''}
                                  {c.lugar ? `📍 ${c.lugar}` : ''}
                                </p>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <span
                                className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded ${
                                  sinCupo
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {sinCupo ? 'Cupo lleno' : `${c.cupo_disponible} lugares`}
                              </span>
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Datos personales y procedencia */}
              <div className="space-y-3 pt-1">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  2. Tus datos personales y de procedencia
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre completo (como aparecerá en tu constancia) *
                  </label>
                  <input
                    required
                    type="text"
                    value={nombreCompleto}
                    onChange={(e) => setNombreCompleto(e.target.value.toUpperCase())}
                    placeholder="Ej. MARÍA FERNANDA LÓPEZ PÉREZ"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-[#1B396A] focus:outline-hidden"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      CURP (18 caracteres) *
                    </label>
                    <input
                      required
                      type="text"
                      maxLength={18}
                      value={curp}
                      onChange={(e) => setCurp(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                      placeholder="XXXX000000XXXXXX00"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-[#1B396A] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Teléfono WhatsApp (opcional, 10 dígitos)
                    </label>
                    <input
                      type="tel"
                      maxLength={15}
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="Opcional · 10 dígitos sin espacios"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1B396A] focus:outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Correo electrónico (externo al ITD) *
                  </label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value.trim().toLowerCase())}
                    placeholder="tu.correo@otra-institucion.edu.mx o gmail.com"
                    className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-hidden ${
                      correoEsITD
                        ? 'border-rose-500 bg-rose-50 text-rose-900'
                        : 'border-slate-300 focus:border-[#1B396A]'
                    }`}
                  />
                  {correoEsITD && (
                    <p className="text-xs text-rose-700 font-semibold mt-1">
                      ⛔ Los correos @{DOMINIO_PERMITIDO} no están permitidos aquí. Inicia sesión con Google en la pantalla principal.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tecnológico / Institución de procedencia *
                    </label>
                    <input
                      required
                      type="text"
                      value={institucion}
                      onChange={(e) => setInstitucion(e.target.value)}
                      placeholder="Ej. I.T. de Chihuahua / TecNM"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1B396A] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Estado de la República *
                    </label>
                    <select
                      required
                      value={estado}
                      onChange={(e) => setEstado(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#1B396A] focus:outline-hidden"
                    >
                      <option value="">-- Selecciona un estado --</option>
                      {ESTADOS_MEXICO.map((est) => (
                        <option key={est} value={est}>
                          {est}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Género *
                    </label>
                    <select
                      required
                      value={genero}
                      onChange={(e) => setGenero(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#1B396A] focus:outline-hidden"
                    >
                      <option value="">-- Seleccione --</option>
                      <option value="Hombre">Hombre</option>
                      <option value="Mujer">Mujer</option>
                      <option value="Otro">Otro</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nivel Académico (Máx. 2) *
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {NIVELES_ACADEMICOS.map((n) => {
                        const activo = niveles.includes(n)
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => toggleNivel(n)}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                              activo
                                ? 'border-[#1B396A] bg-[#1B396A] text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {n}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  ⚠️ {error}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onCerrar}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando || correoEsITD || !cursoSeleccionado}
                  className="rounded-xl bg-[#781834] hover:bg-[#60132a] text-white px-5 py-2.5 text-xs sm:text-sm font-bold shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {enviando ? 'Registrando…' : 'Confirmar registro al curso →'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
