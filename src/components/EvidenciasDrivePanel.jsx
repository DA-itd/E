// src/components/EvidenciasDrivePanel.jsx
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  construirNombreArchivoEvidencia,
  eliminarEvidencia,
  listarEvidenciasCurso,
  obtenerEvidenciaBlob,
  resolverNombreCarpetaPeriodo,
  resolverPrefijoFolio,
  subirArchivoEvidencia,
  validarArchivoEvidencia,
} from '../lib/driveEvidencias';

function formatearTamano(bytesStr) {
  const bytes = Number(bytesStr);
  if (!bytes || Number.isNaN(bytes)) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function esImagen(file) {
  const mime = String(file?.mimeType || '').toLowerCase();
  const nombre = String(file?.name || '').toLowerCase();
  return (
    mime.startsWith('image/') ||
    nombre.endsWith('.jpg') ||
    nombre.endsWith('.jpeg') ||
    nombre.endsWith('.png')
  );
}

export default function EvidenciasDrivePanel({
  item,
  cursoAsociado = null,
  convocatoria = null,
  compact = false,
  onEstadoChange = null,
}) {
  const [cargando, setCargando] = useState(true);
  const [archivos, setArchivos] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [relaySinConfigurar, setRelaySinConfigurar] = useState(false);
  const [avisoExito, setAvisoExito] = useState('');

  const [subiendo, setSubiendo] = useState(false);
  const [progresoSubida, setProgresoSubida] = useState('');
  const [abriendoId, setAbriendoId] = useState(null);
  const [eliminandoId, setEliminandoId] = useState(null);

  const [confirmModal, setConfirmModal] = useState(null);
  const [vistaPrevia, setVistaPrevia] = useState(null); // { blobUrl, mimeType, name }
  const fileInputRef = useRef(null);

  const preregistroId = item?.id || null;
  const cursoId = cursoAsociado?.id || item?.curso_id || null;

  const folioPrefijo = useMemo(
    () => resolverPrefijoFolio(item, cursoAsociado),
    [item?.folio_asignado, item?.oficio_no, item?.id, cursoAsociado?.folio, cursoAsociado?.id]
  );

  const nombreCarpeta = useMemo(
    () => resolverNombreCarpetaPeriodo(item, cursoAsociado, convocatoria),
    [
      item?.periodo,
      item?.folio_asignado,
      item?.fecha_inicio,
      cursoAsociado?.folio,
      cursoAsociado?.semana,
      cursoAsociado?.fecha_inicio,
      convocatoria?.anio,
      convocatoria?.mes,
      convocatoria?.nombre,
    ]
  );

  useEffect(() => {
    let cancelado = false;
    async function cargarInicial() {
      if (!preregistroId && !cursoId) {
        setCargando(false);
        return;
      }
      setCargando(true);
      setErrorMsg('');
      setRelaySinConfigurar(false);
      try {
        const lista = await listarEvidenciasCurso({
          preregistroId,
          cursoId,
          folderName: nombreCarpeta,
          folioPrefix: folioPrefijo,
        });
        if (!cancelado) setArchivos(lista);
      } catch (err) {
        if (!cancelado) {
          if (err?.code === 'DRIVE_RELAY_NOT_CONFIGURED') {
            setRelaySinConfigurar(true);
          } else {
            setErrorMsg(err?.message || 'No se pudieron consultar las evidencias.');
          }
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    }
    cargarInicial();
    return () => {
      cancelado = true;
    };
  }, [preregistroId, cursoId, nombreCarpeta, folioPrefijo]);

  useEffect(() => {
    return () => {
      if (vistaPrevia?.blobUrl) {
        URL.revokeObjectURL(vistaPrevia.blobUrl);
      }
    };
  }, [vistaPrevia]);

  useEffect(() => {
    if (typeof onEstadoChange === 'function') {
      onEstadoChange({
        cursoId,
        preregistroId,
        cargando,
        total: archivos.length,
        error: Boolean(errorMsg || relaySinConfigurar),
      });
    }
  }, [onEstadoChange, cursoId, preregistroId, cargando, archivos.length, errorMsg, relaySinConfigurar]);

  async function recargarLista() {
    if (!preregistroId && !cursoId) return;
    setCargando(true);
    setErrorMsg('');
    setRelaySinConfigurar(false);
    try {
      const lista = await listarEvidenciasCurso({
        preregistroId,
        cursoId,
        folderName: nombreCarpeta,
        folioPrefix: folioPrefijo,
      });
      setArchivos(lista);
    } catch (err) {
      if (err?.code === 'DRIVE_RELAY_NOT_CONFIGURED') {
        setRelaySinConfigurar(true);
      } else {
        setErrorMsg(err?.message || 'No se pudieron consultar las evidencias.');
      }
    } finally {
      setCargando(false);
    }
  }

  async function manejarSeleccionArchivos(e) {
    const seleccionados = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (seleccionados.length === 0) return;

    setErrorMsg('');
    setAvisoExito('');
    setRelaySinConfigurar(false);

    for (const f of seleccionados) {
      const errValidacion = validarArchivoEvidencia(f);
      if (errValidacion) {
        setErrorMsg(`⚠️ ${errValidacion}`);
        return;
      }
    }

    setSubiendo(true);
    const pendientesConfirmar = [];
    let subidosCount = 0;

    try {
      for (let i = 0; i < seleccionados.length; i++) {
        const file = seleccionados[i];
        const nombreEtiqueta = construirNombreArchivoEvidencia(folioPrefijo, file.name);
        setProgresoSubida(`Subiendo (${i + 1}/${seleccionados.length}): ${nombreEtiqueta}`);

        const res = await subirArchivoEvidencia({
          preregistroId,
          cursoId,
          folderName: nombreCarpeta,
          folioPrefix: folioPrefijo,
          file,
          overwriteExisting: false,
        });

        if (res.conflict) {
          pendientesConfirmar.push({
            file: res.preparedFile,
            finalName: res.finalName,
          });
        } else {
          subidosCount++;
        }
      }

      if (subidosCount > 0) {
        setAvisoExito(
          `✅ ${subidosCount === 1 ? 'Evidencia guardada correctamente.' : `${subidosCount} evidencias guardadas correctamente.`}`
        );
        await recargarLista();
      }

      if (pendientesConfirmar.length > 0) {
        setConfirmModal({
          tipo: 'overwrite',
          items: pendientesConfirmar,
        });
      }
    } catch (err) {
      if (err?.code === 'DRIVE_RELAY_NOT_CONFIGURED') {
        setRelaySinConfigurar(true);
      } else {
        setErrorMsg(err?.message || 'No se pudieron subir las evidencias.');
      }
    } finally {
      setSubiendo(false);
      setProgresoSubida('');
    }
  }

  async function abrirVistaPrevia(archivo) {
    setAbriendoId(archivo.id);
    setErrorMsg('');
    try {
      const res = await obtenerEvidenciaBlob({
        preregistroId,
        cursoId,
        fileId: archivo.id,
        folioPrefix: folioPrefijo,
      });
      if (vistaPrevia?.blobUrl) {
        URL.revokeObjectURL(vistaPrevia.blobUrl);
      }
      setVistaPrevia(res);
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo abrir la evidencia.');
    } finally {
      setAbriendoId(null);
    }
  }

  function cerrarVistaPrevia() {
    if (vistaPrevia?.blobUrl) {
      URL.revokeObjectURL(vistaPrevia.blobUrl);
    }
    setVistaPrevia(null);
  }

  async function ejecutarConfirmacionModal() {
    if (!confirmModal) return;
    const modalActual = confirmModal;
    setConfirmModal(null);

    if (modalActual.tipo === 'delete') {
      const archivo = modalActual.archivo;
      setEliminandoId(archivo.id);
      setErrorMsg('');
      setAvisoExito('');
      try {
        await eliminarEvidencia({
          preregistroId,
          cursoId,
          fileId: archivo.id,
          folioPrefix: folioPrefijo,
        });
        setAvisoExito(`🗑️ Evidencia "${archivo.name}" eliminada.`);
        await recargarLista();
      } catch (err) {
        setErrorMsg(err?.message || 'No se pudo eliminar la evidencia.');
      } finally {
        setEliminandoId(null);
      }
      return;
    }

    if (modalActual.tipo === 'overwrite') {
      setSubiendo(true);
      setErrorMsg('');
      try {
        for (let i = 0; i < modalActual.items.length; i++) {
          const { file, finalName } = modalActual.items[i];
          setProgresoSubida(`Reemplazando (${i + 1}/${modalActual.items.length}): ${finalName}`);
          await subirArchivoEvidencia({
            preregistroId,
            cursoId,
            folderName: nombreCarpeta,
            folioPrefix: folioPrefijo,
            file,
            overwriteExisting: true,
          });
        }
        setAvisoExito(
          `✅ ${modalActual.items.length === 1 ? 'Evidencia reemplazada correctamente.' : `${modalActual.items.length} evidencias reemplazadas correctamente.`}`
        );
        await recargarLista();
      } catch (err) {
        setErrorMsg(err?.message || 'No se pudo reemplazar el archivo.');
      } finally {
        setSubiendo(false);
        setProgresoSubida('');
      }
    }
  }

  const hayArchivos = archivos.length > 0;

  return (
    <div
      className={`rounded-xl border border-amber-300/90 bg-gradient-to-br from-amber-50/75 via-white to-amber-50/40 ${
        compact ? 'p-3' : 'p-3.5'
      } space-y-2.5`}
    >
      {/* Encabezado limpio estilo tarjeta 3 y 4 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center text-xs font-black shadow-2xs shrink-0">
            5
          </span>
          <div className="min-w-0">
            <p className="font-bold text-xs text-slate-800 flex flex-wrap items-center gap-1.5">
              <span>Evidencias del Curso Impartido</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                PDF / JPG / PNG
              </span>
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Folio: <code className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-amber-200 text-slate-800">{folioPrefijo}</code> · Periodo: <strong>{nombreCarpeta}</strong>
            </p>
          </div>
        </div>

        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
            hayArchivos
              ? 'text-emerald-800 bg-emerald-100 border border-emerald-200'
              : 'text-amber-800 bg-amber-100 border border-amber-200'
          }`}
        >
          {cargando
            ? 'Verificando…'
            : hayArchivos
              ? `${archivos.length} ${archivos.length === 1 ? 'archivo cargado' : 'archivos cargados'}`
              : 'Opcional · Sin archivos'}
        </span>
      </div>

      {relaySinConfigurar && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 leading-relaxed">
          ⚙️ <strong>Servicio de carga pendiente de activación:</strong> el administrador debe configurar{' '}
          <code className="font-mono text-[11px] bg-white px-1 rounded border border-amber-200">EVIDENCIAS_SCRIPT_URL</code> y{' '}
          <code className="font-mono text-[11px] bg-white px-1 rounded border border-amber-200">EVIDENCIAS_SCRIPT_TOKEN</code> en las variables del servidor (Vercel / Secrets).
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 flex flex-wrap items-center justify-between gap-2">
          <span>❌ {errorMsg}</span>
          <button
            type="button"
            onClick={recargarLista}
            className="font-bold underline cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {avisoExito && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span>{avisoExito}</span>
          <button
            type="button"
            onClick={() => setAvisoExito('')}
            className="font-bold px-1 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Lista de archivos cargados */}
      {cargando ? (
        <div className="h-9 rounded-lg bg-amber-100/60 animate-pulse" />
      ) : hayArchivos ? (
        <div className="space-y-1.5">
          {archivos.map((file) => (
            <div
              key={file.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-white px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="shrink-0">{esImagen(file) ? '🖼️' : '📄'}</span>
                <span className="font-medium text-slate-800 truncate" title={file.name}>
                  {file.name}
                </span>
                {file.size && (
                  <span className="text-[10px] text-slate-400 shrink-0">
                    ({formatearTamano(file.size)})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={abriendoId === file.id}
                  onClick={() => abrirVistaPrevia(file)}
                  className="text-[11px] font-semibold text-itd-navy hover:underline px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 cursor-pointer disabled:opacity-50"
                >
                  {abriendoId === file.id ? 'Abriendo…' : '👁️ Ver / Descargar'}
                </button>
                <button
                  type="button"
                  disabled={eliminandoId === file.id}
                  onClick={() => setConfirmModal({ tipo: 'delete', archivo: file })}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 px-1.5 py-0.5 rounded hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                  title="Eliminar evidencia"
                >
                  {eliminandoId === file.id ? '…' : '🗑️'}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Botón único de carga directa (igual que CVU y Ficha Técnica, sin Sign in with Google) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <label
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition shadow-2xs ${
            subiendo
              ? 'bg-amber-300 text-amber-950 opacity-75 pointer-events-none'
              : 'bg-amber-600 hover:bg-amber-700 text-white cursor-pointer'
          }`}
        >
          <span>{subiendo ? '⏳' : '⬆️'}</span>
          <span>
            {subiendo
              ? progresoSubida || 'Subiendo evidencia…'
              : hayArchivos
                ? 'Subir otra evidencia (PDF, JPG, PNG)'
                : 'Subir Evidencias (PDF, JPG, PNG)'}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            disabled={subiendo}
            onChange={manejarSeleccionArchivos}
            className="hidden"
          />
        </label>

        {!cargando && (
          <button
            type="button"
            onClick={recargarLista}
            className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white cursor-pointer"
          >
            ↻ Actualizar
          </button>
        )}
      </div>

      {/* Modal de vista previa / descarga dentro de la app (sin abrir Google Drive) */}
      {vistaPrevia && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-3 sm:p-5 z-50">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
              <p className="font-bold text-xs sm:text-sm text-slate-800 truncate" title={vistaPrevia.name}>
                {esImagen(vistaPrevia) ? '🖼️' : '📄'} {vistaPrevia.name}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={vistaPrevia.blobUrl}
                  download={vistaPrevia.name}
                  className="px-3 py-1.5 rounded-lg bg-itd-navy text-white text-xs font-bold hover:bg-itd-navyDark"
                >
                  ⬇️ Descargar
                </a>
                <button
                  type="button"
                  onClick={cerrarVistaPrevia}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center p-3 min-h-[380px]">
              {esImagen(vistaPrevia) ? (
                <img
                  src={vistaPrevia.blobUrl}
                  alt={vistaPrevia.name}
                  className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-sm"
                />
              ) : (
                <iframe
                  src={vistaPrevia.blobUrl}
                  title={vistaPrevia.name}
                  className="w-full h-[75vh] rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación explícita para borrar / reemplazar */}
      {confirmModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-itd-navy flex items-center gap-2">
              <span>{confirmModal.tipo === 'delete' ? '🗑️' : '⚠️'}</span>
              <span>
                {confirmModal.tipo === 'delete'
                  ? '¿Eliminar evidencia?'
                  : 'Archivo existente'}
              </span>
            </h3>

            {confirmModal.tipo === 'delete' ? (
              <p className="text-xs text-slate-700 leading-relaxed">
                Se eliminará el archivo:{' '}
                <strong className="break-all">{confirmModal.archivo.name}</strong>.
              </p>
            ) : (
              <div className="space-y-2 text-xs text-slate-700">
                <p>
                  Ya existe(n) {confirmModal.items.length} archivo(s) con el mismo nombre para este curso. ¿Deseas reemplazarlo(s)?
                </p>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px] font-mono text-slate-600 max-h-32 overflow-y-auto">
                  {confirmModal.items.map((x) => (
                    <li key={x.finalName} className="break-all">
                      {x.finalName}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={ejecutarConfirmacionModal}
                className={`px-4 py-2 rounded-lg text-xs font-bold text-white cursor-pointer ${
                  confirmModal.tipo === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {confirmModal.tipo === 'delete' ? 'Confirmar eliminación' : 'Confirmar reemplazo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
