# Ollama scene-description resize experiment

The design previously proposed 768 px for tags and categories, 1536 px for descriptions, and original resolution for OCR. No measured comparison was found alongside those budgets.

## Method

Apple M3, local Ollama 0.32.14, cached Qwen3-VL 2B Instruct. Three photos, evaluated against visually inspected references. Requests ran sequentially through localhost with the same English prompt, context 4096, temperature 0, seed 42 and output cap 128 tokens. The prompt asked for two or three sentences covering the main objects, actions and visible details without guessing. Inputs were EXIF-oriented, proportionally resized with Lanczos, and encoded as JPEG quality 90 for each run. Each image-size combination was measured once, in increasing size order. Times include any model loading and may benefit from cache reuse.

| Photo | Original | 768 px | 1024 px | 1280 px | 1536 px |
| --- | --- | ---: | ---: | ---: | ---: |
| A. Stairway, doorway and multilingual sign | 3060 × 4080 | 14.41 s / 1076 tokens | 13.71 s / 1076 | 14.83 s / 1240 | 21.52 s / 1768 |
| B. Laptop displaying disk utility | 3072 × 4096 | 14.29 s / 1076 | 14.96 s / 1076 | 15.78 s / 1240 | 22.79 s / 1768 |
| C. Tight animal close-up | 1078 × 1129 | 12.50 s / 1096 | 12.93 s / 1096 | 13.80 s / 1230 | 3.43 s / 1230* |

*The last two inputs for C had identical dimensions and JPEG content; they produced identical output. The final timing may reflect cached input and should not be counted as a resolution gain. All 12 requests returned text. One response (B at 1024) reached the output cap.

## Quality observations

- **A:** All sizes retained the stairs, dark door, sign and star lights. The two smallest inputs read the sign. Larger sizes added colored door panels, but introduced other unsupported details. The 1024 response inferred a location from the sign. The 1536 response mentioned a heart symbol unsupported by the reference.
- **B:** Every size recognized the laptop, disk utility and key disk information. Exact partition and free-space details varied. Some responses speculated about Windows or a video conference. No size was consistently best for fine text.
- **C:** Every size retained the close-up, dark fur, yellow eyes and visible teeth. The image has unusual cat-like eyes and a dog-like muzzle. All outputs called it a dog, so this sample cannot establish species accuracy. The 768 response also guessed a breed.

## Recommendation

Use 768 px as the first candidate for ordinary scene descriptions on this model. In this small set it consistently preserved the main scene. There was no consistent improvement at 1024–1536. On the two large photos, 1536 took roughly 50–60% longer than 768. Keep 1024 or 1280 as candidates for a detail-oriented setting if a broader benchmark shows a gain.

A separate earlier run used the original of B with a shorter prompt and a 64-token output cap. It took 79.47 s at context 16384 and 76.26 s at 4096. A 768 px copy took 11.45 s at 4096. That experiment isolated a large speed benefit from resizing but did not score quality.

These are descriptive observations from three photos and one run per size. Before changing the planned budget, validate against PhotoRAG's actual prompts on a broader set covering distant people, small objects, complex scenes and orientation. Benchmark tags, categories and OCR separately. Keep originals intact and exclude OCR from scene-description downscaling.

## Production prompts follow-up

The same local Qwen3-VL 2B model processed three labeled samples at 768, 1024 and 1536 px. Description and document detection used the shipped PhotoRAG prompts. Tags and categories used the shipped classification template with a short sample-specific candidate list, rather than the complete application vocabulary. Requests used context 4096, temperature 0, seed 42 and a 128-token limit. Each combination ran once, roles shared the same input in succession, and timing includes model loading or cache effects. All 36 requests returned responses.

| Sample | Long side | Description | Document answer / time | Tags | Categories |
| --- | ---: | ---: | --- | ---: | ---: |
| mountain portrait | 768 | 7.13 s | no / 0.09 s | 2.37 s | 2.09 s |
| mountain portrait | 1024 | 4.48 s | no / 0.09 s | 2.11 s | 2.12 s |
| mountain portrait | 1536 | 4.33 s | no / 0.10 s | 2.10 s | 2.10 s |
| cat indoors | 768 | 4.10 s | no / 0.09 s | 1.64 s | 2.13 s |
| cat indoors | 1024 | 4.10 s | no / 0.10 s | 1.70 s | 0.79 s |
| cat indoors | 1536 | 4.63 s | no / 0.09 s | 1.75 s | 1.79 s |
| plumbing diagram | 768 | 5.10 s | no / 0.09 s | 2.12 s | 0.82 s |
| plumbing diagram | 1024 | 4.88 s | no / 0.09 s | 2.13 s | 0.83 s |
| plumbing diagram | 1536 | 8.58 s | yes / 0.10 s | 2.33 s | 0.89 s |

- Descriptions preserved the main scene at 768 px. Larger inputs recovered the chocolate bar and the cat looking at the camera, while the 1536 px diagram was slower. The default for local Ollama scene descriptions stays at 768 px pending a broader repeatable comparison.
- Tagging was broadly stable across sizes. The mountain sample at 768 px returned output that did not parse as a complete JSON list. Some irrelevant categories persisted across sizes, and the middle size performed best for the cat sample. Keep the current 768 px classification budget and verify full-vocabulary accuracy separately.
- The two ordinary photos consistently returned no for document detection. The plumbing diagram returned yes only at 1536 px. Set local Ollama document detection to 1536 px. OCR continues at original resolution.
