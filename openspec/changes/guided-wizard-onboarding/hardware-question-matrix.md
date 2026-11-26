# First-run hardware and question matrix

Status: proposed behavior for the 0.1.6 pre1 feedback; the table is not a claim that the current implementation already satisfies it. Apply only after the corresponding combinations have been tested. The user selects a privacy boundary; detection informs feasibility and recommendations, never silently relaxes that boundary.

## Wizard design principles

1. Write for people who are new to PhotoRAG. Explain what each choice changes in everyday language. Keep technical explanations out of the main flow unless the user asks for them.
2. Offer two or three clear answers per question. Split larger decisions into short follow-up questions and show each only when it applies.
3. Match the configuration to the user's operating system and hardware. Choose models that deliver useful quality and speed on the resources actually available.
4. Reuse one model across roles when it works well for each role and shortens first setup. Users can change model assignments later in the application.
5. On the weakest supported hardware, offer the most capable setup that respects the user's privacy requirements. If the computer cannot run a useful configuration within those limits, explain which data would leave the device if the user changed their choice, or explain how a more capable computer could help. Any change to the privacy boundary requires an explicit user choice.
6. Ask a question only when the answer changes the setup. If a single viable configuration fits the detected computer and the user's privacy preferences, recommend it and briefly explain why.
7. Measure setup speed by the time until the first processed photo appears in Gallery. Prepare what is needed for that result before launch. If chat needs a separate model, download it when the user first opens chat and show its progress.
8. Preserve answers, privacy preferences, and completed work when a step fails. Let users retry the affected step and reuse models that are already downloaded and valid.

## 1. Detect before asking

| Signal | Current evidence | Decision use and limits |
| --- | --- | --- |
| OS and architecture | OS is detected; architecture/version need explicit verification | Identify supported application build and model runtime. Unknown/unsupported is not a Windows/macOS/Linux match. |
| Total RAM | `os.totalmem()`; current code uses a fixed 16 GB recommendation | Preliminary estimate only. A single threshold cannot prove performance or incompatibility; derive per-runtime/model limits from measurements. |
| Available memory | Not currently detected | Optional transient indication; avoid treating a momentary shortage as hardware incompatibility. |
| GPU | Best-effort display name from Electron; not a verified inference capability | Treat as unknown until runtime/backend compatibility and usable memory are verified. CPU-only is not automatically unsupported. |
| Free storage | Not currently detected | Check actual installation/cache volume(s), existing assets and required temporary headroom before download; unknown is not zero. |
| Local Ollama | Probe of `127.0.0.1:11434` and reported model names | A response means the local API responded; it does not prove the selected model works. No response means unavailable/unknown, not necessarily uninstalled. |
| Required models | Ollama reports model names; built-in download status is role-based | Verify actual identity and completeness; reuse assets where valid; estimate missing downloads. |
| Cloud credentials and connectivity | User answers later; connectivity not reliably established by the hardware probe | A key is not evidence of quota, billing, model access or a working network; optional validation should report the real result. |

Display only useful findings in plain language, allow retry if detection failed, and preserve unknown values. Do not ask users to diagnose their GPU. Do not make speculative measurements or display exact time estimates without a basis.

## 2. OS and runtime matrix

`Ready` below means the actual app build, runtime, roles and chosen models have passed the product's end-to-end checks; it is not inferred from OS and RAM alone. All model recommendations also depend on license, privacy, available storage and measured resources.

