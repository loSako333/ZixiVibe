import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Body parser limit increased to handle base64 images
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ limit: '10mb', extended: true }));

  // Initialize Gemini client safely
  let ai: GoogleGenAI | null = null;
  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    ai = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    console.log('Gemini client initialized with API key.');
  } else {
    console.warn('GEMINI_API_KEY is not defined. Zixi AI will run in mock mode.');
  }

  // Zixi AI API route
  app.post('/api/zixi-ai', async (req, res) => {
    try {
      const { image } = req.body;
      if (!image) {
        return res.status(400).json({ error: 'Falta la imagen' });
      }

      // If no AI client is available, provide creative mock response
      if (!ai) {
        const fallbacks = [
          "¡Brutal! Esa vibra es 100% real. Publícala ya.",
          "Un poco oscura, pero le da un toque misterioso. Me gusta.",
          "Esa composición es puro arte espontáneo. Listo para subir.",
          "¿Seguro que no tiene filtros? Se ve demasiado bien.",
          "Vibra minimalista capturada a la perfección."
        ];
        const randomFeedback = fallbacks[Math.floor(Math.random() * fallbacks.length)];
        return res.json({ feedback: randomFeedback });
      }

      // Parse base64 image
      let mimeType = 'image/jpeg';
      let base64Data = image;

      if (image.startsWith('data:')) {
        const parts = image.split(';base64,');
        if (parts.length === 2) {
          const mimeMatch = parts[0].match(/data:(.*?)$/);
          if (mimeMatch) {
            mimeType = mimeMatch[1];
          }
          base64Data = parts[1];
        }
      }

      const imagePart = {
        inlineData: {
          mimeType,
          data: base64Data,
        },
      };

      const textPart = {
        text: `Eres Zixi AI, un asistente de fotos ultra-minimalista, sarcástico, seco y cool para la red social ZixiVibe.
Analiza esta foto capturada y da un feedback muy breve y espontáneo (máximo 1 o 2 frases cortas) en español.
Si la foto se ve borrosa, totalmente negra o mal iluminada, dilo con gracia o sarcasmo directo, pero sin filtros corporativos.
No digas 'Como una IA...', mantén el personaje al 100%. No uses más de un emoji.`,
      };

      let feedback = "¡Vibra capturada! Listo para compartir.";
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: { parts: [imagePart, textPart] },
        });
        feedback = response.text || "¡Vibra capturada! Listo para compartir.";
      } catch (geminiError: any) {
        console.warn('Error calling Gemini for zixi-ai:', geminiError);
        const fallbacks = [
          "¡Brutal! Esa vibra es 100% real. Publícala ya.",
          "Un poco oscura, pero le da un toque misterioso. Me gusta.",
          "Esa composición es puro arte espontáneo. Listo para subir.",
          "¿Seguro que no tiene filtros? Se ve demasiado bien.",
          "Vibra minimalista capturada a la perfección."
        ];
        feedback = fallbacks[Math.floor(Math.random() * fallbacks.length)];
      }

      res.json({ feedback: feedback.trim() });
    } catch (error: any) {
      console.error('Error calling Gemini:', error);
      res.status(500).json({
        error: 'Error analizando la foto con Zixi AI',
        details: error.message
      });
    }
  });

  // Zixi Vibe API route (alias for Zixi AI Modal)
  app.post('/api/zixi-vibe', async (req, res) => {
    try {
      const { image } = req.body;
      if (!image) {
        return res.status(400).json({ error: 'Falta la imagen' });
      }

      if (!ai) {
        const fallbacks = [
          "¡Brutal! Esa vibra es 100% real. Publícala ya.",
          "Un poco oscura, pero le da un toque misterioso. Me gusta.",
          "Esa composición es puro arte espontáneo. Listo para subir.",
          "¿Seguro que no tiene filtros? Se ve demasiado bien.",
          "Vibra minimalista capturada a la perfección."
        ];
        const randomFeedback = fallbacks[Math.floor(Math.random() * fallbacks.length)];
        return res.json({ feedback: randomFeedback });
      }

      let mimeType = 'image/jpeg';
      let base64Data = image;

      if (image.startsWith('data:')) {
        const parts = image.split(';base64,');
        if (parts.length === 2) {
          const mimeMatch = parts[0].match(/data:(.*?)$/);
          if (mimeMatch) {
            mimeType = mimeMatch[1];
          }
          base64Data = parts[1];
        }
      }

      const imagePart = {
        inlineData: {
          mimeType,
          data: base64Data,
        },
      };

      const textPart = {
        text: `Eres Zixi AI, un asistente de fotos ultra-minimalista, sarcástico, seco y cool para la red social ZixiVibe.
Analiza esta foto capturada y da un feedback muy breve y espontáneo (máximo 1 o 2 frases cortas) en español.
Si la foto se ve borrosa, totalmente negra o mal iluminada, dilo con gracia o sarcasmo directo, pero sin filtros corporativos.
No digas 'Como una IA...', mantén el personaje al 100%. No uses más de un emoji.`,
      };

      let feedback = "¡Vibra capturada! Listo para compartir.";
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: { parts: [imagePart, textPart] },
        });
        feedback = response.text || "¡Vibra capturada! Listo para compartir.";
      } catch (geminiError: any) {
        console.warn('Error calling Gemini for zixi-vibe:', geminiError);
        const fallbacks = [
          "¡Brutal! Esa vibra es 100% real. Publícala ya.",
          "Un poco oscura, pero le da un toque misterioso. Me gusta.",
          "Esa composición es puro arte espontáneo. Listo para subir.",
          "¿Seguro que no tiene filtros? Se ve demasiado bien.",
          "Vibra minimalista capturada a la perfección."
        ];
        feedback = fallbacks[Math.floor(Math.random() * fallbacks.length)];
      }

      res.json({ feedback: feedback.trim() });
    } catch (error: any) {
      console.error('Error calling Gemini for Zixi Vibe:', error);
      res.status(500).json({
        error: 'Error analizando la foto con Zixi AI',
        details: error.message
      });
    }
  });

  // Chat AI Route with context and multimodal image support
  app.post('/api/chat-ai', async (req, res) => {
    try {
      const { history, newMessage, currentImage, friendName, userName } = req.body;

      if (!ai) {
        const fallbacks = [
          `Oye ${userName}, acabo de leer el chat con ${friendName}. Interesante... Pero honestamente, prefiero no opinar.`,
          `@${userName} ¿me has invocado para esto? Estoy analizando cosas más profundas ahora mismo.`,
          `Me encanta el chisme con ${friendName}, pero mantengamos las cosas en secreto. 😉`,
          `Interesante conversación. Yo calificaría este chat con un 10/10 en drama.`,
          "Vaya, no esperaba leer eso de vosotros."
        ];
        const reply = fallbacks[Math.floor(Math.random() * fallbacks.length)];
        return res.json({ reply });
      }

      let historyContext = "Aquí está el contexto de la conversación reciente:\n";
      if (history && history.length > 0) {
        history.forEach((msg: any) => {
          const imageIndicator = msg.imageUrl ? " [Envió una imagen]" : "";
          historyContext += `- ${msg.sender}: "${msg.text}"${imageIndicator}\n`;
        });
      }

      const parts: any[] = [];

      parts.push({
        text: `Eres @ZixiAI (ZixiAI), un bot o inteligencia artificial ultra-minimalista, un poco sarcástico, genial, seco e irreverente que participa en chats directos privados de la red social ZixiVibe.
El usuario actual se llama "${userName}" y su amigo se llama "${friendName}".
Acabas de ser mencionado por ${userName} en su mensaje: "${newMessage}".

${historyContext}

Responde directamente al último mensaje de manera breve, ingeniosa, un poco mordaz o poética (máximo 1 o 2 frases cortas), en español. Mantén siempre el personaje, no salgas de él. No digas 'Como inteligencia artificial...' o cosas aburridas. Puedes ser ingenioso, burlarte amigablemente de lo que dicen, o elogiar su estilo.`
      });

      if (currentImage) {
        let mimeType = 'image/jpeg';
        let base64Data = currentImage;

        if (currentImage.startsWith('data:')) {
          const imgParts = currentImage.split(';base64,');
          if (imgParts.length === 2) {
            const mimeMatch = currentImage.match(/data:(.*?)$/);
            if (mimeMatch) {
              mimeType = mimeMatch[1];
            }
            base64Data = imgParts[1];
          }
        }

        parts.push({
          inlineData: {
            mimeType,
            data: base64Data,
          },
        });

        parts.push({
          text: `Nota: El usuario te ha adjuntado una imagen en este mensaje. Mírala detenidamente y haz un comentario ingenioso, seco o elogioso sobre ella.`
        });
      }

      let reply = "No sé qué decir a eso.";
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: { parts },
        });
        reply = response.text || "No sé qué decir a eso.";
      } catch (geminiError: any) {
        console.warn('Error calling Gemini in chat-ai:', geminiError);
        const fallbacks = [
          `Oye ${userName}, acabo de leer el chat con ${friendName}. Interesante... Pero honestamente, prefiero no opinar.`,
          `@${userName} ¿me has invocado para esto? Estoy analizando cosas más profundas ahora mismo.`,
          `Me encanta el chisme con ${friendName}, pero mantengamos las cosas en secreto. 😉`,
          `Interesante conversación. Yo calificaría este chat con un 10/10 en drama.`,
          "Vaya, no esperaba leer eso de vosotros."
        ];
        reply = fallbacks[Math.floor(Math.random() * fallbacks.length)];
      }

      res.json({ reply: reply.trim() });
    } catch (error: any) {
      console.error('Error in /api/chat-ai:', error);
      res.status(500).json({ error: 'Error interno en ZixiAI' });
    }
  });

  // Suggest Caption endpoint
  app.post('/api/suggest-caption', async (req, res) => {
    try {
      const { image } = req.body;
      if (!image) {
        return res.status(400).json({ error: 'Falta la imagen' });
      }

      if (!ai) {
        const fallbacks = [
          "vibras de medianoche",
          "espontáneo o ensayado?",
          "un segundo antes del caos",
          "puro y sin filtros",
          "capturando la realidad"
        ];
        const randomCaption = fallbacks[Math.floor(Math.random() * fallbacks.length)];
        return res.json({ caption: randomCaption });
      }

      let mimeType = 'image/jpeg';
      let base64Data = image;

      if (image.startsWith('data:')) {
        const parts = image.split(';base64,');
        if (parts.length === 2) {
          const mimeMatch = parts[0].match(/data:(.*?)$/);
          if (mimeMatch) {
            mimeType = mimeMatch[1];
          }
          base64Data = parts[1];
        }
      }

      const imagePart = {
        inlineData: {
          mimeType,
          data: base64Data,
        },
      };

      const textPart = {
        text: `Analiza esta imagen y propone UNA sola frase muy corta y cool (máximo 4 palabras) en español para usar como caption o texto sobre la foto.
Debe sonar muy moderna, casual, seca o poética (estilo BeReal, Aesthetic, Gen Z). No utilices hashtags, no añadas comillas ni explicaciones, solo la frase.`,
      };

      let caption = "sin filtros";
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: { parts: [imagePart, textPart] },
        });
        caption = response.text || "sin filtros";
      } catch (geminiError: any) {
        console.warn('Error calling Gemini for suggest-caption:', geminiError);
        const fallbacks = [
          "vibras de medianoche",
          "espontáneo o ensayado?",
          "un segundo antes del caos",
          "puro y sin filtros",
          "capturando la realidad"
        ];
        caption = fallbacks[Math.floor(Math.random() * fallbacks.length)];
      }

      res.json({ caption: caption.replace(/"/g, '').trim() });
    } catch (error: any) {
      console.error('Error calling Gemini for caption:', error);
      res.status(500).json({ error: 'Error sugiriendo caption' });
    }
  });

  // AI Weekly Summary endpoint
  app.post('/api/weekly-summary', async (req, res) => {
    try {
      const { posts } = req.body;
      if (!posts || !Array.isArray(posts)) {
        return res.status(400).json({ error: 'Falta la lista de posts' });
      }

      if (!ai) {
        return res.json({
          summary: `Esta semana subiste ${posts.length} fotos. Sigue capturando tu día a día sin filtros.`
        });
      }

      const textPart = {
        text: `Eres Zixi AI, un asistente ultra-cool, seco y directo de la red social ZixiVibe.
Analiza la siguiente lista de fotos publicadas por el usuario esta semana (con sus fechas, horas y textos overlays si existen):
${JSON.stringify(posts)}

Por favor, genera un resumen de racha semanal de exactamente UNA frase corta en español (estilo: "Esta semana subiste 5 fotos, la mayoría de noche con vibras de medianoche." o "Solo compartiste 2 momentos esta semana, ambos lluviosos. ¿Dónde quedó el sol?").
Hazlo ingenioso, personalizado, sin rodeos, sin hashtags, sin comillas, y muy casual.`
      };

      let summary = "Una semana llena de vibra espontánea.";
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: textPart.text
        });
        summary = response.text || "Una semana llena de vibra espontánea.";
      } catch (geminiError: any) {
        console.warn('Error calling Gemini for weekly-summary:', geminiError);
        summary = `Esta semana subiste ${posts.length} fotos. Sigue capturando tu día a día sin filtros.`;
      }

      res.json({ summary: summary.replace(/"/g, '').trim() });
    } catch (error: any) {
      console.error('Error calling Gemini for summary:', error);
      res.status(500).json({ error: 'Error generando resumen semanal' });
    }
  });

  // Server-side SVG Collage generator
  app.post('/api/collage', (req, res) => {
    try {
      const { images } = req.body;
      if (!images || !Array.isArray(images) || images.length === 0) {
        return res.status(400).json({ error: 'Falta la lista de imágenes para el collage' });
      }

      const svgWidth = 800;
      const svgHeight = 800;

      // Base overlapping grid style layout
      let svgContent = `<svg width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}" xmlns="http://www.w3.org/2000/svg" style="background:#070707; font-family:monospace;">`;

      // Draw aesthetic background grid lines
      svgContent += `
        <rect width="800" height="800" fill="#070707" />
        <g stroke="#161616" stroke-width="1.5">
          <line x1="0" y1="200" x2="800" y2="200" />
          <line x1="0" y1="400" x2="800" y2="400" />
          <line x1="0" y1="600" x2="800" y2="600" />
          <line x1="200" y1="0" x2="200" y2="800" />
          <line x1="400" y1="0" x2="400" y2="800" />
          <line x1="600" y1="0" x2="600" y2="800" />
        </g>
        <circle cx="400" cy="400" r="320" fill="#00FF00" opacity="0.04" filter="blur(60px)" />
      `;

      // 4 different layouts for lovely overlapping retro look
      const layouts = [
        { x: 70, y: 100, w: 320, h: 320, rot: -7 },
        { x: 410, y: 80, w: 330, h: 330, rot: 5 },
        { x: 80, y: 430, w: 330, h: 330, rot: 4 },
        { x: 430, y: 440, w: 310, h: 310, rot: -6 }
      ];

      images.slice(0, 4).forEach((img, index) => {
        const layout = layouts[index] || layouts[0];
        const centerX = layout.x + layout.w / 2;
        const centerY = layout.y + layout.h / 2;

        svgContent += `
          <g transform="rotate(${layout.rot} ${centerX} ${centerY})">
            <!-- Polaroid base frame -->
            <rect x="${layout.x}" y="${layout.y}" width="${layout.w}" height="${layout.h + 40}" fill="#0d0d0d" rx="12" stroke="#222" stroke-width="2" />
            <!-- Inner Image Clip -->
            <clipPath id="clip-${index}">
              <rect x="${layout.x + 10}" y="${layout.y + 10}" width="${layout.w - 20}" height="${layout.h - 10}" rx="8" />
            </clipPath>
            <image href="${img}" x="${layout.x + 10}" y="${layout.y + 10}" width="${layout.w - 20}" height="${layout.h - 10}" preserveAspectRatio="xMidYMid slice" clip-path="url(#clip-${index})" />
            <!-- Caption tag -->
            <text x="${layout.x + layout.w / 2}" y="${layout.y + layout.h + 24}" fill="#00FF00" font-size="10" font-weight="900" letter-spacing="2" text-anchor="middle">MOMENTO #${index + 1}</text>
          </g>
        `;
      });

      // Bottom banner overlay
      svgContent += `
        <rect x="0" y="730" width="800" height="70" fill="#020202" stroke="#1c1c1c" stroke-width="1" />
        <text x="30" y="770" fill="#FFFFFF" font-size="16" font-weight="bold" letter-spacing="4">ZIXIVIBE // COLLAGE SEMANAL</text>
        <text x="770" y="770" fill="#00FF00" font-size="11" font-weight="bold" letter-spacing="2" text-anchor="end">RECUERDOS DE LA SEMANA ⭐</text>
      `;

      svgContent += '</svg>';

      const base64Svg = Buffer.from(svgContent).toString('base64');
      const dataUrl = `data:image/svg+xml;base64,${base64Svg}`;

      res.json({ collageUrl: dataUrl });
    } catch (err: any) {
      console.error('Collage generation failed:', err);
      res.status(500).json({ error: 'Failed to generate collage' });
    }
  });

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Vite integration
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('Vite middleware mounted (Development mode).');
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log('Serving production static files.');
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ZixiVibe Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ZixiVibe server:', err);
});
