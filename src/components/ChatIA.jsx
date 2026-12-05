// src/components/ChatIA.jsx
import { useState, useEffect, useRef } from 'react'
import {
  obtenerConocimientoEnVivo,
  responderPreguntaBaseDatos,
  ITD_DEPARTAMENTOS_CATALOGO,
} from '../lib/chatbotKnowledge'
import PowerBIVisualization from './PowerBIVisualization'
import BotonDictar from './BotonDictar'
import BotonEscuchar from './BotonEscuchar'

function renderInlineMarkdown(texto) {
  if (!texto) return null
  // Soporta enlaces [texto](url), URLs https://..., **negritas**, *cursivas* y `código`
  const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g
  const partes = String(texto).split(tokenRegex)

  return partes.map((parte, idx) => {
    if (!parte) return null

    const matchMdLink = parte.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
    if (matchMdLink) {
      return (
        <a
          key={idx}
          href={matchMdLink[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline hover:text-blue-900 font-medium break-all"
        >
          {matchMdLink[1]}
        </a>
      )
    }

    if (/^https?:\/\/[^\s<>()]+$/.test(parte)) {
      const limpia = parte.replace(/[.,;:!?]+$/, '')
      const sufijo = parte.slice(limpia.length)
      return (
        <span key={idx}>
          <a
            href={limpia}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-700 underline hover:text-blue-900 font-medium break-all"
          >
            {limpia}
          </a>
          {sufijo}
        </span>
      )
    }

    if (parte.startsWith('**') && parte.endsWith('**') && parte.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {parte.slice(2, -2)}
        </strong>
      )
    }

    if (parte.startsWith('`') && parte.endsWith('`') && parte.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[#1B396A] font-mono text-[12px]"
        >
          {parte.slice(1, -1)}
        </code>
      )
    }

    if (parte.startsWith('*') && parte.endsWith('*') && parte.length > 2) {
      return (
        <em key={idx} className="italic">
          {parte.slice(1, -1)}
        </em>
      )
    }

    return <span key={idx}>{parte}</span>
  })
}

function RenderMarkdownTexto({ texto }) {
  const contenido = String(texto || '')
  const bloques = contenido.split(/(```[\s\S]*?```)/g)

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {bloques.map((bloque, bIdx) => {
        if (bloque.startsWith('```') && bloque.endsWith('```')) {
          const codigo = bloque.replace(/^```[^\n]*\n?/, '').replace(/```$/, '')
          return (
            <pre
              key={bIdx}
              className="bg-slate-900 text-slate-100 rounded-xl p-3 text-xs font-mono overflow-x-auto"
            >
              <code>{codigo}</code>
            </pre>
          )
        }

        const lineas = bloque.split('\n')
        return (
          <div key={bIdx} className="space-y-1.5">
            {lineas.map((linea, lIdx) => {
              const trimmed = linea.trim()
              if (!trimmed) return <div key={lIdx} className="h-1" />

              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lIdx} className="font-bold text-sm text-[#1B396A] pt-1">
                    {renderInlineMarkdown(trimmed.slice(4))}
                  </h4>
                )
              }

              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lIdx} className="font-bold text-base text-[#1B396A] pt-1">
                    {renderInlineMarkdown(trimmed.slice(3))}
                  </h3>
                )
              }

              if (trimmed.startsWith('> ')) {
                return (
                  <blockquote
                    key={lIdx}
                    className="border-l-4 border-amber-400 bg-amber-50/70 pl-3 py-1.5 rounded-r-lg text-slate-700"
                  >
                    {renderInlineMarkdown(trimmed.slice(2))}
                  </blockquote>
                )
              }

              if (/^(•|-|\*)\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1">
                    <span className="text-[#1B396A] font-bold mt-0.5">•</span>
                    <div className="flex-1">{renderInlineMarkdown(trimmed.replace(/^(•|-|\*)\s+/, ''))}</div>
                  </div>
                )
              }

              return (
                <p key={lIdx} className="leading-relaxed">
                  {renderInlineMarkdown(linea)}
                </p>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

export default function ChatIA({
  docente,
  esAdmin,
  onVolver,
  onIrAInscripcion,
  onIrAMisCursos,
  onIrAHistorial,
  onIrAConstancias,
  onIrAPreregistro,
  onIrAReportes,
  preguntaInicial = '',
}) {
  const [mensajes, setMensajes] = useState([
    {
      id: 'init-1',
      role: 'assistant',
      texto: `¡Hola ${docente?.nombre_completo ? docente.nombre_completo.split(' ')[0] : 'Docente'}! Soy **AIBot**, tu asistente inteligente del Portal de Actualización Docente del ITD.\n\nPuedo responder tus dudas sobre **cualquier sección de esta aplicación** en tiempo real:\n• 📢 **Convocatoria vigente, fechas y cursos por departamento**\n• 📝 **Inscripciones, cupos, empalmes y tus cursos activos**\n• ✏️ **Preregistro de curso, extemporáneos (dirigidos) y expediente de 4 documentos**\n• 📜 **Descarga de Constancias (Agosto 2026+ vs periodos anteriores) y Encuesta de Opinión**\n• 📊 **Historial, Kardex PDF, Validador QR y métricas institucionales**\n\nAdemás, puedes consultarme dudas académicas, pedagógicas, tecnológicas o adjuntar documentos para analizarlos.`,
      mostrarPowerBI: false,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ])

  const [inputTexto, setInputTexto] = useState('')
  const [cargando, setCargando] = useState(false)
  const [liveData, setLiveData] = useState(null)
  const [deptoFiltroModal, setDeptoFiltroModal] = useState(false)
  const [buzonModal, setBuzonModal] = useState(false)
  const [archivoAdjunto, setArchivoAdjunto] = useState(null)
  const [alertaBuzon, setAlertaBuzon] = useState('')
  const [preguntasPendientes, setPreguntasPendientes] = useState(() => {
    try {
      const guardadas = localStorage.getItem('aibot_preguntas_pendientes')
      return guardadas ? JSON.parse(guardadas) : []
    } catch {
      return []
    }
  })
  const chatFinRef = useRef(null)
  const fileInputRef = useRef(null)
  const preguntaInicialEjecutadaRef = useRef('')

  useEffect(() => {
    let montado = true
    async function inicializarDatos() {
      const data = await obtenerConocimientoEnVivo(docente, Boolean(esAdmin))
      if (montado) setLiveData(data)
    }
    inicializarDatos()
    return () => {
      montado = false
    }
  }, [docente?.id, docente?.email, esAdmin])

  useEffect(() => {
    if (preguntaInicial && preguntaInicial.trim() && preguntaInicialEjecutadaRef.current !== preguntaInicial) {
      preguntaInicialEjecutadaRef.current = preguntaInicial
      enviarMensaje(preguntaInicial)
    }
  }, [preguntaInicial])

  useEffect(() => {
    chatFinRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes, cargando])

  function mostrarAviso(texto) {
    setAlertaBuzon(texto)
    setTimeout(() => setAlertaBuzon(''), 4500)
  }

  function handleArchivoSeleccionado(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 4 * 1024 * 1024) {
      mostrarAviso('⚠️ El archivo excede 4 MB. Comprímelo o elige un archivo más ligero para analizarlo.')
      e.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setArchivoAdjunto({
        nombre: file.name,
        tipo: file.type || 'application/octet-stream',
        tamanoKB: Math.round(file.size / 1024),
        base64: reader.result,
      })
    }
    reader.readAsDataURL(file)
  }

  function guardarPreguntaNoResuelta(pregunta, motivo = 'Consulta enviada por docente', respuestaPrev = '') {
    const textoDuda = (pregunta || '').trim()
    if (!textoDuda) return

    const nueva = {
      id: `duda-${Date.now()}`,
      fecha: new Date().toLocaleDateString('es-MX'),
      hora: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      pregunta: textoDuda,
      docente: docente?.nombre_completo || docente?.nombre || 'Docente ITD',
      email: docente?.email || 'Sin correo',
      departamento: docente?.departamento || 'Sin especificar',
      motivo,
      respuestaPrev,
      estado: 'pendiente',
    }

    const actualizadas = [nueva, ...preguntasPendientes.filter((p) => p.pregunta !== textoDuda)]
    setPreguntasPendientes(actualizadas)
    try {
      localStorage.setItem('aibot_preguntas_pendientes', JSON.stringify(actualizadas))
    } catch (e) {
      console.warn('Error guardando en localStorage:', e)
    }

    mostrarAviso('✓ Tu consulta fue registrada en el buzón de la Coordinación.')
  }

  function eliminarPreguntaPendiente(id) {
    const filtradas = preguntasPendientes.filter((p) => p.id !== id)
    setPreguntasPendientes(filtradas)
    try {
      localStorage.setItem('aibot_preguntas_pendientes', JSON.stringify(filtradas))
    } catch {}
  }

  function ejecutarAccionRuta(ruta) {
    if (ruta === 'inscripcion' && onIrAInscripcion) return onIrAInscripcion()
    if (ruta === 'mis-cursos' && (onIrAMisCursos || onIrAInscripcion)) {
      return (onIrAMisCursos || onIrAInscripcion)()
    }
    if (ruta === 'historial' && onIrAHistorial) return onIrAHistorial()
    if (ruta === 'constancias' && onIrAConstancias) return onIrAConstancias()
    if (ruta === 'preregistro' && onIrAPreregistro) return onIrAPreregistro()
    if (ruta === 'administracion' && onIrAReportes) return onIrAReportes()
  }

  function etiquetaRuta(ruta) {
    switch (ruta) {
      case 'inscripcion':
        return '📝 Ir a Inscripción a Cursos'
      case 'mis-cursos':
        return '📋 Ir a Mis Cursos'
      case 'historial':
        return '📊 Ir a Historial / Kardex'
      case 'constancias':
        return '📜 Ir a Descarga de Constancias'
      case 'preregistro':
        return '✏️ Ir a Preregistro de Curso'
      case 'administracion':
        return '⚙️ Ir a Administración'
      default:
        return null
    }
  }

  async function enviarMensaje(textoAEnviar = null) {
    const texto = (textoAEnviar || inputTexto).trim()
    const archivoParaEnviar = archivoAdjunto

    if ((!texto && !archivoParaEnviar) || cargando) return

    setInputTexto('')
    setArchivoAdjunto(null)
    if (fileInputRef.current) fileInputRef.current.value = ''

    const mensajeUsuario = {
      id: `user-${Date.now()}`,
      role: 'user',
      texto: texto || `[Consulta sobre archivo adjunto: ${archivoParaEnviar?.nombre}]`,
      archivo: archivoParaEnviar ? { ...archivoParaEnviar } : null,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMensajes((prev) => [...prev, mensajeUsuario])
    setCargando(true)

    try {
      let datosVivosActuales = liveData
      if (!datosVivosActuales) {
        datosVivosActuales = await obtenerConocimientoEnVivo(docente, Boolean(esAdmin))
        if (datosVivosActuales) setLiveData(datosVivosActuales)
      }

      let respuestaFinal = null

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [...mensajes, mensajeUsuario].slice(-14).map((m) => ({
              role: m.role,
              content: m.texto,
            })),
            docenteEmail: docente?.email,
            docenteNombre: docente?.nombre_completo || docente?.nombre,
            docenteDepartamento: docente?.departamento,
            esAdmin: Boolean(esAdmin),
            appContext: datosVivosActuales?.resumenParaIA || '',
            archivo: archivoParaEnviar
              ? {
                  nombre: archivoParaEnviar.nombre,
                  tipo: archivoParaEnviar.tipo,
                  base64: archivoParaEnviar.base64,
                }
              : null,
          }),
        })

        const contentType = res.headers.get('content-type') || ''
        if (contentType.includes('application/json')) {
          const json = await res.json()
          if (json?.reply) {
            respuestaFinal = {
              texto: json.reply,
              sugerencias: json.suggestions || [],
              widget: json.widget || null,
              rutaSugerida: json.rutaSugerida || null,
            }
          }
        }
      } catch (errApi) {
        console.warn('Backend API proxy en espera, usando motor de conocimiento ITD:', errApi)
      }

      // Fallback con conocimiento en vivo si no hubo respuesta del backend
      if (!respuestaFinal) {
        await new Promise((resolve) => setTimeout(resolve, 250))
        const calculada = responderPreguntaBaseDatos(texto, datosVivosActuales, {
          esAdmin: Boolean(esAdmin),
          docente,
          docenteDepartamento: docente?.departamento,
        })
        respuestaFinal = {
          texto: calculada.texto,
          sugerencias: calculada.sugerencias || [],
          widget: calculada.widget || null,
          rutaSugerida: calculada.rutaSugerida || null,
          mostrarPowerBI:
            calculada.tipoRespuesta === 'powerbi' ||
            texto.toLowerCase().includes('powerbi') ||
            texto.toLowerCase().includes('demografi'),
        }
      }

      const debeMostrarPowerBI =
        Boolean(respuestaFinal.mostrarPowerBI) ||
        respuestaFinal.widget === 'powerbi_card' ||
        texto.toLowerCase().includes('powerbi') ||
        texto.toLowerCase().includes('power bi') ||
        texto.toLowerCase().includes('demografi')

      const mensajeAsistente = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        preguntaOriginal: texto,
        texto: respuestaFinal.texto,
        sugerencias: respuestaFinal.sugerencias || [],
        widget: respuestaFinal.widget,
        rutaSugerida: respuestaFinal.rutaSugerida || null,
        mostrarPowerBI: debeMostrarPowerBI,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }

      setMensajes((prev) => [...prev, mensajeAsistente])
    } catch (err) {
      console.error('Error procesando respuesta del chat:', err)
      setMensajes((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          texto: 'Ocurrió un contratiempo temporal al consultar la información. Por favor vuelve a intentar.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ])
    } finally {
      setCargando(false)
    }
  }

  const preguntasFrecuentes = [
    { label: '📢 Convocatoria vigente', query: '¿Cuál es la convocatoria vigente y qué cursos hay disponibles?' },
    { label: '📅 Fechas de cursos', query: '¿Cuáles son las fechas y horarios de los cursos actuales?' },
    { label: '👤 Mis cursos y estatus', query: '¿Cuáles son mis cursos inscritos, preregistros y mi estatus actual?' },
    { label: '📝 ¿Cómo me inscribo?', query: '¿Cómo me inscribo a un curso y qué pasa con cupos y empalmes?' },
    { label: '📜 Constancias y encuesta', query: '¿Por qué solo aparecen constancias de Agosto 2026 en adelante y cómo funciona la encuesta?' },
    { label: '✏️ Preregistro y Extemporáneos', query: '¿Cómo funciona el Preregistro, los cursos extemporáneos y el expediente de 4 documentos?' },
    { label: '🏢 Cursos por departamento', accion: () => setDeptoFiltroModal(true) },
    { label: '📊 Kardex e Historial', query: '¿Dónde veo mi historial completo y cómo descargo mi Kardex en PDF?' },
    { label: '🔍 Validar constancia (QR)', query: '¿Cómo se valida una constancia con folio o código QR?' },
    { label: '📈 Métricas y Demografía', query: 'Muestra la visualización demográfica y métricas docentes' },
    ...(esAdmin
      ? [
          { label: '📄 Reportes en PDF', query: '¿Cómo descargo el reporte de evolución y gráficas en PDF?' },
          { label: '⚙️ Guía de Administración', query: 'Explícame las pestañas del Panel de Administración y liberación de folios' },
        ]
      : []),
  ]

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col font-sans">
      {/* Encabezado Superior Institucional */}
      <header className="bg-[#1B396A] text-white sticky top-0 z-20 shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            {onVolver && (
              <button
                onClick={onVolver}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer text-sm font-bold"
                title="Volver al Menú Principal"
              >
                ←
              </button>
            )}
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-xl shadow-inner">
                🤖
              </div>
              <div>
                <h1 className="font-serif font-bold text-base sm:text-lg leading-tight flex items-center gap-2">
                  <span>AIBot</span>
                </h1>
                <p className="text-[11px] text-blue-200">
                  Asistente de la Plataforma · Actualización Docente ITD
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => enviarMensaje('Muestra la visualización demográfica y métricas docentes en PowerBI')}
              className="text-xs bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
              title="Abrir panel interactivo con métricas institucionales"
            >
              <span>📊 Métricas</span>
            </button>
            {esAdmin && (
              <button
                type="button"
                onClick={() => setBuzonModal(true)}
                className="text-xs bg-blue-900 hover:bg-blue-800 text-amber-300 border border-amber-400/40 font-bold px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                title="Ver preguntas guardadas de docentes"
              >
                <span>📥 Buzón</span>
                {preguntasPendientes.length > 0 && (
                  <span className="bg-red-600 text-white text-[10px] px-1.5 py-0.2 rounded-full font-black">
                    {preguntasPendientes.length}
                  </span>
                )}
              </button>
            )}
            <button
              onClick={() => {
                setMensajes([
                  {
                    id: `init-${Date.now()}`,
                    role: 'assistant',
                    texto: 'Conversación reiniciada. ¿En qué tema de la plataforma o consulta académica te puedo apoyar?',
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  },
                ])
              }}
              className="text-xs bg-white/10 hover:bg-white/20 text-blue-100 hover:text-white px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
              title="Limpiar conversación"
            >
              🔄 Limpiar
            </button>
            {onVolver && (
              <button
                onClick={onVolver}
                className="text-xs bg-amber-500 hover:bg-amber-600 text-white font-bold px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer hidden sm:inline-block"
              >
                Volver
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Alerta de Registro en Buzón o Validación */}
      {alertaBuzon && (
        <div className="bg-emerald-600 text-white text-xs px-4 py-2 text-center font-bold sticky top-14 z-30 shadow-md transition-all">
          {alertaBuzon}
        </div>
      )}

      {/* Barra de Acceso Rápido / Preguntas Sugeridas */}
      <div className="bg-white border-b border-slate-200 shadow-2xs py-2 px-4 overflow-x-auto">
        <div className="max-w-5xl mx-auto flex items-center gap-2 text-xs no-scrollbar">
          <span className="font-bold text-slate-500 text-[11px] uppercase tracking-wider shrink-0 mr-1">
            Consultas rápidas:
          </span>
          {preguntasFrecuentes.map((item, idx) => (
            <button
              key={idx}
              onClick={() => (item.accion ? item.accion() : enviarMensaje(item.query))}
              className="shrink-0 bg-slate-100 hover:bg-blue-50 text-[#1B396A] hover:text-blue-700 font-semibold px-3 py-1.5 rounded-lg border border-slate-200 hover:border-blue-300 transition-all cursor-pointer shadow-2xs"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Contenedor Principal de Mensajes */}
      <main className="max-w-5xl mx-auto w-full flex-1 p-4 sm:p-6 space-y-4">
        {mensajes.map((m) => {
          const textoBotonRuta = m.rutaSugerida ? etiquetaRuta(m.rutaSugerida) : null
          return (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-start gap-2.5 max-w-3xl">
                {m.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-full bg-[#1B396A] text-white flex items-center justify-center text-sm font-bold shrink-0 mt-0.5 shadow-2xs">
                    🤖
                  </div>
                )}

                <div
                  className={`rounded-2xl p-4 shadow-sm transition-all text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#1B396A] text-white rounded-tr-none'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-tl-none'
                  }`}
                >
                  {m.archivo && (
                    <div
                      className={`mb-2.5 p-2 rounded-xl flex items-center gap-2 text-xs border ${
                        m.role === 'user'
                          ? 'bg-white/15 border-white/20 text-white'
                          : 'bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="text-base">📎</span>
                      <span className="font-semibold truncate max-w-[200px] sm:max-w-xs">{m.archivo.nombre}</span>
                      {m.archivo.tamanoKB && <span className="opacity-75 text-[10px]">({m.archivo.tamanoKB} KB)</span>}
                    </div>
                  )}

                  {m.role === 'assistant' ? (
                    <RenderMarkdownTexto texto={m.texto} />
                  ) : (
                    <p className="whitespace-pre-line leading-relaxed">{m.texto}</p>
                  )}

                  {m.mostrarPowerBI && (
                    <div className="mt-3 pt-3 border-t border-slate-200">
                      <PowerBIVisualization />
                    </div>
                  )}

                  {m.role === 'assistant' && textoBotonRuta && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/80 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => ejecutarAccionRuta(m.rutaSugerida)}
                        className="text-xs bg-[#1B396A] hover:bg-blue-900 text-white font-semibold px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                      >
                        {textoBotonRuta} →
                      </button>
                    </div>
                  )}

                  {m.sugerencias && m.sugerencias.length > 0 && (
                    <div className="mt-3.5 pt-3 border-t border-slate-200/80 flex flex-wrap gap-1.5">
                      <span className="w-full text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                        Preguntas relacionadas:
                      </span>
                      {m.sugerencias.map((sug, sIdx) => (
                        <button
                          key={sIdx}
                          onClick={() => enviarMensaje(sug)}
                          className="text-xs bg-blue-50 hover:bg-blue-100 text-[#1B396A] font-medium px-2.5 py-1 rounded-lg border border-blue-200 transition-colors cursor-pointer text-left"
                        >
                          💬 {sug}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
                    <div className="flex items-center gap-1.5">
                      {m.role === 'assistant' && (
                        <>
                          <BotonEscuchar
                            texto={m.texto.replace(/[*#_•`]/g, '')}
                            className="text-xs bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#1B396A] px-2 py-0.5 rounded-md transition-colors cursor-pointer border border-slate-200 gap-1 flex items-center"
                          />
                          {m.preguntaOriginal && (
                            <button
                              type="button"
                              onClick={() =>
                                guardarPreguntaNoResuelta(
                                  m.preguntaOriginal,
                                  'Registrada para análisis de Coordinación',
                                  m.texto
                                )
                              }
                              className="text-[11px] bg-amber-50 hover:bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md border border-amber-200 transition-colors cursor-pointer flex items-center gap-1"
                              title="Guardar esta duda en el buzón de la Coordinación"
                            >
                              <span>📌 Guardar duda</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <span
                      className={`text-[10px] ${
                        m.role === 'user' ? 'text-blue-200' : 'text-slate-400'
                      }`}
                    >
                      {m.timestamp}
                    </span>
                  </div>
                </div>

                {m.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-slate-300 text-slate-700 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 shadow-2xs">
                    👤
                  </div>
                )}
              </div>
            </div>
          )
        })}

        {cargando && (
          <div className="flex items-start gap-2.5 max-w-xl">
            <div className="w-8 h-8 rounded-full bg-[#1B396A] text-white flex items-center justify-center text-sm font-bold shrink-0 shadow-2xs animate-pulse">
              🤖
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-none p-4 shadow-xs flex items-center gap-3 text-slate-600 text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping" />
              <span className="font-medium">Consultando datos en vivo y generando respuesta...</span>
            </div>
          </div>
        )}

        <div ref={chatFinRef} />
      </main>

      {/* Modal / Selector de Departamento para Cursos */}
      {deptoFiltroModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-base text-[#1B396A] flex items-center gap-2">
                <span>🏢</span>
                <span>Selecciona un Departamento Académico</span>
              </h3>
              <button
                onClick={() => setDeptoFiltroModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg p-1"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Elige el departamento para consultar los cursos, instructores y fechas disponibles en la base de datos:
            </p>
            <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
              {ITD_DEPARTAMENTOS_CATALOGO.map((dept) => (
                <button
                  key={dept}
                  onClick={() => {
                    setDeptoFiltroModal(false)
                    enviarMensaje(`¿Qué cursos se ofrecen para el ${dept}?`)
                  }}
                  className="w-full text-left p-2.5 rounded-xl hover:bg-blue-50 text-slate-700 hover:text-[#1B396A] border border-slate-100 hover:border-blue-200 text-xs font-semibold transition-all cursor-pointer flex items-center justify-between"
                >
                  <span>{dept.replace('DEPARTAMENTO DE ', '')}</span>
                  <span className="text-slate-400 text-xs">›</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Buzón de Consultas y Preguntas Pendientes (Administrador) */}
      {buzonModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center text-lg font-bold">
                  📥
                </div>
                <div>
                  <h3 className="font-bold text-base text-[#1B396A]">
                    Buzón de Preguntas Pendientes de Docentes
                  </h3>
                  <p className="text-xs text-slate-500">
                    Consultas guardadas para dar seguimiento en Coordinación.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBuzonModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {preguntasPendientes.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <div className="text-4xl">🎉</div>
                <p className="text-sm font-bold text-slate-700">No hay preguntas pendientes en el buzón</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Las dudas que guardes en el chat aparecerán aquí para seguimiento o descarga en CSV.
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {preguntasPendientes.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white transition-all space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                        <span className="text-amber-600">❓</span>
                        <span>{item.pregunta}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                        {item.fecha} {item.hora}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 pt-1 border-t border-slate-200/60">
                      <div className="flex items-center gap-2">
                        <span className="bg-blue-100 text-[#1B396A] text-[10px] font-bold px-2 py-0.5 rounded-md">
                          👤 {item.docente}
                        </span>
                        <span className="text-[11px] truncate max-w-xs">
                          🏢 {item.departamento}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(item.pregunta)
                            mostrarAviso('📋 Pregunta copiada al portapapeles.')
                          }}
                          className="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
                          title="Copiar pregunta"
                        >
                          📋 Copiar
                        </button>
                        <button
                          type="button"
                          onClick={() => eliminarPreguntaPendiente(item.id)}
                          className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md text-[11px] font-bold transition-colors cursor-pointer"
                          title="Marcar como atendida"
                        >
                          ✓ Atendida
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Total: <strong>{preguntasPendientes.length}</strong> consultas registradas
              </span>
              <div className="flex items-center gap-2">
                {preguntasPendientes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const csvContent =
                        'data:text/csv;charset=utf-8,' +
                        'Fecha,Hora,Docente,Departamento,Pregunta\n' +
                        preguntasPendientes
                          .map(
                            (p) =>
                              `"${p.fecha}","${p.hora}","${p.docente}","${p.departamento}","${p.pregunta.replace(/"/g, '""')}"`
                          )
                          .join('\n')
                      const encodedUri = encodeURI(csvContent)
                      const link = document.createElement('a')
                      link.setAttribute('href', encodedUri)
                      link.setAttribute('download', `dudas_aibot_${Date.now()}.csv`)
                      document.body.appendChild(link)
                      link.click()
                      document.body.removeChild(link)
                    }}
                    className="text-xs font-bold text-[#1B396A] bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    📥 Descargar CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBuzonModal(false)}
                  className="text-xs font-bold bg-[#1B396A] text-white hover:bg-blue-900 px-4 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Input oculto para carga de archivos */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleArchivoSeleccionado}
        accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xlsx,.xls,.docx"
        className="hidden"
      />

      {/* Barra de Entrada de Pregunta */}
      <footer className="bg-white border-t border-slate-200 p-3 sm:p-4 sticky bottom-0 z-10 shadow-lg">
        {archivoAdjunto && (
          <div className="max-w-5xl mx-auto mb-2.5 flex items-center justify-between bg-amber-50/90 border border-amber-200 text-amber-950 rounded-xl px-3.5 py-2 text-xs shadow-2xs">
            <div className="flex items-center gap-2 truncate">
              <span className="text-base">📎</span>
              <span className="font-bold truncate max-w-xs">{archivoAdjunto.nombre}</span>
              <span className="text-slate-500 text-[10px]">({archivoAdjunto.tamanoKB} KB)</span>
              <span className="text-emerald-800 text-[10px] font-bold bg-emerald-100 px-2 py-0.5 rounded-full">
                Documento listo para analizar
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setArchivoAdjunto(null)
                if (fileInputRef.current) fileInputRef.current.value = ''
              }}
              className="text-red-600 hover:text-red-800 font-black ml-2 text-sm cursor-pointer p-1"
              title="Quitar archivo adjunto"
            >
              ✕
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            enviarMensaje()
          }}
          className="max-w-5xl mx-auto flex items-center gap-2"
        >
          <div className="flex-1 flex items-center gap-2 bg-slate-100 focus-within:bg-white border border-slate-300 focus-within:border-[#1B396A] rounded-xl px-3 py-1.5 transition-all focus-within:ring-2 focus-within:ring-[#1B396A]/20">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-1.5 text-slate-500 hover:text-[#1B396A] hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer text-base"
              title="Adjuntar archivo (PDF, Imagen, CSV o Texto) para consultarlo"
            >
              📎
            </button>

            <input
              type="text"
              value={inputTexto}
              onChange={(e) => setInputTexto(e.target.value)}
              placeholder={
                archivoAdjunto
                  ? `Pregunta lo que desees sobre "${archivoAdjunto.nombre}"...`
                  : 'Pregunta sobre convocatorias, constancias, preregistro, tus cursos o adjunta un archivo...'
              }
              className="flex-1 bg-transparent py-2 text-sm focus:outline-none text-slate-800 placeholder:text-slate-400"
              disabled={cargando}
            />

            <BotonDictar
              onTexto={(textoDictado) =>
                setInputTexto((prev) => (prev ? `${prev} ${textoDictado}` : textoDictado))
              }
              className="hover:scale-105"
            />
          </div>

          <button
            type="submit"
            disabled={(!inputTexto.trim() && !archivoAdjunto) || cargando}
            className="bg-[#1B396A] hover:bg-blue-900 disabled:opacity-40 text-white font-bold px-5 py-3 rounded-xl shadow-sm transition-all cursor-pointer flex items-center gap-1.5 text-sm shrink-0"
          >
            <span>Preguntar</span>
            <span>›</span>
          </button>
        </form>

        <div className="max-w-5xl mx-auto mt-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
          <span>AIBot · Instituto Tecnológico de Durango</span>
          <span>TecNM · Actualización Docente</span>
        </div>
      </footer>
    </div>
  )
}