| Platform / detected condition | Local-only and hybrid paths | Cloud path | What the questionnaire should say or do |
| --- | --- | --- | --- |
| macOS or Linux, built-in runtime verified ready | Built-in local processing may be recommended; hybrid also needs the required cloud text roles | Offer if the user allows images to leave and credentials are provided | Offer all three privacy preferences; tailor the recommendation to the actual selected boundary. |
| macOS or Linux, Ollama reachable and verified for required roles | Local Ollama may be recommended; hybrid may use it for image roles | Same as above | Explain that a local Ollama service keeps its processing on this computer; do not present it as a cloud service. |
| Windows, Ollama reachable | Potential local and hybrid path; **PhotoRAG end-to-end support remains to be verified** | Offer if cloud images are permitted | Preserve the local-only answer; explain verification/readiness and never describe local Ollama as cloud solely because the app uses an HTTP API. |
| Windows, local Ollama not responding | Built-in local runtime is unavailable in the current Windows build. Ollama can be installed or started, then rechecked; the product path still requires validation | Offer if cloud images are permitted | Keep local-only selectable; offer setup help and retry, without asserting Ollama is uninstalled or forcing cloud. |
| Any platform, model runtime absent or unverified | Not ready; distinguish supported after setup from unknown/unsupported | Offer when appropriate | Explain what needs setup or verification; do not show a local setup as immediately ready. |
| Unsupported/unknown OS or architecture | Unknown until explicitly supported and verified | Unknown until app build/provider path is verified | Explain inability to assess and offer retry/help; do not promise a working preset. |

Ollama documents a native Windows application and a localhost API: https://docs.ollama.com/windows. This confirms Ollama availability on supported Windows systems, not PhotoRAG integration quality or a specific hardware's suitability.

## 3. Capacity and state overlays

Apply these independently of OS. Actual recommendations must use measured model/runtime resource profiles; the existing 16 GB figure is an unvalidated product heuristic, not a universal minimum.

| Condition | Question / recommendation behavior |
| --- | --- |
| Resources assessed sufficient for selected local roles | Offer the user's chosen local or hybrid path as ready only after all other prerequisites are verified. |
| Resources assessed insufficient | Retain local privacy as a preference; explain the constraint and measured alternatives such as a compatible smaller model or user-controlled server when actually supported. Ask before changing privacy or using external infrastructure. |
| Memory, accelerator support or storage unknown | Say it could not be assessed; permit retry and do not claim guaranteed suitability or impossibility. |
| Insufficient destination disk space | Show required versus available space when measurable and advise freeing space or selecting a supported location; do not start a download that cannot fit. |
| Model already downloaded and valid | Reuse it; do not download the same model twice across roles. |
| Offline or download fails | Explain what is unavailable, preserve selections, and allow retry. Do not claim the system has no cloud capability merely because it is offline now. |

## 4. Questions and conditional branches

| Question | When shown | Answers and observable consequence |
| --- | --- | --- |
| Privacy | All supported/assessable configurations | (1) processing on this computer; (2) photos local, selected derived text may leave; (3) photos may be sent to cloud. Each is a maximum permission, not permission to silently expand it. Show prerequisites when a preference is not ready. |
| Available cloud services / keys | Only if cloud processing is allowed and relevant to candidate presets | Choose supported providers or none/later. Show key acquisition/entry only for the chosen provider; explain consequences of postponement. An answer about possessing a key does not validate it. |
| Hybrid chat placement | Only for a hybrid configuration when both placements are actually available and the choice changes configuration | Offer local or cloud chat with plain-language data consequences. Otherwise apply the viable option within the privacy boundary and explain it. |

Do not ask whether the photo library contains documents or whether OCR is needed: these answers currently do not control OCR enablement. Remote OCR sends images and follows the photo privacy boundary; local image analysis may still send recognized text to a permitted cloud text service.

## 5. Decision examples

| Detection | Privacy answer | Expected recommendation and follow-up |
| --- | --- | --- |
| macOS, tested local runtime and sufficient measured resources | On this computer | Recommend a validated local preset; no cloud-key question. |
| Windows, no response from local Ollama | On this computer | Keep the preference; offer Ollama setup/start and retry. Do not claim PhotoRAG's Windows integration is validated before tests. |
| Windows, verified working Ollama and sufficient resources | On this computer | Recommend a tested local Ollama preset; reuse installed models; no cloud-key question. |
| Any supported OS, local image runtime ready | Photos local, derived text may leave | Offer a tested hybrid preset, a relevant provider/key step and concrete text/metadata disclosures. |
| Any supported OS, insufficient local resources | Photos may be sent to cloud | Offer a tested cloud preset and provider/key step; explain any missing key or connectivity. |
| Any OS, unknown memory | On this computer | Say suitability cannot be assessed, allow retry and preserve the preference; never automatically switch to cloud. |
| Any supported OS, no cloud key | Cloud allowed | Explain how to obtain one or defer, including which features remain unavailable; do not report a complete ready setup. |

