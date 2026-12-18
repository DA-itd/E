import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  ESTADISTICAS_ESTATICAS_ITD,
  GUIA_COMPLETA_APP_ITD,
  obtenerConocimientoEnVivo,
  responderPreguntaBaseDatos,
} from './src/lib/chatbotKnowledge.js';
import { procesarSolicitudEvidencias } from './src/lib/evidenciasDriveServer.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function inferirRutaSugerida(texto = '', esAdmin = false): string | null {
  const t = String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (t.includes('constancia') || t.includes('reconocimiento') || t.includes('agosto 2026')) return 'constancias';
  if (t.includes('preregistro') || t.includes('extemporane') || t.includes('oficio') || t.includes('cvu') || t.includes('ficha tecnica') || t.includes('4 doc')) return 'preregistro';
  if (t.includes('kardex') || t.includes('historial')) return 'historial';
  if (t.includes('mis cursos') || t.includes('mis inscripcion')) return 'mis-cursos';
  if (t.includes('inscripci') || t.includes('inscribir') || t.includes('convocatoria') || t.includes('cursos')) return 'inscripcion';
  if (esAdmin && (t.includes('reporte') || t.includes('administracion') || t.includes('folio liberado') || t.includes('asistencia'))) return 'administracion';
  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // Endpoint de datos académicos resumidos
  app.get('/api/datos-academicos', (_req: Request, res: Response) => {
    res.json(ESTADISTICAS_ESTATICAS_ITD);
  });

  // Endpoint de Evidencias hacia Google Drive (sin login de Google para el usuario)
  app.all('/api/evidencias', async (req: Request, res: Response) => {
    return await procesarSolicitudEvidencias(req, res);
  });

  // Endpoint del Chatbot IA Institucional (AIBot)
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const {
        messages,
        docenteEmail,
        docenteNombre,
        docenteDepartamento,
        esAdmin,
        archivo,
        appContext,
      } = req.body || {};
      const mensajesArray = Array.isArray(messages) ? messages : [];
      const ultimoMensaje = mensajesArray[mensajesArray.length - 1]?.content || '';

      const esAdministrador = Boolean(esAdmin);
      const deptoUsuario = docenteDepartamento || 'No especificado';
      const nombreUsuario = docenteNombre || 'Docente';

      // Obtener contexto vivo si el cliente no lo envió (o usar el resumen recibido + consulta respaldo)
      let liveDataServidor: any = null;
      if (!appContext) {
        liveDataServidor = await obtenerConocimientoEnVivo(
          docenteEmail
            ? { email: docenteEmail, nombre_completo: nombreUsuario, departamento: deptoUsuario }
            : null,
          esAdministrador
        );
      }

      const contextoVivoTexto =
        (typeof appContext === 'string' && appContext.trim()) ||
        liveDataServidor?.resumenParaIA ||
        'No se pudo obtener el resumen en vivo; apóyate en la guía oficial de la plataforma y las estadísticas históricas de referencia.';

      // Evaluar intención local con los datos en vivo disponibles
      const respuestaLocal = responderPreguntaBaseDatos(ultimoMensaje, liveDataServidor, {
        esAdmin: esAdministrador,
        docenteDepartamento: deptoUsuario,
        docente: {
          nombre_completo: nombreUsuario,
          email: docenteEmail,
          departamento: deptoUsuario,
        },
      });

      const rutaSugerida =
        respuestaLocal.rutaSugerida || inferirRutaSugerida(ultimoMensaje, esAdministrador);

      const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
      if (apiKey) {
        try {
          const ai = new GoogleGenAI({
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              },
            },
          });

          const systemInstruction = `Eres "AIBot", el asistente inteligente oficial del Portal de Actualización Docente del Instituto Tecnológico de Durango (ITD), Tecnológico Nacional de México (TecNM).

USUARIO EN SESIÓN:
- Nombre: ${nombreUsuario}
- Correo: ${docenteEmail || 'No especificado'}
- Rol: ${esAdministrador ? 'ADMINISTRADOR / COORDINADOR INSTITUCIONAL (ACCESO TOTAL)' : 'DOCENTE'}
- Departamento de adscripción: ${deptoUsuario}

REGLA ESTRICTA DE PERMISOS PARA REPORTES CONSOLIDADOS:
- ¿El usuario es Administrador? ${esAdministrador ? 'SÍ' : 'NO'}
- Si NO es administrador y solicita descargar reportes oficiales consolidados en PDF (como "Evolución y Gráficas (PDF)" o Reporte RH):
  Indícale con amabilidad que esa descarga está reservada para la Coordinación / Administración de Actualización Docente y que puede descargar su propio Kardex en "Historial de Cursos" o sus constancias (Agosto 2026 en adelante) en "Descarga de Constancias".
- Si SÍ es administrador: puede usar todas las pestañas de Administración según sus permisos.

${GUIA_COMPLETA_APP_ITD}

DATOS EN VIVO ACTUALES DE SUPABASE Y DEL USUARIO:
${contextoVivoTexto}

ESTADÍSTICAS HISTÓRICAS DE REFERENCIA (2022–2026):
- Plantilla docente de referencia: ${ESTADISTICAS_ESTATICAS_ITD.plantillaTotal} profesores (${ESTADISTICAS_ESTATICAS_ITD.docentesParticipantes} participantes = ${ESTADISTICAS_ESTATICAS_ITD.porcentajeParticipacion}%, ${ESTADISTICAS_ESTATICAS_ITD.docentesSinParticipar} sin participar = ${ESTADISTICAS_ESTATICAS_ITD.porcentajeRezago}%).
- Histórico anual de inscripciones: 2022 (240), 2023 (310), 2024 (420), 2025 (480), 2026 (390) — total acumulado: 1,840.
- Satisfacción promedio en encuestas: ${ESTADISTICAS_ESTATICAS_ITD.satisfaccionPromedioEncuestas}/5.00; impacto en el aula: ${ESTADISTICAS_ESTATICAS_ITD.impactoEnAulaPromedio}/5.00.

INSTRUCCIONES DE RESPUESTA:
1. Prioriza SIEMPRE los datos en vivo de Supabase cuando el usuario pregunte por convocatorias activas, fechas vigentes, cursos disponibles, sus inscripciones o sus preregistros. Nunca digas que "no hay convocatoria abierta" si los DATOS EN VIVO muestran una convocatoria activa.
2. Responde con precisión cualquier duda sobre cómo usar esta aplicación (Login, Inscripción a Cursos, Mis Cursos, Preregistro regular y Extemporáneos, 4 documentos e impresión en Safari, Descarga de Constancias Agosto 2026+ vs repositorio histórico https://da-itd.github.io/B, regla de Encuesta de Opinión, Reconocimientos de instructor, Kardex, Validador QR y Panel de Administración).
3. Si el usuario adjunta un archivo (PDF, imagen, CSV, texto), analízalo con detalle y responde exactamente lo solicitado.
4. También puedes responder consultas académicas, pedagógicas, tecnológicas o generales con rigor y claridad.
5. Preséntate como "AIBot", responde siempre en español con formato Markdown limpio, tono amable, institucional y directo.`;

          const contents: any[] =
            mensajesArray.length > 0
              ? mensajesArray.slice(-14).map((m: any) => ({
                  role: m.role === 'user' ? 'user' : 'model',
                  parts: [{ text: String(m.content || m.texto || '') }],
                }))
              : [{ role: 'user', parts: [{ text: ultimoMensaje }] }];

          // Si hay archivo adjunto en la consulta actual
          if (archivo && archivo.base64 && archivo.tipo) {
            const pureBase64 = String(archivo.base64).replace(/^data:[^;]+;base64,/, '');
            const ultimoItem = contents[contents.length - 1];
            if (ultimoItem && Array.isArray(ultimoItem.parts)) {
              const tipoLower = String(archivo.tipo).toLowerCase();
              if (tipoLower.startsWith('text/') || tipoLower.includes('csv')) {
                const textoArchivo = Buffer.from(pureBase64, 'base64').toString('utf8').slice(0, 60000);
                ultimoItem.parts.unshift({
                  text: `[Archivo adjunto: ${archivo.nombre || 'documento'}]\n${textoArchivo}`,
                });
              } else {
                ultimoItem.parts.unshift({
                  inlineData: {
                    mimeType: archivo.tipo,
                    data: pureBase64,
                  },
                });
              }
            }
          }

          const modelosAProbar = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
          let ultimoErrorGemini: any = null;

          for (const modelo of modelosAProbar) {
            try {
              const response = await ai.models.generateContent({
                model: modelo,
                contents,
                config: {
                  systemInstruction,
                },
              });
              if (response && response.text) {
                return res.json({
                  reply: response.text,
                  suggestions: respuestaLocal.sugerencias,
                  widget: respuestaLocal.widget,
                  rutaSugerida,
                  source: modelo,
                });
              }
            } catch (mErr: any) {
              ultimoErrorGemini = mErr;
              console.warn(`Modelo ${modelo} falló (${mErr?.message}), intentando siguiente...`);
            }
          }

          if (ultimoErrorGemini) {
            throw ultimoErrorGemini;
          }
        } catch (geminiError: any) {
          console.warn('Fallo llamada Gemini:', geminiError?.message || geminiError);
          if (respuestaLocal.tipoRespuesta === 'general') {
            return res.status(502).json({
              reply:
                `⚠️ **No se pudo completar la consulta con el servicio de IA:**\n\n` +
                `> *${geminiError?.message || 'Error al invocar el modelo'}*\n\n` +
                `• Si administras el proyecto, verifica la clave de API configurada en **Settings > Secrets** (o variables de entorno del servidor).\n` +
                `• Mientras tanto, puedes usar las preguntas rápidas o preguntarme sobre cualquier módulo de la aplicación (convocatorias, inscripciones, preregistros, constancias o Kardex).`,
              suggestions: respuestaLocal.sugerencias,
              widget: null,
              rutaSugerida,
              source: 'gemini-error',
            });
          }
        }
      } else if (respuestaLocal.tipoRespuesta === 'general') {
        return res.status(503).json({
          reply:
            `⚠️ **El servicio de IA generativa aún no está configurado en el servidor:**\n\n` +
            `• Verifica que la clave esté configurada en **Settings > Secrets** o en las variables de entorno del despliegue.\n` +
            `• Sin embargo, **las consultas sobre esta aplicación y la base de datos institucional siguen disponibles** (convocatorias, cursos, preregistros, constancias y reportes).`,
          suggestions: respuestaLocal.sugerencias,
          widget: null,
          rutaSugerida,
          source: 'missing-gemini-key',
        });
      }

      // Respaldo con motor local cuando la pregunta corresponde a un tema de la app/BD
      return res.json({
        reply: respuestaLocal.texto,
        suggestions: respuestaLocal.sugerencias,
        widget: respuestaLocal.widget,
        rutaSugerida,
        source: 'itd-database-engine',
      });
    } catch (err: any) {
      console.error('Error en /api/chat:', err);
      res.status(500).json({
        reply: 'Hubo un inconveniente al procesar tu consulta. Por favor intenta de nuevo.',
        error: err?.message,
      });
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Actualización Docente ITD activo en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error iniciando el servidor:', err);
  process.exit(1);
});
