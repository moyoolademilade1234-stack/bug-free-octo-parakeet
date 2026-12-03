# Reel — a free personal AI short-film studio

Turn one idea into a short film:

1. **Idea → script.** Describe your story; the writer splits it into scenes with image prompts, camera motion and narration.
2. **Storyboard.** Edit every scene: prompts, narration, length (5 or 10 s), order. Add, delete, or upload your own images.
3. **Images.** An AI keyframe for each scene.
4. **Animate.** Each image becomes a clip with a slow cinematic pan and zoom.
5. **Voiceover.** Narration for each scene, with a choice of voices.
6. **Music.** Upload a track; it plays quietly under the film and fades out at the end.
7. **Render.** Everything is cut into one 1280×720 MP4 you can download.

Projects and media are saved in `data/` on your computer.

## Everything is free by default

| Part | Free provider | Notes |
|---|---|---|
| Script | **Google Gemini** (free key) | Without a key, or if the free daily limit runs out, a simple template writer is used |
| Images | **Pollinations.ai** | No account needed. About **one image every 45 seconds**, with a small watermark in the corner |
| Video | **Pan & zoom** made on your computer | No AI motion: the camera moves across each image |
| Voiceover | **Piper**, runs offline on your computer | Install once with `npm run setup-voice` |
| Music | Your own file | Free tracks: YouTube Audio Library, Pixabay Music, Free Music Archive |

Free services can change their limits at any time.

## Set it up (once)

You need [Node.js](https://nodejs.org) 20+ and, for voiceover, [Python](https://www.python.org/downloads/) 3.9+.

```bash
cd studio
npm install
npm run setup-voice        # downloads Piper + 3 English voices (~200 MB)
cp .env.example .env       # then paste your free Gemini key into GEMINI_API_KEY
npm start
```

Open http://localhost:3000. The badges at the top show which provider each part is using.

- **Free Gemini key:** https://aistudio.google.com/apikey (sign in with Google, click "Create API key").
- **More voices:** `npm run setup-voice -- en_GB-alan-medium`. Voice names are listed at https://huggingface.co/rhasspy/piper-voices.
- ffmpeg is bundled. If ffmpeg is also installed on your computer the studio uses that copy, which adds titles to offline title cards.

## Paid upgrades (optional)

Set `SCRIPT_PROVIDER=claude` + `ANTHROPIC_API_KEY` for Claude scripts, or `IMAGE_PROVIDER=fal` / `VIDEO_PROVIDER=fal` + `FAL_KEY`
for fal.ai images and real AI video. Paid providers are never used unless you choose them.

## Privacy

Set `APP_PASSWORD` if anyone else can reach your computer. Keys stay in `.env` on your computer and are never sent to the browser.
