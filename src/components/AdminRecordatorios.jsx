import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabaseClient';
import { formatearRangoFechas, formatearHora } from '../lib/formatoFechas';
import { obtenerInscripcionesConEncuestaRespondida } from '../lib/encuesta';
import {
  estaAutoEncuestaActivo,
  setAutoEncuestaActivo,
  evaluarVentanaInvitacionCurso,
  obtenerUltimaInvitacionEncuesta,
  enviarInvitacionEncuestaDocente,
  enviarInvitacionesEncuestaCurso,
  verificarYEnviarInvitacionesEncuestaAuto,
} from '../lib/recordatorioEncuesta';
import { DEPARTAMENTOS_ITD, coincideDepartamento } from './proydoce/AdminProyectosDocencia';

function esErrorColumnaInexistente(err) {
  if (!err) return false;
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase();
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
}

export default function AdminRecordatorios({ onIrAConvocatorias }) {
  const [cursosActivos, setCursosActivos] = useState([]);
  const [convocatoriasActivas, setConvocatoriasActivas] = useState([]);
  const [cursoSeleccionado, setCursoSeleccionado] = useState(null);
  const [inscritos, setInscritos] = useState([]);
  const [respondidasSet, setRespondidasSet] = useState(new Set());
  const [cargando, setCargando] = useState(true);
  const [cargandoInscritos, setCargandoInscritos] = useState(false);

  // Estados de envío de correos de encuesta
  const [autoEncuestaActivo, setAutoEncuestaEstado] = useState(() => estaAutoEncuestaActivo());
  const [revisandoHoy, setRevisandoHoy] = useState(false);
  const [enviandoLoteCurso, setEnviandoLoteCurso] = useState(false);
  const [enviandoDocenteId, setEnviandoDocenteId] = useState(null);

  // Filtros para los cursos activos del periodo vigente
  const [departamentoFiltro, setDepartamentoFiltro] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [busquedaInscrito, setBusquedaInscrito] = useState('');
  const [notificacion, setNotificacion] = useState(null);

  useEffect(() => {
    cargarCursosActivos();
    ejecutarRevisionAutoSilenciosa();
  }, []);

  async function ejecutarRevisionAutoSilenciosa() {
    try {
      const res = await verificarYEnviarInvitacionesEncuestaAuto({ forzar: false });
      if (res?.enviados?.length > 0) {
        mostrarToast(
          `✉️ Se enviaron automáticamente ${res.enviados.length} invitación(es) de encuesta para cursos que cierran hoy.`
        );
      }
    } catch {}
  }

  async function cargarCursosActivos() {
    setCargando(true);
    setCursoSeleccionado(null);
    setInscritos([]);
    setRespondidasSet(new Set());
    try {
      const { data: convs, error: errConvs } = await supabase
        .from('convocatorias')
        .select('*')
        .eq('activo', true)
        .order('fecha_inicio', { ascending: false });

      if (errConvs || !convs || convs.length === 0) {
        setConvocatoriasActivas([]);
        setCursosActivos([]);
        return;
      }

      setConvocatoriasActivas(convs);
      const idsActivas = convs.map((c) => c.id);

      const { data: cursosData, error: errCursos } = await supabase
        .from('cursos')
        .select('*, convocatorias(*), inscripciones(id, estado)')
        .in('convocatoria_id', idsActivas)
        .eq('status', 'activo')
        .order('fecha_inicio', { ascending: true })
        .order('nombre', { ascending: true });

      if (errCursos || !cursosData) {
        setCursosActivos([]);
      } else {
        const cursosValidos = cursosData.filter(
          (c) => !c.cerrado_manualmente && c.estado !== 'cerrado' && c.estado !== 'concluido'
        );
        setCursosActivos(cursosValidos);
      }
    } catch (err) {
      console.error('Error al cargar cursos activos:', err);
      setCursosActivos([]);
    } finally {
      setCargando(false);
    }
  }

  async function cargarInscritos(cursoId) {
    setCargandoInscritos(true);
    try {
      let data = null;
      let error = null;

      const respConCols = await supabase
        .from('inscripciones')
        .select(
          'id, estado, folio_personal, docente_id, asistencia_aprobada, encuesta_recordatorio_enviado_at, encuesta_recordatorio_total, docentes(id, nombre_completo, email, telefono, rfc, departamento)'
        )
        .eq('curso_id', cursoId)
        .order('id', { ascending: true });

      if (!respConCols.error) {
        data = respConCols.data;
      } else if (esErrorColumnaInexistente(respConCols.error)) {
        const respBase = await supabase
          .from('inscripciones')
          .select(
            'id, estado, folio_personal, docente_id, asistencia_aprobada, docentes(id, nombre_completo, email, telefono, rfc, departamento)'
          )
          .eq('curso_id', cursoId)
          .order('id', { ascending: true });
        data = respBase.data;
        error = respBase.error;
      } else {
        error = respConCols.error;
      }

      if (!error && data) {
        const activos = data.filter((ins) => ins.estado !== 'cancelado' && ins.estado !== 'baja');
        setInscritos(activos);
        try {
          const setResp = await obtenerInscripcionesConEncuestaRespondida(activos.map((i) => i.id));
          setRespondidasSet(setResp);
        } catch {
          setRespondidasSet(new Set());
        }
      } else {
        if (error) {
          console.error('Error al cargar inscritos:', error);
          mostrarToast(`⚠️ No se pudieron cargar los inscritos: ${error.message || 'Error de consulta'}`, 'error');
        }
        setInscritos([]);
        setRespondidasSet(new Set());
      }
    } catch (err) {
      console.error('Error al cargar inscritos:', err);
      mostrarToast(`⚠️ Error al consultar inscritos: ${err?.message || String(err)}`, 'error');
      setInscritos([]);
      setRespondidasSet(new Set());
    } finally {
      setCargandoInscritos(false);
    }
  }

  function seleccionarCurso(curso) {
    setCursoSeleccionado(curso);
    setBusquedaInscrito('');
    cargarInscritos(curso.id);
  }

  function mostrarToast(texto, tipo = 'ok') {
    setNotificacion({ texto, tipo });
    setTimeout(() => {
      setNotificacion((prev) => (prev?.texto === texto ? null : prev));
    }, 5500);
  }

  function alternarAutoEncuesta() {
    const nuevo = !autoEncuestaActivo;
    setAutoEncuestaActivo(nuevo);
    setAutoEncuestaEstado(nuevo);
    mostrarToast(
      nuevo
        ? '✅ Envío automático de encuesta al cierre ACTIVADO.'
        : '⏸️ Envío automático de encuesta en navegador PAUSADO (el envío manual sigue disponible).'
    );
  }

  async function manejarRevisarCursosHoy() {
    setRevisandoHoy(true);
    try {
      const res = await verificarYEnviarInvitacionesEncuestaAuto({ forzar: true });
      if (res.enviados.length > 0) {
        mostrarToast(
          `✉️ Se enviaron ${res.enviados.length} invitación(es) de encuesta para ${res.cursosEvaluados} curso(s) en cierre o recién concluidos.`
        );
        if (cursoSeleccionado) await cargarInscritos(cursoSeleccionado.id);
      } else if (res.errores.length > 0) {
        mostrarToast(`⚠️ Error al enviar: ${res.errores[0].error}`, 'error');
      } else if (res.cursosEvaluados === 0) {
        mostrarToast('ℹ️ No hay cursos en ventana de cierre ni concluidos recientemente en este periodo.');
      } else {
        mostrarToast(
          '✅ Todos los cursos en cierre o recién concluidos ya recibieron su invitación o sus docentes ya contestaron.'
        );
      }
    } catch (err) {
      mostrarToast(`⚠️ Error al revisar cursos de hoy: ${err?.message || String(err)}`, 'error');
    } finally {
      setRevisandoHoy(false);
    }
  }

  async function manejarEnviarCorreoDocente(ins) {
    if (!cursoSeleccionado || !ins) return;
    setEnviandoDocenteId(ins.id);
    try {
      const res = await enviarInvitacionEncuestaDocente({
        inscripcion: ins,
        curso: cursoSeleccionado,
      });
      mostrarToast(`✉️ Invitación de encuesta enviada a ${res.nombre} (${res.correo}).`);
      await cargarInscritos(cursoSeleccionado.id);
    } catch (err) {
      mostrarToast(`⚠️ No se pudo enviar a ${ins.docentes?.nombre_completo || 'docente'}: ${err?.message || String(err)}`, 'error');
    } finally {
      setEnviandoDocenteId(null);
    }
  }

  async function manejarEnviarLoteCurso(respetarYaEnviados = true) {
    if (!cursoSeleccionado) return;
    setEnviandoLoteCurso(true);
    try {
      const res = await enviarInvitacionesEncuestaCurso({
        curso: cursoSeleccionado,
        inscritos,
        respondidasSet,
        respetarYaEnviados,
      });
      if (res.enviados.length > 0) {
        const omitidosText = res.omitidos.length > 0 ? ` (${res.omitidos.length} omitidos por encuesta contestada, ya notificados o sin correo)` : '';
        mostrarToast(`✉️ Se enviaron ${res.enviados.length} invitación(es) por correo${omitidosText}.`);
      } else if (res.errores.length > 0) {
        mostrarToast(`⚠️ Error al enviar correos: ${res.errores[0].error}`, 'error');
      } else {
        mostrarToast('ℹ️ No hay participantes pendientes por invitar en este curso (ya respondieron o ya fueron invitados).');
      }
      await cargarInscritos(cursoSeleccionado.id);
    } catch (err) {
      mostrarToast(`⚠️ Error en envío masivo: ${err?.message || String(err)}`, 'error');
    } finally {
      setEnviandoLoteCurso(false);
    }
  }

  // --- GENERACIÓN DE ENLACES Y MENSAJES WHATSAPP ---
  function construirWhatsAppLink(telefono, mensaje) {
    if (!telefono) {
      return `https://api.whatsapp.com/send?text=${encodeURIComponent(mensaje)}`;
    }
    let telLimpio = telefono.replace(/[^0-9]/g, '');
    if (telLimpio.length === 10) telLimpio = '52' + telLimpio;
    return `https://api.whatsapp.com/send?phone=${telLimpio}&text=${encodeURIComponent(mensaje)}`;
  }

  function generarMensajeUnDia(nombreDocente, curso) {
    const fechas = curso.fecha_inicio && curso.fecha_fin
      ? formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin)
      : 'Fechas programadas';
    const horario = curso.hora_inicio && curso.hora_fin
      ? `${formatearHora(curso.hora_inicio)} a ${formatearHora(curso.hora_fin)} hrs`
      : 'Horario institucional';
    const primerNombre = nombreDocente ? nombreDocente.split(' ')[0] : 'Docente';
    return `Hola ${primerNombre} 🚨,\n\n¡Te recordamos que tu curso *${curso.nombre}* inicia el día de *MAÑANA*!\n\n📅 Fechas: ${fechas}\n⏰ Horario: ${horario}\n📍 Lugar: ${curso.lugar || 'Aula designada'}\n\nFavor de asistir puntualmente. ¡Mucho éxito en tu formación docente!`;
  }

  function generarMensajeUnDiaGrupo(curso) {
    const fechas = curso.fecha_inicio && curso.fecha_fin
      ? formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin)
      : 'Fechas programadas';
    const horario = curso.hora_inicio && curso.hora_fin
      ? `${formatearHora(curso.hora_inicio)} a ${formatearHora(curso.hora_fin)} hrs`
      : 'Horario institucional';
    return `Estimados docentes del curso *${curso.nombre}* 🚨${curso.folio ? ` (Folio: ${curso.folio})` : ''}:\n\nLes recordamos que nuestro curso inicia el día de *MAÑANA*.\n\n📅 Fechas: ${fechas}\n⏰ Horario: ${horario}\n📍 Lugar: ${curso.lugar || 'Aula designada'}\n\nFavor de asistir puntualmente. ¡Mucho éxito en esta jornada de capacitación!`;
  }

  function generarMensajeEncuesta(nombreDocente, curso) {
    const urlPortal = typeof window !== 'undefined' ? window.location.origin : 'https://act-doc-itd.vercel.app';
    const primerNombre = nombreDocente ? nombreDocente.split(' ')[0] : 'Docente';
    return `Hola ${primerNombre} 🎓,\n\nEsperamos que hayas concluido exitosamente tu curso *${curso.nombre}*${curso.folio ? ` (Folio: ${curso.folio})` : ''}.\n\nPara poder *liberar y descargar tu constancia oficial con valor curricular*, es indispensable que ingreses a la plataforma y respondas la *Encuesta de Opinión (Formato ITD-AD-FO-09)*.\n\n🔗 *Ingresa aquí:* ${urlPortal}\n\n¡Agradecemos mucho tu valiosa retroalimentación para la Coordinación de Actualización Docente!`;
  }

  function generarMensajeEncuestaGrupo(curso) {
    const urlPortal = typeof window !== 'undefined' ? window.location.origin : 'https://act-doc-itd.vercel.app';
    return `Estimados docentes del curso *${curso.nombre}* 🎓${curso.folio ? ` (Folio: ${curso.folio})` : ''}:\n\nEsperamos que hayan concluido con éxito su capacitación docente.\n\nLes recordamos que para poder *liberar y descargar su constancia oficial con valor curricular*, es indispensable ingresar al sistema institucional y responder la *Encuesta de Opinión (Formato ITD-AD-FO-09)*.\n\n🔗 *Portal institucional:* ${urlPortal}\n\n¡Agradecemos mucho su valiosa retroalimentación para seguir fortaleciendo el desarrollo académico!`;
  }

  async function copiarAlPortapapeles(texto, msgToast) {
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast(msgToast || '¡Mensaje copiado al portapapeles!');
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = texto;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      mostrarToast(msgToast || '¡Mensaje copiado al portapapeles!');
    }
  }

  // Filtrado de cursos
  const cursosFiltrados = useMemo(() => {
    return cursosActivos.filter((c) => {
      if (departamentoFiltro !== 'todos' && !coincideDepartamento(c.departamento, departamentoFiltro)) {
        return false;
      }
      if (busqueda.trim() !== '') {
        const q = busqueda.toLowerCase().trim();
        const matchNombre = c.nombre?.toLowerCase().includes(q);
        const matchFolio = c.folio?.toLowerCase().includes(q);
        const matchInstructor = c.instructor?.toLowerCase().includes(q);
        const matchDepto = c.departamento?.toLowerCase().includes(q);
        if (!matchNombre && !matchFolio && !matchInstructor && !matchDepto) return false;
      }
      return true;
    });
  }, [cursosActivos, departamentoFiltro, busqueda]);

  // Resumen de encuestas e invitaciones del curso seleccionado
  const resumenEncuestaCurso = useMemo(() => {
    let contestadas = 0;
    let pendientesSinEnviar = 0;
    let pendientesConEnvioPrevio = 0;
    let sinCorreo = 0;

    inscritos.forEach((ins) => {
      const yaContesto = respondidasSet.has(ins.id);
      if (yaContesto) {
        contestadas += 1;
        return;
      }
      if (!String(ins.docentes?.email || '').trim()) {
        sinCorreo += 1;
        return;
      }
      const { fechaISO } = obtenerUltimaInvitacionEncuesta(ins);
      if (fechaISO) {
        pendientesConEnvioPrevio += 1;
      } else {
        pendientesSinEnviar += 1;
      }
    });

    return {
      contestadas,
      pendientesSinEnviar,
      pendientesConEnvioPrevio,
      totalPendientesCorreo: pendientesSinEnviar + pendientesConEnvioPrevio,
      sinCorreo,
    };
  }, [inscritos, respondidasSet]);

  // Filtrado de inscritos
  const inscritosVisibles = useMemo(() => {
    if (!busquedaInscrito.trim()) return inscritos;
    const q = busquedaInscrito.toLowerCase().trim();
    return inscritos.filter((ins) => {
      const nom = ins.docentes?.nombre_completo?.toLowerCase() || '';
      const tel = ins.docentes?.telefono?.toLowerCase() || '';
      const email = ins.docentes?.email?.toLowerCase() || '';
      return nom.includes(q) || tel.includes(q) || email.includes(q);
    });
  }, [inscritos, busquedaInscrito]);

  return (
    <div className="space-y-6">
      {/* Toast informativo */}
      {notificacion && (
        <div
          className={`fixed top-5 right-5 z-50 px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 border text-sm max-w-md ${
            notificacion.tipo === 'error'
              ? 'bg-rose-950 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          <span className="text-lg">{notificacion.tipo === 'error' ? '⚠️' : '✉️'}</span>
          <span className="flex-1">{notificacion.texto}</span>
          <button
            onClick={() => setNotificacion(null)}
            className="ml-2 text-white/70 hover:text-white font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* ENCABEZADO */}
      <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-xl font-semibold text-itd-navy">
                Recordatorios por Correo y WhatsApp
              </h2>
              <span className="bg-emerald-100 text-emerald-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-300">
                Periodo Actual
              </span>
            </div>
            <p className="text-sm text-itd-navyDark/60 mt-1">
              Invitación profesional automática al cierre de cada curso (60 min antes de{' '}
              <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">hora_fin</code>), cursos recién concluidos e inscripciones extemporáneas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={manejarRevisarCursosHoy}
              disabled={revisandoHoy}
              className="rounded-lg bg-itd-navy hover:bg-itd-navyDark text-white px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              title="Revisar cursos que cierran hoy o concluyeron recientemente y enviar invitación a pendientes"
            >
              {revisandoHoy ? '⏳ Revisando...' : '⚡ Revisar cierres y recientes'}
            </button>
            <button
              onClick={cargarCursosActivos}
              className="rounded-lg bg-itd-sand/60 border border-itd-navy/20 text-itd-navy px-3.5 py-2 text-xs font-semibold hover:bg-itd-sand transition-colors cursor-pointer"
              title="Recargar cursos activos"
            >
              🔄 Actualizar
            </button>
          </div>
        </div>

        {/* Franja de estado de automatización al cierre */}
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-blue-950 space-y-0.5">
            <p className="font-bold flex items-center gap-1.5">
              <span>{autoEncuestaActivo ? '🟢' : '⏸️'}</span>
              <span>
                Invitación automática de Encuesta (ITD-AD-FO-09):{' '}
                {autoEncuestaActivo ? 'Activa al cierre y recién concluidos' : 'Pausada en navegador'}
              </span>
            </p>
            <p className="text-[11px] text-blue-900/75">
              Se envía una sola vez por inscripción el último día (desde 60 min antes de terminar) o si el curso ya concluyó en los últimos 60 días (incluye altas extemporáneas tardías).
            </p>
          </div>

          <button
            onClick={alternarAutoEncuesta}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
              autoEncuestaActivo
                ? 'bg-white border-blue-300 text-blue-900 hover:bg-blue-100/60'
                : 'bg-blue-700 border-blue-800 text-white hover:bg-blue-800'
            }`}
          >
            {autoEncuestaActivo ? 'Pausar autoenvío' : 'Activar autoenvío'}
          </button>
        </div>
      </div>

      {/* ESTADO: CARGANDO */}
      {cargando && (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500 space-y-2">
          <span className="inline-block animate-spin text-2xl">⏳</span>
          <p>Verificando convocatorias y cursos activos...</p>
        </div>
      )}

      {/* ESTADO: SIN PERIODOS O CURSOS ACTIVOS (ARCHIVADOS) */}
      {!cargando && cursosActivos.length === 0 && (
        <div className="bg-white rounded-3xl border border-amber-200/90 bg-gradient-to-b from-white via-amber-50/25 to-amber-50/40 shadow-sm p-8 sm:p-12 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-300 flex items-center justify-center text-3xl shadow-xs">
            🔒
          </div>

          <div className="max-w-xl mx-auto space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold border border-amber-300 uppercase tracking-wider">
              Sin Periodos ni Cursos Activos
            </span>
            <h3 className="text-xl font-bold text-itd-navy">
              No hay periodos o cursos activos en este momento
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Los periodos y cursos han sido archivados o dados de baja en la pestaña <strong>Convocatorias y Cursos</strong>. Al no existir cursos activos en impartición durante este ciclo, no se requiere enviar recordatorios.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              onClick={cargarCursosActivos}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition shadow-xs cursor-pointer"
            >
              <span>🔄</span>
              <span>Comprobar de nuevo</span>
            </button>

            {onIrAConvocatorias && (
              <button
                onClick={onIrAConvocatorias}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-itd-navy hover:bg-itd-navyDark text-white text-xs font-bold transition shadow-xs cursor-pointer"
              >
                <span>📁</span>
                <span>Ir a Convocatorias y Cursos</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ESTADO CON CURSOS ACTIVOS: PANEL PRINCIPAL */}
      {!cargando && cursosActivos.length > 0 && (
        <div className="space-y-6">
          {/* BARRA DE FILTROS */}
          <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-itd-navy/10 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-itd-navy">
                    Cursos en Impartición / Periodo Activo
                    {convocatoriasActivas.length > 0 && (
                      <span className="ml-2 font-normal text-slate-500">
                        ({convocatoriasActivas.map((c) => c.nombre).join(', ')})
                      </span>
                    )}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {cursosFiltrados.length} curso(s) disponibles para envío de invitaciones y recordatorios
                  </p>
                </div>
              </div>

              {(departamentoFiltro !== 'todos' || busqueda) && (
                <button
                  onClick={() => {
                    setDepartamentoFiltro('todos');
                    setBusqueda('');
                  }}
                  className="text-xs text-itd-guinda hover:underline font-semibold cursor-pointer"
                >
                  Restablecer filtros
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                  Filtrar por Departamento
                </label>
                <select
                  value={departamentoFiltro}
                  onChange={(e) => setDepartamentoFiltro(e.target.value)}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-xs bg-white"
                >
                  <option value="todos">🏢 Todos los departamentos</option>
                  {DEPARTAMENTOS_ITD.map((depto) => (
                    <option key={depto} value={depto}>
                      {depto}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-7">
                <label className="block text-xs font-semibold text-itd-navyDark/70 mb-1">
                  Buscar Curso o Instructor
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Nombre del curso, folio o instructor..."
                    className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-itd-navy pr-7"
                  />
                  {busqueda && (
                    <button
                      onClick={() => setBusqueda('')}
                      className="absolute right-2 top-2 text-xs text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* LISTA Y DETALLES DEL CURSO */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* PANEL IZQUIERDO: LISTA DE CURSOS ACTIVOS */}
            <div className="lg:col-span-5 space-y-3">
              <h4 className="text-xs font-bold text-itd-navy uppercase tracking-wider">
                Cursos Activos ({cursosFiltrados.length})
              </h4>

              {cursosFiltrados.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                  <p className="text-xs text-slate-600 font-medium">
                    No se encontraron cursos con los filtros aplicados.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[650px] overflow-y-auto pr-1">
                  {cursosFiltrados.map((c) => {
                    const estaSeleccionado = cursoSeleccionado?.id === c.id;
                    const inscritosCount = Array.isArray(c.inscripciones)
                      ? c.inscripciones.filter((ins) => ins.estado !== 'cancelado' && ins.estado !== 'baja').length
                      : 0;
                    const ventana = evaluarVentanaInvitacionCurso(c);

                    return (
                      <div
                        key={c.id}
                        onClick={() => seleccionarCurso(c)}
                        className={`w-full text-left p-3.5 rounded-xl border text-sm transition-all cursor-pointer relative ${
                          estaSeleccionado
                            ? 'bg-blue-50/90 border-itd-navy text-itd-navy shadow-sm ring-1 ring-itd-navy'
                            : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-xs sm:text-sm leading-snug line-clamp-2">
                            {c.nombre}
                          </h4>
                          <span className="text-[10px] shrink-0 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                            Activo
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs text-slate-500">
                          {c.folio && (
                            <span className="font-mono text-[11px] bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded text-slate-700 font-semibold">
                              {c.folio}
                            </span>
                          )}
                          {c.departamento && (
                            <span className="truncate max-w-[190px] text-[11px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">
                              {c.departamento}
                            </span>
                          )}
                          <span className="text-[11px] px-1.5 py-0.5 rounded font-medium border bg-blue-50 text-blue-800 border-blue-200">
                            👥 {inscritosCount} {inscritosCount === 1 ? 'inscrito' : 'inscritos'}
                          </span>
                          {ventana.enVentanaHoy && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded font-semibold border bg-emerald-50 text-emerald-800 border-emerald-300">
                              ✉️ En ventana de encuesta
                            </span>
                          )}
                          {!ventana.enVentanaHoy && ventana.esRecienConcluido && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded font-semibold border bg-indigo-50 text-indigo-800 border-indigo-200">
                              📋 Concluido (listo para encuesta)
                            </span>
                          )}
                          {!ventana.enVentanaHoy && ventana.esUltimoDiaHoy && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded font-semibold border bg-amber-50 text-amber-800 border-amber-300">
                              ⏰ Termina hoy ({ventana.horaFinTexto} hrs)
                            </span>
                          )}
                        </div>

                        {c.instructor && (
                          <p className="text-[11px] text-slate-600 mt-1 truncate">
                            👨‍🏫 <strong>Instructor:</strong> {c.instructor}
                          </p>
                        )}

                        {c.fecha_inicio && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            📅 {formatearRangoFechas(c.fecha_inicio, c.fecha_fin)}
                            {c.hora_inicio && c.hora_fin
                              ? ` · ⏰ ${formatearHora(c.hora_inicio)} a ${formatearHora(c.hora_fin)} hrs`
                              : ''}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* PANEL DERECHO: DETALLE DEL CURSO, CORREO Y WHATSAPP */}
            <div className="lg:col-span-7">
              {!cursoSeleccionado ? (
                <div className="h-full min-h-[420px] flex flex-col items-center justify-center text-slate-400 bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-3">
                  <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-3xl">
                    ✉️
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-700 text-base">
                      Selecciona un curso activo
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Elige un curso de la lista para enviar invitaciones profesionales de la <strong>Encuesta de Opinión</strong> por correo institucional o recordatorios por WhatsApp.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
                  {/* Cabecera del Curso */}
                  <div className="border-b border-slate-100 pb-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-itd-navy text-white">
                          {cursoSeleccionado.folio || 'Curso'}
                        </span>
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
                          🟢 Curso Activo
                        </span>
                      </div>

                      <span className="text-xs font-semibold text-slate-500">
                        👥 {inscritos.length} docente(s) registrado(s)
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-itd-navy leading-snug">
                      {cursoSeleccionado.nombre}
                    </h3>

                    <div className="text-xs text-slate-600 flex flex-wrap gap-y-1 gap-x-4">
                      {cursoSeleccionado.departamento && (
                        <span>🏢 <strong>Depto:</strong> {cursoSeleccionado.departamento}</span>
                      )}
                      {cursoSeleccionado.instructor && (
                        <span>👨‍🏫 <strong>Instructor:</strong> {cursoSeleccionado.instructor}</span>
                      )}
                      {cursoSeleccionado.fecha_inicio && (
                        <span>📅 {formatearRangoFechas(cursoSeleccionado.fecha_inicio, cursoSeleccionado.fecha_fin)}</span>
                      )}
                      {cursoSeleccionado.hora_inicio && cursoSeleccionado.hora_fin && (
                        <span>
                          ⏰ {formatearHora(cursoSeleccionado.hora_inicio)} a {formatearHora(cursoSeleccionado.hora_fin)} hrs
                        </span>
                      )}
                      {cursoSeleccionado.lugar && (
                        <span>📍 {cursoSeleccionado.lugar}</span>
                      )}
                    </div>
                  </div>

                  {/* BLOQUE 1: INVITACIÓN PROFESIONAL POR CORREO ELECTRÓNICO */}
                  <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/70 via-white to-slate-50 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <span className="w-8 h-8 shrink-0 rounded-lg bg-itd-navy text-white flex items-center justify-center text-base font-bold shadow-xs">
                          ✉️
                        </span>
                        <div>
                          <h4 className="text-xs sm:text-sm font-bold text-itd-navy">
                            Invitación Profesional a Encuesta por Correo (ITD-AD-FO-09)
                          </h4>
                          <p className="text-[11px] text-slate-600">
                            Se envía únicamente a participantes activos que aún no han contestado la encuesta, con botón directo al portal.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Resumen de estado de encuesta en el curso */}
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                        ✅ Contestadas: {resumenEncuestaCurso.contestadas}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                        ⏳ Sin invitar aún: {resumenEncuestaCurso.pendientesSinEnviar}
                      </span>
                      {resumenEncuestaCurso.pendientesConEnvioPrevio > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                          ✉️ Ya invitados (pendientes): {resumenEncuestaCurso.pendientesConEnvioPrevio}
                        </span>
                      )}
                      {resumenEncuestaCurso.sinCorreo > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                          ⚠️ Sin correo: {resumenEncuestaCurso.sinCorreo}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        onClick={() => manejarEnviarLoteCurso(true)}
                        disabled={enviandoLoteCurso || resumenEncuestaCurso.pendientesSinEnviar === 0}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-itd-navy hover:bg-itd-navyDark text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Enviar correo institucional a docentes pendientes que aún no reciben invitación"
                      >
                        <span>{enviandoLoteCurso ? '⏳' : '✉️'}</span>
                        <span>
                          {enviandoLoteCurso
                            ? 'Enviando correos...'
                            : `Enviar a pendientes sin correo previo (${resumenEncuestaCurso.pendientesSinEnviar})`}
                        </span>
                      </button>

                      {resumenEncuestaCurso.pendientesConEnvioPrevio > 0 && (
                        <button
                          onClick={() => manejarEnviarLoteCurso(false)}
                          disabled={enviandoLoteCurso || resumenEncuestaCurso.totalPendientesCorreo === 0}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-blue-300 bg-white hover:bg-blue-50 text-itd-navy text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          title="Reenviar invitación a todos los participantes que aún no responden la encuesta"
                        >
                          <span>🔁</span>
                          <span>Reenviar a todos los pendientes ({resumenEncuestaCurso.totalPendientesCorreo})</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* BLOQUE 2: ACCIONES PARA GRUPO DE WHATSAPP */}
                  <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-blue-50/40 p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-base font-bold shadow-xs">
                        💬
                      </span>
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          Avisos Generales para Grupo de WhatsApp
                        </h4>
                        <p className="text-[11px] text-slate-600">
                          Envía el aviso institucional directamente al grupo del curso o cópialo al portapapeles.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <a
                        href={construirWhatsAppLink('', generarMensajeUnDiaGrupo(cursoSeleccionado))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer text-center"
                        title="Abrir WhatsApp para enviar aviso de inicio de clases al grupo"
                      >
                        <span>🚨</span>
                        <span>Enviar "1 Día Antes" a Grupo</span>
                      </a>

                      <a
                        href={construirWhatsAppLink('', generarMensajeEncuestaGrupo(cursoSeleccionado))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer text-center"
                        title="Abrir WhatsApp para enviar recordatorio de encuesta al grupo"
                      >
                        <span>📊</span>
                        <span>Enviar "Encuesta" a Grupo</span>
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-100/70">
                      <button
                        onClick={() =>
                          copiarAlPortapapeles(
                            generarMensajeUnDiaGrupo(cursoSeleccionado),
                            '✅ Aviso de inicio copiado al portapapeles.'
                          )
                        }
                        className="text-[11px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition cursor-pointer"
                      >
                        📋 Copiar Inicio (1 Día)
                      </button>

                      <button
                        onClick={() =>
                          copiarAlPortapapeles(
                            generarMensajeEncuestaGrupo(cursoSeleccionado),
                            '✅ Recordatorio de encuesta copiado al portapapeles.'
                          )
                        }
                        className="text-[11px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition cursor-pointer"
                      >
                        📋 Copiar Encuesta
                      </button>
                    </div>
                  </div>

                  {/* SECCIÓN DE DOCENTES INSCRITOS */}
                  <div className="space-y-3 pt-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-itd-navy">
                          Docentes Inscritos ({inscritos.length})
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Seguimiento individual por correo electrónico (encuesta) y WhatsApp.
                        </p>
                      </div>

                      {inscritos.length > 0 && (
                        <div className="relative flex-1 max-w-xs">
                          <input
                            type="text"
                            value={busquedaInscrito}
                            onChange={(e) => setBusquedaInscrito(e.target.value)}
                            placeholder="Buscar docente, correo o teléfono..."
                            className="w-full text-xs px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-itd-navy bg-white"
                          />
                          {busquedaInscrito && (
                            <button
                              onClick={() => setBusquedaInscrito('')}
                              className="absolute right-2 top-1.5 text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {cargandoInscritos ? (
                      <div className="py-10 text-center text-sm text-slate-400">
                        <span className="inline-block animate-spin mr-2">⏳</span>
                        Cargando docentes inscritos...
                      </div>
                    ) : inscritosVisibles.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                        {inscritos.length === 0
                          ? 'No hay docentes registrados en este curso en la base de datos. Utiliza los botones de arriba para enviar el aviso directo al grupo de WhatsApp.'
                          : 'No se encontraron docentes con el término de búsqueda ingresado.'}
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                            <tr>
                              <th className="px-3 py-2.5">Docente y Estado de Encuesta</th>
                              <th className="px-3 py-2.5 text-right">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {inscritosVisibles.map((ins) => {
                              const doc = ins.docentes;
                              const nombreDoc = doc?.nombre_completo || 'Docente sin nombre';
                              const telefono = doc?.telefono || '';
                              const email = doc?.email || '';
                              const yaContesto = respondidasSet.has(ins.id);
                              const { fechaISO: fechaInvISO, total: totalInv } = obtenerUltimaInvitacionEncuesta(ins);

                              const linkUnDia = construirWhatsAppLink(
                                telefono,
                                generarMensajeUnDia(nombreDoc, cursoSeleccionado)
                              );
                              const linkEncuesta = construirWhatsAppLink(
                                telefono,
                                generarMensajeEncuesta(nombreDoc, cursoSeleccionado)
                              );

                              return (
                                <tr key={ins.id} className="hover:bg-slate-50/80 transition-colors">
                                  <td className="px-3 py-2.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="font-bold text-slate-900 text-xs">
                                        {nombreDoc}
                                      </p>
                                      {yaContesto ? (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                          ✅ Encuesta contestada
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                          ⏳ Pendiente
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                                      {telefono ? (
                                        <span className="font-mono text-emerald-700 font-semibold">
                                          📱 {telefono}
                                        </span>
                                      ) : (
                                        <span className="text-rose-600 font-semibold">
                                          ⚠️ Sin teléfono
                                        </span>
                                      )}
                                      {email ? (
                                        <span className="text-slate-500">✉️ {email}</span>
                                      ) : (
                                        <span className="text-rose-600 font-semibold">⚠️ Sin correo</span>
                                      )}
                                    </div>

                                    {fechaInvISO && (
                                      <p className="text-[10px] text-blue-700 mt-0.5">
                                        📨 Correo enviado: {new Date(fechaInvISO).toLocaleString('es-MX')}
                                        {totalInv > 1 ? ` (${totalInv} envíos)` : ''}
                                      </p>
                                    )}
                                  </td>

                                  <td className="px-3 py-2.5">
                                    <div className="flex flex-wrap justify-end gap-1.5 items-center">
                                      {!yaContesto && (
                                        <button
                                          onClick={() => manejarEnviarCorreoDocente(ins)}
                                          disabled={!email || enviandoDocenteId === ins.id || enviandoLoteCurso}
                                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors flex items-center gap-1 shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                            fechaInvISO
                                              ? 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                                              : 'bg-itd-navy text-white border-itd-navy hover:bg-itd-navyDark'
                                          }`}
                                          title={
                                            !email
                                              ? 'Docente sin correo registrado'
                                              : fechaInvISO
                                                ? 'Reenviar invitación profesional a la Encuesta de Opinión'
                                                : 'Enviar invitación profesional a la Encuesta de Opinión'
                                          }
                                        >
                                          <span>{enviandoDocenteId === ins.id ? '⏳' : fechaInvISO ? '🔁' : '✉️'}</span>
                                          <span>{fechaInvISO ? 'Reenviar Correo' : 'Correo Encuesta'}</span>
                                        </button>
                                      )}

                                      {linkUnDia ? (
                                        <a
                                          href={linkUnDia}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100 transition-colors flex items-center gap-1 shadow-2xs"
                                          title="Enviar aviso de inicio de clases por WhatsApp"
                                        >
                                          <span>🚨</span> 1 Día Antes
                                        </a>
                                      ) : (
                                        <button
                                          disabled
                                          className="text-[11px] font-semibold bg-slate-100 text-slate-400 border border-slate-200 px-2 py-1 rounded-lg cursor-not-allowed"
                                          title="Docente sin teléfono registrado"
                                        >
                                          🚨 1 Día Antes
                                        </button>
                                      )}

                                      {linkEncuesta ? (
                                        <a
                                          href={linkEncuesta}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-lg hover:bg-blue-100 transition-colors flex items-center gap-1 shadow-2xs"
                                          title="Enviar recordatorio de Encuesta de Opinión por WhatsApp"
                                        >
                                          <span>📊</span> WA Encuesta
                                        </a>
                                      ) : (
                                        <button
                                          disabled
                                          className="text-[11px] font-semibold bg-slate-100 text-slate-400 border border-slate-200 px-2 py-1 rounded-lg cursor-not-allowed"
                                          title="Docente sin teléfono registrado"
                                        >
                                          📊 WA Encuesta
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
