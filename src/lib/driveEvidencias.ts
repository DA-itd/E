// src/lib/driveEvidencias.ts
import { supabase } from './supabaseClient';
import { esPeriodoExtemporaneo, normalizarSemanaPeriodo } from './preregistroCursoMatch';

const MESES_NOMBRE: Record<number, string> = {
  1: 'Enero',
  2: 'Febrero',
  3: 'Marzo',
  4: 'Abril',
  5: 'Mayo',
  6: 'Junio',
  7: 'Julio',
  8: 'Agosto',
  9: 'Septiembre',
  10: 'Octubre',
  11: 'Noviembre',
  12: 'Diciembre',
};

const MIME_PERMITIDOS = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']);
const EXT_PERMITIDAS = ['.pdf', '.jpg', '.jpeg', '.png'];
const MAX_PDF_BYTES = 3.5 * 1024 * 1024;
const MAX_IMAGEN_RAW_BYTES = 18 * 1024 * 1024;
const MAX_FINAL_BYTES = 3.8 * 1024 * 1024;

export interface EvidenciaArchivoItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
}

export class EvidenciasApiError extends Error {
  code?: string;
  status?: number;
  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function resolverPrefijoFolio(item: any, cursoAsociado?: any): string {
  const folio = String(item?.folio_asignado || cursoAsociado?.folio || '').trim().toUpperCase();
  if (folio) {
    return folio.replace(/[^A-Z0-9_-]/g, '_');
  }
  const oficio = String(item?.oficio_no || '').split('/')[0].trim();
  if (oficio) {
    return `OFICIO-${oficio.replace(/[^A-Z0-9_-]/gi, '')}`;
  }
  return `CURSO-${String(item?.id || 'SIN_FOLIO').slice(0, 8).toUpperCase()}`;
}

export function resolverNombreCarpetaPeriodo(
  item: any,
  cursoAsociado?: any,
  convocatoria?: any
): string {
  const folioStr = String(item?.folio_asignado || cursoAsociado?.folio || '').trim();
  const matchAnioFolio = folioStr.match(/(\d{4})$/);
  const fechaIni = String(item?.fecha_inicio || cursoAsociado?.fecha_inicio || '').slice(0, 10);

  let anio = matchAnioFolio ? Number(matchAnioFolio[1]) : 0;
  if (!anio && /^\d{4}/.test(fechaIni)) anio = Number(fechaIni.slice(0, 4));
  if (!anio && convocatoria?.anio) anio = Number(convocatoria.anio);
  if (!anio) anio = new Date().getFullYear();

  const periodoNorm = normalizarSemanaPeriodo(item?.periodo || cursoAsociado?.semana || '');

  if (esPeriodoExtemporaneo(periodoNorm) || esPeriodoExtemporaneo(item?.periodo)) {
    return `${anio} - Extemporáneo`;
  }

  let mesEtiqueta = '';
  if (convocatoria?.mes && MESES_NOMBRE[Number(convocatoria.mes)]) {
    mesEtiqueta = MESES_NOMBRE[Number(convocatoria.mes)];
  } else if (convocatoria?.nombre) {
    const nUpper = String(convocatoria.nombre).toUpperCase();
    if (nUpper.includes('ENERO')) mesEtiqueta = 'Enero';
    else if (nUpper.includes('AGOSTO')) mesEtiqueta = 'Agosto';
  }

  if (periodoNorm === 'PERIODO_1') {
    return mesEtiqueta ? `${anio} ${mesEtiqueta} - Periodo 1` : `${anio} - Periodo 1`;
  }
  if (periodoNorm === 'PERIODO_2') {
    return mesEtiqueta ? `${anio} ${mesEtiqueta} - Periodo 2` : `${anio} - Periodo 2`;
  }

  const limpio = String(item?.periodo || cursoAsociado?.semana || 'General')
    .replace(/[/\\:*?"<>|]/g, '-')
    .trim();
  return `${anio} - ${limpio}`;
}

export function construirNombreArchivoEvidencia(folioPrefijo: string, nombreOriginal: string): string {
  const limpio = String(nombreOriginal || 'evidencia')
    .trim()
    .replace(/[\r\n<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_');

  const upperFolio = folioPrefijo.toUpperCase();
  const upperNombre = limpio.toUpperCase();
  if (upperNombre.startsWith(`${upperFolio}_`) || upperNombre.startsWith(`${upperFolio}-`)) {
    return limpio;
  }
  return `${folioPrefijo}_${limpio}`;
}

function esArchivoImagen(file: File): boolean {
  const tipo = String(file.type || '').toLowerCase();
  const nombre = String(file.name || '').toLowerCase();
  return (
    tipo.startsWith('image/') ||
    nombre.endsWith('.jpg') ||
    nombre.endsWith('.jpeg') ||
    nombre.endsWith('.png')
  );
}

export function validarArchivoEvidencia(file: File | null | undefined): string | null {
  if (!file) return 'No se seleccionó ningún archivo.';
  const nombreLower = String(file.name || '').toLowerCase();
  const tipoValido =
    MIME_PERMITIDOS.has(String(file.type || '').toLowerCase()) ||
    EXT_PERMITIDAS.some((ext) => nombreLower.endsWith(ext));

  if (!tipoValido) {
    return `El archivo "${file.name}" no es válido. Solo se permiten PDF, JPG o PNG.`;
  }

  if (esArchivoImagen(file)) {
    if (file.size > MAX_IMAGEN_RAW_BYTES) {
      return `La imagen "${file.name}" excede el máximo de 18 MB.`;
    }
  } else if (file.size > MAX_PDF_BYTES) {
    return `El PDF "${file.name}" excede el máximo de 3.5 MB.`;
  }

  return null;
}

function inferirMimeType(file: File): string {
  const raw = String(file.type || '').toLowerCase();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (MIME_PERMITIDOS.has(raw)) return raw;
  const lower = String(file.name || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/pdf';
}

export async function prepararArchivoParaSubida(file: File): Promise<{
  file: File;
  mimeType: string;
  fileName: string;
}> {
  const err = validarArchivoEvidencia(file);
  if (err) throw new EvidenciasApiError(err);

  let archivoFinal = file;
  let mimeType = inferirMimeType(file);
  let fileName = file.name;

  // Si es una foto/imagen pesada (> 1.8 MB), la optimizamos automáticamente en el navegador
  if (esArchivoImagen(file) && file.size > 1.8 * 1024 * 1024 && typeof document !== 'undefined') {
    try {
      const bitmapUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('No se pudo leer la imagen.'));
          el.src = bitmapUrl;
        });

        const maxSide = 1920;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', 0.84)
          );
          if (blob && blob.size < file.size) {
            const baseSinExt = file.name.replace(/\.[^.]+$/, '');
            fileName = `${baseSinExt}.jpg`;
            mimeType = 'image/jpeg';
            archivoFinal = new File([blob], fileName, { type: 'image/jpeg' });
          }
        }
      } finally {
        URL.revokeObjectURL(bitmapUrl);
      }
    } catch {
      // Si falla la compresión, continúa con el archivo original si cabe en el límite
    }
  }

