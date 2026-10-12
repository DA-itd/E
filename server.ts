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

  // Endpoint del Chatbot IA Institucional (Act-Doc-itd_AIBot)
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const { messages, docenteEmail } = req.body;
      const mensajesArray = Array.isArray(messages) ? messages : [];
      const ultimoMensaje = mensajesArray[mensajesArray.length - 1]?.content || '';

      // Primero calcular la respuesta de la base de datos institucional
      const respuestaLocal = responderPreguntaBaseDatos(ultimoMensaje, null);

      // Si hay GEMINI_API_KEY configurada, intentar enriquecer o redactar con Gemini 3.8 Flash
      if (process.env.GEMINI_API_KEY) {
        try {
          const ai = new GoogleGenAI();
          const systemInstruction = `Eres "Act-Doc-itd_AIBot", el asistente institucional de IA de Actualización Docente del Instituto Tecnológico de Durango (ITD), Tecnológico Nacional de México (TecNM).
Tu función es responder preguntas del personal docente y directivo sobre la oferta de cursos, reportes y métricas de la base de datos institucional.

DATOS VERIFICADOS DE LA BASE DE DATOS ITD:
- Convocatoria actual: ENERO 2027 (Periodo 1: 11 al 15 de enero 2027, Periodo 2: 18 al 22 de enero 2027). Horarios: 09:00 a 15:00 hrs (30 horas por curso).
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
- Visualización PowerBI: CIT 144 – Demographics Data Visualization por Alejandra Calderón Vázquez.

INSTRUCCIONES DE TONO:
- Sé formal, amable, institucional y muy preciso. Usa viñetas claras y números exactos.
- No inventes cifras fuera de estos datos.
- Responde siempre en español.`;

          const response = await ai.models.generateContent({
            model: 'gemini-3.8-flash',
            contents: ultimoMensaje,
            config: {
              systemInstruction,
              temperature: 0.4,
            },
          });

          if (response && response.text) {
            return res.json({
              reply: response.text,
              suggestions: respuestaLocal.sugerencias,
              widget: respuestaLocal.widget,
              source: 'gemini-3.8-flash',
            });
          }
        } catch (geminiError: any) {
          console.warn('Fallo llamada Gemini, utilizando respuesta verificada de base de datos:', geminiError?.message || geminiError);
        }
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
