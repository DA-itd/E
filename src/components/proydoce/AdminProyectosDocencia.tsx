import React, { useEffect, useState } from 'react';
import { supabase, DOMINIO_PERMITIDO } from '../../lib/supabaseClient';
import GenerarListaAsistencia from './GenerarListaAsistencia';

export const DEPARTAMENTOS_ITD = [
  'DEPARTAMENTO DE CIENCIAS BÁSICAS',
  'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS',
  'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA',
  'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL',
  'DEPARTAMENTO DE METAL-MECÁNICA',
  'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA',
  'DEPARTAMENTO DE SISTEMAS Y COMPUTACION',
  'DEPARTAMENTO DE CIENCIAS DE LA TIERRA',
  'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION',
  'DEPARTAMENTO DESARROLLO ACADÉMICO',
];

// Normalización profunda de texto para comparar departamentos de cualquier año
// Ignora mayúsculas, minúsculas, acentos, diéresis, guiones, espacios y prefijos como "departamento", "depto", "division"
export function normalizarTexto(txt: string = ''): string {
  return txt
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Quita acentos y tildes (á->a, é->e, etc.)
    .replace(/departamento\s+de\s+/gi, '')
    .replace(/depto\.?\s+de\s+/gi, '')
    .replace(/depto\.?\s+/gi, '')
    .replace(/departamento\s+/gi, '')
    .replace(/division\s+de\s+/gi, '')
    .replace(/coordinacion\s+de\s+/gi, '')
    .replace(/ing\.?\s+/gi, 'ingenieria ')
    .replace(/ingenierias/gi, 'ingenieria')
    .replace(/[^a-z0-9]/g, '') // Elimina signos, guiones y espacios
    .trim();
}

export function coincideDepartamento(deptoCurso: string = '', deptoUsuario: string = ''): boolean {
  if (!deptoCurso || !deptoUsuario) return false;
  const n1 = normalizarTexto(deptoCurso);
  const n2 = normalizarTexto(deptoUsuario);
  if (!n1 || !n2) return false;
  return n1 === n2 || n1.includes(n2) || n2.includes(n1);
}

// Determinar el periodo actual según la fecha del sistema (Enero, Junio o Agosto)
// Los periodos intersemestrales de capacitación son en Enero, Junio/Julio y Agosto.
// En los meses regulares de clases (septiembre-diciembre y febrero-mayo), los cursos del periodo anterior están cerrados.
export function obtenerPeriodoActual(): {
  mes: 'Enero' | 'Junio' | 'Agosto' | null;
  nombre: string;
  anio: number;
  esPeriodoCerrado: boolean;
  nombrePeriodoAnterior: string;
  proximoPeriodo: string;
} {
  const ahora = new Date();
  const mesNum = ahora.getMonth() + 1; // 1 a 12
  const anio = ahora.getFullYear();

  if (mesNum === 1) {
    return {
      mes: 'Enero',
      nombre: `Periodo Enero ${anio}`,
      anio,
      esPeriodoCerrado: false,
      nombrePeriodoAnterior: `Agosto ${anio - 1}`,
      proximoPeriodo: `Junio ${anio}`,
    };
  } else if (mesNum >= 6 && mesNum <= 7) {
    return {
      mes: 'Junio',
      nombre: `Periodo Junio ${anio}`,
      anio,
      esPeriodoCerrado: false,
      nombrePeriodoAnterior: `Enero ${anio}`,
      proximoPeriodo: `Agosto ${anio}`,
    };
  } else if (mesNum === 8) {
    return {
      mes: 'Agosto',
      nombre: `Periodo Agosto ${anio}`,
      anio,
      esPeriodoCerrado: false,
      nombrePeriodoAnterior: `Junio ${anio}`,
      proximoPeriodo: `Enero ${anio + 1}`,
    };
  } else if (mesNum >= 9 && mesNum <= 12) {
    return {
      mes: null,
      nombre: `Periodo Agosto ${anio} (Cerrado)`,
      anio,
      esPeriodoCerrado: true,
      nombrePeriodoAnterior: `Agosto ${anio}`,
      proximoPeriodo: `Enero ${anio + 1}`,
    };
  } else {
    // Meses 2 a 5 (Febrero a Mayo)
    return {
      mes: null,
      nombre: `Periodo Enero ${anio} (Cerrado)`,
      anio,
      esPeriodoCerrado: true,
      nombrePeriodoAnterior: `Enero ${anio}`,
      proximoPeriodo: `Junio ${anio}`,
    };
  }
}

