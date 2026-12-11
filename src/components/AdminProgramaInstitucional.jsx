// src/components/AdminProgramaInstitucional.jsx
// Pestaña de Administración: genera el "Programa Institucional de
// Formación y Actualización Docente y Profesional" (ITD-AD-PO-04-02)
// a partir de los cursos ya aprobados, filtrando por Periodo 1,
// Periodo 2 o ambos, en PDF o Word.

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { descargarProgramaPDF, descargarProgramaWord } from '../lib/programaInstitucional'
import { formatearRangoFechasTitulo } from '../lib/formatoFechas'
import {
  buscarPreregistroPorCurso,
  esPeriodoExtemporaneo,
  normalizarSemanaPeriodo,
} from '../lib/preregistroCursoMatch'

const ORDEN_PERIODOS = ['PERIODO_1', 'PERIODO_2', 'Extemporáneo']

export default function AdminProgramaInstitucional() {
  const [convocatorias, setConvocatorias] = useState([])
  const [convocatoriaId, setConvocatoriaId] = useState('')
  const [periodos, setPeriodos] = useState(['PERIODO_1']) // puede incluir ambos
  const [cursos, setCursos] = useState(null) // null = no generado aún
  const [cargando, setCargando] = useState(false)
  const [generando, setGenerando] = useState('') // '' | 'pdf' | 'word'
  const [error, setError] = useState('')

  useEffect(() => { cargarConvocatorias() }, [])

  async function cargarConvocatorias() {
    const { data } = await supabase
      .from('convocatorias')
      .select('*')
      .order('fecha_inicio', { ascending: false })
    setConvocatorias(data || [])
    if (data && data.length > 0) setConvocatoriaId(data[0].id)
  }

  function alternarPeriodo(p) {
    setPeriodos((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]))
  }

  const convocatoria = convocatorias.find((c) => c.id === convocatoriaId)

  function tituloSeccionPeriodo(p) {
    if (esPeriodoExtemporaneo(p)) return 'CURSOS EXTEMPORÁNEOS (DIRIGIDOS)'
    const num = p === 'PERIODO_1' ? 1 : 2
    if (!convocatoria) return `PERIODO ${num}`
    const ini = p === 'PERIODO_1' ? convocatoria.periodo1_inicio : convocatoria.periodo2_inicio
    const fin = p === 'PERIODO_1' ? convocatoria.periodo1_fin : convocatoria.periodo2_fin
    const rango = formatearRangoFechasTitulo(ini, fin)
    return rango ? `PERIODO ${num}: ${rango}` : `PERIODO ${num}`
  }

  function etiquetaCheckboxPeriodo(p) {
    if (esPeriodoExtemporaneo(p)) return 'Extemporáneo (dirigidos)'
    const num = p === 'PERIODO_1' ? 1 : 2
    if (!convocatoria) return `Periodo ${num}`
    const ini = p === 'PERIODO_1' ? convocatoria.periodo1_inicio : convocatoria.periodo2_inicio
    const fin = p === 'PERIODO_1' ? convocatoria.periodo1_fin : convocatoria.periodo2_fin
    const rango = formatearRangoFechasTitulo(ini, fin)
    return rango ? `Periodo ${num} (${rango})` : `Periodo ${num}`
  }

  async function buscarCursos() {
    if (!convocatoriaId || periodos.length === 0) return
    setCargando(true)
    setError('')
    setCursos(null)
    const [{ data, error: err }, { data: preregData }] = await Promise.all([
      supabase
        .from('cursos')
        .select('*')
        .eq('convocatoria_id', convocatoriaId)
        .in('status', ['activo', 'borrador'])
        .order('nombre'),
      supabase
        .from('preregistro_cursos')
        .select('*, docentes(nombre_completo)')
        .order('created_at', { ascending: false })
        .limit(2000),
    ])
    setCargando(false)
    if (err) {
      setError('No se pudo consultar: ' + err.message)
      return
    }
    const preregistros = preregData || []
    const filtrados = (data || [])
      .filter((c) => {
        const sem = normalizarSemanaPeriodo(c.semana || '')
        return periodos.includes(sem)
      })
      .map((c) => {
        const lugarActual = String(c.lugar || '').trim()
        const esPlaceholder =
          !lugarActual || /^(por definir|por confirmar|pendiente)$/i.test(lugarActual)
        if (!esPlaceholder) return c

        const prereg = buscarPreregistroPorCurso(c, preregistros)
        const lugarPrereg = String(prereg?.lugar || '').trim()
        const modalidadPrereg = String(prereg?.modalidad || c.modalidad || '').trim()
        const lugarResuelto =
          lugarPrereg || (modalidadPrereg.toLowerCase() === 'virtual' ? 'VIRTUAL' : lugarActual)
        return { ...c, lugar: lugarResuelto }
      })
    setCursos(filtrados)
  }

  const secciones = useMemo(() => {
    if (!cursos || cursos.length === 0) return []
    return ORDEN_PERIODOS.filter((p) => periodos.includes(p))
      .map((p) => ({
        id: p,
        titulo: tituloSeccionPeriodo(p),
        cursos: cursos.filter((c) => normalizarSemanaPeriodo(c.semana || '') === p),
      }))
      .filter((sec) => sec.cursos.length > 0)
  }, [cursos, periodos, convocatoria])

  function tituloProgramaPrincipal() {
    if (convocatoria) {
      const nom = String(convocatoria.nombre || '').trim()
      const anio = String(convocatoria.anio || '').trim()
      return anio && !nom.includes(anio) ? `${nom} ${anio}` : nom
    }
    return ORDEN_PERIODOS.filter((p) => periodos.includes(p)).map(tituloSeccionPeriodo).join(' · ')
  }

  async function generar(formato) {
    if (!cursos || cursos.length === 0) return
    setGenerando(formato)
    try {
      const titulo = tituloProgramaPrincipal()
      if (formato === 'pdf') await descargarProgramaPDF(cursos, titulo, secciones)
      else await descargarProgramaWord(cursos, titulo, secciones)
    } catch (e) {
      setError('No se pudo generar el documento: ' + e.message)
    } finally {
      setGenerando('')
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 p-6">
      <h2 className="font-display text-xl font-semibold text-itd-navy">Programa Institucional</h2>
      <p className="text-sm text-itd-navyDark/60 mt-1 mb-5">
        Genera el Programa Institucional de Formación (ITD-AD-PO-04-02) con los cursos ya
        aprobados de un periodo, ambos periodos, en PDF o Word.
      </p>

      {error && <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm mb-4">❌ {error}</div>}

      <div className="grid sm:grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-sm font-medium mb-1">Convocatoria</label>
          <select
            value={convocatoriaId}
            onChange={(e) => { setConvocatoriaId(e.target.value); setCursos(null) }}
            className="w-full rounded-lg border p-2 text-sm"
          >
            {convocatorias.map((c) => (
              <option key={c.id} value={c.id}>{c.nombre} · {c.anio}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Periodo(s)</label>
          <div className="flex flex-wrap gap-4 pt-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={periodos.includes('PERIODO_1')} onChange={() => { alternarPeriodo('PERIODO_1'); setCursos(null) }} />
              {etiquetaCheckboxPeriodo('PERIODO_1')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={periodos.includes('PERIODO_2')} onChange={() => { alternarPeriodo('PERIODO_2'); setCursos(null) }} />
              {etiquetaCheckboxPeriodo('PERIODO_2')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={periodos.includes('Extemporáneo')} onChange={() => { alternarPeriodo('Extemporáneo'); setCursos(null) }} />
              Extemporáneo (dirigidos)
            </label>
          </div>
        </div>
      </div>

      <button
        onClick={buscarCursos}
        disabled={!convocatoriaId || periodos.length === 0 || cargando}
        className="px-5 py-2 rounded-lg bg-itd-navy text-white text-sm font-semibold disabled:opacity-50"
      >
        {cargando ? 'Buscando…' : 'Buscar cursos'}
      </button>

      {cursos !== null && (
        <div className="mt-5">
          {cursos.length === 0 ? (
            <p className="text-sm text-itd-navyDark/60">
              No hay cursos aprobados para los periodos seleccionados en esta convocatoria.
            </p>
          ) : (
            <>
              <p className="text-sm text-itd-navyDark/70 mb-3">
                <strong>{cursos.length}</strong> curso(s) encontrados en{' '}
                <strong>{secciones.length}</strong> bloque(s):
              </p>
              <div className="space-y-3 mb-4 max-h-56 overflow-y-auto pr-1">
                {secciones.map((sec) => (
                  <div key={sec.id} className="rounded-lg border border-itd-navy/10 bg-itd-sand/30 p-2.5">
                    <p className="text-xs font-semibold text-itd-navy mb-1">
                      {sec.titulo} ({sec.cursos.length})
                    </p>
                    <ul className="text-xs text-itd-navyDark/65 space-y-0.5">
                      {sec.cursos.map((c) => (
                        <li key={c.id}>
                          • {c.nombre}
                          {c.folio ? ` (${c.folio})` : ''}
                          {c.lugar ? ` · Lugar: ${c.lugar}` : ''}
                          {!c.objetivo && ' — (sin objetivo capturado)'}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => generar('pdf')}
                  disabled={generando !== ''}
                  className="px-5 py-2.5 rounded-lg bg-itd-navy text-white text-sm font-semibold hover:bg-itd-navyDark disabled:opacity-50"
                >
                  {generando === 'pdf' ? 'Generando…' : '📄 Descargar PDF'}
                </button>
                <button
                  onClick={() => generar('word')}
                  disabled={generando !== ''}
                  className="px-5 py-2.5 rounded-lg border border-itd-navy/30 text-itd-navy text-sm font-semibold hover:bg-itd-sand disabled:opacity-50"
                >
                  {generando === 'word' ? 'Generando…' : '📝 Descargar Word'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
