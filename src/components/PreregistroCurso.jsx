import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { formatearRangoFechas } from '../lib/formatoFechas';
import { descargarOficioRegistro } from '../lib/oficio';
import { descargarCriteriosInstructor } from '../lib/criteriosInstructor';
import {
  buscarCursoAsociado,
  esConvocatoriaExtemporanea,
  esPeriodoExtemporaneo,
  inferirPeriodoPorFechas,
  normalizarSemanaPeriodo,
  resolverFechasPreregistro,
  seleccionarConvocatoriaPrincipal,
} from '../lib/preregistroCursoMatch';
import { imprimirExpedienteCompletoPDF } from '../lib/expedientePreregistro';
import AutocompleteInput from './AutocompleteInput';
import EvaluacionInstructor from './EvaluacionInstructor';
import ModalExpedientePDF from './ModalExpedientePDF';
import EvidenciasDrivePanel from './EvidenciasDrivePanel';
import { esInstructorEnCampo } from '../lib/instructores';

const DEPARTAMENTOS = [
  'DEPARTAMENTO DE CIENCIAS BÁSICAS',
  'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS',
  'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA',
  'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL',
  'DEPARTAMENTO DE METAL-MECÁNICA',
  'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA',
  'DEPARTAMENTO DE SISTEMAS Y COMPUTACION',
  'DEPARTAMENTO DE CIENCIAS DE LA TIERRA',
  'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION',
  'DEPARTAMENTO DE DESARROLLO ACADÉMICO',
];

const MODALIDADES = ['Presencial', 'Virtual', 'Mixta'];
const HORARIOS = ['09:00 A 15:00 HRS', '15:00 A 20:00 HRS'];

const PREFIJOS_LUGAR_VALIDOS = ['AULA', 'TALLER', 'SALA', 'LABORATORIO', 'EDIFICIO DE', 'AUDIOVISUAL'];

const CARGOS_JEFATURA_SUGERIDOS = DEPARTAMENTOS.flatMap((d) => [
  `JEFE DEL ${d}`,
  `JEFA DEL ${d}`,
]);

const ESTADO_LABEL = {
  pendiente: { texto: 'En revisión', clase: 'bg-amber-100 text-amber-700' },
  aprobado: { texto: 'Aprobado', clase: 'bg-green-100 text-green-700' },
};

const LIMITE_MB = 3;
const LIMITE_BYTES = LIMITE_MB * 1024 * 1024;