// Evaluar si un curso pertenece a un mes / periodo específico.
export function coincidePeriodoCurso(c: any, mesFiltro: string, anioFiltro?: number): boolean {
  if (!mesFiltro || mesFiltro === 'todos') return true;
  const mesStr = mesFiltro.toLowerCase();
  const mesNum = mesFiltro === 'Enero' ? 1 : mesFiltro === 'Junio' ? 6 : mesFiltro === 'Agosto' ? 8 : 0;

  const matchConvMes = c.convocatorias?.mes === mesNum || c.convocatorias?.nombre?.toLowerCase().includes(mesStr);
  const matchSemana = c.semana?.toLowerCase().includes(mesStr);
  const matchNombre = c.nombre?.toLowerCase().includes(mesStr);
  const matchPeriodo = c.periodo?.toLowerCase().includes(mesStr);
  const matchFecha = c.fecha_inicio?.toLowerCase().includes(mesStr);

  const coincideMes = Boolean(matchConvMes || matchSemana || matchNombre || matchPeriodo || matchFecha);
  if (!coincideMes) return false;

  if (anioFiltro) {
    const anioConv = c.convocatorias?.anio;
    const coincideAnio =
      anioConv === anioFiltro ||
      Boolean(c.fecha_inicio && c.fecha_inicio.includes(String(anioFiltro))) ||
      Boolean(c.folio && c.folio.includes(String(anioFiltro)));
    if (!coincideAnio) return false;
  }

  return true;
}

export interface AdminProyectosDocenciaProps {
  key?: React.Key;
  userEmail?: string;
  esAdminGlobal?: boolean;
  departamentoFijo?: string;
  onCrearNuevoCurso?: () => void;
}

