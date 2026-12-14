import { useEffect, useState } from 'react'
import { VERSION, VERSION_COMPLETA } from '../lib/version'
import { supabase, DOMINIO_PERMITIDO } from '../lib/supabaseClient'
import { formatearRangoFechas, formatearHora } from '../lib/formatoFechas'
import {
  esConvocatoriaExtemporanea,
  esPeriodoExtemporaneo,
  inferirPeriodoPorFechas,
  normalizarSemanaPeriodo,
  normalizarTextoComparacion,
  seleccionarConvocatoriaPrincipal,
} from '../lib/preregistroCursoMatch'
import { obtenerEstadoRegistroExternoPublico } from '../lib/registroExterno'
import AvisosBanner from './AvisosBanner'
import CintilloMes from './CintilloMes'
import RegistroExternoModal from './RegistroExternoModal'

const BASE = import.meta.env.BASE_URL?.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL || '.'}/`
const LOGO_TECNM_LOCAL = `${BASE}logos/logo-tecnm.jpg`
const LOGO_TECNM_REMOTE = 'https://raw.githubusercontent.com/DA-itd/E/main/public/logos/logo-tecnm.jpg'
const LOGO_ITD_LOCAL = `${BASE}logo_itdurango.png`
const LOGO_ITD_REMOTE = 'https://raw.githubusercontent.com/DA-itd/E/main/public/logo_itdurango.png'
const FACHADA_ITD_LOCAL = `${BASE}FachadaITD.png`
const FACHADA_ITD_REMOTE = 'https://raw.githubusercontent.com/DA-itd/E/main/public/FachadaITD.png'

export default function Login({ onIrAValidar, onLoginDemo }) {
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  // Oferta pública de cursos registrados (solo si hay convocatoria y cursos activos)
  const [convocatoriaActiva, setConvocatoriaActiva] = useState(null)
  const [cursosPublicos, setCursosPublicos] = useState([])
  const [cargandoCursos, setCargandoCursos] = useState(true)

  // Registro para participantes externos (otros estados / fuera del ITD)
  const [registroExterno, setRegistroExterno] = useState({ habilitado: false, cursos: [] })
  const [modalExternoAbierto, setModalExternoAbierto] = useState(false)
  const [cursoExternoPreseleccionado, setCursoExternoPreseleccionado] = useState('')
  const [avisoRegistroExterno, setAvisoRegistroExterno] = useState('')
  const [cursoDestino, setCursoDestino] = useState(null)

  useEffect(() => {
    cargarOfertaCursos()
    cargarEstadoRegistroExterno()
  }, [])

  async function cargarEstadoRegistroExterno() {
    const estado = await obtenerEstadoRegistroExternoPublico()
    setRegistroExterno(estado)

    try {
      const params = new URLSearchParams(window.location.search)
      const pideExterno = params.get('externo') === '1' || window.location.hash === '#externo'
      const cursoParam = params.get('curso') || ''
      if (pideExterno) {
        if (estado.habilitado && estado.cursos.length > 0) {
          if (cursoParam && estado.cursos.some((c) => c.id === cursoParam)) {
            setCursoExternoPreseleccionado(cursoParam)
          }
          setModalExternoAbierto(true)
        } else {
          setError(
            'El registro para participantes externos aún no está habilitado en este momento o no tiene cursos activos asignados en Administración.'
          )
        }
      }
    } catch {}
  }

  async function cargarOfertaCursos() {
    setCargandoCursos(true)
    try {
      const { data: convs, error: errConv } = await supabase
        .from('convocatorias')
        .select('*')
        .eq('activo', true)
        .order('fecha_inicio', { ascending: false })

      if (errConv || !convs || convs.length === 0) {
        setConvocatoriaActiva(null)
        setCursosPublicos([])
        return
      }

      setConvocatoriaActiva(seleccionarConvocatoriaPrincipal(convs))
      const convIdsActivas = convs.map((c) => c.id)
      const convPorId = Object.fromEntries(convs.map((c) => [c.id, c]))
      const convExtemporaneaIds = new Set(
        convs.filter((c) => esConvocatoriaExtemporanea(c)).map((c) => c.id)
      )

      if (convIdsActivas.length === 0) {
        setCursosPublicos([])
        return
      }

      const { data: cursos, error: errCursos } = await supabase
        .from('cursos')
        .select('id, convocatoria_id, nombre, folio, semana, instructor, departamento, fecha_inicio, fecha_fin, hora_inicio, hora_fin, horario, tipo, cupo_max, cerrado_manualmente')
        .in('convocatoria_id', convIdsActivas)
        .eq('status', 'activo')
        .order('fecha_inicio', { ascending: true })
        .order('nombre', { ascending: true })

      const MESES_TITULO = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
      ]

      if (!errCursos && cursos) {
        setCursosPublicos(
          cursos
            .filter((c) => !c.cerrado_manualmente)
            .map((c) => {
              const convCurso = convPorId[c.convocatoria_id] || null
              const esExtemporaneo = esPeriodoExtemporaneo(c.semana) || convExtemporaneaIds.has(c.convocatoria_id)

              let semanaNum = null
              if (!esExtemporaneo) {
                const rawSem = String(c.semana || '')
                const normSem = normalizarSemanaPeriodo(rawSem)
                if (normSem === 'PERIODO_1' || /SEMANA\s*1|PERIODO\s*1/i.test(rawSem)) {
                  semanaNum = 1
                } else if (normSem === 'PERIODO_2' || /SEMANA\s*2|PERIODO\s*2/i.test(rawSem)) {
                  semanaNum = 2
                } else {
                  const inferido = inferirPeriodoPorFechas(c.fecha_inicio, c.fecha_fin, convCurso, c.semana)
                  if (inferido === 'PERIODO_1') semanaNum = 1
                  else if (inferido === 'PERIODO_2') semanaNum = 2
                }
              }

              let mesEtiqueta = null
              if (!esExtemporaneo) {
                const mesFecha = Number(String(c.fecha_inicio || '').slice(5, 7))
                const nombreConv = normalizarTextoComparacion(convCurso?.nombre)
                if (mesFecha === 1 || convCurso?.mes === 1 || nombreConv.includes('ENERO')) {
                  mesEtiqueta = 'Enero'
                } else if (mesFecha >= 1 && mesFecha <= 12) {
                  mesEtiqueta = MESES_TITULO[mesFecha - 1]
                } else if (convCurso?.mes >= 1 && convCurso?.mes <= 12) {
                  mesEtiqueta = MESES_TITULO[convCurso.mes - 1]
                }
              }

              return {
                ...c,
                esExtemporaneo,
                semanaNum,
                mesEtiqueta,
              }
            })
        )
      } else {
        setCursosPublicos([])
      }
    } catch (e) {
      console.error('Error al cargar oferta de cursos:', e)
      setCursosPublicos([])
    } finally {
      setCargandoCursos(false)
    }
  }

  function abrirValidador() {
    window.location.hash = '#validar'
    if (typeof onIrAValidar === 'function') {
      onIrAValidar()
    }
  }

  async function entrarConGoogle() {
    setError('')
    setCargando(true)
    const { error: errorAuth } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        queryParams: {
          hd: DOMINIO_PERMITIDO,
          prompt: 'select_account',
        },
        redirectTo: window.location.origin + window.location.pathname,
      },
    })
    if (errorAuth) {
      setError('No se pudo iniciar sesión. Por favor intenta de nuevo.')
      setCargando(false)
    }
  }

  function scrollHaciaLogin(curso = null) {
    if (curso && typeof curso === 'object') {
      setCursoDestino({ id: curso.id, nombre: curso.nombre })
    } else if (typeof curso === 'string' && curso) {
      setCursoDestino({ id: '', nombre: curso })
    }
    const el = document.getElementById('seccion-login-card')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  function abrirModalExterno(cursoId = '') {
    setAvisoRegistroExterno('')
    setCursoExternoPreseleccionado(cursoId)
    setModalExternoAbierto(true)
  }

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-slate-800 flex flex-col justify-between selection:bg-itd-gold selection:text-itd-navy font-sans">

      {/* ========================================================================= */}
      {/* 1. ENCABEZADO SUPERIOR INSTITUCIONAL                                      */}
      {/* ========================================================================= */}
      <header className="w-full bg-white border-b-2 border-[#C9A227]/60 shadow-2xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          {/* Logo TecNM Izquierda */}
          <div className="flex items-center">
            <img
              src={LOGO_TECNM_LOCAL}
              onError={(e) => {
                if (e.currentTarget.src !== LOGO_TECNM_REMOTE) {
                  e.currentTarget.src = LOGO_TECNM_REMOTE
                }
              }}
              alt="Tecnológico Nacional de México"
              className="h-11 sm:h-14 w-auto object-contain shrink-0"
            />
          </div>

          {/* Título Central */}
          <div className="text-center flex-1 px-2">
            <h1 className="font-serif font-black text-sm sm:text-xl md:text-2xl text-[#581C87] tracking-tight uppercase leading-tight">
              Instituto Tecnológico<br className="sm:hidden" /> de Durango
            </h1>
            <p className="text-[9px] sm:text-[11px] font-bold text-slate-600 uppercase tracking-widest mt-0.5">
              Desarrollo Académico · Actualización Docente
            </p>
          </div>

          {/* Escudo Circular ITD Derecha */}
          <div className="flex items-center">
            <img
              src={LOGO_ITD_LOCAL}
              onError={(e) => {
                if (e.currentTarget.src !== LOGO_ITD_REMOTE) {
                  e.currentTarget.src = LOGO_ITD_REMOTE
                }
              }}
              alt="Instituto Tecnológico de Durango"
              className="h-11 sm:h-14 w-auto object-contain shrink-0"
            />
          </div>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* CINTILLO INSTITUCIONAL / CONMEMORATIVO DEL MES                            */}
      {/* ========================================================================= */}
      <CintilloMes />

      {/* Avisos institucionales activos */}
      <AvisosBanner className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-1" />

      {/* ========================================================================= */}
      {/* 2. HERO PRINCIPAL: FACHADA ITD CON GRADIENTE Y TIPOGRAFÍA DESTACADA        */}
      {/* ========================================================================= */}
      <div className="w-full relative overflow-hidden bg-[#2E064D] border-b-2 border-[#C9A227]/50">
        {/* Imagen de fondo de la fachada */}
        <div className="absolute inset-0">
          <img
            src={FACHADA_ITD_LOCAL}
            onError={(e) => {
              if (e.currentTarget.src !== FACHADA_ITD_REMOTE) {
                e.currentTarget.src = FACHADA_ITD_REMOTE
              }
            }}
            alt="Fachada del Instituto Tecnológico de Durango"
            className="w-full h-full object-cover object-center"
          />
          {/* Overlay de gradiente morado profundo hacia la izquierda dejando ver la fachada */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#2E064D]/90 via-[#4A126E]/65 sm:via-[#581C87]/45 to-[#1F2937]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#2E064D]/80 via-transparent to-black/15" />
        </div>

        {/* Contenido textual del Hero */}
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 md:py-20 lg:py-24 text-white">
          <div className="max-w-xl space-y-4">
            {/* Pequeña barra bicolor superior (dorado / gris) */}
            <div className="flex items-center gap-1.5 mb-2">
              <span className="w-8 h-1 bg-[#C9A227] rounded-full" />
              <span className="w-6 h-1 bg-slate-300 rounded-full" />
            </div>

            {/* Categoría */}
            <p className="text-xs sm:text-sm font-black tracking-widest text-[#E5C158] uppercase">
              Actualización Docente
            </p>

            {/* Titular Principal */}
            <h2 className="font-serif font-black text-2xl sm:text-4xl md:text-5xl leading-tight tracking-tight drop-shadow-sm">
              Formación hoy,<br />
              <span className="text-[#F3C969]">mejores docentes</span><br />
              mañana.
            </h2>

            {/* Subtítulo de 3 conceptos */}
            <p className="text-xs sm:text-sm text-slate-200 font-medium tracking-wide pt-1 opacity-95">
              Capacitación &nbsp;·&nbsp; Formación &nbsp;·&nbsp; Desarrollo profesional
            </p>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. SECCIÓN INFERIOR: TARJETA DE ACCESO + 3 PILARES INSTITUCIONALES        */}
      {/* ========================================================================= */}
      <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* COLUMNA IZQUIERDA: TARJETA DE ACCESO DOCENTE */}
          <div id="seccion-login-card" className="lg:col-span-6 w-full">
            <div className="bg-white rounded-2xl border border-slate-300 border-t-4 border-t-[#C9A227] shadow-sm p-6 sm:p-8 space-y-6">

              {/* Cabecera de la tarjeta: Avatar e Introducción */}
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-[#581C87] text-white ring-2 ring-[#C9A227]/60 flex items-center justify-center shrink-0 shadow-xs">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="font-serif text-lg sm:text-xl font-bold text-[#581C87]">
                    Acceso docente
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                    Ingresa con tu cuenta institucional para acceder a los servicios de Actualización Docente.
                  </p>
                </div>
              </div>

              {cursoDestino && (
                <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-purple-950 text-xs leading-relaxed space-y-2">
                  <p>
                    <strong>📌 Para inscribirte a «{cursoDestino.nombre}»:</strong>{' '}
                    si eres docente o personal del ITD, inicia sesión abajo con tu cuenta{' '}
                    <span className="font-mono font-semibold">@{DOMINIO_PERMITIDO}</span>.
                  </p>
                  {registroExterno.habilitado &&
                    registroExterno.cursos.some((ce) => !cursoDestino.id || ce.id === cursoDestino.id) && (
                      <button
                        type="button"
                        onClick={() => abrirModalExterno(cursoDestino.id || '')}
                        className="w-full py-2 px-3 rounded-lg bg-[#6B21A8] hover:bg-[#581C87] text-white font-bold text-xs shadow-2xs transition cursor-pointer"
                      >
                        🌐 Soy participante externo (sin cuenta ITD): abrir formulario →
                      </button>
                    )}
                </div>
              )}

              {/* Confirmación visible al regresar tras registro externo */}
              {avisoRegistroExterno && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start justify-between gap-2">
                  <span>{avisoRegistroExterno}</span>
                  <button
                    type="button"
                    onClick={() => setAvisoRegistroExterno('')}
                    className="text-emerald-700 hover:text-emerald-950 font-bold px-1 cursor-pointer shrink-0"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Mensaje de error si falla la autenticación */}
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                  <span>⚠️</span>
                  <span>{error}</span>
                </div>
              )}

              {/* Botón Principal: Continuar con Google (Color Guinda Institucional #781834) */}
              <div className="space-y-2">
                <button
                  id="btn-login-google"
                  onClick={entrarConGoogle}
                  disabled={cargando}
                  className="w-full flex items-center justify-center gap-3 rounded-xl bg-[#781834] hover:bg-[#60132a] active:bg-[#4d0f22] text-white py-3 px-5 text-sm font-bold shadow-xs hover:shadow-md transition-all disabled:opacity-60 cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                    <svg width="15" height="15" viewBox="0 0 18 18">
                      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.57 2.7-3.87 2.7-6.62z"/>
                      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.96v2.33A9 9 0 0 0 9 18z"/>
                      <path fill="#FBBC05" d="M3.95 10.7A5.4 5.4 0 0 1 3.67 9c0-.59.1-1.17.28-1.7V4.97H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.03l2.99-2.33z"/>
                      <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.97l2.99 2.33C4.66 5.17 6.65 3.58 9 3.58z"/>
                    </svg>
                  </div>
                  <span>{cargando ? 'Iniciando sesión…' : 'Continuar con Google'}</span>
                </button>

                <p className="text-center text-xs text-slate-500 font-medium">
                  Solo cuentas <strong className="text-slate-700">@{DOMINIO_PERMITIDO}</strong>
                </p>

                {registroExterno.habilitado && registroExterno.cursos.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#581C87]">
                          ¿Participas desde otro estado o fuera del ITD?
                        </p>
                        <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                          Registro especial sin cuenta institucional para los{' '}
                          {registroExterno.cursos.length === 1
                            ? `curso «${registroExterno.cursos[0].nombre}»`
                            : `${registroExterno.cursos.length} cursos habilitados`}
                          . No permite correos @{DOMINIO_PERMITIDO}.
                        </p>
                      </div>
                    </div>
                    <button
                      id="btn-registro-externo"
                      type="button"
                      onClick={() => abrirModalExterno('')}
                      className="w-full flex items-center justify-center gap-2 rounded-xl border-2 border-[#6B21A8] bg-purple-50 hover:bg-purple-100 text-[#581C87] py-2.5 px-4 text-xs sm:text-sm font-bold shadow-2xs transition-colors cursor-pointer"
                    >
                      <span>🌐</span>
                      <span>Registro participantes externos (fuera del ITD)</span>
                    </button>
                  </div>
                )}

              </div>

              {/* Separador sutil con "o" */}
              <div className="relative flex items-center justify-center my-3">
                <div className="w-full border-t border-slate-300" />
                <span className="bg-white px-3 text-xs text-slate-500 font-medium uppercase absolute">
                  o
                </span>
              </div>

              {/* Módulo Interior de Validación de Documentos (Gris + Dorado + Morado) */}
              <div className="rounded-xl bg-slate-100 border border-slate-300 p-4 sm:p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-white text-[#581C87] border border-[#C9A227]/60 flex items-center justify-center shrink-0 shadow-2xs">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="font-bold text-xs sm:text-sm text-[#581C87]">
                      ¿Necesitas verificar un documento?
                    </h4>
                    <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 leading-snug">
                      Consulta la autenticidad de constancias o reconocimientos por folio institucional.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={abrirValidador}
                  className="w-full flex items-center justify-between rounded-lg border border-slate-300 hover:border-[#C9A227] bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-[#581C87] shadow-2xs transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span>🔍</span>
                    <span>Verificar folio</span>
                  </div>
                  <span className="text-[#C9A227] font-black text-sm">›</span>
                </button>
              </div>

            </div>
          </div>

          {/* COLUMNA DERECHA: LOS 3 PILARES INSTITUCIONALES */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6 pt-2 lg:pt-4">

            {/* Pilar 1: Formación de calidad (Morado) */}
            <div className="flex items-start gap-4 group">
              <div className="w-13 h-13 rounded-full bg-purple-100 border border-purple-300 text-[#581C87] flex items-center justify-center text-2xl shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                🎓
              </div>
              <div className="pt-0.5">
                <h4 className="font-bold text-sm sm:text-base text-[#581C87]">
                  Formación de calidad
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mt-0.5">
                  Fortalecemos tus competencias docentes y profesionales.
                </p>
              </div>
            </div>

            {/* Pilar 2: Innovación educativa (Dorado) */}
            <div className="flex items-start gap-4 group">
              <div className="w-13 h-13 rounded-full bg-amber-50 border border-[#C9A227]/60 text-[#A67C00] flex items-center justify-center text-2xl shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                💡
              </div>
              <div className="pt-0.5">
                <h4 className="font-bold text-sm sm:text-base text-[#581C87]">
                  Innovación educativa
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mt-0.5">
                  Impulsamos la mejora continua en la docencia.
                </p>
              </div>
            </div>

            {/* Pilar 3: Compromiso institucional (Gris) */}
            <div className="flex items-start gap-4 group">
              <div className="w-13 h-13 rounded-full bg-slate-200/80 border border-slate-300 text-slate-700 flex items-center justify-center text-2xl shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                👥
              </div>
              <div className="pt-0.5">
                <h4 className="font-bold text-sm sm:text-base text-[#581C87]">
                  Compromiso institucional
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mt-0.5">
                  La educación tecnológica al servicio de la patria.
                </p>
              </div>
            </div>

          </div>

        </div>
      </main>

      {/* ========================================================================= */}
      {/* 4. CARTELERA PÚBLICA (SOLO SI HAY CURSOS ACTIVOS REGISTRADOS)             */}
      {/* ========================================================================= */}
      {!cargandoCursos && cursosPublicos.length > 0 && (
        <section id="oferta-cursos" className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 border-t border-slate-300">
          <div className="bg-white rounded-2xl border border-slate-300 shadow-sm p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#581C87]">
                  Oferta de Cursos de Actualización Docente
                </h3>
                <p className="text-xs text-slate-600">
                  {convocatoriaActiva ? `Convocatoria Abierta: ${convocatoriaActiva.nombre}` : 'Cursos abiertos para este ciclo'}
                </p>
              </div>
              <button
                onClick={() => {
                  cargarOfertaCursos()
                  cargarEstadoRegistroExterno()
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                🔄 Actualizar
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="text-slate-500 mr-1">Identificador por periodo:</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-50 text-[#581C87] border border-purple-300">
                <span className="w-2.5 h-2.5 rounded-full bg-[#6B21A8]" />
                Semana 1
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-950 border border-[#C9A227]/70">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C9A227]" />
                Semana 2
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-300">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
                Extemporáneo (Nov–Dic)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {cursosPublicos.map((curso) => {
                const permiteExterno =
                  registroExterno.habilitado &&
                  registroExterno.cursos.some((ce) => ce.id === curso.id)

                const estiloTarjeta = curso.esExtemporaneo
                  ? 'border-slate-300 border-t-4 border-t-slate-500 bg-slate-50/70 hover:border-slate-400'
                  : curso.semanaNum === 1
                    ? 'border-purple-300 border-t-4 border-t-[#6B21A8] bg-purple-50/80 hover:border-[#581C87]'
                    : curso.semanaNum === 2
                      ? 'border-[#C9A227]/70 border-t-4 border-t-[#C9A227] bg-amber-50/85 hover:border-[#B45309]'
                      : 'border-slate-300 bg-white hover:border-[#C9A227]'

                const estiloDepto = curso.esExtemporaneo
                  ? 'text-slate-800 bg-white border-slate-300'
                  : curso.semanaNum === 1
                    ? 'text-[#581C87] bg-white border-purple-200'
                    : 'text-amber-950 bg-white border-[#C9A227]/50'

                return (
                  <div key={curso.id} className={`rounded-xl border p-4 flex flex-col justify-between transition-all ${estiloTarjeta}`}>
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2 text-[10px]">
                        <span className="font-mono bg-white border border-slate-300 px-1.5 py-0.5 rounded font-bold text-slate-700 shrink-0">{curso.folio || 'CURSO'}</span>
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {curso.esExtemporaneo ? (
                            <span className="bg-purple-100 text-[#581C87] border border-purple-200 px-2 py-0.5 rounded-full font-bold">
                              📌 Extemporáneo
                            </span>
                          ) : curso.semanaNum === 1 ? (
                            <span className="bg-[#6B21A8] text-white px-2 py-0.5 rounded-full font-bold">
                              Semana 1
                            </span>
                          ) : curso.semanaNum === 2 ? (
                            <span className="bg-[#B45309] text-white px-2 py-0.5 rounded-full font-bold">
                              Semana 2
                            </span>
                          ) : null}
                          <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">Activo</span>
                          {curso.mesEtiqueta && (
                            <span className="bg-red-600 text-white px-2 py-0.5 rounded-full font-bold shadow-2xs">
                              {curso.mesEtiqueta}
                            </span>
                          )}
                        </div>
                      </div>
                      <h4 className="font-bold text-sm text-[#581C87] leading-snug">{curso.nombre}</h4>
                      {curso.departamento && (
                        <p className={`text-[11px] px-2 py-0.5 rounded border font-medium ${estiloDepto}`}>{curso.departamento}</p>
                      )}
                      <div className="text-[11px] text-slate-700 space-y-0.5 pt-1">
                        {curso.instructor && <p>👨‍🏫 <strong>{curso.instructor}</strong></p>}
                        {curso.fecha_inicio && <p>📅 {formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin)}</p>}
                        {curso.horario && <p>⏰ {curso.horario}</p>}
                      </div>
                    </div>

                    <div className="pt-3 mt-3 border-t border-slate-300/70 space-y-2">
                      <button
                        type="button"
                        onClick={() => scrollHaciaLogin(curso)}
                        className={`w-full py-1.5 px-3 rounded-lg text-white text-xs font-bold transition cursor-pointer ${
                          curso.semanaNum === 2
                            ? 'bg-[#B45309] hover:bg-[#92400E]'
                            : 'bg-[#6B21A8] hover:bg-[#581C87]'
                        }`}
                      >
                        {permiteExterno ? 'Inscribirme (Personal ITD) →' : 'Inscribirme a este curso →'}
                      </button>
                      {permiteExterno && (
                        <button
                          type="button"
                          onClick={() => abrirModalExterno(curso.id)}
                          className="w-full py-1.5 px-3 rounded-lg border border-[#C9A227] bg-white hover:bg-amber-50 text-[#581C87] text-xs font-bold transition cursor-pointer"
                        >
                          🌐 Inscribirme como externo (sin cuenta ITD) →
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 5. CINTILLO / LEMAS OFICIALES TECNM                                       */}
      {/* ========================================================================= */}
      <div className="w-full py-4 bg-white border-t border-slate-300/80">
        <div className="max-w-6xl mx-auto px-4 flex flex-col items-center justify-center gap-1 text-center">
          {/* Cintas estilizadas en morado, dorado y gris */}
          <div className="w-48 h-1 bg-gradient-to-r from-[#581C87] via-[#C9A227] to-[#64748B] rounded-full mb-2" />
          <p className="font-serif italic font-bold text-base sm:text-lg text-[#781834] tracking-wider">
            TecNM
          </p>
          <p className="font-serif italic text-xs sm:text-sm text-[#581C87] tracking-wide">
            «La Técnica al Servicio de la Patria®»
          </p>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 6. PIE DE PÁGINA INSTITUCIONAL GUINDA (IDÉNTICO A PANTALLA 1)             */}
      {/* ========================================================================= */}
      <footer className="w-full bg-[#781834] text-white py-3.5 px-4 sm:px-6 lg:px-8 border-t border-black/10">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          {/* Columna Izquierda: Derechos y Nombre */}
          <div className="flex items-center gap-2 text-white/90">
            <span className="text-base">🏛️</span>
            <span>D.R. © Alejandro Calderón Rentería. 2026 · Instituto Tecnológico de Durango</span>
          </div>

          {/* Columna Derecha: Departamento y Versión */}
          <div className="flex items-center gap-3 text-white/90 font-medium">
            <div className="flex items-center gap-1.5">
              <span className="text-base">🛡️</span>
              <span>Departamento de Desarrollo Académico</span>
            </div>
            <span title={`Versión ${VERSION_COMPLETA}`} className="px-2 py-0.5 rounded bg-white/10 text-white/80 font-mono text-[11px] font-semibold border border-white/20">
              {VERSION}
            </span>
          </div>
        </div>
      </footer>

      <RegistroExternoModal
        abierto={modalExternoAbierto}
        cursos={registroExterno.cursos}
        cursoInicialId={cursoExternoPreseleccionado}
        onCerrar={() => {
          setModalExternoAbierto(false)
          setCursoExternoPreseleccionado('')
        }}
        onRegistroCompletado={(resultado, cursoReg, nombreParticipante, emailStatus) => {
          cargarEstadoRegistroExterno()
          if (resultado?.ok) {
            const nombreCurso = resultado.curso_nombre || cursoReg?.nombre || 'el curso'
            const folioTxt = resultado.folio_personal ? ` · Folio: ${resultado.folio_personal}` : ''
            const correoTxt = emailStatus?.ok
              ? ` · Correo enviado a ${emailStatus.enviadoA} (revisa Spam si no aparece).`
              : emailStatus?.errorMsg
                ? ` · Aviso correo: ${emailStatus.errorMsg}`
                : ''
            setAvisoRegistroExterno(
              resultado.ya_inscrito
                ? `✅ ${nombreParticipante || 'El participante'} ya contaba con registro activo en «${nombreCurso}»${folioTxt}${correoTxt}`
                : `✅ Registro confirmado para ${nombreParticipante || 'participante externo'} en «${nombreCurso}»${folioTxt}${correoTxt}`
            )
          }
        }}
      />

    </div>
  )
}