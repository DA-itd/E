import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const TRIMESTRES_INFO = [
  { id: '1', label: 'Trimestre 1 (Enero - Marzo)', meses: ['ENERO', 'FEBRERO', 'MARZO'] },
  { id: '2', label: 'Trimestre 2 (Abril - Junio)', meses: ['ABRIL', 'MAYO', 'JUNIO'] },
  { id: '3', label: 'Trimestre 3 (Julio - Septiembre)', meses: ['JULIO', 'AGOSTO', 'SEPTIEMBRE'] },
  { id: '4', label: 'Trimestre 4 (Octubre - Diciembre)', meses: ['OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'] },
]

function normalizar(texto = '') {
  return String(texto || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function inferirTrimestreTexto(fechaTexto = '') {
  const txt = normalizar(fechaTexto)
  if (!txt) return ''

  let mejorTrimestre = ''
  let menorIndice = Infinity

  for (const t of TRIMESTRES_INFO) {
    for (const mes of t.meses) {
      const idx = txt.indexOf(mes)
      if (idx !== -1 && idx < menorIndice) {
        menorIndice = idx
        mejorTrimestre = t.id
      }
    }
  }
  return mejorTrimestre
}

async function traerCursosAnioPaginado(anio) {
  let todos = []
  let desde = 0
  const paso = 1000
  while (true) {
    const { data, error } = await supabase
      .from('inscripciones_historial')
      .select('folio_curso, curso, fecha_curso_texto')
      .eq('anio', Number(anio))
      .range(desde, desde + paso - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    todos = todos.concat(data)
    if (data.length < paso) break
    desde += paso
  }
  return todos
}

export default function AdminAsistenciaHistorial() {
  const [anios, setAnios] = useState([])
  const [anioSel, setAnioSel] = useState('')
  const [cursosAnio, setCursosAnio] = useState([]) // [{folio_curso, curso, fecha_curso_texto, trimestre}]
  const [trimestreSel, setTrimestreSel] = useState('') // '' = no elegido, 'TODOS' = todo el año, '1'..'4'
  const [folioCursoSel, setFolioCursoSel] = useState('')
  const [inscritos, setInscritos] = useState([])
  const [cargandoCursos, setCargandoCursos] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [guardandoId, setGuardandoId] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    cargarAnios()
  }, [])

  useEffect(() => {
    setTrimestreSel('')
    setCursosAnio([])
    setFolioCursoSel('')
    setInscritos([])
    setErrorMsg('')
    if (anioSel) cargarCursosDeAnio(anioSel)
  }, [anioSel])

  useEffect(() => {
    setFolioCursoSel('')
    setInscritos([])
    setErrorMsg('')
  }, [trimestreSel])

  useEffect(() => {
    if (folioCursoSel && anioSel) cargarInscritos(anioSel, folioCursoSel)
    else setInscritos([])
  }, [folioCursoSel, anioSel])

  async function cargarAnios() {
    setErrorMsg('')
    const { data, error } = await supabase.rpc('historial_anios')
    if (!error && data && data.length > 0) {
      setAnios(data.map((r) => r.anio).sort((a, b) => Number(b) - Number(a)))
      return
    }
    // Respaldo si el RPC no está disponible
    const { data: rows, error: err2 } = await supabase
      .from('inscripciones_historial')
      .select('anio')
    if (err2) {
      setErrorMsg('No se pudieron cargar los años del historial: ' + err2.message)
      return
    }
    const unicos = [...new Set((rows || []).map((r) => r.anio).filter(Boolean))].sort(
      (a, b) => Number(b) - Number(a)
    )
    setAnios(unicos)
  }

  async function cargarCursosDeAnio(anio) {
    setCargandoCursos(true)
    setErrorMsg('')
    try {
      const rows = await traerCursosAnioPaginado(anio)
      const mapa = new Map()
      for (const r of rows) {
        const folio = String(r.folio_curso || '').trim()
        const nombre = String(r.curso || '').trim()
        const clave = folio || `SIN_FOLIO::${normalizar(nombre)}`
        if (!clave) continue
        if (!mapa.has(clave)) {
          mapa.set(clave, {
            folio_curso: folio,
            curso: nombre,
            fecha_curso_texto: r.fecha_curso_texto || '',
            trimestre: inferirTrimestreTexto(r.fecha_curso_texto || ''),
          })
        } else {
          const existente = mapa.get(clave)
          if (!existente.fecha_curso_texto && r.fecha_curso_texto) {
            existente.fecha_curso_texto = r.fecha_curso_texto
            existente.trimestre = inferirTrimestreTexto(r.fecha_curso_texto)
          }
        }
      }
      const lista = [...mapa.values()]
        .filter((c) => c.folio_curso)
        .sort(
          (a, b) =>
            a.folio_curso.localeCompare(b.folio_curso, 'es') ||
            a.curso.localeCompare(b.curso, 'es')
        )
      setCursosAnio(lista)
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudieron consultar los cursos de ese año: ' + err.message)
      setCursosAnio([])
    } finally {
      setCargandoCursos(false)
    }
  }

  const trimestresDisponibles = useMemo(() => {
    const presentes = new Set(cursosAnio.map((c) => c.trimestre).filter(Boolean))
    return TRIMESTRES_INFO.filter((t) => presentes.has(t.id))
  }, [cursosAnio])

  const cursosFiltrados = useMemo(() => {
    if (!trimestreSel) return []
    if (trimestreSel === 'TODOS') return cursosAnio
    return cursosAnio.filter((c) => c.trimestre === trimestreSel)
  }, [cursosAnio, trimestreSel])

  async function cargarInscritos(anio, folioCurso) {
    setCargando(true)
    setErrorMsg('')
    const { data, error } = await supabase
      .from('inscripciones_historial')
      .select('*')
      .eq('anio', Number(anio))
      .eq('folio_curso', folioCurso)
      .order('nombre_completo')

    if (error) {
      setErrorMsg('No se pudieron cargar los participantes: ' + error.message)
      setInscritos([])
      setCargando(false)
      return
    }

    // Deduplicar registros exactos conservando todos los IDs para mantenerlos sincronizados al guardar
    const mapa = new Map()
    for (const row of data || []) {
      const clave =
        normalizar(row.curp) ||
        String(row.email || '').toLowerCase().trim() ||
        normalizar(row.nombre_completo)
      if (!clave) {
        mapa.set(`id_${row.id}`, { ...row, _ids: [row.id] })
        continue
      }
      if (!mapa.has(clave)) {
        mapa.set(clave, { ...row, _ids: [row.id] })
      } else {
        mapa.get(clave)._ids.push(row.id)
      }
    }

    setInscritos([...mapa.values()])
    setCargando(false)
  }

  async function marcarAsistencia(ins, valor) {
    setGuardandoId(ins.id)
    setErrorMsg('')
    const ids = ins._ids && ins._ids.length > 0 ? ins._ids : [ins.id]
    const { error } = await supabase
      .from('inscripciones_historial')
      .update({ asistencia_aprobada: valor })
      .in('id', ids)
    if (!error) {
      setInscritos((prev) =>
        prev.map((i) => (i.id === ins.id ? { ...i, asistencia_aprobada: valor } : i))
      )
    } else {
      setErrorMsg('No se pudo guardar el cambio: ' + error.message)
    }
    setGuardandoId(null)
  }

  const cursoSeleccionado = cursosFiltrados.find((c) => c.folio_curso === folioCursoSel)

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <h2 className="font-display text-xl font-semibold text-itd-navy mb-1">
        Asistencia de Periodos Anteriores
      </h2>
      <p className="text-sm text-itd-navyDark/60 mb-6">
        Ajusta la asistencia de convocatorias ya cerradas y archivadas (por ejemplo, ante un
        reclamo entre un docente y el instructor). Esto edita directamente el historial, no la
        convocatoria activa.
      </p>

      <div className="grid sm:grid-cols-3 gap-4 mb-2">
        <div>
          <label className="block text-sm font-medium text-itd-navyDark/80 mb-1">Año</label>
          <select
            value={anioSel}
            onChange={(e) => setAnioSel(e.target.value)}
            className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
          >
            <option value="">-- Selecciona --</option>
            {anios.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-itd-navyDark/80 mb-1">
            Trimestre / Periodo
          </label>
          <select
            value={trimestreSel}
            onChange={(e) => setTrimestreSel(e.target.value)}
            disabled={!anioSel || cargandoCursos}
            className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white disabled:opacity-50"
          >
            <option value="">
              {cargandoCursos ? 'Cargando trimestres…' : '-- Selecciona --'}
            </option>
            {cursosAnio.length > 0 && <option value="TODOS">Todo el año</option>}
            {trimestresDisponibles.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-itd-navyDark/80 mb-1">Curso</label>
          <select
            value={folioCursoSel}
            onChange={(e) => setFolioCursoSel(e.target.value)}
            disabled={!trimestreSel}
            className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white disabled:opacity-50"
          >
            <option value="">-- Selecciona --</option>
            {cursosFiltrados.map((c) => (
              <option key={c.folio_curso} value={c.folio_curso}>
                {c.folio_curso} · {c.curso}
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMsg && (
        <div className="my-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {cursoSeleccionado && (
        <p className="text-xs text-itd-navyDark/50 mb-4">{cursoSeleccionado.fecha_curso_texto}</p>
      )}

      {cargando ? (
        <p className="text-center text-itd-navyDark/50 py-8">Cargando…</p>
      ) : folioCursoSel && !errorMsg && inscritos.length === 0 ? (
        <p className="text-center text-itd-navyDark/50 py-8">No hay registros para este curso.</p>
      ) : (
        <div className="space-y-2">
          {inscritos.map((ins) => {
            const estadoNorm = String(ins.estado || 'activo').toLowerCase().trim()
            const esCancelado = estadoNorm === 'cancelado' || estadoNorm === 'baja'
            const asisNorm = normalizar(String(ins.asistencia_aprobada ?? ''))
            const esAprobada = asisNorm === 'SI' || asisNorm === 'TRUE' || ins.asistencia_aprobada === true
            const esNoAprobada = asisNorm === 'NO' || asisNorm === 'FALSE' || ins.asistencia_aprobada === false

            return (
              <div
                key={ins.id}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                  esCancelado ? 'border-gray-100 bg-gray-50 opacity-50' : 'border-itd-navy/10'
                }`}
              >
                <div>
                  <p className="text-sm font-medium text-itd-navyDark">
                    {ins.nombre_completo}
                    {esCancelado && (
                      <span className="ml-2 text-xs text-itd-guinda font-normal">(canceló)</span>
                    )}
                  </p>
                  <p className="text-xs text-itd-navyDark/50">
                    {ins.departamento} · Folio {ins.folio_personal}
                  </p>
                </div>

                {!esCancelado && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => marcarAsistencia(ins, 'Sí')}
                      disabled={guardandoId === ins.id}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                        esAprobada
                          ? 'bg-green-600 text-white border-green-600'
                          : 'border-green-600/30 text-green-700 hover:bg-green-50'
                      }`}
                    >
                      Activo
                    </button>
                    <button
                      onClick={() => marcarAsistencia(ins, 'No')}
                      disabled={guardandoId === ins.id}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                        esNoAprobada
                          ? 'bg-itd-guinda text-white border-itd-guinda'
                          : 'border-itd-guinda/30 text-itd-guinda hover:bg-itd-guinda/5'
                      }`}
                    >
                      No Activo
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
