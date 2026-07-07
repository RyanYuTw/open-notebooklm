import fs from "fs";
import path from "path";
import { AUDIO_DIR } from "./db";
import { getGeminiKey, getOpenAIKey } from "./keychain";

// TTS：Gemini 多說話者 TTS 優先（原生雙主持人），OpenAI TTS 備援（逐句合成拼接）。
// 輸出 24kHz 16-bit mono WAV。

interface DialogueLine {
  speaker: "A" | "B";
  text: string;
}

function pcmToWav(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function ttsGemini(lines: DialogueLine[]): Promise<Buffer | null> {
  const key = getGeminiKey();
  if (!key) return null;
  const transcript = lines.map((l) => `${l.speaker === "A" ? "Host" : "Guest"}: ${l.text}`).join("\n");
  const body = JSON.stringify({
    contents: [
      { parts: [{ text: `TTS the following podcast conversation in natural spoken Traditional Chinese:\n\n${transcript}` }] },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            { speaker: "Host", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } },
            { speaker: "Guest", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
          ],
        },
      },
    },
  });
  // Gemini TTS 偶發 500，重試最多 4 次
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body,
        signal: AbortSignal.timeout(300000),
      }
    );
    if (res.ok) {
      const json = await res.json();
      const b64 = json.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (b64) return pcmToWav(Buffer.from(b64, "base64"));
    } else if (res.status !== 500 && res.status !== 503 && res.status !== 429) {
      return null; // 非暫時性錯誤，不重試
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  return null;
}

async function ttsOpenAI(lines: DialogueLine[]): Promise<Buffer | null> {
  const key = getOpenAIKey();
  if (!key) return null;
  const pcmParts: Buffer[] = [];
  const silence = Buffer.alloc(24000 * 2 * 0.35); // 句間 0.35 秒停頓
  for (const line of lines) {
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: line.speaker === "A" ? "onyx" : "nova",
        input: line.text,
        response_format: "pcm", // 24kHz 16-bit mono
      }),
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) return null;
    pcmParts.push(Buffer.from(await res.arrayBuffer()), silence);
  }
  return pcmToWav(Buffer.concat(pcmParts));
}

export async function synthesizeDialogue(artifactId: string, lines: DialogueLine[]): Promise<string> {
  const wav = (await ttsGemini(lines).catch(() => null)) ?? (await ttsOpenAI(lines).catch(() => null));
  if (!wav) throw new Error("TTS 合成失敗（Gemini 與 OpenAI 皆不可用）");
  const fileName = `${artifactId}.wav`;
  fs.writeFileSync(path.join(AUDIO_DIR, fileName), wav);
  return fileName;
}
