import { useState, useEffect, useMemo } from 'react'
import { obtenerPadronInscritos, CAMPOS_PADRON_INSCRITOS } from '../lib/reportes'
import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { dibujarEncabezadoPDF, opcionesTablaMembrete } from '../lib/pdfEncabezado'

const ANIO_ACTUAL = new Date().getFullYear()
const ANIOS = Array.from({ length: 6 }, (_, i) => ANIO_ACTUAL - i)
const NOMBRES_TRIMESTRE = {
  1: 'Enero',
  2: 'Junio',
  3: 'Agosto',
  4: 'Octubre - Diciembre',
}

export default function AdminDescargaBaseDatos() {
  const [anio, setAnio] = useState(String(ANIO_ACTUAL))
  const [periodo, setPeriodo] = useState('todos') // 'todos' | '1' | '2' | '3' | '4'
  const [departamento, setDepartamento] = useState('')
  const [estado, setEstado] = useState('todos') // 'todos' | 'activo' | 'cancelado'
  const [busqueda, setBusqueda] = useState('')
  const [registros, setRegistros] = useState([])
  const [cargando, setCargando] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    cargarPadron()
  }, [anio, periodo])

  async function cargarPadron() {
    setCargando(true)
    setErrorMsg('')
    try {
      const lista = await obtenerPadronInscritos({
        anio,
        periodo,
        incluirCancelados: true,
      })
      setRegistros(lista)
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudo cargar la base de datos de inscritos: ' + (err.message || 'Error desconocido'))
    } finally {
      setCargando(false)
    }
  }

  const departamentos = useMemo(() => {
    const s = new Set(registros.map((r) => r.Departamento).filter(Boolean))
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'))
  }, [registros])

  const registrosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return registros.filter((r) => {
      if (departamento && r.Departamento !== departamento) return false
      if (estado !== 'todos' && String(r.Estado).toLowerCase() !== estado) return false
      if (q) {
        const coincide =
          (r.NombreCompleto || '').toLowerCase().includes(q) ||
          (r.Curp || '').toLowerCase().includes(q) ||
          (r.Email || '').toLowerCase().includes(q) ||
          (r['Folio personal'] || '').toLowerCase().includes(q) ||
          (r.Curso || '').toLowerCase().includes(q) ||
          String(r.Id_Curso || '').toLowerCase().includes(q)
        if (!coincide) return false
      }
      return true
    })
  }, [registros, departamento, estado, busqueda])

  function sufijoArchivo() {
    const a = anio === 'todos' ? 'TodosAnios' : anio
    const p = periodo === 'todos' ? 'TodosPeriodos' : `T${periodo}`
    const d = departamento
      ? `_${departamento.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 25)}`
      : '_TodosDeptos'
    return `${a}_${p}${d}`
  }

  function descargarExcel() {
    if (registrosFiltrados.length === 0) return
    const filasLimpias = registrosFiltrados.map((row) => {
      const obj = {}
      for (const col of CAMPOS_PADRON_INSCRITOS) obj[col] = row[col] ?? ''
      return obj
    })
    const ws = XLSX.utils.json_to_sheet(filasLimpias, { header: CAMPOS_PADRON_INSCRITOS })
    ws['!cols'] = [
      { wch: 20 }, { wch: 20 }, { wch: 34 }, { wch: 20 }, { wch: 30 },
      { wch: 10 }, { wch: 36 }, { wch: 18 }, { wch: 44 }, { wch: 30 },
      { wch: 24 }, { wch: 20 }, { wch: 8 },  { wch: 14 }, { wch: 12 },
      { wch: 10 }, { wch: 15 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Personal Inscrito')
    XLSX.writeFile(wb, `Base_Datos_Inscritos_${sufijoArchivo()}.xlsx`)
  }

  function descargarCSV() {
    if (registrosFiltrados.length === 0) return
    const escapar = (val) => {
      const str = String(val ?? '')
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
    }
    const lineas = [
      CAMPOS_PADRON_INSCRITOS.map(escapar).join(','),
      ...registrosFiltrados.map((row) =>
        CAMPOS_PADRON_INSCRITOS.map((col) => escapar(row[col])).join(',')
      ),
    ]
    const blob = new Blob(['\uFEFF' + lineas.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Base_Datos_Inscritos_${sufijoArchivo()}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  async function descargarPDF() {
    if (registrosFiltrados.length === 0) return
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'legal' })
    const anioMembrete = anio === 'todos' ? ANIO_ACTUAL : Number(anio)
    const descPeriodo =
      periodo === 'todos'
        ? 'Todos los periodos'
        : `Trimestre ${periodo} (${NOMBRES_TRIMESTRE[Number(periodo)] || ''})`
    const descDepto = departamento || 'Todos los departamentos'

    const startY = await dibujarEncabezadoPDF(
      doc,
      'BASE DE DATOS DE PERSONAL INSCRITO A CURSOS DE ACTUALIZACIÓN DOCENTE',
      [
        `Año: ${anio === 'todos' ? 'Todos' : anio} · Periodo: ${descPeriodo} · Departamento: ${descDepto}`,
        `Total de registros: ${registrosFiltrados.length} · Emisión: ${new Date().toLocaleDateString('es-MX')}`,
      ],
      anioMembrete
    )

    const optsMembrete = opcionesTablaMembrete(doc)

    autoTable(doc, {
      startY,
      ...optsMembrete,
      margin: {
        ...optsMembrete.margin,
        left: 6,
        right: 6,
      },
      head: [CAMPOS_PADRON_INSCRITOS],
      body: registrosFiltrados.map((row) =>
        CAMPOS_PADRON_INSCRITOS.map((col) => String(row[col] ?? ''))
      ),
      styles: {
        fontSize: 5.2,
        cellPadding: 1.1,
        overflow: 'linebreak',
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [27, 57, 106],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 5.2,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    })

    doc.save(`Base_Datos_Inscritos_${sufijoArchivo()}.pdf`)
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span className="text-xs font-bold text-slate-500 tracking-wide uppercase">
              Módulo de Administración
            </span>
          </div>
          <h2 className="text-2xl font-bold text-itd-navy">
            Descarga Base de Datos de Inscritos
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Exporta el padrón de personal inscrito a los cursos de actualización docente en Excel, CSV o PDF por año, periodo y departamento.
          </p>
        </div>

        <button
          type="button"
          onClick={cargarPadron}
          disabled={cargando}
          className="self-start sm:self-auto rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2 text-xs font-bold cursor-pointer transition disabled:opacity-50"
        >
          {cargando ? '⏳ Cargando…' : '🔄 Actualizar datos'}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm flex items-center gap-2">
          <span>⚠️</span>
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Año</label>
            <select
              value={anio}
              onChange={(e) => setAnio(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="todos">Todos los años</option>
              {ANIOS.map((a) => (
                <option key={a} value={String(a)}>{a}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Periodo</label>
            <select
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="todos">Todo el año</option>
              <option value="1">Trimestre 1 (Enero)</option>
              <option value="2">Trimestre 2 (Junio)</option>
              <option value="3">Trimestre 3 (Agosto)</option>
              <option value="4">Trimestre 4 (Oct - Dic)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Departamento</label>
            <select
              value={departamento}
              onChange={(e) => setDepartamento(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="">Todos los departamentos ({departamentos.length})</option>
              {departamentos.map((dep) => (
                <option key={dep} value={dep}>{dep}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Estado</label>
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="todos">Todos</option>
              <option value="activo">Solo Activos</option>
              <option value="cancelado">Solo Cancelados</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Buscar</label>
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre, CURP, folio, curso…"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
          <span className="text-xs font-bold text-itd-navy bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg">
            {cargando
              ? 'Consultando inscripciones…'
              : `${registrosFiltrados.length} registro(s) encontrados`}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={descargarExcel}
              disabled={cargando || registrosFiltrados.length === 0}
              className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-4 py-2 text-xs font-bold cursor-pointer shadow-xs transition disabled:opacity-50"
            >
              📊 Descargar Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={descargarCSV}
              disabled={cargando || registrosFiltrados.length === 0}
              className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-bold cursor-pointer shadow-xs transition disabled:opacity-50"
            >
              🧾 Descargar CSV (.csv)
            </button>
            <button
              type="button"
              onClick={descargarPDF}
              disabled={cargando || registrosFiltrados.length === 0}
              className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-4 py-2 text-xs font-bold cursor-pointer shadow-xs transition disabled:opacity-50"
            >
              📄 Descargar PDF (.pdf)
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[560px] overflow-y-auto rounded-xl border border-slate-200">
        <table className="w-full text-[11px] border-collapse whitespace-nowrap">
          <thead className="sticky top-0 bg-[#1B396A] text-white">
            <tr>
              {CAMPOS_PADRON_INSCRITOS.map((col) => (
                <th key={col} className="py-2.5 px-2.5 text-left font-bold">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {cargando ? (
              <tr>
                <td colSpan={CAMPOS_PADRON_INSCRITOS.length} className="py-10 text-center text-slate-400">
                  Cargando base de datos de inscritos…
                </td>
              </tr>
            ) : registrosFiltrados.length === 0 ? (
              <tr>
                <td colSpan={CAMPOS_PADRON_INSCRITOS.length} className="py-10 text-center text-slate-400">
                  No hay inscripciones para los filtros seleccionados.
                </td>
              </tr>
            ) : (
              registrosFiltrados.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50">
                  {CAMPOS_PADRON_INSCRITOS.map((col) => (
                    <td key={col} className="py-1.5 px-2.5 text-slate-700">
                      {row[col] !== '' && row[col] !== null && row[col] !== undefined ? row[col] : '—'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
