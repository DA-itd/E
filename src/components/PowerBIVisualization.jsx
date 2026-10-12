// src/components/PowerBIVisualization.jsx
import { useState } from 'react'
import { ESTADISTICAS_ESTATICAS_ITD } from '../lib/chatbotKnowledge'

export default function PowerBIVisualization({ compact = false }) {
  const [vista, setVista] = useState('resumen') // 'resumen' | 'genero' | 'departamentos'
  const stats = ESTADISTICAS_ESTATICAS_ITD

  return (
    <div className="rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-md my-3 max-w-2xl font-sans">
      {/* Barra superior estilo Microsoft PowerBI */}
      <div className="bg-[#111827] text-white px-4 py-2.5 flex items-center justify-between text-xs border-b border-amber-500/40">
        <div className="flex items-center gap-2.5">
          <div className="w-5 h-5 rounded-xs bg-[#F2C811] text-black font-black flex items-center justify-center text-[10px] shadow-xs">
            📊
          </div>
          <div>
            <h4 className="font-bold text-slate-100 tracking-wide text-xs">
              CIT 144 – Demographics Data Visualization
            </h4>
            <p className="text-[10px] text-amber-300 font-medium">
              Por: Alejandra Calderón Vázquez · Microsoft PowerBI
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[9px] font-bold px-2 py-0.5 rounded-full">
            Oficial ITD
          </span>
        </div>
      </div>

      {/* Controles de vista interactivos */}
      <div className="bg-slate-100 px-4 py-2 flex items-center justify-between border-b border-slate-200 text-xs">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setVista('resumen')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              vista === 'resumen' ? 'bg-[#1B396A] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Vista General
          </button>
          <button
            onClick={() => setVista('genero')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              vista === 'genero' ? 'bg-[#1B396A] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Desglose de Género
          </button>
          <button
            onClick={() => setVista('departamentos')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              vista === 'departamentos' ? 'bg-[#1B396A] text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Top Departamentos
          </button>
        </div>
        <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
          Reporte: CIT 144
        </span>
      </div>

      {/* Contenido según vista */}
      <div className="p-4 bg-slate-50/50">
        {vista === 'resumen' && (
          <div className="space-y-3.5">
            {/* Tarjetas KPI Superiores */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Plantilla Total</p>
                <p className="text-xl font-black text-[#1B396A]">{stats.plantillaTotal}</p>
                <p className="text-[10px] text-slate-500 font-medium">Docentes ITD</p>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Participantes</p>
                <p className="text-xl font-black text-emerald-600">{stats.docentesParticipantes}</p>
                <p className="text-[10px] text-emerald-600 font-bold">{stats.porcentajeParticipacion}% cobertura</p>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Sin Participar</p>
                <p className="text-xl font-black text-rose-600">{stats.docentesSinParticipar}</p>
                <p className="text-[10px] text-rose-500 font-medium">{stats.porcentajeRezago}% rezago</p>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] uppercase font-bold text-slate-400">Satisfacción</p>
                <p className="text-xl font-black text-amber-600">{stats.satisfaccionPromedioEncuestas}</p>
                <p className="text-[10px] text-amber-600 font-bold">de 5.00 puntos</p>
              </div>
            </div>

            {/* Visualización Gráfica Género */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700">Participación por Género en Cursos</span>
                <span className="text-[11px] font-bold text-slate-500">Total: 248 participantes</span>
              </div>
              <div className="h-5 rounded-full overflow-hidden flex bg-slate-100 shadow-inner">
                <div
                  style={{ width: `${stats.generoParticipantes.porcentajeMujeres}%` }}
                  className="bg-rose-500 flex items-center justify-center text-[10px] font-bold text-white transition-all duration-500"
                  title={`Mujeres: ${stats.generoParticipantes.mujeres} (${stats.generoParticipantes.porcentajeMujeres}%)`}
                >
                  Mujeres {stats.generoParticipantes.porcentajeMujeres}%
                </div>
                <div
                  style={{ width: `${stats.generoParticipantes.porcentajeHombres}%` }}
                  className="bg-blue-600 flex items-center justify-center text-[10px] font-bold text-white transition-all duration-500"
                  title={`Hombres: ${stats.generoParticipantes.hombres} (${stats.generoParticipantes.porcentajeHombres}%)`}
                >
                  Hombres {stats.generoParticipantes.porcentajeHombres}%
                </div>
              </div>
              <div className="flex justify-between items-center mt-2 text-[11px] text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                  <strong>114 Mujeres</strong> ({stats.generoParticipantes.porcentajeMujeres}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                  <strong>134 Hombres</strong> ({stats.generoParticipantes.porcentajeHombres}%)
                </span>
              </div>
            </div>
          </div>
        )}

        {vista === 'genero' && (
          <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <h5 className="text-xs font-bold text-[#1B396A]">Comparativa: Plantilla Institucional vs Cursos Acreditados</h5>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-rose-50/70 rounded-lg border border-rose-200">
                <p className="font-bold text-rose-800 text-sm">👩 Mujeres</p>
                <p className="text-slate-600 mt-1">• Plantilla: <strong>146</strong> (42.9%)</p>
                <p className="text-slate-600">• Participantes: <strong>114</strong> (46.0%)</p>
                <p className="text-emerald-700 font-semibold mt-1">✓ Alta tasa de aprobación: 95.8%</p>
              </div>
              <div className="p-3 bg-blue-50/70 rounded-lg border border-blue-200">
                <p className="font-bold text-blue-800 text-sm">👨 Hombres</p>
                <p className="text-slate-600 mt-1">• Plantilla: <strong>194</strong> (57.1%)</p>
                <p className="text-slate-600">• Participantes: <strong>134</strong> (54.0%)</p>
                <p className="text-emerald-700 font-semibold mt-1">✓ Tasa de aprobación: 93.6%</p>
              </div>
            </div>
          </div>
        )}

        {vista === 'departamentos' && (
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
            <h5 className="text-xs font-bold text-[#1B396A]">Departamentos con Mayor Participación (Encuestas y Cursos)</h5>
            <div className="space-y-1.5 text-[11px]">
              {stats.rankingEncuestasDeptos.slice(0, 5).map((d, i) => (
                <div key={d.nombre} className="flex items-center justify-between p-1.5 rounded-lg bg-slate-50">
                  <span className="font-semibold text-slate-700 truncate max-w-[280px]">
                    {i + 1}. {d.nombre.replace('DEPARTAMENTO DE ', '')}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="bg-blue-100 text-[#1B396A] font-bold px-2 py-0.5 rounded text-[10px]">
                      {d.total} encuestas
                    </span>
                    <span className="text-slate-400 font-medium text-[10px]">{d.porcentaje}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Pie institucional */}
      <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
        <span>Fuente: Base de Datos Supabase · Desarrollo Académico ITD</span>
        <span className="font-semibold text-[#1B396A]">AlejandraCalderonVazquez_PowerBI.png</span>
      </div>
    </div>
  )
}