export default function AdminProyectosDocencia({
  userEmail = 'coord_actualizaciondocente@itdurango.edu.mx',
  esAdminGlobal = true,
  departamentoFijo = '',
  onCrearNuevoCurso,
}: AdminProyectosDocenciaProps = {}) {
  const [seccionActiva, setSeccionActiva] = useState<'cursos' | 'permisos_deptos'>('cursos');
  const [modoVista, setModoVista] = useState<'activos' | 'historial'>('activos');
  const [cursos, setCursos] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Permisos Departamentales persistidos en Supabase
  const [permisosDeptos, setPermisosDeptos] = useState<any[]>([]);
  const [usuariosLocalesPendientes, setUsuariosLocalesPendientes] = useState<any[]>([]);
  const [nuevoEmail, setNuevoEmail] = useState('');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoDepto, setNuevoDepto] = useState(DEPARTAMENTOS_ITD[0]);
  const [mensajeExito, setMensajeExito] = useState('');
  const [guardandoPermiso, setGuardandoPermiso] = useState(false);

  // 1. Detección de Usuario de Departamento vs Administrador Global
  const permisoUsuarioActivo = permisosDeptos.find(
    (p) => p.email?.trim().toLowerCase() === userEmail?.trim().toLowerCase() && p.activo !== false
  );
  const deptoAsignado = departamentoFijo || permisoUsuarioActivo?.departamento || '';
  const esUsuarioDepto = Boolean(deptoAsignado && !esAdminGlobal);

  // Periodo actual detectado dinámicamente
  const periodoActual = obtenerPeriodoActual();

  // 2. Generador dinámico de Años: del 2022 al año actual
  const anioActual = new Date().getFullYear();
  const aniosDisponibles: number[] = [];
  for (let y = 2022; y <= Math.max(anioActual, 2026); y++) {
    aniosDisponibles.push(y);
  }

  // Filtros (Para Administradores y para Historial)
  const [anioSeleccionado, setAnioSeleccionado] = useState<string>('todos');
  const [mesSeleccionado, setMesSeleccionado] = useState<string>('todos');
  const [departamentoFiltro, setDepartamentoFiltro] = useState<string>('todos');
  const [busqueda, setBusqueda] = useState('');

  // Modal para formato oficial y exportación (PDF / Excel)
  const [cursoParaLista, setCursoParaLista] = useState<any>(null);
  const [mostrarListaAsistencia, setMostrarListaAsistencia] = useState(false);

  useEffect(() => {
    cargarCursosReales();
    cargarPermisos();
  }, [userEmail]);

  // Carga directa de Supabase
  async function cargarCursosReales() {
    setCargando(true);
    setErrorMsg('');
    try {
      const { data, error } = await supabase
        .from('cursos')
        .select('*, convocatorias(*), inscripciones(*)')
        .order('id', { ascending: false });

      if (error) throw error;
      setCursos(data || []);
    } catch (err) {
      console.error('Error al cargar cursos:', err);
      setErrorMsg('No se pudieron consultar los cursos en la base de datos.');
    } finally {
      setCargando(false);
    }
  }

  // Carga de permisos desde Supabase (+ detección de registros previos en localStorage)
  async function cargarPermisos() {
    try {
      const { data, error } = await supabase
        .from('proyectos_docencia_usuarios')
        .select('*')
        .order('creado_el', { ascending: false });

      if (error) throw error;
      const listaBD = data || [];
      setPermisosDeptos(listaBD);

      try {
        const raw = localStorage.getItem('itd_permisos_departamentos');
        if (raw) {
          const locales = JSON.parse(raw);
          const emailsBD = new Set(listaBD.map((u: any) => u.email?.trim().toLowerCase()));
          const faltantes = locales.filter(
            (u: any) => u.email && !emailsBD.has(u.email.trim().toLowerCase())
          );
          setUsuariosLocalesPendientes(faltantes);
        } else {
          setUsuariosLocalesPendientes([]);
        }
      } catch {
        setUsuariosLocalesPendientes([]);
      }
    } catch (e) {
      console.error('Error al leer permisos desde Supabase:', e);
    }
  }

  async function handleMigrarLocales() {
    if (usuariosLocalesPendientes.length === 0) return;
    setGuardandoPermiso(true);
    setMensajeExito('');
    try {
      const filas = usuariosLocalesPendientes.map((u) => ({
        email: u.email.trim().toLowerCase(),
        nombre_completo: (u.nombre_completo || '').trim().toUpperCase(),
        departamento: u.departamento,
        rol: 'JEFE_DEPARTAMENTO',
        activo: true,
      }));

      const { error } = await supabase
        .from('proyectos_docencia_usuarios')
        .upsert(filas, { onConflict: 'email' });

      if (error) throw error;

      setMensajeExito(`Se sincronizaron ${filas.length} usuario(s) a la base de datos.`);
      setUsuariosLocalesPendientes([]);
      await cargarPermisos();
    } catch (err) {
      console.error('Error al migrar usuarios a Supabase:', err);
      alert('No se pudieron sincronizar los usuarios locales a Supabase.');
    } finally {
      setGuardandoPermiso(false);
    }
  }

  async function handleGuardarPermiso(e: React.FormEvent) {
    e.preventDefault();
    setMensajeExito('');
    const emailLimpo = nuevoEmail.trim().toLowerCase();
    if (!emailLimpo.endsWith(`@${DOMINIO_PERMITIDO}`)) {
      alert(`El correo debe pertenecer al dominio oficial institucional: @${DOMINIO_PERMITIDO}`);
      return;
    }
    if (!nuevoNombre.trim()) {
      alert('Por favor ingrese el nombre completo del responsable o jefe de departamento.');
      return;
    }

    setGuardandoPermiso(true);
    try {
      const { data, error } = await supabase
        .from('proyectos_docencia_usuarios')
        .upsert(
          {
            email: emailLimpo,
            nombre_completo: nuevoNombre.trim().toUpperCase(),
            departamento: nuevoDepto,
            rol: 'JEFE_DEPARTAMENTO',
            activo: true,
          },
          { onConflict: 'email' }
        )
        .select()
        .single();

      if (error) throw error;

      const filtrados = permisosDeptos.filter((p) => p.email?.toLowerCase() !== emailLimpo);
      setPermisosDeptos([data, ...filtrados]);
      setMensajeExito(`Acceso autorizado para ${nuevoNombre.trim()} (${nuevoDepto})`);
      setNuevoEmail('');
      setNuevoNombre('');
    } catch (err) {
      console.error('Error al guardar permiso en Supabase:', err);
      alert('No se pudo registrar el usuario en Supabase.');
    } finally {
      setGuardandoPermiso(false);
    }
  }

  async function handleEliminarPermiso(id: string | number, nombre: string) {
    if (!confirm(`¿Dar de baja el acceso a las listas de asistencia para ${nombre}?`)) return;
    try {
      const { error } = await supabase
        .from('proyectos_docencia_usuarios')
        .delete()
        .eq('id', id);

      if (error) throw error;

      setPermisosDeptos((prev) => prev.filter((p) => p.id !== id));
      setMensajeExito(`Acceso revocado a ${nombre}`);
    } catch (err) {
      console.error('Error al eliminar permiso en Supabase:', err);
      alert('No se pudo dar de baja el acceso en Supabase.');
    }
  }

  // Función para determinar si un curso pertenece a un periodo en curso / activo
  function esCursoActivo(c: any): boolean {
    const conv = c.convocatorias;
    // Si la convocatoria no existe o está marcada como no activa
    if (!conv || conv.activo === false) return false;

    // Si el periodo del ciclo actual ya cerró (por ejemplo, Septiembre y el curso es de Agosto):
    if (periodoActual.esPeriodoCerrado) {
      const esDePeriodoConcluido =
        conv.mes === 8 ||
        conv.nombre?.toLowerCase().includes('agosto') ||
        c.periodo?.toLowerCase().includes('agosto') ||
        c.semana?.toLowerCase().includes('agosto');
      if (esDePeriodoConcluido) return false;
    }

    // Si la fecha de fin de la convocatoria ya pasó
    const hoy = new Date().toISOString().slice(0, 10);
    if (conv.fecha_fin && conv.fecha_fin < hoy) return false;

    // Si el curso tiene estatus inactivo o cerrado
    if (c.status === 'inactivo' || c.estado === 'cerrado' || c.estado === 'concluido') {
      return false;
    }

    return true;
  }

  // Para usuarios departamentales, restringir primero al departamento asignado
  // para que los contadores y la vista vacía reflejen únicamente su departamento.
  const cursosPorRol =
    esUsuarioDepto && deptoAsignado
      ? cursos.filter((c) => coincideDepartamento(c.departamento, deptoAsignado))
      : cursos;

  // Separación clara entre cursos activos del periodo actual e historial de periodos cerrados
  const cursosActivos = cursosPorRol.filter((c) => esCursoActivo(c));
  const cursosHistorial = cursosPorRol.filter((c) => !esCursoActivo(c));

  const baseCursos = modoVista === 'activos' ? cursosActivos : cursosHistorial;

  // Filtrado reactivo de cursos según la vista seleccionada
  const cursosFiltrados = baseCursos.filter((c) => {
    // REGLA PARA USUARIOS DADOS DE ALTA (JEFES / DEPARTAMENTOS):
    if (esUsuarioDepto && deptoAsignado) {
      if (!coincideDepartamento(c.departamento, deptoAsignado)) {
        return false;
      }
      if (modoVista === 'activos' && periodoActual.mes) {
        if (!coincidePeriodoCurso(c, periodoActual.mes, periodoActual.anio)) {
          return false;
        }
      }
      if (busqueda.trim() !== '') {
        const q = busqueda.toLowerCase().trim();
        const matchNombre = c.nombre?.toLowerCase().includes(q);
        const matchFolio = c.folio?.toLowerCase().includes(q);
        const matchInstructor = c.instructor?.toLowerCase().includes(q);
        if (!matchNombre && !matchFolio && !matchInstructor) {
          return false;
        }
      }
      return true;
    }

    // REGLA PARA ADMINISTRADOR GLOBAL:
    if (departamentoFiltro !== 'todos') {
      if (!coincideDepartamento(c.departamento, departamentoFiltro)) return false;
    }

    if (anioSeleccionado !== 'todos') {
      const anioNum = parseInt(anioSeleccionado, 10);
      const anioConv = c.convocatorias?.anio;
      const matchFecha = c.fecha_inicio && c.fecha_inicio.includes(String(anioNum));
      const matchPeriodo = c.periodo && c.periodo.includes(String(anioNum));
      const matchFolio = c.folio && c.folio.includes(String(anioNum));
      const matchSemana = c.semana && c.semana.includes(String(anioNum));
      if (anioConv !== anioNum && !matchFecha && !matchPeriodo && !matchFolio && !matchSemana) {
        return false;
      }
    }

    if (mesSeleccionado !== 'todos') {
      if (!coincidePeriodoCurso(c, mesSeleccionado)) {
        return false;
      }
    }

    if (busqueda.trim() !== '') {
      const q = busqueda.toLowerCase().trim();
      const matchNombre = c.nombre?.toLowerCase().includes(q);
      const matchFolio = c.folio?.toLowerCase().includes(q);
      const matchInstructor = c.instructor?.toLowerCase().includes(q);
      if (!matchNombre && !matchFolio && !matchInstructor) {
        return false;
      }
    }

    return true;
  });

  function abrirFormato(curso: any) {
    if (!curso || !curso.id) {
      alert('El curso no tiene un ID válido. Contacta al administrador.');
      return;
    }
    setCursoParaLista(curso);
    setMostrarListaAsistencia(true);
  }

  return (
    <div className="space-y-6">
      {/* HEADER DEL MÓDULO */}
      <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-xl font-semibold text-itd-navy">
                {esUsuarioDepto ? 'Listas de Asistencia Oficiales' : 'Proyectos de Docencia y Listas de Asistencia'}
              </h2>
              {esUsuarioDepto && (
                <span className="bg-emerald-100 text-emerald-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-300">
                  Acceso Departamental
                </span>
              )}
            </div>
            <p className="text-sm text-itd-navyDark/60 mt-1">
              {esUsuarioDepto ? (
                <span>
                  Departamento: <strong className="text-itd-navy font-bold">{deptoAsignado}</strong> · Estado: <strong className="text-amber-700 font-bold">{periodoActual.esPeriodoCerrado ? 'Periodo Cerrado' : periodoActual.nombre}</strong>
                </span>
              ) : (
                'Consulta de cursos, emisión del Formato Oficial ITD-AD-FO-8 Rev. 1 y gestión de personal autorizado.'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={cargarCursosReales}
              className="rounded-lg bg-itd-sand/60 border border-itd-navy/20 text-itd-navy px-3 py-2 text-xs font-semibold hover:bg-itd-sand transition-colors"
              title="Recargar cursos"
            >
              🔄 Actualizar
            </button>

            {esAdminGlobal && (
              <div className="inline-flex rounded-lg border border-itd-navy/20 p-0.5 bg-itd-sand/30">
                <button
                  onClick={() => setSeccionActiva('cursos')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                    seccionActiva === 'cursos'
                      ? 'bg-itd-navy text-white shadow-xs'
                      : 'text-itd-navyDark/70 hover:text-itd-navy'
                  }`}
                >
                  📋 Cursos y Listas
                </button>
                <button
                  onClick={() => setSeccionActiva('permisos_deptos')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                    seccionActiva === 'permisos_deptos'
                      ? 'bg-itd-navy text-white shadow-xs'
                      : 'text-itd-navyDark/70 hover:text-itd-navy'
                  }`}
                >
                  👥 Dar de Alta Usuarios
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECCIÓN 1: CURSOS Y LISTAS DE ASISTENCIA */}
      {seccionActiva === 'cursos' && (
        <div className="space-y-4">
          {/* BARRA DE NAVEGACIÓN ENTRE CURSOS ACTIVOS E HISTORIAL CERRADO */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white rounded-2xl border border-itd-navy/10 p-4 shadow-xs">
            <div className="inline-flex rounded-xl border border-slate-200 p-1 bg-slate-100 text-xs font-semibold">
              <button
                onClick={() => setModoVista('activos')}
                className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-2 ${
                  modoVista === 'activos'
                    ? 'bg-white text-itd-navy shadow-xs font-bold'
                    : 'text-slate-600 hover:text-itd-navy'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    cursosActivos.length > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                ></span>
                <span>Cursos Activos ({cursosActivos.length})</span>
              </button>
              <button
                onClick={() => setModoVista('historial')}
                className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-2 ${
                  modoVista === 'historial'
                    ? 'bg-itd-navy text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-itd-navy'
                }`}
              >
                <span>📂</span>
                <span>Historial de Cursos Cerrados ({cursosHistorial.length})</span>
              </button>
            </div>

            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-amber-500"></span>
              <span>
                Periodo {periodoActual.nombrePeriodoAnterior}: <strong className="text-amber-800">Cerrado</strong> · Próximo periodo: <strong className="text-itd-navy font-bold">{periodoActual.proximoPeriodo}</strong>
              </span>
            </div>
          </div>

          {/* MENSAJE EXCLUSIVO PARA USUARIOS DE DEPARTAMENTO SI ESTÁN EN CURSOS ACTIVOS */}
          {esUsuarioDepto && modoVista === 'activos' && cursosActivos.length === 0 && !cargando && (
            <div className="bg-white rounded-3xl border border-amber-200/80 bg-gradient-to-b from-white to-amber-50/20 shadow-sm p-8 sm:p-12 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-3xl shadow-xs">
                🏢
              </div>

              <div className="max-w-lg mx-auto space-y-2">
                <span className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200">
                  {deptoAsignado}
                </span>
                <h3 className="text-xl font-bold text-itd-navy">
                  No hay cursos activos en este momento
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  El periodo de capacitación docente de <strong>Agosto {periodoActual.anio}</strong> ha finalizado y se encuentra formalmente cerrado. Actualmente no hay cursos activos para este departamento.
                </p>
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 space-y-1">
                  <p>
                    📅 <strong>Próximo periodo de formación:</strong> {periodoActual.proximoPeriodo}.
                  </p>
                  <p className="text-slate-500">
                    Las listas de asistencia del nuevo periodo estarán disponibles en cuanto inicie la convocatoria oficial.
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={() => setModoVista('historial')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-itd-navy hover:bg-itd-navyDark text-white text-xs font-bold transition shadow-sm"
                >
                  <span>📂</span>
                  <span>Ver histórico de cursos cerrados de su departamento ({periodoActual.nombrePeriodoAnterior})</span>
                </button>
              </div>
            </div>
          )}

          {/* VISTA PARA USUARIOS DE DEPARTAMENTO CUANDO ESTÁN EN HISTORIAL */}
          {esUsuarioDepto && modoVista === 'historial' && (
            <div
              className="rounded-2xl p-5 sm:p-6 shadow-md"
              style={{
                background: 'linear-gradient(to right, #1e3a5f, #1e1b4b)',
                border: '1px solid #1e3a8a',
                color: '#ffffff',
              }}
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="text-xs font-semibold px-2.5 py-0.5 rounded-full"
                      style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff' }}
                    >
                      🏢 {deptoAsignado}
                    </span>
                    <span
                      className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                      style={{ background: '#f59e0b', color: '#1e1b4b' }}
                    >
                      📂 Historial (Periodo {periodoActual.nombrePeriodoAnterior} Concluido)
                    </span>
                  </div>
                  <h3 className="text-lg font-bold tracking-tight" style={{ color: '#ffffff' }}>
                    Archivo de Listas de Asistencia (Periodos Cerrados)
                  </h3>
                  <p className="text-xs" style={{ color: '#bfdbfe' }}>
                    Se muestran los cursos concluidos pertenecientes a su departamento para descargar o reimprimir el formato oficial en PDF o Excel.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2 shrink-0">
                  <div className="relative w-full sm:w-60">
                    <input
                      type="text"
                      value={busqueda}
                      onChange={(e) => setBusqueda(e.target.value)}
                      placeholder="Buscar curso o instructor…"
                      className="w-full rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2"
                      style={{
                        background: 'rgba(255,255,255,0.1)',
                        border: '1px solid rgba(255,255,255,0.2)',
                        color: '#ffffff',
                      }}
                    />
                    {busqueda && (
                      <button
                        onClick={() => setBusqueda('')}
                        className="absolute right-2.5 top-2 text-xs hover:opacity-100"
                        style={{ color: 'rgba(255,255,255,0.7)' }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => setModoVista('activos')}
                    className="px-3 py-2 rounded-xl text-xs font-bold transition shadow-xs whitespace-nowrap"
                    style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff' }}
                  >
                    ⬅ Cursos Activos
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* VISTA PARA ADMINISTRADOR GLOBAL EN MODO HISTORIAL O BARRA DE FILTROS */}
          {!esUsuarioDepto && modoVista === 'historial' && (
            <div className="rounded-2xl p-4 bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-itd-navy/10 text-itd-navy flex items-center justify-center text-xl shrink-0">
                  📂
                </div>
                <div>
                  <h4 className="text-sm font-bold text-itd-navy">
                    Archivo e Historial de Cursos (Periodos Cerrados)
                  </h4>
                  <p className="text-xs text-slate-600">
                    Consulta, filtra y descarga las listas oficiales (Formato ITD-AD-FO-8 Rev. 1) de cursos concluidos en Agosto {periodoActual.anio} y años anteriores.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModoVista('activos')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-itd-navy text-xs font-semibold transition shrink-0 shadow-xs"
              >
                <span>⬅</span>
                <span>Volver a cursos activos</span>
              </button>
            </div>
          )}

          {/* BARRA DE FILTROS (SOLO SE MUESTRA EN HISTORIAL O SI HAY CURSOS ACTIVOS) */}
          {!esUsuarioDepto && (modoVista === 'historial' || cursosActivos.length > 0) && (
            <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-itd-navy/10 pb-2">
                <span className="text-xs font-semibold text-itd-navy uppercase tracking-wider">
                  Filtros de Búsqueda ({modoVista === 'historial' ? 'Historial de Cursos Cerrados' : 'Cursos Activos'})
                </span>
                <span className="text-xs text-itd-navyDark/60 font-semibold">
                  {cursosFiltrados.length} curso(s) encontrados
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                    1. Año
                  </label>
                  <select
                    value={anioSeleccionado}
                    onChange={(e) => setAnioSeleccionado(e.target.value)}
                    className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
                  >
                    <option value="todos">📅 Todos los años (2022 - {aniosDisponibles[0]})</option>
                    {aniosDisponibles.map((anio) => (
                      <option key={anio} value={String(anio)}>
                        Año {anio}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                    2. Periodo / Mes
                  </label>
                  <select
                    value={mesSeleccionado}
                    onChange={(e) => setMesSeleccionado(e.target.value)}
                    className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
                  >
                    <option value="todos">📌 Todos los periodos</option>
                    <option value="Enero">❄️ Enero (Trimestre 1)</option>
                    <option value="Junio">☀️ Junio (Trimestre 2)</option>
                    <option value="Agosto">🍂 Agosto (Trimestre 3)</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                    3. Departamento
                  </label>
                  <select
                    value={departamentoFiltro}
                    onChange={(e) => setDepartamentoFiltro(e.target.value)}
                    className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
                  >
                    <option value="todos">🏢 Todos los departamentos</option>
                    {DEPARTAMENTOS_ITD.map((depto) => (
                      <option key={depto} value={depto}>
                        {depto}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                    Buscar Curso
                  </label>
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Nombre, folio, instructor…"
                    className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ESTADO VACÍO EN MODO ACTIVOS CUANDO NO HAY CURSOS ACTIVOS (MENSAJE INSTITUCIONAL SOLICITADO) */}
          {!esUsuarioDepto && modoVista === 'activos' && cursosActivos.length === 0 && !cargando && (
            <div className="bg-white rounded-3xl border border-amber-200/80 bg-gradient-to-b from-white to-amber-50/20 shadow-sm p-8 sm:p-12 text-center space-y-5">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-3xl shadow-xs">
                🔒
              </div>

              <div className="max-w-xl mx-auto space-y-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold border border-amber-300">
                  <span>🟡 Periodo de Capacitación Cerrado</span>
                </span>
                <h3 className="text-xl font-bold text-itd-navy">
                  No hay cursos activos en este momento
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  El periodo de cursos intersemestrales de <strong>Agosto {periodoActual.anio}</strong> ha concluido formalmente y se encuentra cerrado.
                  Actualmente no hay convocatorias de cursos activas ni en impartición en este ciclo.
                </p>
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 space-y-1">
                  <p>
                    📅 <strong>Próximo periodo de formación docente:</strong> {periodoActual.proximoPeriodo}.
                  </p>
                  <p className="text-slate-500">
                    Las listas de asistencia y proyectos se habilitarán en cuanto la Coordinación de Actualización Docente publique la nueva convocatoria oficial.
                  </p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => setModoVista('historial')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-itd-navy hover:bg-itd-navyDark text-white text-xs font-bold transition shadow-sm"
                >
                  <span>📂</span>
                  <span>Consultar histórico de cursos cerrados (Agosto {periodoActual.anio} y anteriores)</span>
                </button>
              </div>
            </div>
          )}

          {/* LISTA DE CURSOS (CUANDO SE MUESTRAN) */}
          {cargando ? (
            <p className="text-center text-itd-navyDark/50 py-12">Cargando cursos desde la base de datos…</p>
          ) : errorMsg ? (
            <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl text-sm">
              {errorMsg}
            </div>
          ) : (modoVista === 'historial' || (modoVista === 'activos' && cursosActivos.length > 0)) && cursosFiltrados.length === 0 ? (
            <div className="bg-white rounded-2xl border border-itd-navy/10 p-12 text-center text-itd-navyDark/60 space-y-3">
              <p className="text-3xl">📂</p>
              <p className="text-base font-semibold text-itd-navyDark">
                {esUsuarioDepto
                  ? `No se encontraron cursos en el historial para el ${deptoAsignado}.`
                  : 'No se encontraron cursos con los filtros seleccionados.'}
              </p>
              <p className="text-xs text-itd-navyDark/50 max-w-md mx-auto">
                Selecciona "Todos los años" o "Todos los periodos" para ver la lista completa.
              </p>
              {!esUsuarioDepto && (
                <button
                  onClick={() => {
                    setAnioSeleccionado('todos');
                    setMesSeleccionado('todos');
                    setDepartamentoFiltro('todos');
                    setBusqueda('');
                  }}
                  className="rounded-lg bg-itd-navy text-white px-4 py-2 text-xs font-medium hover:bg-itd-navyDark"
                >
                  Restablecer Filtros
                </button>
              )}
            </div>
          ) : (modoVista === 'historial' || (modoVista === 'activos' && cursosActivos.length > 0)) ? (
            <div className="space-y-3">
              {cursosFiltrados.map((curso) => (
                <div
                  key={curso.id}
                  onClick={() => abrirFormato(curso)}
                  className="bg-white rounded-2xl border border-itd-navy/10 p-5 shadow-sm hover:border-itd-navy/30 hover:shadow-md transition-all cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-itd-sand text-itd-navy border border-itd-navy/10">
                        {curso.folio || 'SIN FOLIO'}
                      </span>
                      <span className="text-xs font-semibold text-itd-navyDark/60">
                        · {curso.departamento || 'Sin departamento'}
                      </span>
                      {curso.tipo && (
                        <span className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 font-semibold rounded-full border border-blue-200">
                          {curso.tipo}
                        </span>
                      )}
                      {!esCursoActivo(curso) && (
                        <span className="text-[10px] px-2 py-0.5 bg-amber-50 text-amber-800 font-semibold rounded-full border border-amber-300">
                          🔒 Periodo Cerrado
                        </span>
                      )}
                    </div>

                    <h3 className="font-bold text-base text-itd-navy hover:underline">
                      {curso.nombre}
                    </h3>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-itd-navyDark/70">
                      <span>👨‍🏫 <strong>Instructor:</strong> {curso.instructor || 'Sin instructor'}</span>
                      <span>📅 <strong>Periodo:</strong> {curso.periodo || curso.semana || (curso.fecha_inicio && curso.fecha_fin ? `${curso.fecha_inicio} a ${curso.fecha_fin}` : 'Intersemestral')}</span>
                      <span>⏰ <strong>Horario:</strong> {curso.horario || `${curso.horas || 30} hrs`}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        abrirFormato(curso);
                      }}
                      className="rounded-xl bg-itd-navy hover:bg-itd-navyDark text-white px-4 py-2.5 text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                    >
                      <span>📄</span>
                      <span>Descargar Lista Oficial (PDF)</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* SECCIÓN 2: CONTROL DE PERMISOS POR DEPARTAMENTO (SOLO ADMIN) */}
      {seccionActiva === 'permisos_deptos' && esAdminGlobal && (
        <div className="space-y-6">
          {mensajeExito && (
            <div className="p-3 bg-green-50 border border-green-200 text-green-800 rounded-xl text-xs font-bold flex justify-between">
              <span>{mensajeExito}</span>
              <button onClick={() => setMensajeExito('')}>✕</button>
            </div>
          )}

          {usuariosLocalesPendientes.length > 0 && (
            <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-amber-900">
                Se detectaron <strong>{usuariosLocalesPendientes.length} usuario(s)</strong> guardados anteriormente en este navegador. Sincronízalos con Supabase para que tengan acceso desde cualquier cuenta.
              </p>
              <button
                type="button"
                onClick={handleMigrarLocales}
                disabled={guardandoPermiso}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0"
              >
                ☁️ Sincronizar a Supabase
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8 space-y-4">
            <h3 className="font-display text-base font-semibold text-itd-navy">
              👤 Dar de Alta a Usuario para Ver Listas de su Departamento
            </h3>
            <p className="text-xs text-itd-navyDark/60">
              Otorga acceso a jefes de departamento o coordinadores para consultar únicamente las listas oficiales de su área sin necesidad de agregarlos como administradores.
            </p>

            <form onSubmit={handleGuardarPermiso} className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                  Nombre Completo del Jefe / Responsable
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. ING. JUAN PÉREZ LÓPEZ"
                  value={nuevoNombre}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                  Correo Institucional (@itdurango.edu.mx)
                </label>
                <input
                  type="email"
                  required
                  placeholder="usuario@itdurango.edu.mx"
                  value={nuevoEmail}
                  onChange={(e) => setNuevoEmail(e.target.value)}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                  Departamento Asignado
                </label>
                <select
                  value={nuevoDepto}
                  onChange={(e) => setNuevoDepto(e.target.value)}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-xs bg-white"
                >
                  {DEPARTAMENTOS_ITD.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={guardandoPermiso}
                  className="bg-itd-navy hover:bg-itd-navyDark text-white px-5 py-2.5 rounded-lg text-xs font-bold transition shadow-sm"
                >
                  {guardandoPermiso ? 'Guardando...' : '➕ Registrar Usuario'}
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-itd-navy">
              📋 Usuarios con Acceso Registrados ({permisosDeptos.length})
            </h3>

            {permisosDeptos.length === 0 ? (
              <p className="text-xs text-itd-navyDark/50 py-4 text-center">
                No hay usuarios de departamento dados de alta todavía.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-itd-sand/50 text-itd-navy font-bold border-b border-itd-navy/10">
                      <th className="p-3">Nombre</th>
                      <th className="p-3">Correo Institucional</th>
                      <th className="p-3">Departamento</th>
                      <th className="p-3">Estado</th>
                      <th className="p-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-itd-navy/5">
                    {permisosDeptos.map((p) => (
                      <tr key={p.id || p.email} className="hover:bg-slate-50">
                        <td className="p-3 font-semibold text-itd-navy">{p.nombre_completo}</td>
                        <td className="p-3 font-mono text-itd-navyDark/70">{p.email}</td>
                        <td className="p-3 font-semibold text-amber-800">{p.departamento}</td>
                        <td className="p-3">
                          <span className="bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-full text-[10px]">
                            Activo
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => handleEliminarPermiso(p.id, p.nombre_completo)}
                            className="text-red-600 hover:text-red-800 font-bold text-xs"
                          >
                            Dar de baja
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL OFICIAL: Formato con PDF y Excel */}
      {mostrarListaAsistencia && cursoParaLista && (
        <GenerarListaAsistencia
          cursoId={cursoParaLista.id}
          cursoProp={cursoParaLista}
          onClose={() => {
            setMostrarListaAsistencia(false);
            setCursoParaLista(null);
            cargarCursosReales();
          }}
        />
      )}
    </div>
  );
}