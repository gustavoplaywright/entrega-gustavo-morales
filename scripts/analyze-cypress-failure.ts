import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Falta GEMINI_API_KEY en el entorno.");
    process.exit(1);
  }

  const logPath = process.argv[2] || "cypress-output.log";
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;

  const rawLog = fs.existsSync(logPath)
    ? fs.readFileSync(logPath, "utf8")
    : "No se encontró el archivo de log de Cypress.";

  // Recortamos el final del log para priorizar stack traces y errores recientes
  const tailLog = rawLog.slice(-18000);

  // Buscamos hasta 2 screenshots recientes si existen
  const screenshotsDir = path.resolve("cypress/screenshots");
  const imageParts: Array<{ inlineData: { data: string; mimeType: string } }> = [];

  if (fs.existsSync(screenshotsDir)) {
    const pngFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.toLowerCase().endsWith(".png")) pngFiles.push(full);
      }
    };
    walk(screenshotsDir);

    for (const file of pngFiles.slice(-2)) {
      imageParts.push({
        inlineData: {
          data: fs.readFileSync(file).toString("base64"),
          mimeType: "image/png",
        },
      });
    }
  }

  const ai = new GoogleGenAI({ apiKey });

  const prompt = `
Actuá como un QA Automation Engineer senior especializado en Cypress y TypeScript.
Analizá este fallo de ejecución en GitHub Actions y respondé en español, de forma concisa y práctica:

1. **Causa raíz probable** (selectores, timing/race conditions, red/API, datos de prueba, entorno CI o error de aplicación).
2. **Prueba o spec afectada** y punto exacto del error.
3. **Acción concreta recomendada** (qué revisar o cómo estabilizarlo).
4. **¿Parece flaky o determinista?**

Log de Cypress:
\`\`\`text
${tailLog}
\`\`\`
`;

  const response = await ai.models.generateContent({
    model: "gemini-3.8-flash",
    contents: [prompt, ...imageParts],
  });

  const analysis = response.text ?? "Gemini no devolvió contenido.";
  console.log("\n=== DIAGNÓSTICO DE GEMINI ===\n");
  console.log(analysis);

  if (summaryPath) {
    const md = `\n## 🤖 Análisis de fallo con Gemini\n\n${analysis}\n`;
    fs.appendFileSync(summaryPath, md, "utf8");
  }
}

main().catch((err) => {
  console.error("Error ejecutando el análisis con Gemini:", err);
  process.exit(1);
});