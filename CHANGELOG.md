# Changelog

## [0.1.6](https://github.com/yaricp/PhotoRAG/compare/photorag-v0.1.5...photorag-v0.1.6) (2026-11-29)


### Features

* implement guided wizard onboarding ([3e0b477](https://github.com/yaricp/PhotoRAG/commit/3e0b477e105e7d67f81e5bb3acfc23180581d490))
* localize known provider-error statuses in the chat UI ([44282b5](https://github.com/yaricp/PhotoRAG/commit/44282b52fb35af80383ccd9c96d66135da21f506))
* prepare PhotoRAG 0.1.6 for release ([e39557f](https://github.com/yaricp/PhotoRAG/commit/e39557ffbef90d33114918c96287c19746736629))
* surface HTTP status via typed ApiError in api client ([b7e119e](https://github.com/yaricp/PhotoRAG/commit/b7e119ec7512095b84d7e571518f9d685e4aeeb8))


### Bug Fixes

* complete PhotoRAG 0.1.6 prerelease follow-ups ([e8398e9](https://github.com/yaricp/PhotoRAG/commit/e8398e98c3415b4b96824ba3b5484b4204895e64))
* complete provider error handling review ([be357e7](https://github.com/yaricp/PhotoRAG/commit/be357e79e53091fce30767d899e89ca4aa6d6f22))
* **linux:** dereference bundled Python symlinks ([b0bd301](https://github.com/yaricp/PhotoRAG/commit/b0bd301e0f737cd952e9c1df8e9d038a2244efa9))
* **linux:** exit after first AppImage setup ([67d1168](https://github.com/yaricp/PhotoRAG/commit/67d1168684d55cd2e690a7ef6f0beac4e15a2e1b))
* **linux:** improve AppImage first-run flow ([166733c](https://github.com/yaricp/PhotoRAG/commit/166733caddb9e9519ad22f1d6e966ee1d158a7b5))
* **linux:** open AppImage with safe display defaults ([828b18a](https://github.com/yaricp/PhotoRAG/commit/828b18a37cdd2922ff2993e8c67d28b3370bed53))
* **linux:** override implicit ozone hints ([01ae106](https://github.com/yaricp/PhotoRAG/commit/01ae1065a21d2a8aa24d20b243d7dc72d7ec0dab))
* **linux:** select X11 by default for AppImage ([ee850fe](https://github.com/yaricp/PhotoRAG/commit/ee850fee151bf864e6c1ae1e03aeb5c9aa62407c))
* **linux:** show next step after app image setup ([770b76a](https://github.com/yaricp/PhotoRAG/commit/770b76aa2e4b6d9f128853cff7bc9d514ccafa78))
* **linux:** show startup window and log renderer failures ([f6c4cc2](https://github.com/yaricp/PhotoRAG/commit/f6c4cc2214697b42e166fecf5198a8132f970dac))
* localize provider model-not-found (HTTP 422) via chat.errors.404 key ([03533b3](https://github.com/yaricp/PhotoRAG/commit/03533b3072c42c6c56370dafd46abff1ae1fc4b6))

## [0.1.5](https://github.com/yaricp/PhotoRAG/compare/photorag-v0.1.4...photorag-v0.1.5) (2026-10-06)

### Platform verification

- **macOS:** All supported model options were tested, including local models through Ollama.
- **Windows:** Remote model providers were tested. Local Ollama inference is unverified and is not guaranteed for this release. The observed local-model tests used an x64 Windows VM emulated on an Apple Silicon Mac.
- **Linux:** The x86_64 AppImage was built, but runtime behavior was not tested. Linux ARM64 is not included.
- Installers are unsigned and macOS builds are not notarized.

### Features

* add paginated processing run history ([ac4b4d2](https://github.com/yaricp/PhotoRAG/commit/ac4b4d227296e4200f9e3370539eef40546138cb))
* add processing recovery and grouped history ([f765efe](https://github.com/yaricp/PhotoRAG/commit/f765efec6df47548df1102a47dc4cb6e53ae54f2))
* publish multilingual app help on user site ([c0405d0](https://github.com/yaricp/PhotoRAG/commit/c0405d0c9e6b7e689fd4cf8610e590d51dabf0b7))
* select and display shared Ollama context ([e925b3f](https://github.com/yaricp/PhotoRAG/commit/e925b3fa03bd5cab9857539e1052853e293d93fa))


### Bug Fixes

* align CI checks with project environment ([c6afc10](https://github.com/yaricp/PhotoRAG/commit/c6afc102186b5058ccc6b1e39a08f17d41f22c0b))
* align CI checks with project environment ([e5c879f](https://github.com/yaricp/PhotoRAG/commit/e5c879f83b92f12c1c2d41bdd67f1110319249c9))
* correct processing retries and card actions ([6f19a32](https://github.com/yaricp/PhotoRAG/commit/6f19a32db2cf6767862d021710d93e2bb08fc090))
* harden photo processing and attempt history ([a60fc05](https://github.com/yaricp/PhotoRAG/commit/a60fc050af5176931bae01da8a70dc80c96e24f9))
* prevent stale retry cards from disappearing ([0ad7f9a](https://github.com/yaricp/PhotoRAG/commit/0ad7f9a66165df38cb6fffa39930b73aa77a871f))
* refresh localized pipeline warnings ([bf6c984](https://github.com/yaricp/PhotoRAG/commit/bf6c984e7d7677ee437cfa85f3625205c00f3635))
* serialize watcher timestamps and statuses ([c4fabbd](https://github.com/yaricp/PhotoRAG/commit/c4fabbdc65945d4dae2f0552a198d899e9b63a17))
* streamline Ollama model setup and surface CLIP failures ([8bfe3c8](https://github.com/yaricp/PhotoRAG/commit/8bfe3c8bcbc000a02fcd999fe465dbe0ac3d821d))

## [0.1.4](https://github.com/yaricp/PhotoRAG/compare/photorag-v0.1.3...photorag-v0.1.4) (2026-09-20)


### Features

* improve first-run setup, thumbnail usage, and pipeline recovery controls
* expand the user site with current download status and platform requirements


### Bug Fixes

* make Windows first-run setup stable with remote models by default
* prevent duplicate backend and worker startup on Windows
* make pip package installation progress visible during quiet install phases
* robustly detect the pip `Installing collected packages` phase on Windows
* pin the Electron builder hash dependency for reproducible installer builds
* seed remote CLIP vocabularies so tags and categories can be assigned with remote models
* use thumbnails in gallery, search, documents, and chat-side photo cards
* ignore failed geocoding results instead of saving service errors as locations

## [0.1.3](https://github.com/yaricp/PhotoRAG/compare/photorag-v0.1.2...photorag-v0.1.3) (2026-09-03)


### Features

* add MIT license, third-party notices, and static user site with GitHub Pages deploy
* point README at the live user site instead of the raw installer guide

### Bug Fixes

* replace leaked OpenAI key in backend/.env.example with a placeholder

### Build System

* upgrade Electron 31→43, electron-builder 24→26, electron-vite 2→5
* remove dead Postgres code path; backend is SQLite-only
* remove unused dependencies and add contributor README/Makefile
* auto-delete old release binaries when a new release is published
* temporarily disable the linux-arm64 installer build (snapcraft unavailable in CI)

## [0.1.2](https://github.com/yaricp/PhotoRAG/compare/photorag-v0.1.1...photorag-v0.1.2) (2026-06-21)


### Bug Fixes

* **backend:** resolve startup failure on Windows due to IPv6 and missing cwd ([babf396](https://github.com/yaricp/PhotoRAG/commit/babf3969036d825aeb17f337d86b3c8ee21e34c1))

## [0.1.1](https://github.com/yaricp/PhotoRAG/compare/photorag-v0.1.0...photorag-v0.1.1) (2026-06-07)


### Bug Fixes

* **ci:** resolve 3 installer build failures ([0abdc95](https://github.com/yaricp/PhotoRAG/commit/0abdc95067a2a2479fbf6b1153fa8de6dab074a2))
* **installer:** copy bundled Python to userData on Linux and Windows ([5957724](https://github.com/yaricp/PhotoRAG/commit/5957724e0a0395c03a99c5d152a1d65f3198d136))

## 1.0.0 (2026-06-06)


### Features

* add /api/garbage/ summary and photo-list endpoints ([8f10181](https://github.com/yaricp/PhotoRAG/commit/8f10181f75a7e70b157837bc0164538aeb52849b))
* add /garbage route and sidebar link for GarbageBadPhotoPage ([70ffc03](https://github.com/yaricp/PhotoRAG/commit/70ffc03d9aa5f4e5ab8538b14a25901a4caba6f4))
* add Back button to TemplateTagsPage and TemplateCategoriesPage ([8d70af4](https://github.com/yaricp/PhotoRAG/commit/8d70af4f75e05f1724f88f89a5a74e9b834adab0))
* add Duplicates feature with perceptual hashing and dedup detection ([12aae85](https://github.com/yaricp/PhotoRAG/commit/12aae852fcb3fa687eb178ee78d1996dd905df44))
* add full uninstaller (in-app + shell script) ([77d392d](https://github.com/yaricp/PhotoRAG/commit/77d392d568978d1fae9af6d57b2451ddd7b4a6a5))
* add GarbageBadPhotoPage with expandable technical issue sections ([8c9d1a5](https://github.com/yaricp/PhotoRAG/commit/8c9d1a5e79053675a1103ead2010a4cf3d3f7e2e))
* add getGarbageSummary and getGarbagePhotos API client functions ([5015dd0](https://github.com/yaricp/PhotoRAG/commit/5015dd08fcfd917d96716141021757dba99609b7))
* add optional onArchive/onDelete action buttons to PhotoCard ([a9709a7](https://github.com/yaricp/PhotoRAG/commit/a9709a7ebf79812d48635f709c53020bda4d20aa))
* add pagination controls to top of gallery grid ([d7be4d4](https://github.com/yaricp/PhotoRAG/commit/d7be4d480d4127a855b00a9f849636639ce7471d))
* add PhotoQualityIssue ORM model with cascade delete ([93c2d08](https://github.com/yaricp/PhotoRAG/commit/93c2d088b94fd11267a3d5885f2562da5238e92e))
* add PrivacyWarning component to ModelsPage and wizard StepModelConfig ([5aab5dd](https://github.com/yaricp/PhotoRAG/commit/5aab5dd05c4ae5aa0554ac16fa1ef5aef78a04e5))
* add pure quality detection functions with tests ([33a5d70](https://github.com/yaricp/PhotoRAG/commit/33a5d70b59469684c8acadf3ece357c9cf3ae596))
* add quality detection tasks and wire into pipeline phases 1 and 3 ([d35b19c](https://github.com/yaricp/PhotoRAG/commit/d35b19c9dcc106ca446b470b753545a0235c3422))
* add quality issue DB service functions ([9978a74](https://github.com/yaricp/PhotoRAG/commit/9978a74860021408aba467c46630ce2b174a8beb))
* add something new ([a97b254](https://github.com/yaricp/PhotoRAG/commit/a97b2549c81aff32bdd6557d4ab07976b23c8f8c))
* add Uninstall help page; fix getting-started folder names ([c3fa81a](https://github.com/yaricp/PhotoRAG/commit/c3fa81a6c90c72feb1503a7b238277bda118ed8a))
* adopt superpowers workflow with automated security-review and test hooks ([cc64651](https://github.com/yaricp/PhotoRAG/commit/cc64651e9fbd01878eb495ed5bfe13f9fe78f3f5))
* agent file tools, settings/history API, photo selection, and undo ([a3a4ca3](https://github.com/yaricp/PhotoRAG/commit/a3a4ca3198ecf8d236d47829b4b5955e66d98ee1))
* agent-tools help page, cross-links, privacy warning, internal link support ([326282f](https://github.com/yaricp/PhotoRAG/commit/326282f3aed80413ccbc51f67857788cde3c02a2))
* align semantic pipeline with Nomic-AI embedder and bootstrap (48/48 Green) ([94e50e7](https://github.com/yaricp/PhotoRAG/commit/94e50e731e9ba203a1aa874f8bd4f9053f19ba5e))
* complete archive-as-move-and-hide implementation ([9057bad](https://github.com/yaricp/PhotoRAG/commit/9057bad626f328af6b109196427abf969dcc6755))
* ConfirmModal for all destructive actions, sticky chat toolbar, section-level exact-dup delete ([29db430](https://github.com/yaricp/PhotoRAG/commit/29db430d7bdab688a2948b56adeef9b23f730da4))
* create Photo database model with pgvector mapping ([250d888](https://github.com/yaricp/PhotoRAG/commit/250d888de4deb6e01f49bbae2ea28fb555c872ee))
* DuplicatesPage redesign, Garbage 'not garbage' button, ChatPage bulk actions ([7dd4c41](https://github.com/yaricp/PhotoRAG/commit/7dd4c417eca0dc6f89aa125babe04749ced133f0))
* eager model loading with live status on Models page ([ab7c6f5](https://github.com/yaricp/PhotoRAG/commit/ab7c6f51c110f6994f4254ae956972e55b9c33f1))
* fix all frontend test failures and add full i18n (EN/RU/ES) across all pages ([4bf3164](https://github.com/yaricp/PhotoRAG/commit/4bf31640fc6d6f227883765e5f35b4348a67f650))
* full i18n pass — Header, Duplicates, Trash, Folders, Models, Prompts pages ([b3a0fb7](https://github.com/yaricp/PhotoRAG/commit/b3a0fb74f6a048766941fc5be195f025f692fb9f))
* garbage detection system, gallery actions, and quality check improvements ([6f94eaf](https://github.com/yaricp/PhotoRAG/commit/6f94eaffb5cf77fa8e78eab760620c6fc206b22d))
* Help page content updates and two new topics (en/ru/es) ([fad732b](https://github.com/yaricp/PhotoRAG/commit/fad732b15b61f204b5f5913edb563d15a0701a51))
* i18n — FolderSelector button, Prompts group/title/description labels; restore page &lt;h1&gt; headings ([c10141a](https://github.com/yaricp/PhotoRAG/commit/c10141a45a1e91fb0a34893ac0520819872cef45))
* i18n — TemplateTagsPage, TemplateCategoriesPage; fix ru photoDetail.trash label ([67d8d41](https://github.com/yaricp/PhotoRAG/commit/67d8d4150ba3986a9add5839c8bcb4f1cb4745a9))
* i18n phase 8.9 — NSIS installer language selector + bootstrap reader ([df13d44](https://github.com/yaricp/PhotoRAG/commit/df13d44490bf8e89556cf17dd2bf2d76e123e81b))
* i18n phases 8.1–8.4 — backend multilingual foundation (TDD) ([ff2535c](https://github.com/yaricp/PhotoRAG/commit/ff2535c2baa3673af0240ebe2e7421488607c027))
* i18n phases 8.5–8.8 — full frontend multilingual support (EN/RU/ES) ([41ce93d](https://github.com/yaricp/PhotoRAG/commit/41ce93de1cc33aa6e371a23b43697fe90fd9c2f2))
* implement 100% test coverage for db_service.py (34/34 Green) ([8cced29](https://github.com/yaricp/PhotoRAG/commit/8cced29afcb223c2c338b3684664efbab2d8ede7))
* implement agentic conversational photo assistant ([f843327](https://github.com/yaricp/PhotoRAG/commit/f8433279be6c43b5a0ef6d83b5379114b013ac3a))
* implement asynchronous folder scanning and progress tracking ([fd0a8a3](https://github.com/yaricp/PhotoRAG/commit/fd0a8a3121c427eec5a80a693b40cb55d213d146))
* implement atomic ID-based ingestion to prevent race conditions ([2b46e52](https://github.com/yaricp/PhotoRAG/commit/2b46e52c78d3f95093164c31d76f97b6c311dcfb))
* implement centralized JSON prompt abstraction layer ([76f3135](https://github.com/yaricp/PhotoRAG/commit/76f31355a8650c428a40e3624a7499260561f901))
* implement comprehensive individual and relational model tests (31/31 Green) ([5c67f7e](https://github.com/yaricp/PhotoRAG/commit/5c67f7e02fbc814e522e28405b22b383746cbe2b))
* implement document intelligence chain and prompt externalization (56/56 Green) ([1d4cbb3](https://github.com/yaricp/PhotoRAG/commit/1d4cbb37a6e86aa04412b46670bbcdba21f3bed7))
* implement dynamic AI model configuration ([ffd5389](https://github.com/yaricp/PhotoRAG/commit/ffd538916d7800c45a372afdb6ce1b7d8e41f9e4))
* implement hierarchical auto-categorization with scored relationships (42/42 Green) ([0e9d706](https://github.com/yaricp/PhotoRAG/commit/0e9d706d3d81015bf52d1d5eb6d190087ccc66d2))
* implement high-fidelity captured_at (EXIF) vs file_created_at (FS) separation ([feb9824](https://github.com/yaricp/PhotoRAG/commit/feb9824f11761f5e28aa105bb03a135be197c861))
* implement OpenCLIP and Qwen2-VL wrappers with prompt integration ([9b95b4a](https://github.com/yaricp/PhotoRAG/commit/9b95b4a4b7eb379c0749097b15c7592cd1132ad2))
* implement precise file hashing for Tier 1 ingestion ([a3668f3](https://github.com/yaricp/PhotoRAG/commit/a3668f3a89498b39b4aa19c460173b5b7af963a4))
* implement real Qwen2-VL vision narrative engine (52/52 Green) ([bc4d22e](https://github.com/yaricp/PhotoRAG/commit/bc4d22e032b2e2f084e1a5c7f83cefcf3f256ef9))
* implement reverse geocoding to resolve city/country names (45/45 Green) ([af154dc](https://github.com/yaricp/PhotoRAG/commit/af154dc9da55ca848dd827f778cf50f155fc3717))
* implement robust PyTesseract OCR extraction logic ([768fe0b](https://github.com/yaricp/PhotoRAG/commit/768fe0ba77b4da4b78feb53756d1056a537fc82c))
* implement semantic synthesis and narrative vectorization (48/48 Green) ([dbb245a](https://github.com/yaricp/PhotoRAG/commit/dbb245abade3ebc8917d35e661c5a2fab8584d2c))
* implement vectorized zero-shot CLIP classification with Open Images vocabulary (38/38 Green) ([b53ed99](https://github.com/yaricp/PhotoRAG/commit/b53ed99594f1c40d35d45db4fc40d9bb7ae707cc))
* implement verified parallel ingestion pipeline with TDD ([b2a1fa6](https://github.com/yaricp/PhotoRAG/commit/b2a1fa69186c7ecd8987ba0b94e20a502ede98c3))
* implement Warm-Worker Registry for high-performance AI throughput (51/51 Green) ([cc25ec3](https://github.com/yaricp/PhotoRAG/commit/cc25ec3ba96d09294226a84813f89c2d0a8c940e))
* initialize backend langgraph orchestrator logic ([be8b5e7](https://github.com/yaricp/PhotoRAG/commit/be8b5e7c641e71025144e7c722b7b1da2ab4d165))
* initialize FastAPI application and watcher endpoints ([fdb4335](https://github.com/yaricp/PhotoRAG/commit/fdb4335369955b09bdaf67f6b7386ab79e7d868d))
* initialize huey sqlite multiprocessing queue ([8560ae2](https://github.com/yaricp/PhotoRAG/commit/8560ae2d5e52886997ece986a807ec3b3bc6601c))
* initialize langchain factory dependencies ([43991d4](https://github.com/yaricp/PhotoRAG/commit/43991d4023b44011c50d24d55d695662d022d8e6))
* initialize SQLAlchemy database connections ([d233435](https://github.com/yaricp/PhotoRAG/commit/d23343581aaa44563835229fba84c0f34debaa96))
* initialize vector embedding abstractions ([e2ed15e](https://github.com/yaricp/PhotoRAG/commit/e2ed15ec93c82d552fa78fd857bc3723ecd046fe))
* **license:** add NLLB-200 CC BY-NC 4.0 warning to Models help page and wizard locales ([9b7f019](https://github.com/yaricp/PhotoRAG/commit/9b7f0199d0ef7e69e2c1b5938c82f19917bdc42f))
* **linux:** add build-linux.sh — mirrors build-mac.sh and build-win.sh ([03a679e](https://github.com/yaricp/PhotoRAG/commit/03a679e8f8e61a7f432e9fcbbb4671cb09e701b8))
* **linux:** GREEN — build-linux.yml CI/CD workflow ([b1fc0e1](https://github.com/yaricp/PhotoRAG/commit/b1fc0e1330cd017757fa6dac8c4d11b117091c13))
* **linux:** GREEN — electron-builder AppImage target + dist:linux npm scripts ([ee5271d](https://github.com/yaricp/PhotoRAG/commit/ee5271db414f9fe037730fb28a14a36e1a51e384))
* **linux:** GREEN — extract buildInstallArgs, add Linux CPU torch, download script ([8a17953](https://github.com/yaricp/PhotoRAG/commit/8a1795382176bcddf2f4b5ef9db70c7c763b952a))
* **linux:** GREEN — test-bundle-linux.sh structural assertions ([7c4d9fa](https://github.com/yaricp/PhotoRAG/commit/7c4d9faf4d6939700578840e721656f46b45eae5))
* migrate OCR to EasyOCR, restructure pipeline phases, and add E2E tests ([04242ed](https://github.com/yaricp/PhotoRAG/commit/04242ed6a8bd0865d3adc714865e900c07dad9e6))
* model config wizard step, translation fixes, embedding auto-rebuild, reindex banner ([b2bc7f4](https://github.com/yaricp/PhotoRAG/commit/b2bc7f43c6f6e3076e970b09c24c38a531792631))
* model name suggestion chips on ModelsPage ([6a1112e](https://github.com/yaricp/PhotoRAG/commit/6a1112ee7386a71da0c689446ac4784701b879e4))
* **multiarch:** add 'System Requirements' help page (19th topic) ([d64af27](https://github.com/yaricp/PhotoRAG/commit/d64af2781c8bc4dbddb31c683ef7843cd3e4f1b3))
* **multiarch:** add ARM64 CI jobs for Linux and Windows ([9f2a239](https://github.com/yaricp/PhotoRAG/commit/9f2a239c2424d0de127d6be04e2cacc0762a3801))
* **multiarch:** add build-linux-arm64.sh and build-win-arm64.sh ([5b18665](https://github.com/yaricp/PhotoRAG/commit/5b18665f7e3a0d3ef831910cf577882623920b09))
* **multiarch:** arch-aware Python download scripts ([9badf10](https://github.com/yaricp/PhotoRAG/commit/9badf10b1f31d6903f56e8ea3c31d6dab55ba56d))
* **multiarch:** arm64 npm scripts + NSIS no-root fix + artifact names ([772077f](https://github.com/yaricp/PhotoRAG/commit/772077f1d5fd8d527c848ea2ca725d4f2e5650b5))
* normalize vision descriptions before embedding and wire system prompt ([a3d84e7](https://github.com/yaricp/PhotoRAG/commit/a3d84e737cc25c42188b597342f385a3b54c3bb2))
* persist chat conversation across page navigation ([05b8c11](https://github.com/yaricp/PhotoRAG/commit/05b8c11b0a6160343b770e2c818d6a9a112fe2fa))
* persist gallery page-size selection across navigation and restarts ([9f29847](https://github.com/yaricp/PhotoRAG/commit/9f298477fc5bedfa41f4ccf3a219032d43aab784))
* persist SearchPage state across navigation ([693acb8](https://github.com/yaricp/PhotoRAG/commit/693acb86de637e5a65dc353be0d9accc6ae32b6e))
* Phase 1 — data directory migration for macOS installer ([e617abf](https://github.com/yaricp/PhotoRAG/commit/e617abf4a9520d09e6de2027257e19ce808d7757))
* Phase 10 — prompts table with live editing UI ([2b17820](https://github.com/yaricp/PhotoRAG/commit/2b17820294f1c7c8e0a6a291d7708a36a4194b67))
* Phase 11 — re-index search button and agent pipeline tools ([eebdecb](https://github.com/yaricp/PhotoRAG/commit/eebdecbcf795e1456da4135dfd5e09fcced71079))
* Phase 2 — backend lifecycle management in Electron ([e2de774](https://github.com/yaricp/PhotoRAG/commit/e2de7741a7947b68638d2a751d70ac812a88405c))
* Phase 3 — bundle Python + backend in Electron build ([7747556](https://github.com/yaricp/PhotoRAG/commit/7747556d5ef1b866dc4a90df4e001d0ce34676e9))
* Phase 4 — First-Run Setup Wizard ([4382fa1](https://github.com/yaricp/PhotoRAG/commit/4382fa14647d4d58e8363cbb760945f3f9d1f564))
* Phase 5 — Tesseract detection banner ([f1c7f8e](https://github.com/yaricp/PhotoRAG/commit/f1c7f8e2c5b46547872545341eb974d8ab9616fa))
* Phase 7.2 — unified modal-based filtering with date support ([0ac3191](https://github.com/yaricp/PhotoRAG/commit/0ac31913731338f7545aa49cf949fee026689391))
* Phase 8 — 14 new agent tools, improved docstrings, and 48 new tests ([6c00058](https://github.com/yaricp/PhotoRAG/commit/6c00058d8a141b41be389358271b28bc1561d275))
* Phase 8.10 — i18n integration and e2e tests ([23e38ba](https://github.com/yaricp/PhotoRAG/commit/23e38ba199b4356d19e7260ee285b0745418279f))
* Phases 6 & 7 — DMG polish and CI pipeline ([4711b58](https://github.com/yaricp/PhotoRAG/commit/4711b58c70b33a8213ed960841c8b3b2c52358b8))
* pipeline warning banner for unconfigured models ([a73474a](https://github.com/yaricp/PhotoRAG/commit/a73474a3f23871a43abf1b3a6c4c1cc6aee0290d))
* remote embedding support, per-model similarity threshold, and LangGraph crash fix ([6a37a0f](https://github.com/yaricp/PhotoRAG/commit/6a37a0f24ba80c4d95d5ea6eca35dd300ca2bc46))
* setup environment configuration loading ([8d6bbac](https://github.com/yaricp/PhotoRAG/commit/8d6bbac2ca3241841cb1c5de490f0d7567f5e17c))
* SetupWizard model download fixes + i18n improvements ([fb73f4a](https://github.com/yaricp/PhotoRAG/commit/fb73f4a2b012a7d01c2752d2c05bc510d7295cbc))
* stabilize backend with 100% test coverage and robust model bootstrapping ([b8c3786](https://github.com/yaricp/PhotoRAG/commit/b8c3786c10b9dc83b3502c0a3408e86b7db511b1))
* template tags & categories — DB-backed CLIP vocabulary with CRUD API and UI ([2684116](https://github.com/yaricp/PhotoRAG/commit/26841162c2a4dc186a8fc01a308f43b0395914fa))
* translate StepModelConfig wizard step — was 100% hardcoded English ([209e9d6](https://github.com/yaricp/PhotoRAG/commit/209e9d6c7ef2bc59bc43c31adca0a7f8f863cd82))
* UI polish — select-all exact dups, garbage counts, folder button, models page style ([8c66b32](https://github.com/yaricp/PhotoRAG/commit/8c66b32ed1a3b79c7313f27e669aeb5b4a07e2d3))
* universal photo card, edit page, search with distances, UX polish ([374f773](https://github.com/yaricp/PhotoRAG/commit/374f773b94cb7ccb0440617926a48a37e4a67db9))
* universal remote model support for vision, OCR, translation, and CLIP (Phase 9) ([6465428](https://github.com/yaricp/PhotoRAG/commit/6465428aef360546d4b36b470a0e9e46de6766cc))
* widen StepModelConfig to 1100px and add app icon to wizard ([e346fae](https://github.com/yaricp/PhotoRAG/commit/e346faed47f32311f7c1f29588a17095a5d4591e))
* Windows x64 NSIS installer — full implementation ([08cfdd6](https://github.com/yaricp/PhotoRAG/commit/08cfdd6fec99a9b6a20b71fc49587ac6b4561942))
* wire background workers and directory observer to FastAPI lifecycle ([5824c25](https://github.com/yaricp/PhotoRAG/commit/5824c257a0d98d22a2b3137e74628695b87d26fb))


### Bug Fixes

* add singleArchFiles for bundled Python in universal DMG build ([f34585a](https://github.com/yaricp/PhotoRAG/commit/f34585a06560fe0928c74607651025683291c47d))
* apply crypto polyfill to electron-vite build ([6c7337e](https://github.com/yaricp/PhotoRAG/commit/6c7337ee5ddf48a3b402f2e2abf3fa1c534ac8d6))
* auto-heal corrupted LangGraph checkpoint on dangling tool_calls (500 fix) ([f565587](https://github.com/yaricp/PhotoRAG/commit/f5655875c2cc9c212612be2da28093f93140fc9b))
* chat_ready=true immediately when chat model is remote ([f286b5d](https://github.com/yaricp/PhotoRAG/commit/f286b5d4a0da196b824d4f8b40e8a880964c22d8))
* **ci:** fix e2e webServer command and release-please permissions ([a12fe1f](https://github.com/yaricp/PhotoRAG/commit/a12fe1fb6b82e8fe24f184d7c5a83a452156fe1d))
* **ci:** resolve merge conflicts keeping dev fixes ([1613091](https://github.com/yaricp/PhotoRAG/commit/1613091b22e474505a42cc6578544f2229c1dd21))
* **ci:** resolve three CI failures ([b303755](https://github.com/yaricp/PhotoRAG/commit/b303755bf783f9b3759da8b7d7aee1bf53b467d6))
* correct Gemini 1.5 model names and surface model-not-found errors ([9f71871](https://github.com/yaricp/PhotoRAG/commit/9f718711fd93bd49c5b44f536644eee8507d6bbd))
* correct getting-started example — watchers/scan instead of Processing 'Run' ([7e81076](https://github.com/yaricp/PhotoRAG/commit/7e810763c5eb0d7af31a86be5ce1198836eec92d))
* correct startup flow so packaged app opens ([a0d0b0d](https://github.com/yaricp/PhotoRAG/commit/a0d0b0d796338f97c6ce8204b575cad4bc2c88d5))
* duplicate photos in semantic search results ([192a019](https://github.com/yaricp/PhotoRAG/commit/192a0191f24ee122e985348ed782543fe6c49841))
* **e2e:** fix Settings page test routing and electronAPI mock ([3112811](https://github.com/yaricp/PhotoRAG/commit/31128117b83bc52268dbc1822c21a46cf40f3c72))
* **e2e:** fix test selectors and wizard flow to match actual UI ([6eed404](https://github.com/yaricp/PhotoRAG/commit/6eed40406249bf3357d7262d496dfbdbba70019d))
* eliminate SQLite 'database is locked' errors under concurrent load ([6308f16](https://github.com/yaricp/PhotoRAG/commit/6308f168e465a85cc9ef469c50ee25ec06118293))
* eliminate SQLite write-lock contention under concurrent Huey workers ([ced56ab](https://github.com/yaricp/PhotoRAG/commit/ced56ab2a8b55fdd8f4133cdb10928136e6f359b))
* enable text selection in help article content ([8f5b50f](https://github.com/yaricp/PhotoRAG/commit/8f5b50f3150ce84b9c7404deb9312c8c4037f3ad))
* enforce pure JSON output for all photo-returning tools ([16a8c02](https://github.com/yaricp/PhotoRAG/commit/16a8c026dc502d0f7b7f96104de2f81bd4eea23e))
* force disable=False in tqdm patch so self.n increments in subprocess ([36dc3a1](https://github.com/yaricp/PhotoRAG/commit/36dc3a126628b853cad4dfc657078aa9b7af005b))
* handle null thread_id from stale persisted store (422 fix) ([ec26888](https://github.com/yaricp/PhotoRAG/commit/ec268888fcf5db8d994f9cb7205fb2330d5cc1e6))
* Help page dark theme colors and height overflow ([4953d74](https://github.com/yaricp/PhotoRAG/commit/4953d7459c6c04f241573ef7afd10c5c1fbf5c41))
* initialise DB schema before spawning backend in integration test ([083977b](https://github.com/yaricp/PhotoRAG/commit/083977b677d1fba6383ec92434c80d966ab1f831))
* keep garbage count badges in sync with card removals ([614002f](https://github.com/yaricp/PhotoRAG/commit/614002fe7323fe556d8a0ee3d05e2acc373b2ee5))
* **linux:** skip ELF execution check when cross-compiling on macOS ([d0a325e](https://github.com/yaricp/PhotoRAG/commit/d0a325e3321460763e099425bd8d5e6ae78a9ae8))
* load renderer from out/renderer/index.html not dist/ ([baaad9d](https://github.com/yaricp/PhotoRAG/commit/baaad9d1d364e89a8948259d6c6c2c2593e01690))
* make all frontend and backend tests pass in CI/CD ([5365eb5](https://github.com/yaricp/PhotoRAG/commit/5365eb5b39044fde354a850001f9637be0107d5b))
* **nsis:** replace removed requestExecutionLevel with allowElevation: false ([5bc1d54](https://github.com/yaricp/PhotoRAG/commit/5bc1d54f242a18d84998a31d4bdabca6810bd575))
* **nsis:** use BCP-47 locale codes in installerLanguages ([c2e8744](https://github.com/yaricp/PhotoRAG/commit/c2e8744375c4f882d5ea89bd960b3b12f1ba0694))
* persist Tesseract banner dismissal across restarts ([59f4c2a](https://github.com/yaricp/PhotoRAG/commit/59f4c2a402565f526fb35d7d4ec555ce4446b37c))
* persist wizard language selection so translations work after install ([4286d9a](https://github.com/yaricp/PhotoRAG/commit/4286d9af102f2b746f2ed75f59636010a8d3ea05))
* photo detail Back button returns to the originating page ([05230e2](https://github.com/yaricp/PhotoRAG/commit/05230e22c37c2d167b74364ecaf856bb190ffab0))
* photos not showing + macOS permission loop on other machines ([eb7d0ba](https://github.com/yaricp/PhotoRAG/commit/eb7d0ba66a01f797a2d18fc1a4badf30d585f3b5))
* preserve chat context photos when agent returns no new photos ([4d6610f](https://github.com/yaricp/PhotoRAG/commit/4d6610f1f133c6e120005a7131a06609efd0f5d2))
* properly ignore data folder with test photos in gitignore ([8724abd](https://github.com/yaricp/PhotoRAG/commit/8724abdd2108ddfb3e44e63dfce3f093f0bbcca4))
* read default_language from DB in translation task ([3e22e45](https://github.com/yaricp/PhotoRAG/commit/3e22e45fe78fd912b4f7f31c57615c7c9fe66cf3))
* real download progress in setup wizard (was stuck at 5%) ([56d481e](https://github.com/yaricp/PhotoRAG/commit/56d481eeb8dcf3e30c630b61116b17aa1cdb62b7))
* reduce model list max-height so Continue button stays visible ([1cd9574](https://github.com/yaricp/PhotoRAG/commit/1cd95749582bd8685d1a447b9291407681ff59b2))
* release SQLite write lock held during startup ([dde1b0c](https://github.com/yaricp/PhotoRAG/commit/dde1b0c617912527102e3a66f32b25b96a444d65))
* remove wal_checkpoint(TRUNCATE) on pool connection return ([a5a8a26](https://github.com/yaricp/PhotoRAG/commit/a5a8a26c883f0e1b9220e33e6a859ee16a894391))
* retry set_setting up to 3× on SQLite database-locked error ([fed6da9](https://github.com/yaricp/PhotoRAG/commit/fed6da9b3eb7cc980dcf9f1676154b0647b06780))
* seed default categories during DB init so CLIP worker starts clean ([bbaf814](https://github.com/yaricp/PhotoRAG/commit/bbaf814e1335bbc9c40abf6242241bf2d8dfea6a))
* set explicit DMG volume icon for macOS installer ([66c4838](https://github.com/yaricp/PhotoRAG/commit/66c4838a70a38e1b3b50e408cbdef5b89d2ed1ce))
* SettingsPage language change is immediate and survives DB errors ([d1f94b6](https://github.com/yaricp/PhotoRAG/commit/d1f94b65553df826bc08604512d80afdb00761fc))
* square icon (1024x1024) and add logo to app header ([55d0614](https://github.com/yaricp/PhotoRAG/commit/55d06143b167b640eeae8830765a94757463df9f))
* surface API errors as readable chat messages instead of 500 ([860084c](https://github.com/yaricp/PhotoRAG/commit/860084cf703d9d1a2a53012caa0a7301eeaf6b78))
* test infrastructure for phases 8.5–8.9 ([5dca6bf](https://github.com/yaricp/PhotoRAG/commit/5dca6bfa98bc03d5e1f3be8aa4c4dd7c97917401))
* test-integration.sh -- avoid multi-byte chars, init BACKEND_PID, export env vars ([df093d7](https://github.com/yaricp/PhotoRAG/commit/df093d78af46a8ce7a75ab245b0543764b29a531))
* test-integration.sh — install deps into venv before spawning backend ([491ef5c](https://github.com/yaricp/PhotoRAG/commit/491ef5c14f8fda6a2f38470f5517c2d7828e8cf5))
* test-integration.sh — set env vars before spawn, use full backend path ([aafd824](https://github.com/yaricp/PhotoRAG/commit/aafd824ebfdf110b2d1c2e07591ed5ce77c19f5c))
* true New Chat isolation via per-conversation UUID thread_id ([9b78424](https://github.com/yaricp/PhotoRAG/commit/9b78424b4f92e28a2a8429a152895febe4c6f152))
* uninstall help — clarify index is deleted, rescan required on reinstall ([c149696](https://github.com/yaricp/PhotoRAG/commit/c149696219b808941bdff258df942291c615cffc))
* use file=devnull in tqdm patch so self.n increments correctly ([61e3af3](https://github.com/yaricp/PhotoRAG/commit/61e3af39150107b2d67e9956348ea8344d054c32))
* use src.install functions in download script (src.download never existed) ([0ac5aeb](https://github.com/yaricp/PhotoRAG/commit/0ac5aebbe7b0977128ea3b504c2982f9614b7374))
* use x64ArchFiles (not singleArchFiles) for bundled Python ([55af3e7](https://github.com/yaricp/PhotoRAG/commit/55af3e72c8b02ac08aa183e373e415e1b5d65f2c))
* vision model cache mismatch and fake warm-up ([a85de19](https://github.com/yaricp/PhotoRAG/commit/a85de19cdcaf3af1f0c65b8e350c902af0aa240e))
* **windows:** eliminate black Python console window on startup ([ac01ec2](https://github.com/yaricp/PhotoRAG/commit/ac01ec28d7121df006efcfec50be6b1b381d3066))
* **windows:** surface backend startup errors with log file and pythonw fallback ([5212b23](https://github.com/yaricp/PhotoRAG/commit/5212b23e2aa1c0de7fade195ccc94335f2185117))
