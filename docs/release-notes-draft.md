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

## Platform verification

- **macOS:** Clean installation and guided setup passed on an Apple Silicon Mac with 0.1.6-pre8. The universal disk image was verified for Apple Silicon and Intel.
- **Windows:** The x64 test installer was built and its bundled files checked. Automated tests covered the Windows setup flow, including Ollama checks and recovery. A complete run on native Windows with Ollama remains pending. The release build matrix also includes Windows ARM64.
- **Linux:** A Linux ARM64 container verified model discovery and image processing through Ollama running on the Mac. A native Linux installation and AppImage runtime check remain pending. The release build matrix includes the Linux x86_64 AppImage.
