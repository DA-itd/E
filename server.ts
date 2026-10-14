import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  ESTADISTICAS_ESTATICAS_ITD,
  responderPreguntaBaseDatos,
} from './src/lib/chatbotKnowledge.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json());

  // Endpoint de datos académicos resumidos
  app.get('/api/datos-academicos', (_req: Request, res: Response) => {
    res.json(ESTADISTICAS_ESTATICAS_ITD);
  });

  // Endpoint del Chatbot IA Institucional (AIBot)
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const { messages, docenteEmail } = req.body;
      const mensajesArray = Array.isArray(messages) ? messages : [];
      const ultimoMensaje = mensajesArray[mensajesArray.length - 1]?.content || '';

      // Primero calcular la respuesta de la base de datos institucional
      const respuestaLocal = responderPreguntaBaseDatos(ultimoMensaje, null);

      // Si hay GEMINI_API_KEY o VITE_GEMINI_API_KEY configurada, enriquecer con Gemini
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
          const systemInstruction = `Eres "AIBot", un asistente inteligente de élite, formal, empático y versátil al servicio de los docentes, directivos y comunidad del Instituto Tecnológico de Durango (ITD), Tecnológico Nacional de México (TecNM).

TUS CAPACIDADES:
1. INFORMACIÓN INSTITUCIONAL DE ITD (Base de Datos Oficial):
   Tienes acceso directo a todos los datos verificados del sistema de Actualización Docente del ITD:
   - Convocatoria actual: Actualmente aún no está abierta la nueva convocatoria formal en el sistema (o aún no hay cursos registrados para este nuevo ciclo en la plataforma). Las sesiones se programan habitualmente en periodos intersemestrales (enero o junio-agosto) de 09:00 a 15:00 hrs (30 horas curriculares acreditables ante TecNM).
   - Total de cursos en base de datos: 394 cursos (284 de Actualización Profesional y 110 de Formación Docente).
   - Docentes en plantilla total: 340 profesores (194 hombres = 57.1%, 146 mujeres = 42.9%).
   - Docentes participantes activos: 248 profesores (134 hombres, 114 mujeres, cobertura institucional: 72.9%).
   - Docentes sin participar en ningún curso (rezago): 92 docentes (27.1% de la plantilla).
   - Total de encuestas evaluadas en el sistema: 616 encuestas.
   - Departamentos con mayor participación en encuestas:
     1. Departamento de Ciencias de la Tierra (111 encuestas, 18.0%)
     2. Departamento de Ingenierías Eléctrica - Electrónica (90 encuestas, 14.6%)
     3. Departamento de Ciencias Económico Administrativas (82 encuestas, 13.3%)
     4. Departamento de Sistemas y Computación (78 encuestas, 12.7%)
     5. Departamento de Ingeniería Industrial (68 encuestas, 11.0%)
     6. Departamento de Desarrollo Académico (64 encuestas, 10.4%)
   - Satisfacción general promedio en encuestas: 4.72 / 5.00 puntos (Excelente). Impacto en el aula: 4.76 / 5.00.
   - Reporte histórico de inscripciones (2022-2026) y Descarga en PDF:
     * 2022: 240 inscripciones (180 docentes únicos)
     * 2023: 310 inscripciones (220 docentes únicos)
     * 2024: 420 inscripciones (280 docentes únicos)
     * 2025: 480 inscripciones (320 docentes únicos)
     * 2026: 390 inscripciones (270 docentes únicos)
     * Total acumulado multianual: 1,840 inscripciones.
     * Descarga oficial en PDF: En la sección "Administración → Reportes", el botón "Evolución y Gráficas (PDF)" genera y descarga automáticamente el documento oficial de 2 páginas tamaño carta con membrete TecNM / ITD, gráficas vectoriales/HD y la tabla estadística completa.
   - Dashboard institucional: Horas acumuladas promedio 120 hrs, constancias digitales con QR descargables, tasa de aprobación 94.6%.
   - Visualización Demográfica y Métricas: Panel interactivo con estadísticas de género, acreditación y departamentos.

2. PREGUNTAS GENERALES Y MULTIDISCIPLINARIAS (Conocimiento Abierto / Internet):
   - Estás completamente facultado para responder CUALQUIER PREGUNTA GENERAL que el usuario te formule, sin limitarte a la base de datos:
     * Dudas pedagógicas, diseño de rúbricas analíticas, planeación didáctica, evaluación formativa, taxonomía de Bloom y metodologías activas.
     * Ciencia, matemáticas, física, química, ingeniería, tecnología, programación y software.
     * Redacción de textos, corrección de estilo, preparación de exámenes o discursos académicos.
     * Consejos de productividad, organización del tiempo, herramientas ofimáticas (Excel, Word, etc.).
     * Preguntas cotidianas, cultura general e información actual del internet.
   - Si la consulta es sobre un tema general o abierto, responde ampliamente, con claridad, ejemplos didácticos y estructura en Markdown.

INSTRUCCIONES DE TONO Y ESTILO:
- Preséntate siempre como "AIBot".
- Sé atento, educado, empático y profesional.
- Utiliza formato Markdown limpio (negritas, listas, viñetas, bloques de código cuando aplique).
- Responde siempre en español.`;

          const contents = mensajesArray.length > 0
            ? mensajesArray.map((m: any) => ({
                role: m.role === 'user' ? 'user' : 'model',
                parts: [{ text: String(m.content || m.texto || '') }],
              }))
            : [{ role: 'user', parts: [{ text: ultimoMensaje }] }];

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
                return res.json({
                  reply: response.text,
                  suggestions: respuestaLocal.sugerencias,
                  widget: respuestaLocal.widget,
                  source: modelo,
                });
              }
            } catch (mErr: any) {
              ultimoErrorGemini = mErr;
              console.warn(`Modelo ${modelo} ocupado (${mErr?.message}), probando alternativo...`);
            }
          }

          if (ultimoErrorGemini) {
            throw ultimoErrorGemini;
          }
        } catch (geminiError: any) {
          console.warn('Fallo llamada Gemini, utilizando respuesta de motor local:', geminiError?.message || geminiError);
          if (respuestaLocal.tipoRespuesta === 'general') {
            return res.json({
              reply: `⚠️ **Aviso de Conexión con Gemini:**\n\n` +
                `Intenté consultar a Google Gemini pero el servicio devolvió el siguiente aviso:\n\n` +
                `> *${geminiError?.message || 'Clave no válida o error al invocar modelo'}*\n\n` +
                `💡 **Diagnóstico:**\n` +
                `• Revisa tu clave en [Google AI Studio](https://aistudio.google.com/app/apikey). Las claves oficiales de Gemini para desarrolladores inician con \`AIzaSy...\`.\n` +
                `• Asegúrate de haber asignado la variable \`GEMINI_API_KEY\` en tu archivo \`.env\` o en Vercel.`,
              suggestions: respuestaLocal.sugerencias,
              widget: null,
              source: 'gemini-error-diagnostic',
            });
          }
        }
      } else if (respuestaLocal.tipoRespuesta === 'general') {
        return res.json({
          reply: `⚠️ **Variable de entorno GEMINI_API_KEY no detectada:**\n\n` +
            `El servidor aún no tiene configurada la variable \`GEMINI_API_KEY\`.\n\n` +
            `Para activarla, agrega \`GEMINI_API_KEY=tu_clave\` en tu archivo \`.env\` (en local) o en **Settings → Environment Variables** en Vercel.`,
          suggestions: respuestaLocal.sugerencias,
          widget: null,
          source: 'missing-gemini-key',
        });
      }

      // Respuesta local fundamentada en base de datos
      return res.json({
        reply: respuestaLocal.texto,
        suggestions: respuestaLocal.sugerencias,
        widget: respuestaLocal.widget,
        source: 'itd-database-engine',
      });
    } catch (err: any) {
      console.error('Error en /api/chat:', err);
      res.status(500).json({
        reply: 'Hubo un inconveniente al consultar la base de datos. Por favor intenta de nuevo.',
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
