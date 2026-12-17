// src/components/EvidenciasDrivePanel.jsx
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  asegurarSubcarpetaPeriodo,
  buscarArchivoExistenteEnCarpeta,
  construirNombreArchivoEvidencia,
  EVIDENCIAS_ROOT_FOLDER_URL,
  enviarEvidenciaAPapeleraDrive,
  googleDriveSignIn,
  googleDriveSignOut,
  listarEvidenciasCurso,
  resolverNombreCarpetaPeriodo,
  resolverPrefijoFolio,
  subirArchivoEvidenciaDrive,
  subscribeDriveAuth,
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
  return mime.startsWith('image/') || nombre.endsWith('.jpg') || nombre.endsWith('.jpeg') || nombre.endsWith('.png');
}

export default function EvidenciasDrivePanel({
  item,
  cursoAsociado = null,
  convocatoria = null,
  compact = false,
}) {
  const [authState, setAuthState] = useState({
    isCheckingAuth: true,
    needsAuth: true,
    user: null,
    accessToken: null,
  });
  const [conectando, setConectando] = useState(false);
  const [authNotice, setAuthNotice] = useState('');

  const [cargandoArchivos, setCargandoArchivos] = useState(false);
  const [carpetaInfo, setCarpetaInfo] = useState(null);
  const [archivos, setArchivos] = useState([]);
  const [errorDrive, setErrorDrive] = useState('');
  const [avisoExito, setAvisoExito] = useState('');

  const [subiendo, setSubiendo] = useState(false);
  const [progresoSubida, setProgresoSubida] = useState('');
  const [eliminandoId, setEliminandoId] = useState(null);

  // Confirmación obligatoria en UI para operaciones destructivas / sobrescritura en Drive
  const [confirmModal, setConfirmModal] = useState(null);
  const fileInputRef = useRef(null);

  const folioPrefijo = useMemo(
    () => resolverPrefijoFolio(item, cursoAsociado),
    [item?.folio_asignado, item?.oficio_no, item?.id, cursoAsociado?.folio]
  );

  const nombreCarpeta = useMemo(
    () => resolverNombreCarpetaPeriodo(item, cursoAsociado, convocatoria),
    [item?.periodo, item?.folio_asignado, item?.fecha_inicio, cursoAsociado?.folio, cursoAsociado?.semana, cursoAsociado?.fecha_inicio, convocatoria?.anio, convocatoria?.mes, convocatoria?.nombre]
  );

  useEffect(() => {
    return subscribeDriveAuth((snap) => setAuthState(snap));
  }, []);

  useEffect(() => {
    if (!authState.needsAuth && authState.accessToken) {
      cargarEvidencias(authState.accessToken);
    } else {
      setArchivos([]);
      setCarpetaInfo(null);
    }
  }, [authState.needsAuth, authState.accessToken, nombreCarpeta, folioPrefijo]);

  async function cargarEvidencias(token = authState.accessToken) {
    if (!token) return;
    setCargandoArchivos(true);
    setErrorDrive('');
    try {
      const res = await listarEvidenciasCurso(token, nombreCarpeta, folioPrefijo);
      setCarpetaInfo(res.carpeta);
      setArchivos(res.archivos || []);
    } catch (err) {
      setErrorDrive(err?.message || 'No se pudieron consultar las evidencias en Google Drive.');
    } finally {
      setCargandoArchivos(false);
    }
  }

  async function manejarConectarDrive() {
    setConectando(true);
    setAuthNotice('');
    setErrorDrive('');
    try {
      await googleDriveSignIn();
    } catch (err) {
      console.error('Error al conectar Google Drive:', err);
      setAuthNotice('No se pudo conectar con Google Drive. Permite las ventanas emergentes e intenta de nuevo.');
    } finally {
      setConectando(false);
    }
  }

  async function manejarSeleccionArchivos(e) {
    const seleccionados = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (seleccionados.length === 0) return;

    setErrorDrive('');
    setAvisoExito('');

    for (const f of seleccionados) {
      const errValidacion = validarArchivoEvidencia(f);
      if (errValidacion) {
        setErrorDrive(`⚠️ ${errValidacion}`);
        return;
      }
    }

    if (!authState.accessToken) {
      setErrorDrive('Conecta primero tu cuenta de Google Drive para subir evidencias.');
      return;
    }

    setSubiendo(true);
    setProgresoSubida(`Preparando carpeta "${nombreCarpeta}" en Drive…`);

    try {
      const carpeta = await asegurarSubcarpetaPeriodo(authState.accessToken, nombreCarpeta);
      setCarpetaInfo(carpeta);

      const pendientesConfirmar = [];
      let subidosCount = 0;

      for (let i = 0; i < seleccionados.length; i++) {
        const file = seleccionados[i];
        const nombreFinal = construirNombreArchivoEvidencia(folioPrefijo, file.name);
        setProgresoSubida(`Verificando (${i + 1}/${seleccionados.length}): ${nombreFinal}`);

        const existente = await buscarArchivoExistenteEnCarpeta(
          authState.accessToken,
          carpeta.id,
          nombreFinal
        );

        if (existente) {
          pendientesConfirmar.push({ file, nombreFinal, existingId: existente.id, carpeta });
        } else {
          setProgresoSubida(`Subiendo (${i + 1}/${seleccionados.length}): ${nombreFinal}`);
          await subirArchivoEvidenciaDrive(authState.accessToken, carpeta.id, file, nombreFinal);
          subidosCount++;
        }
      }

      if (subidosCount > 0) {
        setAvisoExito(
          `✅ Se ${subidosCount === 1 ? 'subió 1 evidencia' : `subieron ${subidosCount} evidencias`} a EVIDENCIAS / ${nombreCarpeta}.`
        );
        await cargarEvidencias(authState.accessToken);
      }

      if (pendientesConfirmar.length > 0) {
        setConfirmModal({
          tipo: 'overwrite',
          carpeta,
          items: pendientesConfirmar,
        });
      }
    } catch (err) {
      setErrorDrive(err?.message || 'Error al subir evidencias a Google Drive.');
    } finally {
      setSubiendo(false);
      setProgresoSubida('');
    }
  }

  async function ejecutarConfirmacionModal() {
    if (!confirmModal || !authState.accessToken) return;
    const modalActual = confirmModal;
    setConfirmModal(null);

    if (modalActual.tipo === 'delete') {
      const archivo = modalActual.archivo;
      setEliminandoId(archivo.id);
      setErrorDrive('');
      setAvisoExito('');
      try {
        await enviarEvidenciaAPapeleraDrive(authState.accessToken, archivo.id);
        setAvisoExito(`🗑️ "${archivo.name}" enviado a la papelera de Google Drive.`);
        await cargarEvidencias(authState.accessToken);
      } catch (err) {
        setErrorDrive(err?.message || 'No se pudo eliminar el archivo de Google Drive.');
      } finally {
        setEliminandoId(null);
      }
      return;
    }

    if (modalActual.tipo === 'overwrite') {
      setSubiendo(true);
      setErrorDrive('');
      try {
        for (let i = 0; i < modalActual.items.length; i++) {
          const { file, nombreFinal, existingId } = modalActual.items[i];
          setProgresoSubida(`Reemplazando (${i + 1}/${modalActual.items.length}): ${nombreFinal}`);
          await subirArchivoEvidenciaDrive(
            authState.accessToken,
            modalActual.carpeta.id,
            file,
            nombreFinal,
            existingId
          );
        }
        setAvisoExito(
          `✅ ${modalActual.items.length === 1 ? 'Evidencia reemplazada' : `${modalActual.items.length} evidencias reemplazadas`} en Google Drive.`
        );
        await cargarEvidencias(authState.accessToken);
      } catch (err) {
        setErrorDrive(err?.message || 'No se pudo reemplazar el archivo en Google Drive.');
      } finally {
        setSubiendo(false);
        setProgresoSubida('');
      }
    }
  }

  const carpetaUrl = carpetaInfo?.webViewLink || EVIDENCIAS_ROOT_FOLDER_URL;

  return (
    <div
      className={`rounded-xl border border-amber-300/90 bg-gradient-to-br from-amber-50/75 via-white to-amber-50/40 ${
        compact ? 'p-3' : 'p-3.5'
      } space-y-2.5`}
    >
      {/* Encabezado de tarjeta 5 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center text-xs font-black shadow-2xs shrink-0">
            5
          </span>
          <div className="min-w-0">
            <p className="font-bold text-xs text-slate-800 flex flex-wrap items-center gap-1.5">
              <span>Evidencias del Curso Impartido</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                Google Drive · PDF / JPG / PNG
              </span>
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Carpeta: <strong className="text-amber-950">EVIDENCIAS / {nombreCarpeta}</strong> · Prefijo:{' '}
              <code className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-amber-200 text-slate-800">
                {folioPrefijo}_
              </code>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={carpetaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold text-amber-900 bg-white hover:bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg transition-colors"
            title="Abrir carpeta en Google Drive"
          >
            📁 Abrir Drive ↗
          </a>
          {!authState.needsAuth && authState.user && (
            <button
              type="button"
              onClick={() => googleDriveSignOut()}
              className="text-[11px] text-slate-500 hover:text-rose-700 underline cursor-pointer"
              title={`Conectado como ${authState.user.email || 'Google'}`}
            >
              Desconectar ({authState.user.email?.split('@')[0]})
            </button>
          )}
        </div>
      </div>

      {/* Estado desconectado: botón oficial Sign in with Google */}
      {authState.isCheckingAuth ? (
        <div className="rounded-lg bg-white/80 border border-amber-200/70 p-3 text-xs text-slate-500">
          Verificando conexión con Google Drive…
        </div>
      ) : authState.needsAuth ? (
        <div className="rounded-lg bg-white border border-amber-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-700">
            Conecta tu cuenta de Google para subir o consultar evidencias (<strong>PDF, JPG o PNG</strong>) directamente en la carpeta compartida <strong>EVIDENCIAS</strong> sin ocupar espacio en Supabase.
          </p>
          <button
            type="button"
            onClick={manejarConectarDrive}
            disabled={conectando}
            className="shrink-0 inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>{conectando ? 'Conectando…' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        /* Estado conectado: lista real de archivos en Drive + carga múltiple */
        <div className="space-y-2.5">
          {errorDrive && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 flex flex-wrap items-center justify-between gap-2">
              <span>❌ {errorDrive}</span>
              <button
                type="button"
                onClick={() => cargarEvidencias()}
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

          {cargandoArchivos ? (
            <div className="space-y-1.5 animate-pulse">
              <div className="h-8 rounded-lg bg-amber-100/70" />
              <div className="h-8 rounded-lg bg-amber-100/50 w-4/5" />
            </div>
          ) : archivos.length > 0 ? (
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
                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-purple-800 hover:underline"
                      >
                        Ver en Drive ↗
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={eliminandoId === file.id}
                      onClick={() => setConfirmModal({ tipo: 'delete', archivo: file })}
                      className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 px-1.5 py-0.5 rounded hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                      title="Enviar archivo a la papelera de Google Drive"
                    >
                      {eliminandoId === file.id ? '…' : '🗑️'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 bg-white/80 rounded-lg border border-dashed border-amber-300 px-3 py-2">
              Aún no hay evidencias subidas para el folio <strong>{folioPrefijo}</strong> en{' '}
              <strong>{nombreCarpeta}</strong>.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <label
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition shadow-2xs ${
                subiendo
                  ? 'bg-amber-300 text-amber-950 opacity-75 pointer-events-none'
                  : 'bg-purple-800 hover:bg-purple-900 text-white cursor-pointer'
              }`}
            >
              <span>{subiendo ? '⏳' : '⬆️'}</span>
              <span>{subiendo ? progresoSubida || 'Subiendo a Drive…' : 'Subir Evidencias (PDF, JPG, PNG)'}</span>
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

            <button
              type="button"
              onClick={() => cargarEvidencias()}
              disabled={cargandoArchivos}
              className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white cursor-pointer disabled:opacity-50"
            >
              ↻ Actualizar lista
            </button>
          </div>
        </div>
      )}

      {authNotice && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          ⚠️ {authNotice}
        </p>
      )}

      {/* Modal de confirmación explícita para borrar / sobrescribir en Google Drive */}
      {confirmModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-itd-navy flex items-center gap-2">
              <span>{confirmModal.tipo === 'delete' ? '🗑️' : '⚠️'}</span>
              <span>
                {confirmModal.tipo === 'delete'
                  ? '¿Eliminar evidencia de Google Drive?'
                  : 'Archivo existente en Google Drive'}
              </span>
            </h3>

            {confirmModal.tipo === 'delete' ? (
              <p className="text-xs text-slate-700 leading-relaxed">
                Se moverá a la papelera de Google Drive el archivo:{' '}
                <strong className="break-all">{confirmModal.archivo.name}</strong>. Podrás recuperarlo desde la papelera de Drive si lo necesitas.
              </p>
            ) : (
              <div className="space-y-2 text-xs text-slate-700">
                <p>
                  Ya existe(n) {confirmModal.items.length} archivo(s) con el mismo nombre en{' '}
                  <strong>EVIDENCIAS / {nombreCarpeta}</strong>. ¿Deseas reemplazar el contenido existente?
                </p>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px] font-mono text-slate-600 max-h-32 overflow-y-auto">
                  {confirmModal.items.map((x) => (
                    <li key={x.nombreFinal} className="break-all">
                      {x.nombreFinal}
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
