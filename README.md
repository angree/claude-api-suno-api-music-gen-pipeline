# Claude → Suno Music Pipeline

A general **Claude API → Suno API** pipeline for batch music generation. It uses
the [Anthropic Claude API](https://docs.anthropic.com/) to brainstorm music
**prompts**, then feeds them to the **Suno API** to generate full tracks, and
finally polls and downloads the finished audio.

Although the bundled examples lean toward cinematic / ambient / game-soundtrack
music, the prompt format is just free text — you can generate prompts (and music)
for **any genre or mood**.

```
   Claude API                Suno API                 Suno API
 ┌────────────┐   CSV    ┌──────────────┐  task IDs ┌──────────────┐
 │ 1. prompts │ ───────► │ 2. generate  │ ────────► │ 3. download  │
 └────────────┘          └──────────────┘           └──────────────┘
```

---

## The three steps

| Run | Script | What it does |
|-----|--------|--------------|
| `1_generate_prompts_with_claude.bat` | `01_music_prompt_generator.js` | Ask Claude to write a batch of music prompts and save them to a CSV. |
| `2_generate_music_with_suno.bat` | `02_suno_music_generator.js` | Read a prompt CSV, submit each row to the Suno API, poll until ready, and download the tracks into `suno_music/`. |
| `3_check_and_download_from_suno.bat` | `03_check_and_download.js` | Recovery tool: look up a Suno task by ID and download its finished audio. |

Each script is an interactive CLI (model choice, counts, etc.). On Windows just
double-click the matching `.bat`; otherwise run the `.js` with `node`.

---

## Setup

1. **Install [Node.js](https://nodejs.org/) 18+.**
2. **Install dependencies** — run `install_dependencies.bat`, or:
   ```
   npm install
   ```
3. **Set your API keys.** Each script reads an environment variable first and
   falls back to a constant near the top of the file. If neither is set, the
   script stops and tells you exactly what to do.

   | Service | Environment variable | Where to get a key |
   |---------|----------------------|--------------------|
   | Claude (step 1) | `ANTHROPIC_API_KEY` | <https://console.anthropic.com/settings/keys> |
   | Suno (steps 2 & 3) | `SUNO_API_KEY` | a Suno API provider, e.g. <https://sunoapi.org> |

   ```powershell
   # Windows (PowerShell) — persists for future terminals
   setx ANTHROPIC_API_KEY "sk-ant-..."
   setx SUNO_API_KEY      "your-suno-key"
   ```
   ```bash
   # macOS / Linux
   export ANTHROPIC_API_KEY="sk-ant-..."
   export SUNO_API_KEY="your-suno-key"
   ```

   > The Suno API here is a third-party provider (`api.sunoapi.org`), not an
   > official Suno endpoint. You need an account and key from that provider.

---

## Prompt CSV format

Step 2 reads a comma-separated CSV. The only required column is **`prompt`**;
`id`, `title` and `style` are optional.

```csv
id,prompt
1,"Melancholic piano solo with a slow, poignant melody over atmospheric string pads."
2,"Wistful acoustic guitar with gentle fingerpicking and a hint of reverb."
```

- `prompt` — the music description (also used as the Suno *style*, and as lyrics
  when not in instrumental mode).
- `style` *(optional)* — overrides the style sent to Suno (otherwise `prompt` is used).
- `title` *(optional)* — track title (otherwise auto-named).

A ready example, [`main.csv`](main.csv), is included.

---

## No Claude API? Let any chatbot write the CSV

Step 1 is just a convenience — you don't need a Claude API key to use the Suno
part. You can ask **any** chatbot (ChatGPT, Claude, Gemini, a local model…) to
produce a compatible CSV, save it next to the scripts, and jump straight to
step 2.

> **Format reminder to paste into the chatbot:**
> *"Output a CSV with the header `id,prompt` (comma-separated). Each `prompt` is
> a vivid one- or two-sentence music description (genre, mood, instruments,
> tempo, texture). Wrap every prompt in double quotes. Reply with the CSV only,
> no commentary or code fences."*

Example requests:

- *"Make a CSV (header `id,prompt`) of **40 instrumental tracks for a foggy
  graveyard at night** — ambient, sombre, strings, piano, drones. One vivid
  sentence each."*
- *"Give me a CSV (`id,prompt`) of **25 cinematic sci-fi strategy-game tracks**:
  atmospheric, tribal, exploration, tension. Describe instrumentation and mood."*
- *"Create a CSV (`id,prompt`) of **30 upbeat synthwave / retrowave** tracks with
  varied tempos and moods for a driving game."*
- *"Build a CSV with columns `id,prompt,title` — **15 lo-fi hip-hop study beats**,
  each with a short catchy title and a one-line style description."*

Save the result as e.g. `my_prompts.csv` and select it in step 2.

---

## Cost

Both halves cost money: **Claude** bills per token (step 1 prints an estimate and
lets you pick a cheaper model), and the **Suno API** consumes your provider's
credits per track (steps 2–3). Start with small batches.

---

## Requirements

- Node.js 18+ (`@anthropic-ai/sdk`, `axios`, `chalk`, `csv-parser`, `readline-sync` — via `npm install`)
- A Claude API key (only for step 1) and a Suno API key (steps 2 & 3)

---

## License

[MIT](LICENSE) © 2026 Grzegorz Korycki.

Music you generate is subject to the terms of Anthropic and your Suno API
provider. This repository licenses the **pipeline scripts**, not any audio you
create with them.
