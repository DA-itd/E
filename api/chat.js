// api/chat.js - Vercel Serverless Function para AIBot
import { GoogleGenAI } from '@google/genai';
import { responderPreguntaBaseDatos } from '../src/lib/chatbotKnowledge.js';

export default async function handler(req, res) {
  // Configurar CORS básico para peticiones internas
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { messages, docenteEmail, docenteNombre, docenteDepartamento, esAdmin, archivo } = req.body || {};
    const mensajesArray = Array.isArray(messages) ? messages : [];
    const ultimoMensaje = mensajesArray[mensajesArray.length - 1]?.content || '';

    const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;

    // 1. Si hay clave de Gemini disponible, usar el modelo generativo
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

        const esAdministrador = Boolean(esAdmin);
        const deptoUsuario = docenteDepartamento || 'No especificado';
        const nombreUsuario = docenteNombre || 'Docente';

        const systemInstruction = `Eres "AIBot", un asistente inteligente de élite, formal, empático y versátil al servicio de los docentes, directivos y comunidad del Instituto Tecnológico de Durango (ITD), Tecnológico Nacional de México (TecNM).

USUARIO ACTUAL:
- Nombre: ${nombreUsuario}
- Rol: ${esAdministrador ? 'ADMINISTRADOR / COORDINADOR INSTITUCIONAL' : 'DOCENTE'}
- Departamento de adscripción: ${deptoUsuario}

REGLA ESTRICTA DE REPORTES Y DESCARGAS OFICIALES EN PDF:
- ¿El usuario es Administrador? ${esAdministrador ? 'SÍ (TIENE ACCESO TOTAL)' : 'NO (ES DOCENTE)'}
- Si el usuario es DOCENTE (no administrador) y pregunta cómo descargar reportes oficiales en PDF, estadísticas completas o reportes consolidados (ej. Evolución y Gráficas 2022-2026):
  * DEBES RESPONDERLE: "La generación y descarga de los reportes oficiales institucionales en PDF está disponible únicamente para el Administrador / Coordinador de Actualización Docente. Si necesitas información estadística o reportes oficiales, por favor acude a la Oficina de Actualización Docente para solicitarlos con el personal a cargo."
  * Solo puedes responderle y desglosarle datos o cursos que correspondan a su propio departamento (${deptoUsuario}).
- Si el usuario es ADMINISTRADOR:
  * Puede consultar y descargar el reporte oficial en PDF ("Evolución y Gráficas (PDF)") desde el módulo "Administración → Reportes".

TUS CAPACIDADES:
1. INFORMACIÓN INSTITUCIONAL DE ITD (Base de Datos Oficial):
   - Estado de la Convocatoria: Actualmente aún no está abierta la nueva convocatoria formal en el sistema (o aún no hay cursos registrados para este nuevo periodo en la plataforma). Las sesiones se programan habitualmente en periodos intersemestrales (enero o junio-agosto) de 09:00 a 15:00 hrs (30 horas por curso).
   - Total de cursos en base de datos: 394 cursos (284 de Actualización Profesional y 110 de Formación Docente).
   - Docentes en plantilla total: 340 profesores (194 hombres = 57.1%, 146 mujeres = 42.9%).
   - Docentes participantes activos: 248 profesores (134 hombres, 114 mujeres, cobertura institucional: 72.9%).
   - Docentes sin participar en ningún curso (rezago): 92 docentes (27.1% de la plantilla).
   - Total de encuestas evaluadas en el sistema: 616 encuestas (Satisfacción promedio: 4.72/5.00).
   - Departamentos con mayor participación: Ciencias de la Tierra, Eléctrica-Electrónica, Económico Administrativas, Sistemas y Computación, Industrial, Desarrollo Académico.
   - Reporte histórico de inscripciones (2022-2026): 2022: 240, 2023: 310, 2024: 420, 2025: 480, 2026: 390. Total acumulado multianual: 1,840.

2. ANÁLISIS DE ARCHIVOS ADJUNTOS:
   - Si el usuario adjunta un documento (PDF, Excel, CSV, imagen, texto), examínalo minuciosamente y responde con exactitud a cualquier consulta, resumen, cálculo o extracción de datos que te solicite sobre el archivo.

3. PREGUNTAS GENERALES Y MULTIDISCIPLINARIAS (Conocimiento Abierto / Internet):
   - Estás completamente facultado para responder CUALQUIER PREGUNTA GENERAL que el usuario te formule, sin limitarte a la base de datos:
     * Pedagogía, didáctica, diseño de rúbricas analíticas, planeación docente, taxonomía de Bloom, evaluación formativa.
     * Ciencia, matemáticas, cálculo, física, química, ingeniería, tecnología, programación y software.
     * Redacción de textos, corrección de estilo, preparación de exámenes o discursos académicos.
     * Consejos de productividad, organización del tiempo, herramientas ofimáticas (Excel, Word, etc.).
     * Cultura general, ciencia cotidiana y temas diversos.

INSTRUCCIONES DE TONO Y ESTILO:
- Preséntate siempre como "AIBot".
- Sé atento, educado, empático y profesional.
- Utiliza formato Markdown limpio.
- Responde siempre en español.`;

        const contents = mensajesArray.length > 0
          ? mensajesArray.map((m) => ({
              role: m.role === 'user' ? 'user' : 'model',
              parts: [{ text: String(m.content || m.texto || '') }],
            }))
          : [{ role: 'user', parts: [{ text: ultimoMensaje }] }];

        // Si hay archivo adjunto en la consulta actual
        if (archivo && archivo.base64 && archivo.tipo) {
          const pureBase64 = archivo.base64.replace(/^data:[^;]+;base64,/, '');
          const ultimoItem = contents[contents.length - 1];
          if (ultimoItem && Array.isArray(ultimoItem.parts)) {
            ultimoItem.parts.unshift({
              inlineData: {
                mimeType: archivo.tipo,
                data: pureBase64,
              },
            });
          }
        }

        const modelosAProbar = [
          'gemini-2.5-flash',
          'gemini-flash-latest',
          'gemini-3.8-flash',
          'gemini-3.1-flash-lite',
        ];

        let response = null;
        let ultimoErrorGemini = null;

        for (const modelo of modelosAProbar) {
          try {
            response = await ai.models.generateContent({
              model: modelo,
              contents,
              config: {
                systemInstruction,
                temperature: 0.6,
              },
            });
            if (response && response.text) {
              return res.status(200).json({
                reply: response.text,
                suggestions: [
                  '¿Aún no está abierta la nueva convocatoria?',
                  '¿Cuáles son las fechas de los cursos?',
                  '¿Cómo descargo el reporte en PDF?',
                  '¿Cuántos cursos hay de tipo docente y profesional?',
                ],
                source: modelo,
              });
            }
          } catch (mErr) {
            ultimoErrorGemini = mErr;
            console.warn(`Modelo ${modelo} no disponible (${mErr?.message}), probando alternativo...`);
          }
        }

        if (ultimoErrorGemini) {
          throw ultimoErrorGemini;
        }
      } catch (geminiError) {
        console.warn('Fallo Gemini en Vercel Serverless:', geminiError?.message || geminiError);
        const localTest = responderPreguntaBaseDatos(ultimoMensaje, null);
        if (localTest.tipoRespuesta === 'general') {
          return res.status(200).json({
            reply: `⚠️ **Aviso de Conexión con Gemini:**\n\n` +
              `Intenté consultar a Google Gemini pero el servicio devolvió el siguiente aviso:\n\n` +
              `> *${geminiError?.message || 'Clave no válida o error al invocar modelo'}*\n\n` +
              `💡 **Diagnóstico:**\n` +
              `• Revisa tu clave en [Google AI Studio](https://aistudio.google.com/app/apikey). Las claves oficiales de Gemini para desarrolladores inician con \`AIzaSy...\`.\n` +
              `• Asegúrate de haber asignado la variable \`GEMINI_API_KEY\` a todos los entornos (*Production*, *Preview*) y haber hecho un **Redeploy** en Vercel.`,
            suggestions: [
              '¿Aún no está abierta la nueva convocatoria?',
              '¿Cuáles son las fechas de los cursos?',
              '¿Cómo descargo el reporte de evolución en PDF?',
            ],
            source: 'gemini-error-diagnostic',
          });
        }
      }
    } else {
      // Si no hay apiKey y el usuario preguntó algo general
      const localTest = responderPreguntaBaseDatos(ultimoMensaje, null);
      if (localTest.tipoRespuesta === 'general') {
        return res.status(200).json({
          reply: `⚠️ **Variable de entorno GEMINI_API_KEY no detectada en Vercel:**\n\n` +
            `El servidor de Vercel aún no tiene activa la variable \`GEMINI_API_KEY\` para este despliegue.\n\n` +
            `**Para activarla:**\n` +
            `1. Ve a tu proyecto en Vercel → **Settings** → **Environment Variables**.\n` +
            `2. Verifica que el nombre sea exactamente \`GEMINI_API_KEY\` y que estén marcadas las casillas **Production** y **Preview**.\n` +
            `3. Ve a la pestaña **Deployments**, haz clic en los tres puntos \`...\` del último despliegue y selecciona **Redeploy**.\n\n` +
            `*(Las consultas sobre la base de datos de actualización docente del ITD continúan disponibles normalmente).*`,
          suggestions: [
            '¿Aún no está abierta la nueva convocatoria?',
            '¿Cuáles son las fechas de los cursos?',
            '¿Cómo descargo el reporte de evolución en PDF?',
            '¿Cuántos cursos hay de tipo docente y profesional?',
          ],
          source: 'missing-gemini-key',
        });
      }
    }

    // 2. Si es una consulta institucional de base de datos, resolver con el motor ITD
    const local = responderPreguntaBaseDatos(ultimoMensaje, null, {
      esAdmin: Boolean(esAdmin),
      docenteDepartamento,
      docenteNombre,
    });

    return res.status(200).json({
      reply: local.texto,
      suggestions: local.sugerencias || [
        '¿Aún no está abierta la nueva convocatoria?',
        '¿Cuáles son las fechas de los cursos?',
        '¿Cómo descargo el reporte de evolución en PDF?',
      ],
      widget: local.widget || null,
      source: 'local-knowledge-base',
    });
  } catch (error) {
    console.error('Error en handler /api/chat:', error);
    return res.status(500).json({
      reply: 'Ocurrió un error al procesar tu consulta en AIBot.',
      error: error?.message,
    });
  }
}