## 6. Verification before implementation is called complete

- Measure end-to-end time to first useful result, resource use, quality, model/asset identity and tool calling for each supported preset, OS and representative hardware; record model versions, cache state and test conditions.
- Verify Windows with local Ollama in a packaged build, including startup, image analysis, OCR, embeddings, translation, chat tools, download reuse, error recovery and whether data actually leaves the machine.
- Cover each matrix row and privacy boundary with automated decision tests, plus OS-specific manual acceptance. Retest unknown values, changing detected state, absent keys and insufficient disk.
- Ensure changes in privacy, hardware or selected preset invalidate stale recommendations and download plans; back navigation must not retain incompatible selections.

Chat assistant selection for PhotoRAG excludes Qwen models earlier than Qwen3, including Qwen2.5-Coder. For Qwen3 and later, verify tool calling end to end with the selected model and runtime before recommending it.

Optimize for time from setup start to the first processed photo in Gallery. Download only what the selected preset needs for that result before launch. Prefer reusing a verified model across roles when this saves time or disk without unacceptable quality or latency loss. If chat needs a separate model, enable it after launch or on first use when supported, and show its readiness accurately. Measure cold and warm starts separately.

When the user already has a cloud key, offer Google Gemini and Other provider. Other provider opens a separate screen with a dropdown of providers supported by the selected processing mode and a field for the selected provider’s key. Offer provider-specific key help where available. Returning to the previous screen preserves the privacy choice.

## Windows privacy options and readiness

| Privacy option | Prerequisites in the Windows build |
| --- | --- |
| Everything stays on this computer | Local Ollama must support photo analysis and the text tasks required by the selected preset. |
| Photos stay on this computer, text may go to the cloud | Local Ollama must support photo analysis. A compatible cloud provider handles the permitted text tasks. |
| Photos may go to the cloud | The user explicitly permits sending photos and configures a compatible provider. Ollama is optional. |

If Ollama can analyze photos but cannot cover the required local text tasks, the hybrid option remains available once the text provider is configured. If local photo analysis fails, show both affected options as unavailable with a single explanation. Offer a recheck, save and resume later, or an explicit choice to allow cloud photo processing. Switching between the two unavailable options must not restart the same Ollama setup flow.

## macOS and Linux local processing fallback

Evaluate built-in and Ollama configurations against the roles required by the selected privacy option. For all-local processing, verify image and required text roles. For hybrid processing, verify local image roles and configure a compatible cloud text provider.

| Detected state | Wizard action |
| --- | --- |
| Built-in and/or Ollama configuration is suitable | Recommend the viable configuration with the shortest estimated time to the first processed photo in Gallery. Compare installation or startup time, missing downloads, model loading and first-photo processing. Reuse verified assets. When estimates are unavailable or tied, prefer the route with fewer manual steps. If both routes can prepare automatically, prefer a suitable, already running Ollama, even when its models still need downloading. Otherwise use the suitable built-in route. |
| Built-in configuration is unsuitable and Ollama responds | Verify a compatible Ollama configuration for the required roles. Reuse verified models and recommend it when the required checks pass. |
| Built-in configuration is unsuitable and Ollama does not respond | Offer to install or start Ollama and recheck only if the catalog has a suitable candidate for this machine. |
| Neither runtime can cover the selected mode | Explain the missing capability and offer retry after a change, save and resume, or return to privacy choices. Disable both local-photo modes only when no runtime can analyze photos. If only local text tasks are blocked, hybrid remains an option with explicit permission to send text. |

Keep the selected privacy boundary throughout fallback and retry. Cloud-only processing requires no local model runtime.

## 7. Deterministic wizard transitions

