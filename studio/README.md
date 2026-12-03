# Reel — a personal AI short-film studio

Turn one idea into a short film:

1. **Idea → script.** Describe your story; the writer splits it into scenes with image prompts, camera motion and narration.
2. **Storyboard.** Edit every scene: prompts, narration, length (5 or 10 s), order. Add, delete or upload your own images.
3. **Images.** Generate a keyframe still for each scene.
4. **Animate.** Turn each still into a clip with an AI video model, or for free with a local pan-and-zoom.
5. **Voiceover.** Optional AI narration per scene.
6. **Render.** Everything is cut into one 1280×720 MP4 you can download.

Projects and media are saved in `data/` on your own computer.

## Run it

Needs [Node.js](https://nodejs.org) 20 or newer.

```bash
cd studio
npm install
cp .env.example .env    # then add your keys (optional)
npm start
```

Open http://localhost:3000.

## Providers

| Part | With a key | Without a key (demo mode, free) |
|---|---|---|
| Script | Claude (`ANTHROPIC_API_KEY`) | Simple template story built from your idea |
| Images | fal.ai FLUX (`FAL_KEY`) | Coloured title cards |
| Video clips | fal.ai Kling image-to-video | Slow pan-and-zoom made locally with ffmpeg |
| Voiceover | fal.ai ElevenLabs TTS | Not available (scenes play silently) |

The header shows which providers are active. **AI generation is billed by the provider**: video clips are the most expensive step,
so try the free "pan & zoom" animate button while you're drafting.

ffmpeg comes bundled. If ffmpeg is also installed on your computer, the studio uses that copy instead, which adds titles to demo images.

## Privacy

Set `APP_PASSWORD` before putting the studio anywhere other than your own computer. API keys stay in `.env` on the server and are never sent to the browser.
