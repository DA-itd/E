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
    const { messages } = req.body || {};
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
        const systemInstruction = `Eres "AIBot", un asistente inteligente de élite, formal, empático y versátil al servicio de los docentes, directivos y comunidad del Instituto Tecnológico de Durango (ITD), Tecnológico Nacional de México (TecNM).

TUS CAPACIDADES:
1. INFORMACIÓN INSTITUCIONAL DE ITD (Base de Datos Oficial):
   - Estado de la Convocatoria: Actualmente aún no está abierta la nueva convocatoria formal en el sistema (o aún no hay cursos registrados para este nuevo periodo en la plataforma). Las sesiones se programan habitualmente en periodos intersemestrales (enero o junio-agosto) de 09:00 a 15:00 hrs (30 horas por curso).
   - Total de cursos en base de datos: 394 cursos (284 de Actualización Profesional y 110 de Formación Docente).
   - Docentes en plantilla total: 340 profesores (194 hombres = 57.1%, 146 mujeres = 42.9%).
   - Docentes participantes activos: 248 profesores (134 hombres, 114 mujeres, cobertura institucional: 72.9%).
   - Docentes sin participar en ningún curso (rezago): 92 docentes (27.1% de la plantilla).
   - Total de encuestas evaluadas en el sistema: 616 encuestas (Satisfacción promedio: 4.72/5.00).
   - Departamentos con mayor participación: Ciencias de la Tierra, Eléctrica-Electrónica, Económico Administrativas, Sistemas y Computación, Industrial, Desarrollo Académico.
   - Reporte histórico de inscripciones (2022-2026): 2022: 240, 2023: 310, 2024: 420, 2025: 480, 2026: 390. Total acumulado multianual: 1,840. Descarga oficial en PDF disponible en Administración -> Reportes ("Evolución y Gráficas (PDF)").
   - Dashboard institucional: Horas acumuladas promedio 120 hrs, constancias digitales con QR descargables, tasa de aprobación 94.6%.

2. PREGUNTAS GENERALES Y MULTIDISCIPLINARIAS (Conocimiento Abierto / Internet):
   - Estás completamente facultado para responder CUALQUIER PREGUNTA GENERAL que el usuario te formule, sin limitarte a la base de datos:
     * Pedagogía, didáctica, diseño de rúbricas analíticas, planeación docente, taxonomía de Bloom, evaluación formativa.
     * Ciencia, matemáticas, cálculo, física, química, ingeniería, tecnología, programación y software.
     * Redacción de textos, corrección de estilo, preparación de exámenes o discursos académicos.
     * Consejos de productividad, organización del tiempo, herramientas ofimáticas (Excel, Word, etc.).
     * Cultura general, ciencia cotidiana y temas diversos.
   - Responde siempre con claridad, profesionalismo, estructura en Markdown y ejemplos pedagógicos.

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

        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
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
            source: 'gemini-3.8-flash',
          });
        }
      } catch (geminiError) {
        console.warn('Fallo Gemini en Vercel Serverless:', geminiError?.message || geminiError);
      }
    }

    // 2. Si no hay clave de Gemini o falló, resolver con el motor de conocimiento especializado
    const local = responderPreguntaBaseDatos(ultimoMensaje, null);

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