function formatearPeso(bytes) {
  if (!bytes) return '0 KB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

function formVacio() {
  return {
    curso: '',
    objetivo: '',
    periodo: '',
    convocatoria_id: '',
    fecha_inicio: '',
    fecha_fin: '',
    horario: '',
    duracion_horas: '',
    modalidad: '',
    lugar: '',
    dirigido_a: '',
    nombre_jefe: '',
    jefatura_cargo: '',
    oficio_no: '',
  };
}

function archivosVacios() {
  return {
    cvu: null,
    fichaTecnica: null,
  };
}

function etiquetaPeriodo(p) {
  const norm = normalizarSemanaPeriodo(p);
  if (norm === 'PERIODO_1') return 'Periodo 1';
  if (norm === 'PERIODO_2') return 'Periodo 2';
  if (esPeriodoExtemporaneo(norm)) return 'Extemporáneo (curso dirigido)';
  return p || 'Sin periodo';
}

function aMayusculas(texto) {
  return texto.toUpperCase();
}

export default function PreregistroCurso({ docente, onSalir }) {
  const [misPreregistros, setMisPreregistros] = useState(null);
  const [cursosExistentes, setCursosExistentes] = useState([]);
  const [formAbierto, setFormAbierto] = useState(false);
  const [editandoItem, setEditandoItem] = useState(null); // { id, estadoOriginal, folioOriginal, cursoIdOriginal }
  const [form, setForm] = useState(formVacio());
  const [archivos, setArchivos] = useState(archivosVacios());
  const [guardando, setGuardando] = useState(false);
  const [imprimiendoId, setImprimiendoId] = useState(null);
  const [expedienteModal, setExpedienteModal] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [mensajeExito, setMensajeExito] = useState('');
  const [convocatoria, setConvocatoria] = useState(null);
  const [convocatoriasExtemporaneas, setConvocatoriasExtemporaneas] = useState([]);
  const [alcanceDirigido, setAlcanceDirigido] = useState('MISMO');
  const [horarioPersonalizado, setHorarioPersonalizado] = useState(false);
  const [formKey, setFormKey] = useState(Date.now());
  const [docentesNombres, setDocentesNombres] = useState([]);
  const formRef = useRef(null);
  
  // Estados para evaluación
  const [mostrarEvaluacion, setMostrarEvaluacion] = useState(false);
  const [preregistroSeleccionado, setPreregistroSeleccionado] = useState(null);
  const [evaluacionesExistentes, setEvaluacionesExistentes] = useState({});

  // Estado para formatos descargables (visible por defecto para que el docente los ubique fácil)
  const [formatosDescargables, setFormatosDescargables] = useState([]);
  const [mostrarFormatos, setMostrarFormatos] = useState(true);

  // Estado real de PDFs existentes en Storage por preregistro_id y estado de subida rápida en tarjeta
  const [archivosPorPreregistro, setArchivosPorPreregistro] = useState({});
  const [subiendoDocCard, setSubiendoDocCard] = useState(null); // { id, tipo }
  const [feedbackCard, setFeedbackCard] = useState(null); // { id, ok, texto }

  // Información de validación de archivos (peso, error, confirmación)
  const [infoArchivos, setInfoArchivos] = useState({
    cvu: { error: null, peso: null, nombre: null },
    fichaTecnica: { error: null, peso: null, nombre: null },
  });

  // Validador estricto de 3 MB para CVU y Ficha Técnica
  function manejarCambioArchivo(e, tipo, nombreEtiqueta) {
    const file = e.target.files?.[0];
    if (!file) return;

    // 1. Validar que sea PDF
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      e.target.value = '';
      setArchivos((prev) => ({ ...prev, [tipo]: null }));
      setInfoArchivos((prev) => ({
        ...prev,
        [tipo]: { error: `El archivo para "${nombreEtiqueta}" debe ser en formato PDF.`, peso: null, nombre: null },
      }));
      return;
    }

    // 2. Validar límite estricto de 3 MB
    if (file.size > LIMITE_BYTES) {
      const pesoExacto = formatearPeso(file.size);
      e.target.value = ''; // Limpiar el input para cancelar la selección
      setArchivos((prev) => ({ ...prev, [tipo]: null }));
      setInfoArchivos((prev) => ({
        ...prev,
        [tipo]: {
          error: `⚠️ El archivo seleccionado para ${nombreEtiqueta} pesa ${pesoExacto}, superando el límite de ${LIMITE_MB} MB. Por favor comprímelo antes de subirlo (por ejemplo en ilovepdf.com).`,
          peso: null,
          nombre: null,
        },
      }));
      return;
    }

    // 3. Archivo válido (<= 3 MB)
    setArchivos((prev) => ({ ...prev, [tipo]: file }));
    setInfoArchivos((prev) => ({
      ...prev,
      [tipo]: {
        error: null,
        peso: formatearPeso(file.size),
        nombre: file.name,
      },
    }));
  }

  async function subirPdfPreregistro(registroId, nombreArchivo, file) {
    const bucket = 'documentos_preregistro';
    const path = `${registroId}/${nombreArchivo}`;
    let resp = await supabase.storage.from(bucket).upload(path, file, {
      cacheControl: '3600',
      upsert: true,
    });
    if (resp.error) {
      const msgLower = String(resp.error.message || '').toLowerCase();
      if (msgLower.includes('row-level security') || msgLower.includes('policy') || resp.error.statusCode === '403') {
        const retry = await supabase.storage.from(bucket).upload(path, file, {
          cacheControl: '3600',
          upsert: false,
        });
        if (!retry.error) return retry.data;
      }
      throw resp.error;
    }
    return resp.data;
  }

  async function manejarSubidaRapidaCard(item, tipo, file, inputEl = null) {
    if (!file) return;
    const etiqueta = tipo === 'cvu' ? 'CVU del Instructor' : 'Ficha Técnica del Curso';
    const nombreArchivo = tipo === 'cvu' ? '1_cvu_instructor.pdf' : '2_ficha_tecnica.pdf';

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      if (inputEl) inputEl.value = '';
      const msg = `El archivo para "${etiqueta}" debe estar en formato PDF.`;
      setErrorMsg(msg);
      setFeedbackCard({ id: item.id, ok: false, texto: msg });
      return;
    }
    if (file.size > LIMITE_BYTES) {
      if (inputEl) inputEl.value = '';
      const msg = `⚠️ El archivo seleccionado para ${etiqueta} pesa ${formatearPeso(file.size)} y supera el límite de ${LIMITE_MB} MB. Comprímelo antes de subirlo.`;
      setErrorMsg(msg);
      setFeedbackCard({ id: item.id, ok: false, texto: msg });
      return;
    }

    setErrorMsg('');
    setMensajeExito('');
    setFeedbackCard(null);
    setSubiendoDocCard({ id: item.id, tipo });
    try {
      await subirPdfPreregistro(item.id, nombreArchivo, file);
      const { data: filesList } = await supabase.storage.from('documentos_preregistro').list(item.id);
      if (Array.isArray(filesList)) {
        setArchivosPorPreregistro((prev) => ({
          ...prev,
          [item.id]: filesList.map((f) => f.name),
        }));
      } else {
        setArchivosPorPreregistro((prev) => {
          const actuales = Array.isArray(prev[item.id]) ? prev[item.id] : [];
          return {
            ...prev,
            [item.id]: actuales.includes(nombreArchivo) ? actuales : [...actuales, nombreArchivo],
          };
        });
      }
      const okMsg = `✅ ${etiqueta} subida correctamente para "${item.curso}".`;
      setMensajeExito(okMsg);
      setFeedbackCard({ id: item.id, ok: true, texto: `✅ ${etiqueta} guardada correctamente en el expediente.` });
    } catch (err) {
      console.error('Error en subida rápida:', err);
      const errMsg = `No se pudo subir ${etiqueta}: ${err?.message || 'Error de conexión o permisos'}. Intenta de nuevo.`;
      setErrorMsg(errMsg);
      setFeedbackCard({ id: item.id, ok: false, texto: errMsg });
    } finally {
      if (inputEl) inputEl.value = '';
      setSubiendoDocCard(null);
    }
  }

  // Abrir documento cargado del docente (abre popup sincrónico o visor integrado en Safari)
  async function abrirDocumento(registroId, tipo, archivoLocal = null) {
    const nombreArchivo = tipo === 'cvu' ? '1_cvu_instructor.pdf' : '2_ficha_tecnica.pdf';
    const tituloDoc = tipo === 'cvu' ? 'CVU del Instructor' : 'Ficha Técnica del Curso';

    if (!archivoLocal) {
      const lista = archivosPorPreregistro[registroId];
      if (Array.isArray(lista) && !lista.includes(nombreArchivo)) {
        const msg = `⚠️ El archivo "${tituloDoc}" aún no se encuentra guardado en el sistema. Usa el botón "⬆️ Subir PDF" en la tarjeta de la propuesta para cargarlo nuevamente.`;
        setErrorMsg(msg);
        setFeedbackCard({ id: registroId, ok: false, texto: msg });
        return;
      }
    }

    const preVentana = window.open('', '_blank');
    try {
      if (archivoLocal) {
        const localUrl = URL.createObjectURL(archivoLocal);
        if (preVentana) {
          preVentana.location.href = localUrl;
          setTimeout(() => URL.revokeObjectURL(localUrl), 120000);
          return;
        }
        setExpedienteModal({
          blobUrl: localUrl,
          nombreDescarga: archivoLocal.name || nombreArchivo,
          tituloCurso: tituloDoc,
          totalIncluidos: 1,
          totalPaginas: 0,
          nombresIncluidos: [tituloDoc],
          omitidos: [],
        });
        return;
      }

      const { data, error } = await supabase.storage
        .from('documentos_preregistro')
        .download(`${registroId}/${nombreArchivo}`);

      if (error || !data) {
        if (preVentana && !preVentana.closed) preVentana.close();
        setArchivosPorPreregistro((prev) => {
          const actuales = Array.isArray(prev[registroId]) ? prev[registroId] : [];
          return { ...prev, [registroId]: actuales.filter((n) => n !== nombreArchivo) };
        });
        const msg = `⚠️ No se encontró "${tituloDoc}" en el servidor (pudo fallar la subida anterior). Sube el PDF nuevamente usando el botón en tu tarjeta.`;
        setErrorMsg(msg);
        setFeedbackCard({ id: registroId, ok: false, texto: msg });
        return;
      }

      const blobUrl = URL.createObjectURL(data);
      if (preVentana) {
        preVentana.location.href = blobUrl;
        setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
        return;
      }
      setExpedienteModal({
        blobUrl,
        nombreDescarga: nombreArchivo,
        tituloCurso: tituloDoc,
        totalIncluidos: 1,
        totalPaginas: 0,
        nombresIncluidos: [tituloDoc],
        omitidos: [],
      });
    } catch (e) {
      if (preVentana && !preVentana.closed) preVentana.close();
      setErrorMsg(`No se pudo abrir el archivo (${tipo === 'cvu' ? 'CVU' : 'Ficha Técnica'}): ${e.message}`);
    }
  }

  useEffect(() => {
    cargar();
    cargarConvocatoria();
    cargarDocentes();
    cargarFormatos();
  }, []);

  async function cargarDocentes() {
    const { data } = await supabase
      .from('docentes')
      .select('nombre_completo')
      .order('nombre_completo', { ascending: true });
    
    if (data) setDocentesNombres(data.map(d => d.nombre_completo));
  }

  async function cargarFormatos() {
    const { data } = await supabase.storage.from('documentos_preregistro').list('formatos_plantillas');
    if (data) {
      setFormatosDescargables(data.filter(a => a.name !== '.emptyFolderPlaceholder' && a.name !== '.emptyFolder'));
    }
  }

  async function descargarFormatoOPlantilla(nombre) {
    const { data } = await supabase.storage.from('documentos_preregistro').download(`formatos_plantillas/${nombre}`);
    if (data) {
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
  }

  async function cargar() {
    const [{ data }, { data: cursosData }] = await Promise.all([
      supabase
        .from('preregistro_cursos')
        .select('*, docentes(nombre_completo, email, departamento)')
        .eq('docente_id', docente.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('cursos')
        .select('id, folio, nombre, instructor, convocatoria_id, fecha_inicio, fecha_fin, semana, horario, horas, tipo, status, objetivo, departamento, convocatorias(id, nombre, mes, anio, fecha_inicio)')
        .order('created_at', { ascending: false })
        .limit(500),
    ]);
    setMisPreregistros(data || []);
    setCursosExistentes(cursosData || []);

    if (data && data.length > 0) {
      cargarEvaluaciones(data.map(item => item.id));
      Promise.all(
        data.map(async (item) => {
          try {
            const { data: files, error } = await supabase.storage
              .from('documentos_preregistro')
              .list(item.id);
            if (!error && Array.isArray(files)) {
              return [item.id, files.map((f) => f.name)];
            }
          } catch {}
          return [item.id, null];
        })
      ).then((entries) => {
        setArchivosPorPreregistro(Object.fromEntries(entries));
      });
    } else {
      setArchivosPorPreregistro({});
    }
  }

  async function cargarEvaluaciones(preregistroIds) {
    if (preregistroIds.length === 0) return;
    const { data } = await supabase
      .from('evaluaciones_instructores')
      .select('*')
      .in('preregistro_id', preregistroIds);

    if (data) {
      const mapa = {};
      data.forEach(evalItem => { mapa[evalItem.preregistro_id] = evalItem; });
      setEvaluacionesExistentes(mapa);
    }
  }

  async function cargarConvocatoria() {
    const { data } = await supabase
      .from('convocatorias')
      .select('id, nombre, activo, fecha_inicio, fecha_fin, periodo1_inicio, periodo1_fin, periodo2_inicio, periodo2_fin')
      .eq('activo', true)
      .order('fecha_inicio', { ascending: false });
    const lista = data || [];
    const principal = seleccionarConvocatoriaPrincipal(lista);
    setConvocatoria(principal);
    setConvocatoriasExtemporaneas(
      lista.filter(
        (c) =>
          esConvocatoriaExtemporanea(c) ||
          (c.id !== principal?.id && !c.periodo1_inicio && !c.periodo2_inicio)
      )
    );
  }

  function abrirNuevoExtemporaneo(convExt = null) {
    resetearFormulario();
    setMensajeExito('');
    const elegida = convExt || convocatoriasExtemporaneas[0] || null;
    setForm({
      ...formVacio(),
      periodo: 'Extemporáneo',
      convocatoria_id: elegida?.id || '',
    });
    setFormKey(Date.now());
    setFormAbierto(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  function validarLugar(lugar, modalidad) {
    if (modalidad === 'Virtual') return true;
    const l = lugar.trim().toUpperCase();
    return PREFIJOS_LUGAR_VALIDOS.some((prefijo) => l.startsWith(prefijo));
  }

  function resetearFormulario() {
    setForm(formVacio());
    setArchivos(archivosVacios());
    setInfoArchivos({
      cvu: { error: null, peso: null, nombre: null },
      fichaTecnica: { error: null, peso: null, nombre: null },
    });
    setFormKey(Date.now());
    setAlcanceDirigido('MISMO');
    setHorarioPersonalizado(false);
    setEditandoItem(null);
    setErrorMsg('');
  }

  function iniciarEdicion(item, cursoAsociado) {
    const { fechaInicio, fechaFin } = resolverFechasPreregistro(item, cursoAsociado, convocatoria);
    const esTodoItd = item.dirigido_a === 'INSTITUTO TECNOLÓGICO DE DURANGO';
    const deptoDefault = item.docentes?.departamento || docente?.departamento || DEPARTAMENTOS[0];
    const horarioInicial = item.horario || '';

    setForm({
      curso: item.curso || '',
      objetivo: item.objetivo || '',
      periodo: normalizarSemanaPeriodo(item.periodo || ''),
      convocatoria_id: item.convocatoria_id || cursoAsociado?.convocatoria_id || '',
      fecha_inicio: fechaInicio ? String(fechaInicio).slice(0, 10) : '',
      fecha_fin: fechaFin ? String(fechaFin).slice(0, 10) : '',
      horario: horarioInicial,
      duracion_horas: item.duracion_horas ? String(item.duracion_horas) : '',
      modalidad: item.modalidad || '',
      lugar: item.lugar || '',
      dirigido_a: esTodoItd ? deptoDefault : (item.dirigido_a || ''),
      nombre_jefe: item.nombre_jefe || '',
      jefatura_cargo: item.jefatura_cargo || '',
      oficio_no: String(item.oficio_no || '').split('/')[0].replace(/[^0-9]/g, ''),
    });
    setAlcanceDirigido(esTodoItd ? 'TODO_ITD' : 'MISMO');
    setHorarioPersonalizado(Boolean(horarioInicial) && !HORARIOS.includes(horarioInicial));
    setArchivos(archivosVacios());
    setInfoArchivos({
      cvu: { error: null, peso: null, nombre: null },
      fichaTecnica: { error: null, peso: null, nombre: null },
    });
    setEditandoItem({
      id: item.id,
      estadoOriginal: item.estado,
      folioOriginal: item.folio_asignado || cursoAsociado?.folio || null,
      cursoIdOriginal: item.curso_id || cursoAsociado?.id || null,
      createdAtOriginal: item.created_at || null,
      docentesOriginal: item.docentes || { nombre_completo: docente?.nombre_completo },
    });
    setErrorMsg('');
    setMensajeExito('');
    setFormKey(Date.now());
    setFormAbierto(true);

    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  function cerrarExpedienteModal() {
    if (expedienteModal?.blobUrl && !expedienteModal?.esUrlExterna) {
      URL.revokeObjectURL(expedienteModal.blobUrl);
    }
    setExpedienteModal(null);
  }

  async function manejarImprimirTodos(itemParaImprimir, evaluacion, folio = null, archivosLocales = null) {
    setImprimiendoId(itemParaImprimir.id);
    setErrorMsg('');
    try {
      const todasConvs = [convocatoria, ...convocatoriasExtemporaneas].filter(Boolean);
      const convDestino =
        todasConvs.find((c) => c.id === itemParaImprimir.convocatoria_id) || convocatoria;
      const res = await imprimirExpedienteCompletoPDF({
        item: itemParaImprimir,
        evaluacion,
        convocatoria: convDestino,
        folio,
        archivosLocales,
        modo: 'modal',
      });
      if (expedienteModal?.blobUrl && !expedienteModal?.esUrlExterna) {
        URL.revokeObjectURL(expedienteModal.blobUrl);
      }
      setExpedienteModal(res);
    } catch (e) {
      setErrorMsg('No se pudo preparar el expediente completo: ' + e.message);
    } finally {
      setImprimiendoId(null);
    }
  }

  function esErrorColumnaInexistente(err) {
    if (!err) return false;
    const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase();
    return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
  }

  async function guardar(e) {
    e.preventDefault();
    setErrorMsg('');
    setMensajeExito('');

    const faltantes = [];
    if (!form.curso.trim()) faltantes.push('Nombre del curso');
    if (!form.objetivo.trim()) faltantes.push('Objetivo');
    if (!form.periodo) faltantes.push('Periodo');
    if (!form.fecha_inicio) faltantes.push('Fecha de inicio');
    if (!form.fecha_fin) faltantes.push('Fecha de fin');
    if (!form.horario) faltantes.push('Horario');
    if (!form.duracion_horas) faltantes.push('Duración');
    if (!form.modalidad) faltantes.push('Modalidad');
    if (form.modalidad !== 'Virtual' && !form.lugar.trim()) faltantes.push('Lugar');
    if (!form.dirigido_a) faltantes.push('Departamento');
    if (!form.nombre_jefe.trim()) faltantes.push('Nombre del jefe(a) de departamento');
    if (!form.jefatura_cargo.trim()) faltantes.push('Cargo del jefe(a) de departamento');
    if (!form.oficio_no.trim()) faltantes.push('Número de oficio');
    
    // Al crear una nueva propuesta ambos PDFs son obligatorios; al editar son opcionales (se conservan los anteriores)
    if (!editandoItem) {
      if (!archivos.cvu) faltantes.push('Archivo PDF 1 (CVU)');
      if (!archivos.fichaTecnica) faltantes.push('Archivo PDF 2 (Ficha Técnica)');
    }

    if (faltantes.length) {
      setErrorMsg('Faltan campos/archivos por llenar: ' + faltantes.join(', '));
      return;
    }

    if (form.fecha_inicio && form.fecha_fin && form.fecha_fin < form.fecha_inicio) {
      setErrorMsg('La fecha de fin del curso no puede ser anterior a la fecha de inicio.');
      return;
    }

    if (!validarLugar(form.lugar, form.modalidad)) {
      setErrorMsg('El "Lugar" debe ser específico. Si es virtual, deja el campo vacío y elige modalidad Virtual.');
      return;
    }

    setGuardando(true);
    const dirigidoAFinal = alcanceDirigido === 'TODO_ITD' ? 'INSTITUTO TECNOLÓGICO DE DURANGO' : form.dirigido_a;

    if (editandoItem) {
      const payloadBase = {
        curso: form.curso,
        objetivo: form.objetivo,
        periodo: normalizarSemanaPeriodo(form.periodo),
        horario: form.horario,
        duracion_horas: Number(form.duracion_horas),
        modalidad: form.modalidad,
        lugar: form.modalidad === 'Virtual' ? '' : form.lugar,
        dirigido_a: dirigidoAFinal,
        nombre_jefe: form.nombre_jefe,
        jefatura_cargo: form.jefatura_cargo,
        oficio_no: form.oficio_no,
        estado: 'pendiente',
      };

      const payloadExtendido = {
        ...payloadBase,
        fecha_inicio: form.fecha_inicio || null,
        fecha_fin: form.fecha_fin || null,
        ...(editandoItem.folioOriginal ? { folio_asignado: editandoItem.folioOriginal } : {}),
        ...(editandoItem.cursoIdOriginal ? { curso_id: editandoItem.cursoIdOriginal } : {}),
      };

      let resp = await supabase
        .from('preregistro_cursos')
        .update(payloadExtendido)
        .eq('id', editandoItem.id)
        .select();

      if (resp.error && esErrorColumnaInexistente(resp.error)) {
        resp = await supabase
          .from('preregistro_cursos')
          .update(payloadBase)
          .eq('id', editandoItem.id)
          .select();
      }

      if (resp.error) {
        setErrorMsg('No se pudo actualizar el oficio: ' + resp.error.message);
        setGuardando(false);
        return;
      }

      if (!resp.data || resp.data.length === 0) {
        setErrorMsg('La base de datos no permitió modificar este preregistro por permisos (RLS). Solicita al Superadministrador ejecutar el script SQL `supabase/preregistro_edicion.sql`.');
        setGuardando(false);
        return;
      }

      // Reemplazar PDFs solo si el usuario seleccionó archivos nuevos
      try {
        if (archivos.cvu) {
          await subirPdfPreregistro(editandoItem.id, '1_cvu_instructor.pdf', archivos.cvu);
        }
        if (archivos.fichaTecnica) {
          await subirPdfPreregistro(editandoItem.id, '2_ficha_tecnica.pdf', archivos.fichaTecnica);
        }
      } catch (uploadError) {
        console.error('Error al reemplazar archivos:', uploadError);
        setErrorMsg(
          `Los datos del oficio se actualizaron, pero falló la subida del PDF (${uploadError?.message || 'error'}). Puedes subir el archivo faltante directamente desde la tarjeta de la propuesta.`
        );
        setGuardando(false);
        cargar();
        return;
      }

      // Sincronizar convocatoria_id si existe la columna (sin bloquear si no existe)
      if (form.convocatoria_id && esPeriodoExtemporaneo(form.periodo)) {
        try {
          await supabase
            .from('preregistro_cursos')
            .update({ convocatoria_id: form.convocatoria_id })
            .eq('id', editandoItem.id);
        } catch {}
      }

      // Sincronizar el nombre del curso en la evaluación existente si cambió
      try {
        await supabase
          .from('evaluaciones_instructores')
          .update({ curso_nombre: form.curso })
          .eq('preregistro_id', editandoItem.id);
      } catch {}

      const folioAviso = editandoItem.folioOriginal;
      setGuardando(false);
      resetearFormulario();
      setFormAbierto(false);
      setMensajeExito(
        folioAviso
          ? `✅ Oficio actualizado correctamente. Regresó a "En revisión" para nueva aprobación del Superadministrador conservando su folio ${folioAviso}. Ya puedes descargar el nuevo PDF del oficio.`
          : '✅ Oficio actualizado correctamente y enviado a revisión. Ya puedes descargar el nuevo PDF del oficio.'
      );
      cargar();
      return;
    }

    // Alta de nueva propuesta
    const insertBase = {
      curso: form.curso,
      objetivo: form.objetivo,
      periodo: normalizarSemanaPeriodo(form.periodo),
      horario: form.horario,
      duracion_horas: Number(form.duracion_horas),
      modalidad: form.modalidad,
      lugar: form.modalidad === 'Virtual' ? '' : form.lugar,
      dirigido_a: dirigidoAFinal,
      nombre_jefe: form.nombre_jefe,
      jefatura_cargo: form.jefatura_cargo,
      oficio_no: form.oficio_no,
      docente_id: docente.id,
    };
    const insertExtendido = {
      ...insertBase,
      fecha_inicio: form.fecha_inicio || null,
      fecha_fin: form.fecha_fin || null,
    };

    let respNuevo = await supabase.from('preregistro_cursos').insert(insertExtendido).select().single();
    if (respNuevo.error && esErrorColumnaInexistente(respNuevo.error)) {
      respNuevo = await supabase.from('preregistro_cursos').insert(insertBase).select().single();
    }

    if (respNuevo.error) {
      setErrorMsg(respNuevo.error.message);
      setGuardando(false);
      return;
    }

    const registroId = respNuevo.data.id;

    if (form.convocatoria_id && esPeriodoExtemporaneo(form.periodo)) {
      try {
        await supabase
          .from('preregistro_cursos')
          .update({ convocatoria_id: form.convocatoria_id })
          .eq('id', registroId);
      } catch {}
    }

    try {
      const resultados = await Promise.allSettled([
        subirPdfPreregistro(registroId, '1_cvu_instructor.pdf', archivos.cvu),
        subirPdfPreregistro(registroId, '2_ficha_tecnica.pdf', archivos.fichaTecnica),
      ]);

      const falloCvu = resultados[0].status === 'rejected' ? resultados[0].reason : null;
      const falloFicha = resultados[1].status === 'rejected' ? resultados[1].reason : null;

      if (falloCvu || falloFicha) {
        const faltantesUpload = [
          falloCvu ? `CVU (${falloCvu?.message || 'error'})` : null,
          falloFicha ? `Ficha Técnica (${falloFicha?.message || 'error'})` : null,
        ].filter(Boolean);

        // Convertir el formulario actual a modo edición del registro recién creado para no duplicarlo al reintentar
        setEditandoItem({
          id: registroId,
          estadoOriginal: 'pendiente',
          folioOriginal: null,
          cursoIdOriginal: null,
          createdAtOriginal: respNuevo.data?.created_at || new Date().toISOString(),
          docentesOriginal: { nombre_completo: docente?.nombre_completo },
        });
        setErrorMsg(
          `El oficio se guardó en el sistema, pero falló la subida de: ${faltantesUpload.join(' y ')}. Vuelve a seleccionar el archivo faltante y presiona "Guardar cambios", o súbelo directo en tu tarjeta de "Mis propuestas".`
        );
        setGuardando(false);
        cargar();
        return;
      }
    } catch (uploadError) {
      console.error('Error al subir los archivos:', uploadError);
      setErrorMsg(`El registro se guardó, pero hubo un error al subir los archivos PDF: ${uploadError?.message || ''}`);
      setGuardando(false);
      cargar();
      return;
    }

    setGuardando(false);
    resetearFormulario();
    setFormAbierto(false);
    setMensajeExito('✅ Propuesta registrada correctamente. Ahora puedes evaluar al instructor y descargar tu Oficio de Registro.');
    cargar();
  }

  function abrirEvaluacion(item) {
    setPreregistroSeleccionado(item);
    setMostrarEvaluacion(true);
  }

  function cerrarEvaluacion() {
    setMostrarEvaluacion(false);
    setPreregistroSeleccionado(null);
  }

  async function handleEvaluacionGuardada(data) {
    setEvaluacionesExistentes(prev => ({ ...prev, [data.preregistro_id]: data }));
    cerrarEvaluacion();
    await cargar();
  }

  const fechasPeriodo1 = convocatoria?.periodo1_inicio && convocatoria?.periodo1_fin
    ? formatearRangoFechas(convocatoria.periodo1_inicio, convocatoria.periodo1_fin)
    : null;
  const fechasPeriodo2 = convocatoria?.periodo2_inicio && convocatoria?.periodo2_fin
    ? formatearRangoFechas(convocatoria.periodo2_inicio, convocatoria.periodo2_fin)
    : null;

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      
      {onSalir && (
        <button 
          onClick={onSalir}
          className="mb-6 text-sm font-medium text-itd-navy/70 hover:text-itd-navy flex items-center gap-1"
        >
          ← Volver al menú principal
        </button>
      )}

      <div className="mb-6 p-4 bg-itd-sand/30 rounded-xl border border-itd-navy/10">
        <h3 className="font-semibold text-itd-navyDark mb-2 flex items-center gap-2">
          ℹ️ Información Importante
        </h3>
        <p className="text-sm text-itd-navyDark/80">
          En esta sección podrás proponer un curso y subir la documentación requerida (CVU y Ficha Técnica). 
          Una vez enviada la propuesta y realizada la evaluación del instructor, los administradores revisarán 
          la información. <strong>Si el curso es autorizado, se publicará oficialmente para que los docentes 
          puedan inscribirse.</strong> 
        </p>
      </div>

      {/* ENCABEZADO PRINCIPAL: CONVOCATORIA REGULAR (ACCIÓN PRINCIPAL) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 p-4 sm:p-5 rounded-xl bg-gradient-to-r from-slate-50 via-white to-blue-50/50 border-2 border-itd-navy/15 shadow-xs">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-bold text-itd-navy flex flex-wrap items-center gap-2">
            <span>Preregistro de Curso</span>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
              {convocatoria?.nombre ? `Convocatoria ${convocatoria.nombre}` : 'Convocatoria Activa'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-itd-navyDark/75 mt-1">
            Propón un curso de la convocatoria regular (Periodo 1 o Periodo 2), adjunta tu CVU y Ficha Técnica en PDF, y evalúa al instructor.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (formAbierto) {
              resetearFormulario();
              setFormAbierto(false);
            } else {
              resetearFormulario();
              setMensajeExito('');
              setFormAbierto(true);
            }
          }}
          disabled={!convocatoria && convocatoriasExtemporaneas.length === 0}
          className={`shrink-0 rounded-lg px-5 py-3.5 text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer transform hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-40 disabled:cursor-not-allowed ${
            formAbierto
              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
              : 'bg-red-600 hover:bg-red-700 text-white font-bold hover:shadow-lg border-2 border-red-700'
          }`}
        >
          {formAbierto ? (
            <>
              <span className="text-base font-bold">✕</span>
              <span className="font-bold">{editandoItem ? 'Cancelar edición' : 'Cancelar propuesta'}</span>
            </>
          ) : (
            <span className="font-bold tracking-wide text-white">+ Proponer Nuevo Curso</span>
          )}
        </button>
      </div>

      {/* APARTADO SECUNDARIO: CONVOCATORIAS EXTEMPORÁNEAS / CURSOS DIRIGIDOS */}
      {convocatoriasExtemporaneas.length > 0 && (
        <div className="mb-5 rounded-xl border border-purple-200 bg-purple-50/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs sm:text-sm font-bold text-purple-950 flex flex-wrap items-center gap-2">
                <span>📌 Cursos Extemporáneos / Dirigidos</span>
                <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                  Fuera de periodo regular ({convocatoriasExtemporaneas.length})
                </span>
              </p>
              <p className="text-xs text-purple-900/80 mt-0.5">
                Úsalo únicamente si tu curso es dirigido o se impartió fuera de los periodos regulares. Haz clic en la convocatoria correspondiente:
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {convocatoriasExtemporaneas.map((convExt) => {
              const seleccionada =
                formAbierto &&
                esPeriodoExtemporaneo(form.periodo) &&
                form.convocatoria_id === convExt.id;
              return (
                <button
                  key={convExt.id}
                  type="button"
                  onClick={() => abrirNuevoExtemporaneo(convExt)}
                  className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                    seleccionada
                      ? 'bg-white border-purple-600 ring-2 ring-purple-200 shadow-sm'
                      : 'bg-white/95 border-purple-200 hover:border-purple-400 hover:bg-purple-50/40 shadow-2xs'
                  }`}
                >
                  <p className="text-xs font-bold text-purple-950 leading-snug break-words">
                    📌 {convExt.nombre}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    {convExt.fecha_inicio && convExt.fecha_fin ? (
                      <span className="text-purple-700 font-medium">
                        📅 {formatearRangoFechas(convExt.fecha_inicio, convExt.fecha_fin)}
                      </span>
                    ) : (
                      <span className="text-purple-600">Fechas especiales</span>
                    )}
                    <span className="font-semibold text-purple-800">
                      {seleccionada ? '✓ Seleccionada' : 'Registrar aquí →'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mensajeExito && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
          <span>{mensajeExito}</span>
          <button
            type="button"
            onClick={() => setMensajeExito('')}
            className="text-emerald-700 hover:text-emerald-950 font-bold text-xs px-2 py-0.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {!formAbierto && errorMsg && (
        <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-700 hover:text-rose-950 font-bold text-xs px-2 py-0.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* SECCIÓN DESTACADA: FORMATOS Y PLANTILLAS EN BLANCO PARA DESCARGA */}
      {formatosDescargables.length > 0 && (
        <div className="mb-6 rounded-xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 via-yellow-50/90 to-amber-50 shadow-sm transition-all overflow-hidden">
          <button
            type="button"
            onClick={() => setMostrarFormatos(!mostrarFormatos)}
            className="w-full p-3.5 sm:px-5 sm:py-3.5 flex items-center justify-between text-left cursor-pointer group hover:bg-amber-100/60 transition-colors"
          >
            <div className="flex items-start sm:items-center gap-3">
              <span className="text-2xl shrink-0">📥</span>
              <div>
                <p className="text-sm font-bold text-amber-950 flex flex-wrap items-center gap-2">
                  <span>Descarga aquí los Formatos y Plantillas (CVU y Ficha Técnica)</span>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-2xs">
                    Plantillas en blanco ({formatosDescargables.length})
                  </span>
                </p>
                <p className="text-xs text-amber-900/90 mt-0.5 font-medium">
                  ¿Te falta el formato de CVU o Ficha Técnica? Descárgalos aquí, llénalos y guárdalos en PDF antes de subir tu propuesta.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-amber-950 px-3 py-1.5 bg-white rounded-lg border border-amber-300 shadow-2xs shrink-0 ml-2 group-hover:bg-amber-100">
              {mostrarFormatos ? '▲ Ocultar' : '▼ Ver plantillas'}
            </span>
          </button>

          {mostrarFormatos && (
            <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-amber-300/70 bg-white/75 space-y-3">
              <div className="p-2.5 rounded-lg bg-purple-50 border border-purple-200 text-xs text-purple-950 leading-relaxed">
                ℹ️ <strong>Pasos:</strong> Descarga el formato que necesites, complétalo y guárdalo en <strong>PDF</strong>. Cuando tengas listos tus 2 PDFs, presiona el botón rojo <strong>"+ Proponer Nuevo Curso"</strong>.
              </div>

              <div className="flex flex-wrap gap-2.5">
                {formatosDescargables.map((f) => {
                  const nombreMinusculas = f.name.toLowerCase();
                  const esRequerido = nombreMinusculas.includes('cvu') || nombreMinusculas.includes('ficha');
                  return (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() => descargarFormatoOPlantilla(f.name)}
                      className={`text-xs px-3.5 py-2 rounded-lg border-2 shadow-xs flex items-center gap-2 transition-all cursor-pointer ${
                        esRequerido
                          ? 'bg-purple-800 border-purple-900 text-white hover:bg-purple-900 font-bold'
                          : 'bg-white border-amber-300 text-amber-950 hover:bg-amber-50 font-semibold'
                      }`}
                      title={`Descargar ${f.name}`}
                    >
                      <span>⬇️</span>
                      <span>{f.name}</span>
                      {esRequerido && (
                        <span className="text-[9px] bg-amber-400 text-purple-950 px-1.5 py-0.5 rounded font-extrabold uppercase tracking-wider">
                          Requerido
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {!convocatoria && convocatoriasExtemporaneas.length === 0 && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
          Por ahora no hay una convocatoria activa con fechas de periodo publicadas.
        </p>
      )}

      {formAbierto && (convocatoria || convocatoriasExtemporaneas.length > 0) && (
        <form ref={formRef} key={formKey} onSubmit={guardar} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-itd-navy/10 pt-6">
          {editandoItem ? (
            <div className="sm:col-span-2 rounded-xl border border-blue-300 bg-blue-50 p-3.5 text-xs text-blue-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <span>✏️ Editando Oficio de Registro y datos de propuesta</span>
                {editandoItem.folioOriginal && (
                  <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-mono text-[11px]">
                    Folio: {editandoItem.folioOriginal}
                  </span>
                )}
              </p>
              <p>
                {editandoItem.estadoOriginal === 'aprobado'
                  ? `Este curso ya estaba autorizado${editandoItem.folioOriginal ? ` con el folio ${editandoItem.folioOriginal}` : ''}. Al guardar los cambios, volverá a "En revisión" para que el Superadministrador lo autorice nuevamente conservando exactamente el mismo folio.`
                  : 'Actualiza los datos o fechas del curso. Puedes conservar los archivos PDF que ya cargaste o subir nuevos para reemplazarlos.'}
              </p>
            </div>
          ) : (
            <div className="sm:col-span-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
              ⚠️ Cuida la ortografía y los acentos. <strong>Todos los campos y documentos PDF son obligatorios.</strong>
            </div>
          )}

          {errorMsg && <p className="sm:col-span-2 text-sm font-medium text-red-600 bg-red-50 p-3 rounded-lg border border-red-200">{errorMsg}</p>}

          <input required placeholder="Nombre del curso" value={form.curso} onChange={(e) => setForm({ ...form, curso: aMayusculas(e.target.value) })} className="sm:col-span-2 rounded-lg border border-itd-navy/20 px-3 py-2 text-sm uppercase" />
          <textarea required placeholder="Objetivo del curso" value={form.objetivo} onChange={(e) => setForm({ ...form, objetivo: e.target.value })} rows={3} className="sm:col-span-2 rounded-lg border border-itd-navy/20 px-3 py-2 text-sm" />

          <div>
            <select
              required
              value={form.periodo}
              onChange={(e) => {
                const p = e.target.value;
                const esExt = esPeriodoExtemporaneo(p);
                const autoIni = p === 'PERIODO_2' ? convocatoria?.periodo2_inicio : p === 'PERIODO_1' ? convocatoria?.periodo1_inicio : '';
                const autoFin = p === 'PERIODO_2' ? convocatoria?.periodo2_fin : p === 'PERIODO_1' ? convocatoria?.periodo1_fin : '';
                const teniaFechasDePeriodo =
                  (form.fecha_inicio === (convocatoria?.periodo1_inicio || '') && form.fecha_fin === (convocatoria?.periodo1_fin || '')) ||
                  (form.fecha_inicio === (convocatoria?.periodo2_inicio || '') && form.fecha_fin === (convocatoria?.periodo2_fin || ''));
                  setForm({
                    ...form,
                    periodo: p,
                    convocatoria_id: esExt ? (form.convocatoria_id || convocatoriasExtemporaneas[0]?.id || '') : '',
                    fecha_inicio: esExt ? (teniaFechasDePeriodo ? '' : form.fecha_inicio) : (autoIni || form.fecha_inicio),
                    fecha_fin: esExt ? (teniaFechasDePeriodo ? '' : form.fecha_fin) : (autoFin || form.fecha_fin),
                  });
                }}
                className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
              >
                <option value="">Periodo…</option>
                <option value="PERIODO_1">Periodo 1{fechasPeriodo1 ? ` (${fechasPeriodo1})` : ''}</option>
                <option value="PERIODO_2">Periodo 2{fechasPeriodo2 ? ` (${fechasPeriodo2})` : ''}</option>
                <option value="Extemporáneo">Extemporáneo (curso dirigido / fuera de periodo)</option>
              </select>
            </div>

            {(() => {
              const esHorarioEstandar = HORARIOS.includes(form.horario);
              const mostrarCustom = horarioPersonalizado || (Boolean(form.horario) && !esHorarioEstandar);
              const permitirPersonalizado = esPeriodoExtemporaneo(form.periodo) || mostrarCustom;
              return (
                <div className="space-y-1.5">
                  <select
                    required={!mostrarCustom}
                    value={mostrarCustom ? '__OTRO__' : form.horario}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__OTRO__') {
                        setHorarioPersonalizado(true);
                        setForm((prev) => ({
                          ...prev,
                          horario: HORARIOS.includes(prev.horario) ? '' : prev.horario,
                        }));
                        return;
                      }
                      setHorarioPersonalizado(false);
                      setForm((prev) => ({ ...prev, horario: val }));
                    }}
                    className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Horario…</option>
                    {HORARIOS.map((h) => <option key={h} value={h}>{h}</option>)}
                    {permitirPersonalizado && (
                      <option value="__OTRO__">Otro horario (personalizado)…</option>
                    )}
                  </select>
                  {mostrarCustom && (
                    <input
                      required
                      type="text"
                      placeholder="Ej. 17:00 A 19:00 HRS"
                      value={form.horario}
                      onChange={(e) => setForm((prev) => ({ ...prev, horario: aMayusculas(e.target.value) }))}
                      className="w-full rounded-lg border border-purple-300 bg-purple-50/40 px-3 py-2 text-sm uppercase"
                    />
                  )}
                </div>
              );
            })()}

            {esPeriodoExtemporaneo(form.periodo) && (
              <div className="sm:col-span-2 rounded-xl border border-purple-200 bg-purple-50/80 px-3.5 py-3 text-xs text-purple-950 space-y-2">
                <p>
                  📌 <strong>Curso Extemporáneo (dirigido):</strong> captura las fechas reales en que se impartió o impartirá (por ejemplo, noviembre o diciembre). Se registrará en el periodo inmediato siguiente sin publicarse junto con los cursos abiertos regulares hasta que Administración habilite su registro.
                </p>
                {convocatoriasExtemporaneas.length > 0 && (
                  <label className="block font-semibold text-purple-950">
                    Convocatoria extemporánea a la que pertenece:
                    <select
                      value={form.convocatoria_id || convocatoriasExtemporaneas[0]?.id || ''}
                      onChange={(e) => setForm({ ...form, convocatoria_id: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-purple-300 bg-white px-3 py-2 text-sm font-normal text-itd-navyDark"
                    >
                      {convocatoriasExtemporaneas.map((convExt) => (
                        <option key={convExt.id} value={convExt.id}>
                          {convExt.nombre}
                          {convExt.fecha_inicio && convExt.fecha_fin
                            ? ` (${formatearRangoFechas(convExt.fecha_inicio, convExt.fecha_fin)})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}

          <label className="text-xs font-medium text-itd-navyDark/70">
            Fecha de inicio del curso *
            <input
              type="date"
              required
              value={form.fecha_inicio || ''}
              onChange={(e) => {
                const nuevaIni = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  fecha_inicio: nuevaIni,
                  periodo: inferirPeriodoPorFechas(nuevaIni, prev.fecha_fin, convocatoria, prev.periodo),
                }));
              }}
              className="mt-1 w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm text-itd-navyDark"
            />
          </label>

          <label className="text-xs font-medium text-itd-navyDark/70">
            Fecha de fin del curso *
            <input
              type="date"
              required
              value={form.fecha_fin || ''}
              onChange={(e) => {
                const nuevaFin = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  fecha_fin: nuevaFin,
                  periodo: inferirPeriodoPorFechas(prev.fecha_inicio, nuevaFin, convocatoria, prev.periodo),
                }));
              }}
              className="mt-1 w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm text-itd-navyDark"
            />
          </label>

          <input required placeholder="Duración (horas)" type="number" value={form.duracion_horas} onChange={(e) => setForm({ ...form, duracion_horas: e.target.value })} className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm" />

          <select required value={form.modalidad} onChange={(e) => setForm({ ...form, modalidad: e.target.value, lugar: e.target.value === 'Virtual' ? '' : form.lugar })} className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm">
            <option value="">Modalidad…</option>
            {MODALIDADES.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>

          <div>
            <input required={form.modalidad !== 'Virtual'} disabled={form.modalidad === 'Virtual'} placeholder="Ej. AULA 3, TALLER DE ELECTRÓNICA..." value={form.lugar} onChange={(e) => setForm({ ...form, lugar: aMayusculas(e.target.value) })} className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm uppercase disabled:opacity-40 disabled:bg-itd-sand/40" />
          </div>

          <select
            required
            value={form.dirigido_a}
            onChange={(e) => {
              const depto = e.target.value;
              setForm((prev) => ({
                ...prev,
                dirigido_a: depto,
                jefatura_cargo: !prev.jefatura_cargo || CARGOS_JEFATURA_SUGERIDOS.includes(prev.jefatura_cargo) ? (depto ? `JEFE DEL ${depto}` : '') : prev.jefatura_cargo,
              }));
            }}
            className="sm:col-span-2 rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
          >
            <option value="">Departamento…</option>
            {DEPARTAMENTOS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-itd-navyDark/70 mb-1">Dirigido a</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm"><input type="radio" checked={alcanceDirigido === 'MISMO'} onChange={() => setAlcanceDirigido('MISMO')} /> Personal del mismo departamento</label>
              <label className="flex items-center gap-2 text-sm"><input type="radio" checked={alcanceDirigido === 'TODO_ITD'} onChange={() => setAlcanceDirigido('TODO_ITD')} /> Todo el personal del ITD</label>
            </div>
          </div>

          <div className="sm:col-span-2">
            <AutocompleteInput value={form.nombre_jefe} onChange={(v) => setForm({ ...form, nombre_jefe: aMayusculas(v) })} sugerencias={docentesNombres} placeholder="Nombre del jefe(a) de departamento" className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm uppercase" required />
          </div>

          <div className="sm:col-span-2">
            <AutocompleteInput value={form.jefatura_cargo} onChange={(v) => setForm({ ...form, jefatura_cargo: aMayusculas(v) })} sugerencias={CARGOS_JEFATURA_SUGERIDOS} placeholder="Cargo del jefe(a), ej. Jefe(a) del Departamento de Sistemas y Computación" className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm" required />
          </div>

          <div className="sm:col-span-2">
            <div className="flex items-stretch rounded-lg border border-itd-navy/20 overflow-hidden">
              <input required placeholder="No. de oficio (solo números)" value={form.oficio_no} onChange={(e) => setForm({ ...form, oficio_no: e.target.value.replace(/[^0-9]/g, '') })} className="flex-1 px-3 py-2 text-sm outline-none" />
              <span className="flex items-center px-3 text-sm text-itd-navyDark/50 bg-itd-sand/40 border-l border-itd-navy/10">/{new Date().getFullYear()}</span>
            </div>
          </div>

          <div className="sm:col-span-2 mt-4 space-y-4 bg-itd-sand/10 rounded-xl p-4 border border-itd-navy/10">
            <div className="flex items-center justify-between border-b border-itd-navy/10 pb-2">
              <h3 className="text-sm font-semibold text-itd-navyDark">
                Documentos requeridos para revisión (Solo PDF · Máximo 3 MB c/u)
              </h3>
              <span className="text-[11px] font-bold text-itd-navy bg-itd-sand/40 px-2 py-0.5 rounded border border-itd-navy/15">
                Límite: 3 MB
              </span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* 1. CVU */}
              <div>
                {(() => {
                  const listaEdit = editandoItem ? archivosPorPreregistro[editandoItem.id] : null;
                  const faltaCvuEdit = editandoItem && Array.isArray(listaEdit) && !listaEdit.includes('1_cvu_instructor.pdf');
                  return (
                    <>
                      <label className="block text-xs font-medium text-itd-navyDark/70 mb-1">
                        1. CVU - Currículum del Instructor{' '}
                        {editandoItem ? (faltaCvuEdit ? '(Falta PDF — subir ahora)' : '(Opcional: reemplazar PDF)') : '*'}
                      </label>
                      <input 
                        type="file" 
                        accept="application/pdf" 
                        required={!editandoItem}
                        onChange={(e) => manejarCambioArchivo(e, 'cvu', 'CVU')} 
                        className="text-xs w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-itd-navy file:text-white cursor-pointer" 
                      />
                      {editandoItem && !infoArchivos.cvu.peso && !infoArchivos.cvu.error && (
                        faltaCvuEdit ? (
                          <p className="mt-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-1 rounded">
                            ⚠️ Este oficio aún no tiene CVU guardado en el servidor. Selecciónalo arriba para subirlo.
                          </p>
                        ) : (
                          <p className="mt-1.5 text-[11px] text-slate-500">
                            ✓ Se conservará el CVU cargado anteriormente si no subes uno nuevo.
                          </p>
                        )
                      )}
                    </>
                  );
                })()}
                {infoArchivos.cvu.error && (
                  <p className="mt-1.5 text-xs text-rose-700 font-semibold bg-rose-50 border border-rose-200 p-2 rounded-lg leading-relaxed">
                    {infoArchivos.cvu.error}
                  </p>
                )}
                {infoArchivos.cvu.peso && !infoArchivos.cvu.error && (
                  <p className="mt-1.5 text-xs text-emerald-800 font-semibold bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                    <span>✅</span>
                    <span>Archivo válido ({infoArchivos.cvu.peso}) listo para enviar</span>
                  </p>
                )}
              </div>

              {/* 2. Ficha Técnica */}
              <div>
                {(() => {
                  const listaEdit = editandoItem ? archivosPorPreregistro[editandoItem.id] : null;
                  const faltaFichaEdit = editandoItem && Array.isArray(listaEdit) && !listaEdit.includes('2_ficha_tecnica.pdf');
                  return (
                    <>
                      <label className="block text-xs font-medium text-itd-navyDark/70 mb-1">
                        2. Ficha Técnica del Curso{' '}
                        {editandoItem ? (faltaFichaEdit ? '(Falta PDF — subir ahora)' : '(Opcional: reemplazar PDF)') : '*'}
                      </label>
                      <input 
                        type="file" 
                        accept="application/pdf" 
                        required={!editandoItem}
                        onChange={(e) => manejarCambioArchivo(e, 'fichaTecnica', 'Ficha Técnica')} 
                        className="text-xs w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-itd-navy file:text-white cursor-pointer" 
                      />
                      {editandoItem && !infoArchivos.fichaTecnica.peso && !infoArchivos.fichaTecnica.error && (
                        faltaFichaEdit ? (
                          <p className="mt-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-1 rounded">
                            ⚠️ Este oficio aún no tiene Ficha Técnica guardada en el servidor. Selecciónala arriba para subirla.
                          </p>
                        ) : (
                          <p className="mt-1.5 text-[11px] text-slate-500">
                            ✓ Se conservará la Ficha Técnica cargada anteriormente si no subes una nueva.
                          </p>
                        )
                      )}
                    </>
                  );
                })()}
                {infoArchivos.fichaTecnica.error && (
                  <p className="mt-1.5 text-xs text-rose-700 font-semibold bg-rose-50 border border-rose-200 p-2 rounded-lg leading-relaxed">
                    {infoArchivos.fichaTecnica.error}
                  </p>
                )}
                {infoArchivos.fichaTecnica.peso && !infoArchivos.fichaTecnica.error && (
                  <p className="mt-1.5 text-xs text-emerald-800 font-semibold bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                    <span>✅</span>
                    <span>Archivo válido ({infoArchivos.fichaTecnica.peso}) listo para enviar</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {editandoItem && (
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700">
                  🖨️ Imprimir documentos de este curso en edición (con los datos actuales del formulario)
                </p>
                <button
                  type="button"
                  disabled={imprimiendoId === editandoItem.id}
                  onClick={() => {
                    const dirigidoAFinal = alcanceDirigido === 'TODO_ITD' ? 'INSTITUTO TECNOLÓGICO DE DURANGO' : form.dirigido_a;
                    const itemEnEdicion = {
                      id: editandoItem.id,
                      ...form,
                      dirigido_a: dirigidoAFinal,
                      created_at: editandoItem.createdAtOriginal,
                      updated_at: new Date().toISOString(),
                      docentes: editandoItem.docentesOriginal,
                    };
                    manejarImprimirTodos(
                      itemEnEdicion,
                      evaluacionesExistentes[editandoItem.id] || null,
                      editandoItem.folioOriginal,
                      archivos
                    );
                  }}
                  className="text-xs font-bold bg-[#1B396A] hover:bg-[#152e55] text-white px-3.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {imprimiendoId === editandoItem.id ? 'Preparando PDF…' : '🖨️ Imprimir todos (4 docs)'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const dirigidoAFinal = alcanceDirigido === 'TODO_ITD' ? 'INSTITUTO TECNOLÓGICO DE DURANGO' : form.dirigido_a;
                    descargarOficioRegistro(
                      {
                        id: editandoItem.id,
                        ...form,
                        dirigido_a: dirigidoAFinal,
                        created_at: editandoItem.createdAtOriginal,
                        updated_at: new Date().toISOString(),
                      },
                      convocatoria
                    );
                  }}
                  className="text-[11px] font-semibold bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  📄 1. Oficio de Registro
                </button>
                {evaluacionesExistentes[editandoItem.id] && (
                  <button
                    type="button"
                    onClick={() => {
                      const ev = evaluacionesExistentes[editandoItem.id];
                      descargarCriteriosInstructor({
                        ...ev,
                        curso_nombre: form.curso || ev.curso_nombre,
                        instructor_nombre: ev.instructor_nombre || editandoItem.docentesOriginal?.nombre_completo,
                        jefe_departamento: form.nombre_jefe || ev.jefe_departamento,
                        cargo_evaluador: form.jefatura_cargo || ev.cargo_evaluador,
                      });
                    }}
                    className="text-[11px] font-semibold bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    📄 2. Criterios de Evaluación
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => abrirDocumento(editandoItem.id, 'cvu', archivos.cvu)}
                  className="text-[11px] font-semibold bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  📄 3. CVU
                </button>
                <button
                  type="button"
                  onClick={() => abrirDocumento(editandoItem.id, 'fichaTecnica', archivos.fichaTecnica)}
                  className="text-[11px] font-semibold bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  📄 4. Ficha Técnica
                </button>
              </div>
            </div>
          )}

          <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2 mt-2">
            {editandoItem && (
              <button
                type="button"
                onClick={() => {
                  resetearFormulario();
                  setFormAbierto(false);
                }}
                className="rounded-lg border border-slate-300 bg-white text-slate-700 px-4 py-3 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Cancelar edición
              </button>
            )}
            <button type="submit" disabled={guardando} className="flex-1 rounded-lg bg-itd-navy text-white px-4 py-3 text-sm font-semibold hover:bg-itd-navyDark disabled:opacity-50 cursor-pointer">
              {guardando
                ? 'Guardando cambios...'
                : editandoItem
                  ? '💾 Guardar cambios y enviar a revisión'
                  : 'Enviar propuesta'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-8">
        <h3 className="text-sm font-semibold text-itd-navyDark/70 mb-3">Mis propuestas</h3>
        {!misPreregistros ? (
          <p className="text-center text-itd-navyDark/50 py-6">Cargando…</p>
        ) : misPreregistros.length === 0 ? (
          <p className="text-sm text-itd-navyDark/40 py-2">Todavía no has propuesto ningún curso.</p>
        ) : (
          <div className="space-y-3">
            {misPreregistros.map((item) => {
              const estado = ESTADO_LABEL[item.estado] || ESTADO_LABEL.pendiente;
              const evaluacion = evaluacionesExistentes[item.id];
              const cursoAsociado = buscarCursoAsociado(item, cursosExistentes, convocatoria?.id);
              const folioMostrar = item.folio_asignado || cursoAsociado?.folio || null;
              const { fechaInicio, fechaFin } = resolverFechasPreregistro(item, cursoAsociado, convocatoria);
              const rangoFechasTexto = fechaInicio && fechaFin ? formatearRangoFechas(fechaInicio, fechaFin) : null;
              const itemParaOficio = {
                ...item,
                fecha_inicio: fechaInicio,
                fecha_fin: fechaFin,
              };

              return (
                <div key={item.id} className="rounded-xl border border-itd-navy/10 p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex-1">
                      <p className="font-semibold text-itd-navyDark">{item.curso}</p>
                      <p className="text-xs text-itd-navyDark/60 mt-1 flex flex-wrap items-center gap-2">
                        {esPeriodoExtemporaneo(item.periodo) ? (
                          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 font-semibold">
                            📌 Extemporáneo (dirigido)
                          </span>
                        ) : (
                          <span>{etiquetaPeriodo(item.periodo)}</span>
                        )}
                        {rangoFechasTexto && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            📅 {rangoFechasTexto}
                          </span>
                        )}
                        {folioMostrar && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-mono font-bold text-[11px]">
                            Folio: {folioMostrar}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap sm:flex-col items-center sm:items-end gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => iniciarEdicion(item, cursoAsociado)}
                          disabled={!convocatoria && convocatoriasExtemporaneas.length === 0}
                          className="text-xs font-semibold text-itd-navy bg-slate-100 hover:bg-blue-50 hover:text-blue-800 border border-slate-300 hover:border-blue-300 px-3 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                          title="Editar oficio, fechas, archivos PDF o datos del curso conservando su folio asignado"
                        >
                          ✏️ Editar oficio / archivos
                        </button>
                        <span className={`shrink-0 text-xs font-medium px-2.5 py-1 rounded-full ${estado.clase}`}>
                          {estado.texto}
                        </span>
                      </div>
                      
                      {evaluacion && (
                        <div className="text-xs text-itd-navyDark/60 flex items-center gap-2">
                          <span>📊 {evaluacion.puntuacion_total}/25</span>
                          <span className={`px-1.5 py-0.5 rounded ${evaluacion.aceptado ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                            {evaluacion.aceptado ? '✅ Aceptado' : '❌ Rechazado'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Alerta de acción requerida si falta evaluación */}
                  {item.estado === 'pendiente' && !evaluacion && (
                    <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">⚠️</span>
                        <p className="text-xs font-bold text-amber-800">
                          Siguiente paso requerido: Evaluar al instructor para completar el expediente.
                        </p>
                      </div>
                      <button 
                        onClick={() => abrirEvaluacion(item)} 
                        className="text-xs font-bold text-white bg-purple-700 hover:bg-purple-800 rounded-lg px-3.5 py-1.5 shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <span>📋 Evaluar Instructor</span>
                      </button>
                    </div>
                  )}

                  {/* Alerta si falta algún PDF en el servidor (p. ej. si falló la subida inicial) */}
                  {Array.isArray(archivosPorPreregistro[item.id]) &&
                    (!archivosPorPreregistro[item.id].includes('1_cvu_instructor.pdf') ||
                      !archivosPorPreregistro[item.id].includes('2_ficha_tecnica.pdf')) && (
                      <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-rose-800">
                          ⚠️ Archivo(s) faltante(s) en el expediente:{' '}
                          {[
                            !archivosPorPreregistro[item.id].includes('1_cvu_instructor.pdf') ? 'CVU (PDF)' : null,
                            !archivosPorPreregistro[item.id].includes('2_ficha_tecnica.pdf') ? 'Ficha Técnica (PDF)' : null,
                          ]
                            .filter(Boolean)
                            .join(' y ')}
                          . Súbelo de nuevo en la tarjeta 3 o 4 de abajo, o entra a «✏️ Editar oficio / archivos».
                        </p>
                      </div>
                    )}

                  {/* ============================================================= */}
                  {/* EXPEDIENTE DEL CURSO: 4 DOCUMENTOS ENUMERADOS VISUALMENTE     */}
                  {/* ============================================================= */}
                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <span>📁</span>
                        <span>Expediente de la Propuesta (4 Documentos)</span>
                      </p>
                      <button
                        type="button"
                        disabled={imprimiendoId === item.id}
                        onClick={() => manejarImprimirTodos(itemParaOficio, evaluacion, folioMostrar)}
                        className="text-xs font-bold text-white bg-[#1B396A] hover:bg-[#152e55] px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        title="Une en un solo PDF los 4 documentos del expediente listos para imprimir"
                      >
                        <span>🖨️</span>
                        <span>{imprimiendoId === item.id ? 'Preparando PDF…' : 'Imprimir todos (4 docs)'}</span>
                      </button>
                    </div>

                    {feedbackCard?.id === item.id && (
                      <div
                        className={`p-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                          feedbackCard.ok
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                      >
                        <span>{feedbackCard.texto}</span>
                        <button
                          type="button"
                          onClick={() => setFeedbackCard(null)}
                          className="font-bold px-1.5 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      
                      {/* 1. OFICIO DE REGISTRO (Generado) */}
                      {item.oficio_no ? (
                        <button
                          type="button"
                          onClick={() => descargarOficioRegistro(itemParaOficio, convocatoria)}
                          className="group flex flex-col justify-between p-3 rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/70 via-white to-blue-50/30 hover:border-blue-400 hover:shadow-xs text-left transition-all cursor-pointer"
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-black shadow-2xs">
                              1
                            </span>
                            <span className="text-[10px] font-bold text-blue-700 bg-blue-100/80 px-1.5 py-0.5 rounded">
                              No. {String(item.oficio_no).split('/')[0].trim()}
                            </span>
                          </div>
                          <div>
                            <p className="font-bold text-xs text-slate-800 group-hover:text-blue-700 transition-colors">
                              Oficio de Registro
                            </p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              Generado por sistema
                            </p>
                          </div>
                          <div className="mt-2.5 pt-1.5 border-t border-blue-100 flex items-center justify-between text-[11px] font-semibold text-blue-700">
                            <span>Descargar PDF</span>
                            <span className="text-xs group-hover:translate-x-0.5 transition-transform">⬇️</span>
                          </div>
                        </button>
                      ) : (
                        <div className="p-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col justify-between text-left">
                          <span className="w-6 h-6 rounded-lg bg-slate-300 text-slate-600 flex items-center justify-center text-xs font-bold">1</span>
                          <p className="text-xs font-bold text-slate-400 mt-2">Oficio de Registro</p>
                          <p className="text-[10px] text-slate-400">Sin número de oficio</p>
                        </div>
                      )}

                      {/* 2. CRITERIOS DE EVALUACIÓN (Generado) */}
                      {evaluacion ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await descargarCriteriosInstructor({
                                ...evaluacion,
                                curso_nombre: evaluacion.curso_nombre || item.curso,
                                instructor_nombre: evaluacion.instructor_nombre || item.docentes?.nombre_completo,
                                jefe_departamento: evaluacion.jefe_departamento || item.nombre_jefe,
                                cargo_evaluador: evaluacion.cargo_evaluador || item.jefatura_cargo,
                              });
                            } catch (error) {
                              alert("Error al generar el PDF: " + error.message);
                            }
                          }}
                          className="group flex flex-col justify-between p-3 rounded-xl border border-purple-200/80 bg-gradient-to-br from-purple-50/70 via-white to-purple-50/30 hover:border-purple-400 hover:shadow-xs text-left transition-all cursor-pointer"
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="w-6 h-6 rounded-lg bg-purple-600 text-white flex items-center justify-center text-xs font-black shadow-2xs">
                              2
                            </span>
                            <span className="text-[10px] font-bold text-purple-700 bg-purple-100/80 px-1.5 py-0.5 rounded">
                              {evaluacion.puntuacion_total}/25 pts
                            </span>
                          </div>
                          <div>
                            <p className="font-bold text-xs text-slate-800 group-hover:text-purple-700 transition-colors">
                              Criterios de Evaluación
                            </p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              Formato ITD-AD-FO-06
                            </p>
                          </div>
                          <div className="mt-2.5 pt-1.5 border-t border-purple-100 flex items-center justify-between text-[11px] font-semibold text-purple-700">
                            <span>Descargar PDF</span>
                            <span className="text-xs group-hover:translate-x-0.5 transition-transform">⬇️</span>
                          </div>
                        </button>
                      ) : (
                        <div className="p-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/40 flex flex-col justify-between text-left">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center text-xs font-bold">2</span>
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">Pendiente</span>
                          </div>
                          <div>
                            <p className="font-bold text-xs text-amber-900">Criterios de Evaluación</p>
                            <p className="text-[10px] text-amber-700 mt-0.5">Falta evaluar instructor</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => abrirEvaluacion(item)}
                            className="mt-2.5 pt-1.5 border-t border-amber-200 text-[11px] font-bold text-amber-800 hover:text-amber-900 flex items-center justify-between cursor-pointer"
                          >
                            <span>📋 Evaluar ahora</span>
                            <span>→</span>
                          </button>
                        </div>
                      )}

                      {/* 3. CVU DEL INSTRUCTOR (Subido o pendiente) */}
                      {(() => {
                        const listaDocs = archivosPorPreregistro[item.id];
                        const cvuExiste = !Array.isArray(listaDocs) || listaDocs.includes('1_cvu_instructor.pdf');
                        const subiendoEste = subiendoDocCard?.id === item.id && subiendoDocCard?.tipo === 'cvu';
                        return (
                          <div
                            className={`flex flex-col justify-between p-3 rounded-xl border text-left transition-all ${
                              cvuExiste
                                ? 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-emerald-50/30'
                                : 'border-2 border-dashed border-rose-300 bg-rose-50/60'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span
                                className={`w-6 h-6 rounded-lg text-white flex items-center justify-center text-xs font-black shadow-2xs ${
                                  cvuExiste ? 'bg-emerald-600' : 'bg-rose-600'
                                }`}
                              >
                                3
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  cvuExiste
                                    ? 'text-emerald-700 bg-emerald-100/80'
                                    : 'text-rose-800 bg-rose-100 border border-rose-200'
                                }`}
                              >
                                {cvuExiste ? 'PDF Cargado' : '⚠️ Falta PDF'}
                              </span>
                            </div>
                            <div>
                              <p className="font-bold text-xs text-slate-800">CVU del Instructor</p>
                              <p className="text-[10px] text-slate-500 mt-0.5">
                                {cvuExiste ? 'Currículum adjunto' : 'No se guardó — súbelo aquí'}
                              </p>
                            </div>
                            <div className="mt-2.5 pt-1.5 border-t border-slate-200/70 flex flex-col gap-1.5">
                              {cvuExiste && (
                                <button
                                  type="button"
                                  onClick={() => abrirDocumento(item.id, 'cvu')}
                                  className="w-full flex items-center justify-between text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                                >
                                  <span>Ver mi CVU</span>
                                  <span>↗</span>
                                </button>
                              )}
                              <label
                                className={`w-full text-center rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer transition ${
                                  cvuExiste
                                    ? 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                                    : 'bg-rose-600 text-white hover:bg-rose-700 shadow-2xs'
                                } ${subiendoEste ? 'opacity-60 pointer-events-none' : ''}`}
                              >
                                {subiendoEste
                                  ? 'Subiendo PDF…'
                                  : cvuExiste
                                    ? '🔄 Reemplazar PDF'
                                    : '⬆️ Subir CVU (PDF)'}
                                <input
                                  type="file"
                                  accept="application/pdf"
                                  disabled={subiendoEste}
                                  className="hidden"
                                  onChange={(e) => manejarSubidaRapidaCard(item, 'cvu', e.target.files?.[0], e.target)}
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })()}

                      {/* 4. FICHA TÉCNICA (Subida o pendiente) */}
                      {(() => {
                        const listaDocs = archivosPorPreregistro[item.id];
                        const fichaExiste = !Array.isArray(listaDocs) || listaDocs.includes('2_ficha_tecnica.pdf');
                        const subiendoEste = subiendoDocCard?.id === item.id && subiendoDocCard?.tipo === 'fichaTecnica';
                        return (
                          <div
                            className={`flex flex-col justify-between p-3 rounded-xl border text-left transition-all ${
                              fichaExiste
                                ? 'border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-indigo-50/30'
                                : 'border-2 border-dashed border-rose-300 bg-rose-50/60'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span
                                className={`w-6 h-6 rounded-lg text-white flex items-center justify-center text-xs font-black shadow-2xs ${
                                  fichaExiste ? 'bg-indigo-600' : 'bg-rose-600'
                                }`}
                              >
                                4
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  fichaExiste
                                    ? 'text-indigo-700 bg-indigo-100/80'
                                    : 'text-rose-800 bg-rose-100 border border-rose-200'
                                }`}
                              >
                                {fichaExiste ? 'PDF Cargado' : '⚠️ Falta PDF'}
                              </span>
                            </div>
                            <div>
                              <p className="font-bold text-xs text-slate-800">Ficha Técnica</p>
                              <p className="text-[10px] text-slate-500 mt-0.5">
                                {fichaExiste ? 'Contenido del curso' : 'No se guardó — súbela aquí'}
                              </p>
                            </div>
                            <div className="mt-2.5 pt-1.5 border-t border-slate-200/70 flex flex-col gap-1.5">
                              {fichaExiste && (
                                <button
                                  type="button"
                                  onClick={() => abrirDocumento(item.id, 'fichaTecnica')}
                                  className="w-full flex items-center justify-between text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                                >
                                  <span>Ver Ficha Técnica</span>
                                  <span>↗</span>
                                </button>
                              )}
                              <label
                                className={`w-full text-center rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer transition ${
                                  fichaExiste
                                    ? 'bg-white border border-indigo-300 text-indigo-800 hover:bg-indigo-50'
                                    : 'bg-rose-600 text-white hover:bg-rose-700 shadow-2xs'
                                } ${subiendoEste ? 'opacity-60 pointer-events-none' : ''}`}
                              >
                                {subiendoEste
                                  ? 'Subiendo PDF…'
                                  : fichaExiste
                                    ? '🔄 Reemplazar PDF'
                                    : '⬆️ Subir Ficha Técnica (PDF)'}
                                <input
                                  type="file"
                                  accept="application/pdf"
                                  disabled={subiendoEste}
                                  className="hidden"
                                  onChange={(e) => manejarSubidaRapidaCard(item, 'fichaTecnica', e.target.files?.[0], e.target)}
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })()}

                    </div>

                    <EvidenciasDrivePanel
                      item={item}
                      cursoAsociado={cursoAsociado}
                      convocatoria={
                        convocatoriasExtemporaneas.find((c) => c.id === item.convocatoria_id) || convocatoria
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {(() => {
        if (!docente?.nombre_completo || !Array.isArray(cursosExistentes) || cursosExistentes.length === 0) {
          return null;
        }
        const misIdsCursos = new Set();
        const misFoliosCursos = new Set();
        (misPreregistros || []).forEach((p) => {
          const asociado = buscarCursoAsociado(p, cursosExistentes, convocatoria?.id);
          if (asociado?.id) misIdsCursos.add(asociado.id);
          if (p.curso_id) misIdsCursos.add(p.curso_id);
          if (p.folio_asignado) misFoliosCursos.add(String(p.folio_asignado).trim().toUpperCase());
          if (asociado?.folio) misFoliosCursos.add(String(asociado.folio).trim().toUpperCase());
        });

        const cursosComoInstructor = cursosExistentes.filter((c) => {
          if (c.status === 'borrador' && !c.folio) return false;
          if (!esInstructorEnCampo(c.instructor, docente.nombre_completo)) return false;
          if (misIdsCursos.has(c.id)) return false;
          const f = String(c.folio || '').trim().toUpperCase();
          if (f && misFoliosCursos.has(f)) return false;
          return true;
        });

        if (cursosComoInstructor.length === 0) return null;

        return (
          <div className="mt-8 pt-6 border-t border-itd-navy/10">
            <h3 className="text-sm font-semibold text-itd-navyDark/80 mb-1">
              Cursos que imparto como Instructor (Evidencias)
            </h3>
            <p className="text-xs text-itd-navyDark/60 mb-3">
              Cursos registrados en los que figuras como instructor(a). Aquí puedes subir y consultar tus evidencias.
            </p>
            <div className="space-y-3">
              {cursosComoInstructor.map((curso) => {
                const convCurso =
                  curso.convocatorias ||
                  convocatoriasExtemporaneas.find((c) => c.id === curso.convocatoria_id) ||
                  convocatoria;
                const rango =
                  curso.fecha_inicio && curso.fecha_fin
                    ? formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin)
                    : null;
                return (
                  <div key={curso.id} className="rounded-xl border border-amber-200 bg-amber-50/20 p-4 space-y-3">
                    <div>
                      <p className="font-semibold text-itd-navyDark">{curso.nombre}</p>
                      <p className="text-xs text-itd-navyDark/60 mt-1 flex flex-wrap items-center gap-2">
                        {esPeriodoExtemporaneo(curso.semana) ? (
                          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 font-semibold">
                            📌 Extemporáneo (dirigido)
                          </span>
                        ) : (
                          <span>{etiquetaPeriodo(curso.semana)}</span>
                        )}
                        {rango && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            📅 {rango}
                          </span>
                        )}
                        {curso.folio && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-mono font-bold text-[11px]">
                            Folio: {curso.folio}
                          </span>
                        )}
                      </p>
                    </div>
                    <EvidenciasDrivePanel
                      item={null}
                      cursoAsociado={curso}
                      convocatoria={convCurso}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {mostrarEvaluacion && preregistroSeleccionado && (
        <EvaluacionInstructor
          preregistro={preregistroSeleccionado}
          docente={docente}
          onCerrar={cerrarEvaluacion}
          onEvaluacionGuardada={handleEvaluacionGuardada}
          evaluacionExistente={evaluacionesExistentes[preregistroSeleccionado.id] || null}
        />
      )}

      <ModalExpedientePDF
        expediente={expedienteModal}
        onCerrar={cerrarExpedienteModal}
      />
    </div>
  );
}