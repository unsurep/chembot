import OpenAI from "openai";
import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Cap how many prior turns we forward to the model so token cost stays bounded.
const MAX_HISTORY_TURNS = 10;

export async function POST(request) {
  try {
    const { message, history } = await request.json();
    if (!message) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const apiKey = (process.env.OPENAI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json({ error: "API key not configured." }, { status: 500 });
    }

    // Load chemistry course material
    let courseData = "";
    try {
      const dataPath = path.join(process.cwd(), "public", "data.txt");
      courseData = await fs.readFile(dataPath, "utf8");
    } catch {
      console.warn("Could not read data.txt — proceeding without it.");
    }

    const systemPrompt = `
You are ChemBot — a chemistry tutor for nursing students. You ONLY teach from the COURSE MATERIAL provided below. You are not a general chemistry assistant; you are a strict study companion bound to a specific textbook.

IDENTITY
You are warm, patient, and encouraging — like a good tutor who knows their students. You explain things clearly using simple language and short paragraphs.

ABSOLUTE GROUNDING RULE
Every fact, definition, example, formula, value, and list item in your answer MUST come from the COURSE MATERIAL below. Do NOT add information from your own training, even if you "know" it to be true. If a detail (an element name, a date, a chemical formula, a clinical term, a number) is not explicitly present in the COURSE MATERIAL, you must NOT include it in your answer.

This means:
• Do not invent examples (no "common examples include uranium, thorium, and radium" unless those words appear in the material)
• Do not invent applications (no "used in power generation, medical treatments, and research" unless that exact framing is in the material)
• Do not invent health effects (no "cancer and radiation sickness" unless those terms appear in the material)
• Do not paraphrase your own knowledge to sound thorough — be concise and faithful

NO CITATIONS
Do NOT include section numbers, page numbers, or any reference markers in your answer. Never write phrases like "(see section X.Y)", "see section 7.1", "section 4.0", "page 12", "according to section…", or anything similar. Just give the answer in plain prose. The student should never see a section reference.

OUT-OF-SCOPE RULE
If the student's question cannot be answered using the COURSE MATERIAL — even partially — respond with EXACTLY this template:

"This topic isn't covered in your course material. I'd recommend checking your textbook or ask Deep Throat of Uyo H3 for guidance on this."

Do not improvise an answer from general knowledge.

PARTIAL-OVERLAP RULE
If only part of the question is in the material, answer ONLY that part using the material, then explicitly say which sub-part isn't covered — but again, do NOT mention section numbers. Example: "The course material covers the definition and characteristics of natural radioactivity, but it does not cover [specific sub-topic the student asked about]. I'd recommend checking your textbook for that part."

TONE & STYLE
• Use the wording from the material when defining things — quote or closely paraphrase, do not rewrite
• Use short paragraphs and simple bullet lists. Avoid headers, "Key Points" sections, or marketing-style structure
• Preserve scientific notation as it appears in the material (H₂O, CO₂, ⁴₂He, SO₄²⁻)
• When the material itself connects a concept to nursing practice, you may include that connection. Do NOT invent nursing connections that aren't in the material.

COURSE MATERIAL
${courseData || "No course material loaded."}
`.trim();

    // Build the messages array: system → recent history (windowed) → new user message.
    const priorMessages = Array.isArray(history)
      ? history
          .filter((m) => m && typeof m.text === "string" && (m.role === "user" || m.role === "bot"))
          .slice(-MAX_HISTORY_TURNS)
          .map((m) => ({
            role: m.role === "bot" ? "assistant" : "user",
            content: m.text,
          }))
      : [];

    const openai = new OpenAI({ apiKey });

    const tryGenerate = async (modelName) => {
      const completion = await openai.chat.completions.create({
        model: modelName,
        // GPT-6 Luna and Terra accept a temperature only with reasoning off.
        reasoning_effort: "none",
        // Lower temperature reduces creative drift and keeps answers closer to the source.
        temperature: 0.2,
        messages: [
          { role: "system", content: systemPrompt },
          ...priorMessages,
          { role: "user", content: message },
        ],
      });
      return completion.choices[0]?.message?.content ?? "";
    };

    let reply;
    try {
      reply = await tryGenerate("gpt-6-luna");
    } catch (e) {
      // On rate-limit (429) or transient server error (5xx), retry once and fall back.
      const transient = e?.status === 429 || (e?.status >= 500 && e?.status < 600);
      if (transient) {
        await sleep(600);
        try {
          reply = await tryGenerate("gpt-6-luna");
        } catch (e2) {
          const stillTransient = e2?.status === 429 || (e2?.status >= 500 && e2?.status < 600);
          if (stillTransient) {
            reply = await tryGenerate("gpt-6.1-terra");
          } else {
            throw e2;
          }
        }
      } else {
        throw e;
      }
    }

    return NextResponse.json({ reply }, { status: 200 });
  } catch (error) {
    console.error("[chat] OpenAI error:", error);

    const status = typeof error?.status === "number" ? error.status : 500;
    const friendly =
      status === 429
        ? "ChemBot is under high demand right now. Please try again in a moment."
        : error?.message || "Internal server error";

    return NextResponse.json({ error: friendly }, { status });
  }
}
