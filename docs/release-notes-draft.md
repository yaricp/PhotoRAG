# PhotoRAG 0.1.6 release notes draft

## Setup and onboarding

- First-run setup lets you review detected hardware, choose a privacy preference, and select a recommended configuration. Setup reuses available Ollama models and guides you through checking local image processing.
- Choose an incoming folder and a storage folder. The interactive app tour highlights actual controls and can be replayed from Settings.

## Search and photo processing

- Search indexes are stored per embedding model. Switching models queues only missing vectors and reuses completed indexes when you switch back.
- Settings → Models → Search indexes shows coverage and rebuild progress. You can remove an inactive index or rebuild the active one while search continues against the previous index.
- Gemini search applies stricter relevance filtering. Manual thresholds are saved per model.
- Gallery previews are generated from original images. On macOS, this also fixes previews for WebP files with misleading extensions.
- Local Ollama document detection uses a 1536 px limit on the long side. OCR retains original resolution.
- The setup buttons stay visible as provider options expand. The Ollama image check is shown on presets that need it, and Windows setup installs the time-zone data required to save model settings.
- Newly created Windows thumbnails honor EXIF orientation. The model-processing paths accept providers' text-block responses, including Gemini responses for tags and categories.

## Platform verification

- **macOS:** Clean installation and guided setup passed on an Apple Silicon Mac with 0.1.6-pre8. The universal disk image was verified for Apple Silicon and Intel.
- **Windows:** The user confirmed successful setup and photo processing with the x64 pre9 installer in a QEMU Windows VM. The local Ollama vision check timed out in that VM on CPU. Native Windows Ollama and Windows ARM64 runtime checks remain pending.
- **Linux:** The x86_64 pre9 AppImage was extracted and its bundled Python ran in a Linux x64 container. A Linux ARM64 container verified model discovery and an image request against Ollama on the Mac. The AppImage desktop runtime remains unverified on native Linux.
