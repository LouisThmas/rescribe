# interview-rescribe

Built for startup teams: practice better customer interviews and turn them into useful reports. Transcription runs locally on Apple Silicon—no paid transcription service needed. With LM Studio, reports can stay local too, keeping interview notes on your machine.

Transcribe an interview and create a Mom Test report:

```bash
interview-rescribe run interview.m4a
```

Rescribe saves the JSON transcript, formatted `.txt`, and `.report.md` beside the audio file.
On macOS Apple Silicon, transcription runs locally with MLX and shows chunk progress.

For a screen recording, pass a video file instead:

```bash
interview-rescribe run interview.mov
```

Rescribe extracts the audio, transcribes it, then samples frames when the screen changes.
It describes each frame with a local vision model (VLM), adds OCR text from tesseract, and
merges the descriptions into the transcript as `[SCREEN]` lines. The report then sees what
was said next to what was shown.

## Install

### Install from npm

```bash
npm install -g interview-rescribe
```

Requires Node.js 20 or newer.

### Install the current source checkout

From the cloned repository, build the current source and install it globally:

```bash
npm install
npm run build
npm install -g .
```

Run `npm run build` and `npm install -g .` again after source changes. To run from the
checkout without a global install, use `npm run dev -- run /path/to/interview.m4a`.

## First run

Run `interview-rescribe init` for guided setup. Choose a report provider and model, and optionally
enter a Hugging Face token for speaker labels. Or run `interview-rescribe run <audio>` directly:
it checks for required tools and asks before installing tools or downloading the speech model.

```bash
interview-rescribe doctor
interview-rescribe init
interview-rescribe run interview.m4a
```

Without a Hugging Face token, transcription continues without speaker labels. To use diarization,
accept the terms for [pyannote speaker diarization](https://huggingface.co/pyannote/speaker-diarization-community-1)
and provide a token.

## Report providers

- **OpenRouter:** cloud reports; requires an API key.
- **LM Studio:** local reports; start its local server and load a model.

Choose a provider with `init`, or configure/update it later:

```bash
interview-rescribe setup openrouter   # prompts for API key and model
interview-rescribe setup lmstudio     # saves the LM Studio model identifier
interview-rescribe setup huggingface  # prompts for diarization token
interview-rescribe setup vlm          # saves the video VLM endpoint and model
```

## Video interviews

Pass a video file to `run`. Rescribe needs a local vision model (VLM) that speaks the
OpenAI chat API and accepts images. Any such server works; `omlx` on port 8000 is the
default.

Set the endpoint and model once:

```bash
interview-rescribe setup vlm
# URL:   http://localhost:8000/v1
# Model: Qwen3-VL-8B-Instruct-FP8
```

Then run a video:

```bash
interview-rescribe run interview.mov
```

What happens:

1. `ffmpeg` extracts a mono 16 kHz wav for transcription.
2. Frames are kept only when the screen changes (scene detection), plus the first frame.
3. `tesseract` reads any visible text from each frame, when installed.
4. The VLM describes each frame: the tool shown, metrics, alerts, the task, and signs of
   manual or fragmented work.
5. Each description becomes a `[SCREEN]` line, placed at its timestamp in the transcript.

Outputs beside the video:

- `interview.txt` — transcript with `[SCREEN]` lines.
- `interview.screen.json` — per frame: time, frame file, OCR text, description.
- `interview.frames/` — the raw frames, kept so you can check any moment yourself.
- `interview.report.md` — the report.

`[SCREEN]` lines are observations, not speech. The report prompt forbids quoting them as
the interviewee's words.

Before transcribing, Rescribe checks that the VLM endpoint answers. If it is down, the run
stops in seconds with a hint. If a single frame fails later, it is skipped with a warning.

Confidential note: frames go only to the endpoint you configure. If you point `vision.url`
at a cloud host, screen content leaves your machine.

Each provider keeps its own model setting and API key. Setting up LM Studio does not replace your
OpenRouter model or key.

By default, Rescribe uses OpenRouter whenever an OpenRouter key is configured; otherwise it uses
LM Studio. On an interactive run with no key, Rescribe offers to configure OpenRouter; if you
decline, it uses LM Studio. Use `--provider lmstudio` or `--provider openrouter` to override the
choice for one run. An OpenRouter key is required to use OpenRouter. Before creating a report, the
CLI prints the provider, model ID, and endpoint it will use. The LM Studio model ID in `doctor` is
the one Rescribe sends to its server; ensure it matches the model loaded in LM Studio.

Credentials entered in setup are stored in `~/.config/rescribe/config.json` with owner-only
permissions. Environment variables override saved values:

| Variable | Purpose |
| --- | --- |
| `RESCRIBE_OPENROUTER_API_KEY` | OpenRouter key |
| `RESCRIBE_LMSTUDIO_URL` | LM Studio API URL (default `http://localhost:1234/v1`) |
| `RESCRIBE_VLM_URL` | Video VLM API URL (default `http://localhost:8000/v1`) |
| `HF_TOKEN` or `PYANNOTE_AUTH_TOKEN` | Hugging Face diarization token |

## Commands and options

| Command | Purpose |
| --- | --- |
| `interview-rescribe run <media>` | Transcribe, format, and generate a report (audio or video) |
| `interview-rescribe doctor` | Show tools, cached speech model, VLM, and report provider configuration |
| `interview-rescribe init` | Guided initial configuration |
| `interview-rescribe setup <openrouter\|lmstudio\|huggingface\|vlm>` | Add or update provider settings |
| `interview-rescribe format <file.json>` | Format an existing transcript |
| `interview-rescribe report <file.txt>` | Generate a report from an existing transcript |

Common `run` options:

```bash
--language French                 # set interview language (default: auto)
--speakers 2                      # expected speaker count
--no-diarize                      # do not label speakers
--no-report                       # stop after transcription and formatting
--provider openrouter|lmstudio    # choose report provider for this run
--report-model <id>               # choose report model
--names SPEAKER_00=Name ...       # set speaker names without prompting
-y, --yes                         # accept setup prompts/defaults
```

## Platform notes

Transcription is supported only on macOS with Apple Silicon and runs locally through
`mlx-qwen3-asr`. Linux, Intel Macs, and Windows are not supported. Reports can use OpenRouter or
LM Studio; use LM Studio if you want report generation to stay local too.

Video runs also need `ffmpeg` (frame and audio extraction) and, for OCR text, `tesseract`.
`doctor` reports both. Without `tesseract`, frames are still described, just without OCR text.

## Updating the report prompt

The report prompt is copied to `~/.config/rescribe/prompts/mom-test.md` on first setup and is
never overwritten. After upgrading, that copy does not get new sections, such as the
**Startup angle** and the `[SCREEN]` rule. To refresh it:

```bash
mv ~/.config/rescribe/prompts/mom-test.md ~/.config/rescribe/prompts/mom-test.old.md
interview-rescribe init   # copies the current prompt; keeps your old file for reference
```

## Development

```bash
npm install
npm test
npm run typecheck
npm run build
```

### Releasing a new version

Bump the version in `package.json` and `package-lock.json` with one command:

```bash
npm version patch --no-git-tag-version   # use minor or major for larger releases
```

`--no-git-tag-version` updates both files without creating a git commit or tag.
`interview-rescribe --version` reads `package.json`, so no other file needs editing.

Then build and install the new version locally:

```bash
npm run build
npm install -g .
```

MIT License.