The wizard SHALL select screens and actions from predefined rules using the detected capabilities, selected privacy boundary, test results, and user actions. It SHALL NOT use an LLM to select screens, interpret failures, or relax privacy. A model may process the built-in test image solely to verify that inference works. Use predefined localized messages for known failures and a fallback when the cause is unknown.

| State or event | Next screen and available actions |
| --- | --- |
| Hardware check completes or yields unknown values | Show results and allow continuing or rechecking. Collect the privacy choice. |
| Local-only or text-only cloud selected and required Ollama endpoint does not respond | Explain why photo processing cannot start. Offer setup help and recheck, return to privacy, or save and resume later. Do not ask for a cloud key while the required local image path is blocked. |
| Ollama responds but local image inference has not been verified | Offer a local test with a built-in sample. Explain any needed model download before testing. |
| Test succeeds | Reuse the verified model. For local-only, proceed to the local recommendation once required roles are ready or have a defined preparation plan. For text-only cloud, proceed to provider setup. A successful image test alone does not establish OCR, search, or chat readiness. |
| Test fails despite Ollama responding | Explain the detected cause or explicitly say it is unknown. Offer retry, other options, or save and resume later. |
| User opens other options | Offer a compatible lighter model only if the catalog provides one for the detected runtime and hardware. Test it before recommending it. Otherwise explain the limitation and offer returning to local troubleshooting, explicitly allowing cloud image processing, or saving for later. |
| User returns to privacy after local image setup or verification failed | Keep the failed prerequisite state for both local-only and text-only cloud. Group both modes as currently unavailable with one shared explanation. Do not offer switching between them as a recovery action. Offer retry after a change, explicit permission for cloud image processing, or save and resume later. Restore local choices when a recheck verifies the shared prerequisite. |
| User explicitly allows photos in the cloud | Update the privacy boundary and invalidate the previous recommendation and download plan. Proceed to provider setup without requiring Ollama. Returning to privacy without making a new choice keeps the previous boundary. |
| Provider setup starts | Offer existing key, help getting a key, or add later. Show Gemini and Other provider where relevant. Filter the dropdown by supported capabilities for the chosen mode. |
| Key check succeeds, fails, or is deferred | On success show the recommendation and its actual data disclosures. On failure explain the result and offer correction, retry, or deferral. On deferral explain which features will be unavailable and where to connect the provider later. Never display a deferred configuration as ready. |
| User confirms the recommendation | Prepare only missing prerequisites, then open folder selection. If preparation fails, show retry and retain completed work. |
| User saves and pauses | Persist the answers and resume checkpoint. On restart recheck transient conditions before continuing. Keep the selected privacy boundary and explain what blocks processing. |

Acceptance tests SHALL cover the full Windows branch: text-only cloud selected, Ollama unavailable, Ollama becomes reachable, image test fails, no lighter model is available, user explicitly permits cloud images, selects Gemini, enters a key, and reaches the folder screen. Test the alternatives at each failure, particularly save/resume and no cloud image requests before explicit permission.

### Local tool-call verification

On macOS with Apple M3 and Ollama 0.32.14, cached `qwen3-vl:2b-instruct` completed a two-turn test through PhotoRAG's LangChain Ollama client and chat policy. It called a test semantic-search tool in Russian with the expected query and used its returned filename in the final answer. The Ollama preset now shares this model across image roles, translation and chat. The test used a controlled tool result. It does not establish full application-agent quality, actual gallery search correctness, or Windows/Linux readiness. The built-in chat route uses Qwen3-1.7B and still needs its own tool-call check.

The current built-in Hugging Face chat adapter formats the prompt without passing tool definitions to the tokenizer and returns generated text without structured tool calls. Changing the Qwen model alone does not enable the assistant workflow. Built-in chat requires adapter changes and an integration test before it can be presented as ready for tool-using chat.

Model reuse applies to every preset. In hybrid mode, use a detected, already installed compatible Ollama model for the local photo roles and local chat if chosen. Keep cloud text roles with the configured provider. Cover cached and missing models in both all-local and hybrid decision tests.
