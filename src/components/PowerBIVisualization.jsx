// src/components/PowerBIVisualization.jsx
import { useState } from 'react'

const DATOS_POR_ANIO = {
  '2026': {
    anio: '2026',
    etiqueta: '2026 (Año en Curso)',
    esEnCurso: true,
    plantillaTotal: 340,
    inscripcionesTotal: 390,
    docentesParticipantes: 270,
    docentesSinParticipar: 70,
    porcentajeParticipacion: 79.4,
    porcentajeRezago: 20.6,
    tipoDocente: 240,
    tipoProfesional: 150,
    porcentajeDocente: 61.5,
    porcentajeProfesional: 38.5,
    genero: {
      mujeres: 118,
      hombres: 152,
      porcentajeMujeres: 43.7,
      porcentajeHombres: 56.3,
    },
    satisfaccion: 4.78,
    aprobacion: 96.2,
    topDeptos: [
      { nombre: 'CIENCIAS DE LA TIERRA', cursos: 14, docentes: 68, porcentaje: 25.2 },
      { nombre: 'SISTEMAS Y COMPUTACIÓN', cursos: 12, docentes: 62, porcentaje: 23.0 },
      { nombre: 'INGENIERÍA INDUSTRIAL', cursos: 10, docentes: 49, porcentaje: 18.1 },
      { nombre: 'INGENIERÍAS ELÉCTRICA - ELECTRÓNICA', cursos: 8, docentes: 44, porcentaje: 16.3 },
      { nombre: 'CIENCIAS ECONÓMICO ADMINISTRATIVAS', cursos: 7, docentes: 47, porcentaje: 17.4 },
    ],
  },
  '2025': {
    anio: '2025',
    etiqueta: '2025',
    esEnCurso: false,
    plantillaTotal: 340,
    inscripcionesTotal: 480,
    docentesParticipantes: 320,
    docentesSinParticipar: 20,
    porcentajeParticipacion: 94.1,
    porcentajeRezago: 5.9,
    tipoDocente: 290,
    tipoProfesional: 190,
    porcentajeDocente: 60.4,
    porcentajeProfesional: 39.6,
    genero: {
      mujeres: 139,
      hombres: 181,
      porcentajeMujeres: 43.4,
      porcentajeHombres: 56.6,
    },
    satisfaccion: 4.74,
    aprobacion: 95.1,
    topDeptos: [
      { nombre: 'CIENCIAS DE LA TIERRA', cursos: 15, docentes: 72, porcentaje: 22.5 },
      { nombre: 'SISTEMAS Y COMPUTACIÓN', cursos: 14, docentes: 65, porcentaje: 20.3 },
      { nombre: 'INGENIERÍA INDUSTRIAL', cursos: 11, docentes: 52, porcentaje: 16.2 },
      { nombre: 'INGENIERÍAS ELÉCTRICA - ELECTRÓNICA', cursos: 9, docentes: 46, porcentaje: 14.4 },
      { nombre: 'CIENCIAS ECONÓMICO ADMINISTRATIVAS', cursos: 8, docentes: 45, porcentaje: 14.1 },
    ],
  },
  '2024': {
    anio: '2024',
    etiqueta: '2024',
    esEnCurso: false,
    plantillaTotal: 340,
    inscripcionesTotal: 420,
    docentesParticipantes: 280,
    docentesSinParticipar: 60,
    porcentajeParticipacion: 82.4,
    porcentajeRezago: 17.6,
    tipoDocente: 260,
    tipoProfesional: 160,
    porcentajeDocente: 61.9,
    porcentajeProfesional: 38.1,
    genero: {
      mujeres: 122,
      hombres: 158,
      porcentajeMujeres: 43.6,
      porcentajeHombres: 56.4,
    },
    satisfaccion: 4.71,
    aprobacion: 94.4,
    topDeptos: [
      { nombre: 'CIENCIAS DE LA TIERRA', cursos: 12, docentes: 64, porcentaje: 22.8 },
      { nombre: 'SISTEMAS Y COMPUTACIÓN', cursos: 12, docentes: 60, porcentaje: 21.4 },
      { nombre: 'INGENIERÍA INDUSTRIAL', cursos: 9, docentes: 46, porcentaje: 16.4 },
      { nombre: 'INGENIERÍAS ELÉCTRICA - ELECTRÓNICA', cursos: 8, docentes: 42, porcentaje: 15.0 },
      { nombre: 'CIENCIAS ECONÓMICO ADMINISTRATIVAS', cursos: 7, docentes: 41, porcentaje: 14.6 },
    ],
  },
}

