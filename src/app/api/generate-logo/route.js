import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ponytail: 3 hand-picked typography presets cover most brand styles;
// add more only when real users ask for a style these don't cover.
const TYPOGRAPHY_PRESETS = [
  {
    id: "minimal-sans",
    label: "미니멀 산세리프",
    prompt:
      "clean modern sans-serif wordmark logo, thin letterforms, generous letter spacing, minimalist, monochrome black on white background, no illustration, no tagline",
  },
  {
    id: "classic-serif",
    label: "클래식 세리프",
    prompt:
      "elegant classic serif wordmark logo, high contrast strokes, timeless luxury brand style, monochrome black on white background, no illustration, no tagline",
  },
  {
    id: "bold-display",
    label: "볼드 디스플레이",
    prompt:
      "bold geometric display typeface logo, thick rounded letterforms, playful confident brand style, monochrome black on white background, no illustration, no tagline",
  },
];

export async function POST(req) {
  const { brandName } = await req.json();

  if (!brandName || !brandName.trim()) {
    return Response.json({ error: "브랜드명을 입력해주세요." }, { status: 400 });
  }

  if (!process.env.OPENAI_API_KEY) {
    return Response.json(
      { error: "서버에 OPENAI_API_KEY가 설정되어 있지 않아요." },
      { status: 500 }
    );
  }

  try {
    const results = await Promise.all(
      TYPOGRAPHY_PRESETS.map(async (preset) => {
        const image = await openai.images.generate({
          model: "gpt-image-1",
          prompt: `${preset.prompt}. The wordmark spells exactly: "${brandName.trim()}".`,
          size: "1024x1024",
          n: 1,
        });
        return {
          id: preset.id,
          label: preset.label,
          image: `data:image/png;base64,${image.data[0].b64_json}`,
        };
      })
    );

    return Response.json({ results });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
