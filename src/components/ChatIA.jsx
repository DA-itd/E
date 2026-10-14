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

export default function ChatIA({
  docente,
  esAdmin,
  onVolver,
  onIrAInscripcion,
  onIrAHistorial,
  onIrAConstancias,
  onIrAReportes,
  preguntaInicial = '',
}) {
  const [mensajes, setMensajes] = useState([
    {
      id: 'init-1',
      role: 'assistant',
      texto: `¡Hola ${docente?.nombre_completo ? docente.nombre_completo.split(' ')[0] : 'Docente'}! Soy **AIBot**, tu asistente de inteligencia artificial para la comunidad académica del ITD.\n\nPuedo responder tus dudas sobre la base de datos oficial (cursos, fechas, reportes históricos 2022-2026, rezago docente, encuestas y descargas en PDF), así como **cualquier pregunta general** sobre pedagogía, tecnología, planeación docente, redacción o cultura general.\n\n¿En qué te puedo apoyar hoy?`,
      mostrarPowerBI: false,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ])

  const [inputTexto, setInputTexto] = useState('')
  const [cargando, setCargando] = useState(false)
  const [liveData, setLiveData] = useState(null)
  const [deptoFiltroModal, setDeptoFiltroModal] = useState(false)
  const chatFinRef = useRef(null)

  useEffect(() => {
    async function inicializarDatos() {
      const data = await obtenerConocimientoEnVivo()
      setLiveData(data)
    }
    inicializarDatos()
  }, [])

  useEffect(() => {
    if (preguntaInicial && preguntaInicial.trim()) {
      enviarMensaje(preguntaInicial)
    }
  }, [preguntaInicial])

  useEffect(() => {
    chatFinRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes, cargando])

  async function enviarMensaje(textoAEnviar = null) {
    const texto = (textoAEnviar || inputTexto).trim()
    if (!texto || cargando) return

    setInputTexto('')

    const mensajeUsuario = {
      id: `user-${Date.now()}`,
      role: 'user',
      texto,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMensajes((prev) => [...prev, mensajeUsuario])
    setCargando(true)

    try {
      let respuestaFinal = null

      // Intentar primero a través de la ruta del backend /api/chat si está disponible
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [...mensajes, mensajeUsuario].map((m) => ({
              role: m.role,
              content: m.texto,
            })),
            docenteEmail: docente?.email,
          }),
        })

        if (res.ok) {
          const contentType = res.headers.get('content-type')
          if (contentType && contentType.includes('application/json')) {
            const json = await res.json()
            if (json.reply) {
              respuestaFinal = {
                texto: json.reply,
                sugerencias: json.suggestions || [],
                widget: json.widget || null,
              }
            }
          }
        } else {
          // Si el servidor devolvió un mensaje diagnóstico (ej. 400, 500 con json)
          try {
            const errJson = await res.json()
            if (errJson && errJson.reply) {
              respuestaFinal = {
                texto: errJson.reply,
                sugerencias: errJson.suggestions || [],
                widget: null,
              }
            }
          } catch {
            // Ignorar si no es json
          }
        }
      } catch (errApi) {
        // Fallback local instantáneo
        console.warn('Backend API proxy en espera, usando motor de conocimiento ITD:', errApi)
      }

      // Si no hubo respuesta del backend o falló, usar el motor de conocimiento especializado en BD ITD
      if (!respuestaFinal) {
        // Simular pequeño retardo humano como en el stream de Streamlit
        await new Promise((resolve) => setTimeout(resolve, 350))
        const calculada = responderPreguntaBaseDatos(texto, liveData)
        respuestaFinal = {
          texto: calculada.texto,
          sugerencias: calculada.sugerencias || [],
          widget: calculada.widget || null,
          mostrarPowerBI: calculada.tipoRespuesta === 'powerbi' || texto.toLowerCase().includes('powerbi') || texto.toLowerCase().includes('demografi'),
        }
      }

      const mensajeAsistente = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        texto: respuestaFinal.texto,
        sugerencias: respuestaFinal.sugerencias || [],
        widget: respuestaFinal.widget,
        mostrarPowerBI: respuestaFinal.mostrarPowerBI,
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
    { label: '📢 Convocatoria y Cursos', query: '¿Aún no está abierta la nueva convocatoria o aún no hay cursos registrados?' },
    { label: '📅 Fechas de cursos', query: '¿Cuáles son las fechas de los cursos de la convocatoria actual?' },
    { label: '🏢 Cursos por departamento', accion: () => setDeptoFiltroModal(true) },
    { label: '📄 Reporte en PDF (2022-2026)', query: '¿Cómo descargo el reporte de evolución y gráficas en PDF?' },
    { label: '📚 Cursos docente y profesional', query: '¿Cuántos cursos hay de tipo docente y profesional en la base de datos?' },
    { label: '👥 Participación mujeres y hombres', query: '¿Cuántas mujeres y hombres participan en los cursos?' },
    { label: '📋 Participación en encuestas', query: '¿Qué departamento participa más en encuestas de satisfacción?' },
    { label: '🏆 ¿Quién participa más?', query: '¿Qué departamento participa más en cursos?' },
    { label: '⚠️ Docentes sin participar', query: '¿Cuántos docentes no participan en ningún curso?' },
    { label: '📈 Histórico 2022-2026', query: '¿Cuáles son los datos de reportes actuales e históricos de inscripciones?' },
    { label: '📊 Métricas y Demografía', query: 'Muestra la visualización demográfica y métricas docentes' },
    { label: '🌐 Conectar API / Internet', query: '¿Cómo conecto la API de Gemini para responder preguntas generales o del internet?' },
  ]

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col font-sans">
      {/* Encabezado Superior Institucional */}
      <header className="bg-[#1B396A] text-white sticky top-0 z-20 shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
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
                  <span className="bg-emerald-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs">
                    En vivo
                  </span>
                </h1>
                <p className="text-[11px] text-blue-200">
                  Asistente de IA · Consultas Institucionales y Generales ITD
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setMensajes([
                  {
                    id: `init-${Date.now()}`,
                    role: 'assistant',
                    texto: 'Conversación reiniciada. ¿En qué información institucional de la base de datos te puedo apoyar?',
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
                Volver al Menú
              </button>
            )}
          </div>
        </div>
      </header>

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
              className="shrink-0 bg-slate-100 hover:bg-blue-50 text-[#1B396A] hover:text-blue-700 font-semibold px-3 py-1.5 rounded-full border border-slate-200 hover:border-blue-300 transition-all cursor-pointer shadow-2xs"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Contenedor Principal de Mensajes */}
      <main className="max-w-5xl mx-auto w-full flex-1 p-4 sm:p-6 space-y-4">
        {mensajes.map((m) => (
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
                {/* Texto del Mensaje formateado */}
                <div className="whitespace-pre-line font-normal space-y-2">
                  {m.texto.split('\n\n').map((parrafo, i) => (
                    <p key={i} className="leading-relaxed">
                      {parrafo.split('**').map((trozo, j) =>
                        j % 2 === 1 ? <strong key={j} className="font-bold">{trozo}</strong> : trozo
                      )}
                    </p>
                  ))}
                </div>

                {/* Visualización PowerBI si aplica */}
                {m.mostrarPowerBI && (
                  <div className="mt-3 pt-3 border-t border-slate-200">
                    <PowerBIVisualization />
                  </div>
                )}

                {/* Sugerencias contextuales interactivas */}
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

                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
                  {m.role === 'assistant' ? (
                    <BotonEscuchar
                      texto={m.texto.replace(/[*#_•`]/g, '')}
                      className="text-xs bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#1B396A] px-2 py-0.5 rounded-md transition-colors cursor-pointer border border-slate-200 gap-1 flex items-center"
                    />
                  ) : (
                    <span />
                  )}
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
        ))}

        {cargando && (
          <div className="flex items-start gap-2.5 max-w-xl">
            <div className="w-8 h-8 rounded-full bg-[#1B396A] text-white flex items-center justify-center text-sm font-bold shrink-0 shadow-2xs animate-pulse">
              🤖
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-none p-4 shadow-xs flex items-center gap-3 text-slate-600 text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping" />
              <span className="font-medium">Consultando base de datos ITD y generando respuesta...</span>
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
              Elige el departamento para el cual deseas consultar los cursos, instructores y fechas disponibles en la base de datos:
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

      {/* Barra de Entrada de Pregunta */}
      <footer className="bg-white border-t border-slate-200 p-3 sm:p-4 sticky bottom-0 z-10 shadow-lg">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            enviarMensaje()
          }}
          className="max-w-5xl mx-auto flex items-center gap-2"
        >
          <div className="flex-1 flex items-center gap-2 bg-slate-100 focus-within:bg-white border border-slate-300 focus-within:border-[#1B396A] rounded-xl px-3 py-1.5 transition-all focus-within:ring-2 focus-within:ring-[#1B396A]/20">
            <input
              type="text"
              value={inputTexto}
              onChange={(e) => setInputTexto(e.target.value)}
              placeholder="Pregunta sobre cursos, fechas, departamentos, reportes, encuestas, género o rezago..."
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
            disabled={!inputTexto.trim() || cargando}
            className="bg-[#1B396A] hover:bg-blue-900 disabled:opacity-40 text-white font-bold px-5 py-3 rounded-xl shadow-sm transition-all cursor-pointer flex items-center gap-1.5 text-sm shrink-0"
          >
            <span>Preguntar</span>
            <span>›</span>
          </button>
        </form>
        <div className="max-w-5xl mx-auto mt-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
          <span>AIBot v2.2 · Instituto Tecnológico de Durango</span>
          <span>TecNM · Docencia e Innovación</span>
        </div>
      </footer>
    </div>
  )
}