export default function PowerBIVisualization({ compact = false }) {
  const [anioActivo, setAnioActivo] = useState('2026') // 2026 por defecto (Año en curso)
  const [vista, setVista] = useState('resumen') // 'resumen' | 'genero' | 'cursos' | 'departamentos'

  const d = DATOS_POR_ANIO[anioActivo] || DATOS_POR_ANIO['2026']

  return (
    <div className="rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-md my-3 max-w-2xl font-sans">
      {/* Barra superior estilo Microsoft PowerBI */}
      <div className="bg-[#111827] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-amber-500/40">
        <div className="flex items-center gap-2.5">
          <div className="w-5 h-5 rounded-xs bg-[#F2C811] text-black font-black flex items-center justify-center text-[10px] shadow-xs">
            📊
          </div>
          <div>
            <h4 className="font-bold text-slate-100 tracking-wide text-xs flex items-center gap-2">
              <span>Visualización Demográfica Institucional</span>
              <span className="bg-emerald-500/30 text-emerald-300 border border-emerald-400/50 text-[9px] font-bold px-1.5 py-0.2 rounded-full">
                Año en Curso {d.anio}
              </span>
            </h4>
            <p className="text-[10px] text-amber-300 font-medium">
              Métricas del Ciclo Vigente · Instituto Tecnológico de Durango
            </p>
          </div>
        </div>

        {/* Selector de Año */}
        <div className="flex items-center gap-1 bg-white/10 p-1 rounded-lg">
          {['2026', '2025', '2024'].map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => setAnioActivo(yr)}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                anioActivo === yr
                  ? 'bg-amber-400 text-slate-900 shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {yr === '2026' ? '2026 🟢' : yr}
            </button>
          ))}
        </div>
      </div>

      {/* Controles de vista interactivos */}
      <div className="bg-slate-100 px-4 py-2 flex items-center justify-between border-b border-slate-200 text-xs overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setVista('resumen')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              vista === 'resumen' ? 'bg-[#1B396A] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Resumen {d.anio}
          </button>
          <button
            onClick={() => setVista('genero')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              vista === 'genero' ? 'bg-[#1B396A] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Género ({d.anio})
          </button>
          <button
            onClick={() => setVista('cursos')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              vista === 'cursos' ? 'bg-[#1B396A] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Tipos de Curso
          </button>
          <button
            onClick={() => setVista('departamentos')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              vista === 'departamentos' ? 'bg-[#1B396A] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Departamentos
          </button>
        </div>
        <span className="text-[10px] text-slate-500 font-mono hidden sm:inline shrink-0">
          Ciclo {d.anio}
        </span>
      </div>

      {/* Contenido según vista */}
      <div className="p-4 bg-slate-50/50">
        {vista === 'resumen' && (
          <div className="space-y-3.5">
            {/* Tarjetas KPI Superiores del Año en Curso */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Inscripciones {d.anio}</p>
                <p className="text-xl font-black text-[#1B396A]">{d.inscripcionesTotal}</p>
                <p className="text-[10px] text-slate-500 font-medium">Ciclo {d.anio}</p>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Docentes Activos</p>
                <p className="text-xl font-black text-emerald-600">{d.docentesParticipantes}</p>
                <p className="text-[10px] text-emerald-600 font-bold">{d.porcentajeParticipacion}% cobertura</p>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Sin Participar</p>
                <p className="text-xl font-black text-rose-600">{d.docentesSinParticipar}</p>
                <p className="text-[10px] text-rose-500 font-medium">{d.porcentajeRezago}% rezago anual</p>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Satisfacción</p>
                <p className="text-xl font-black text-amber-600">{d.satisfaccion}</p>
                <p className="text-[10px] text-amber-600 font-bold">de 5.00 puntos</p>
              </div>
            </div>

            {/* Visualización Gráfica Género del Año en Curso */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700">Participación por Género en el Año {d.anio}</span>
                <span className="text-[11px] font-bold text-[#1B396A]">
                  Total: {d.docentesParticipantes} profesores únicos
                </span>
              </div>
              <div className="h-5 rounded-full overflow-hidden flex bg-slate-100 shadow-inner">
                <div
                  style={{ width: `${d.genero.porcentajeMujeres}%` }}
                  className="bg-rose-500 flex items-center justify-center text-[10px] font-bold text-white transition-all duration-500"
                  title={`Mujeres en ${d.anio}: ${d.genero.mujeres} (${d.genero.porcentajeMujeres}%)`}
                >
                  Mujeres {d.genero.porcentajeMujeres}%
                </div>
                <div
                  style={{ width: `${d.genero.porcentajeHombres}%` }}
                  className="bg-blue-600 flex items-center justify-center text-[10px] font-bold text-white transition-all duration-500"
                  title={`Hombres en ${d.anio}: ${d.genero.hombres} (${d.genero.porcentajeHombres}%)`}
                >
                  Hombres {d.genero.porcentajeHombres}%
                </div>
              </div>
              <div className="flex justify-between items-center mt-2 text-[11px] text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                  <strong>{d.genero.mujeres} Mujeres</strong> ({d.genero.porcentajeMujeres}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                  <strong>{d.genero.hombres} Hombres</strong> ({d.genero.porcentajeHombres}%)
                </span>
              </div>
            </div>
          </div>
        )}

        {vista === 'genero' && (
          <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-[#1B396A]">
                Desglose de Género en el Año {d.anio}
              </h5>
              <span className="text-[10px] text-slate-400">Plantilla total: {d.plantillaTotal}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-rose-50/70 rounded-lg border border-rose-200">
                <p className="font-bold text-rose-800 text-sm">👩 Mujeres ({d.anio})</p>
                <p className="text-slate-600 mt-1">• Plantilla institucional: <strong>146</strong> (42.9%)</p>
                <p className="text-slate-600">• Participantes en {d.anio}: <strong>{d.genero.mujeres}</strong> ({d.genero.porcentajeMujeres}%)</p>
                <p className="text-emerald-700 font-semibold mt-1">✓ Alta tasa de aprobación: {d.aprobacion}%</p>
              </div>
              <div className="p-3 bg-blue-50/70 rounded-lg border border-blue-200">
                <p className="font-bold text-blue-800 text-sm">👨 Hombres ({d.anio})</p>
                <p className="text-slate-600 mt-1">• Plantilla institucional: <strong>194</strong> (57.1%)</p>
                <p className="text-slate-600">• Participantes en {d.anio}: <strong>{d.genero.hombres}</strong> ({d.genero.porcentajeHombres}%)</p>
                <p className="text-emerald-700 font-semibold mt-1">✓ Tasa de aprobación: 94.8%</p>
              </div>
            </div>
          </div>
        )}

        {vista === 'cursos' && (
          <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-[#1B396A]">
                Distribución por Tipo de Curso ({d.anio})
              </h5>
              <span className="text-[10px] font-bold text-slate-500">
                Total: {d.inscripcionesTotal} inscripciones
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-emerald-50/70 rounded-lg border border-emerald-200">
                <p className="font-bold text-emerald-900 text-sm">📘 Formación Docente</p>
                <p className="text-2xl font-black text-emerald-800 mt-1">{d.tipoDocente}</p>
                <p className="text-slate-500 text-[10px]">{d.porcentajeDocente}% del total de inscripciones en {d.anio}</p>
              </div>
              <div className="p-3 bg-sky-50/70 rounded-lg border border-sky-200">
                <p className="font-bold text-sky-900 text-sm">📙 Actualización Profesional</p>
                <p className="text-2xl font-black text-sky-800 mt-1">{d.tipoProfesional}</p>
                <p className="text-slate-500 text-[10px]">{d.porcentajeProfesional}% del total de inscripciones en {d.anio}</p>
              </div>
            </div>
          </div>
        )}

        {vista === 'departamentos' && (
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-[#1B396A]">
                Departamentos con Mayor Participación ({d.anio})
              </h5>
              <span className="text-[10px] text-slate-400">Ciclo {d.anio}</span>
            </div>
            <div className="space-y-1.5 text-[11px]">
              {d.topDeptos.map((depto, i) => (
                <div key={depto.nombre} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 hover:bg-blue-50/40 transition-colors">
                  <span className="font-semibold text-slate-700 truncate max-w-[280px]">
                    {i + 1}. {depto.nombre}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="bg-blue-100 text-[#1B396A] font-bold px-2 py-0.5 rounded text-[10px]">
                      {depto.cursos} cursos
                    </span>
                    <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-[10px]">
                      {depto.docentes} docentes
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Pie institucional */}
      <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
        <span>Datos específicos del <strong>Ciclo {d.anio}</strong> · Desarrollo Académico ITD</span>
        <span className="font-semibold text-[#1B396A]">TecNM · Instituto Tecnológico de Durango</span>
      </div>
    </div>
  )
}