  if (archivoFinal.size > MAX_FINAL_BYTES) {
    throw new EvidenciasApiError(
      `El archivo "${file.name}" supera los 3.8 MB permitidos después de optimizarlo.`
    );
  }

  return { file: archivoFinal, mimeType, fileName };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

async function obtenerTokenSupabase(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token || '';
  if (!token) {
    throw new EvidenciasApiError(
      'Inicia sesión con tu cuenta institucional para consultar o subir evidencias.',
      'UNAUTHENTICATED',
      401
    );
  }
  return token;
}

async function llamarEvidenciasBackend(payload: Record<string, any>): Promise<any> {
  const token = await obtenerTokenSupabase();

  const resp = await fetch('/api/evidencias', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  // Respaldo automático en despliegues estáticos (ej. GitHub Pages) mediante Edge Function
  if (resp.status === 404) {
    const { data, error } = await supabase.functions.invoke('evidencias-drive', {
      body: payload,
    });
    if (error) {
      throw new EvidenciasApiError(
        error.message || 'No se pudo conectar con el servicio de evidencias.'
      );
    }
    if (!data?.success && !data?.conflict) {
      throw new EvidenciasApiError(data?.message || 'Error al procesar evidencias.', data?.code);
    }
    return data;
  }

  let data: any = null;
  try {
    data = await resp.json();
  } catch {
    throw new EvidenciasApiError(
      `Respuesta inesperada del servidor de evidencias (${resp.status}).`,
      undefined,
      resp.status
    );
  }

  if (!resp.ok || (!data?.success && !data?.conflict)) {
    throw new EvidenciasApiError(
      data?.message || `Error al gestionar evidencias (${resp.status}).`,
      data?.code,
      resp.status
    );
  }

  return data;
}

export async function listarEvidenciasCurso({
  preregistroId,
  folderName,
  folioPrefix,
}: {
  preregistroId: string;
  folderName: string;
  folioPrefix: string;
}): Promise<EvidenciaArchivoItem[]> {
  const data = await llamarEvidenciasBackend({
    action: 'list',
    preregistroId,
    folderName,
    folioPrefix,
  });
  return Array.isArray(data?.files) ? data.files : [];
}

export async function subirArchivoEvidencia({
  preregistroId,
  folderName,
  folioPrefix,
  file,
  overwriteExisting = false,
}: {
  preregistroId: string;
  folderName: string;
  folioPrefix: string;
  file: File;
  overwriteExisting?: boolean;
}): Promise<{ conflict?: boolean; file?: EvidenciaArchivoItem; finalName: string; preparedFile: File }> {
  const prepared = await prepararArchivoParaSubida(file);
  const finalName = construirNombreArchivoEvidencia(folioPrefix, prepared.fileName);
  const fileBase64 = await fileToBase64(prepared.file);

  const data = await llamarEvidenciasBackend({
    action: 'upload',
    preregistroId,
    folderName,
    folioPrefix,
    fileName: finalName,
    mimeType: prepared.mimeType,
    fileBase64,
    overwriteExisting,
  });

  if (data?.conflict) {
    return { conflict: true, finalName, preparedFile: prepared.file };
  }

  return {
    conflict: false,
    file: data.file,
    finalName,
    preparedFile: prepared.file,
  };
}

export async function obtenerEvidenciaBlob({
  preregistroId,
  fileId,
  folioPrefix,
}: {
  preregistroId: string;
  fileId: string;
  folioPrefix: string;
}): Promise<{ blobUrl: string; mimeType: string; name: string }> {
  const data = await llamarEvidenciasBackend({
    action: 'download',
    preregistroId,
    fileId,
    folioPrefix,
  });

  const archivo = data?.file;
  if (!archivo?.base64) {
    throw new EvidenciasApiError('No se pudo obtener el contenido del archivo.');
  }

  const binary = atob(archivo.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const mimeType = archivo.mimeType || 'application/octet-stream';
  const blob = new Blob([bytes], { type: mimeType });
  return {
    blobUrl: URL.createObjectURL(blob),
    mimeType,
    name: archivo.name || 'evidencia',
  };
}

export async function eliminarEvidencia({
  preregistroId,
  fileId,
  folioPrefix,
}: {
  preregistroId: string;
  fileId: string;
  folioPrefix: string;
}): Promise<void> {
  await llamarEvidenciasBackend({
    action: 'delete',
    preregistroId,
    fileId,
    folioPrefix,
  });
}
