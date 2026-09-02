# Vyoma challenged-booking film

This workflow records two isolated, live Vyoma branches side by side. Both lanes create the same Tokyo mission, execute the same bounded agents, persist the same typed handoffs, record the same traveler authority, build the same corrupted-handoff case, and rewrite the same provider-held case file.

- **Left — `main`:** the provider saves a new revision and a fresh internally valid hash.
- **Right — `weilliptic`:** live TCrypt protects sensitive traveler fields, Cerebrum holds for the traveler’s remedy decision, and a finalized receipt preserves the original commitment so the rewritten case becomes a visible mismatch.

The recording scripts use real browser interactions and assert branch parity, receipt isolation, TCrypt round-trip verification, the Cerebrum traveler checkpoint, finalized receipt evidence, and the final tamper verdict before keeping the raw footage.

The edit follows the Apta challenged-decision production model. It prepares the identical travel workflow in unrecorded browser contexts, then opens the film directly on the traveler-publisher dispute. Seven deliberate scenes hold on the traveler claim, authority reconstruction, altered handoff, challenged ticket, conventional custody boundary, protected fields and human remedy, receipt identity, and the final divergence. The application occupies the full frame beneath restrained lane headers; the only editorial statement appears during the closing receipt-verification hold. Earlier Vyoma videos remain untouched in their existing output directories.

## Run isolated branches

Use separate worktrees and local D1 state. The conventional process must not receive any Weilliptic variables.

```bash
git worktree add /path/to/vyoma-main main

cd /path/to/vyoma-main
npm ci
npm run dev -- --host 127.0.0.1 --port 4420

cd /path/to/vyoma-weilliptic
npm ci
WEILLIPTIC_ACCOUNT_EXPORT="$(cat /Users/anandr/Downloads/Vistara-Wallets/Manu-EngineeringDirector-Vistara.wc)" \
WEILLIPTIC_SENTINEL_URL=https://sentinel.weilliptic.ai \
WEILLIPTIC_AUDITOR_CONTRACT_ID=aaaaaa4rintgvrrdsjkz4funp535bni4k4oiapl4fdkekimmal5zxmmu6y \
WEILLIPTIC_TCRYPT_CONTRACT_ID=aaaaaayu6vicbqephwgh3or7mflnhj44tl3dzyrot32lt5da7fpsyyach4 \
WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID=aaaaaa3kgqxr273qckfuyu25vyuznfeisf7ps44fq5otvrvbjggku23iry \
WEILLIPTIC_CEREBRUM_NAMESPACE=vyoma-recourse-v3 \
npm run dev -- --host 127.0.0.1 --port 4421
```

The wallet file remains outside Git and its contents must never be printed or recorded.

## Verify, record, narrate, and render

```bash
cd scripts/video
npm ci
npm run preflight
npm run record -- ../../outputs/videos/vyoma-challenged-booking-2026-09-01
cd ../..
DEEPGRAM_API_KEY='set in the current shell only' node scripts/video/synthesize-deepgram-narration.mjs
scripts/video/render-dual-recourse.sh
scripts/video/verify-rendered-video.sh outputs/videos/vyoma-challenged-booking-2026-09-01/Vyoma-Challenged-Booking-Conventional-vs-Weilliptic-HD.mp4
```

The approved narration path uses the same Deepgram `aura-2-jupiter-en` voice as the Apta challenged-decision film. Keep the API key outside Git. The local speech helper remains available only for rough timing checks and is not the master-film voice. Set `CHROME_EXECUTABLE` or `VYOMA_FFMPEG_BIN` to override local media tools. Generated raw recordings, audio, posters, contact sheets, and MP4 files stay under ignored `outputs/videos/`.

## Proof boundary

The film describes only finalized chain evidence as immutable. A receipt establishes a testable commitment, actor identity, sequence, and integrity result; it does not independently prove every source fact, decide liability, or compel a remedy. The Weilliptic proof card exposes the real receipt ticket, subject commitment, block, and batch. TCrypt protects selected inter-agent fields, Cerebrum persists the traveler’s remedy decision, and the Auditor records the independent receipt. Platform explanations belong in narration and the restrained video frame; the recorded product UI remains a realistic recourse workbench.

## Companion film: live execution and public receipt verification

The approved challenged-booking master remains unchanged. The separately titled companion film adds technical proof without turning the executive story into a developer walkthrough:

1. Start a new mission through the application UI, show the completed specialist agents and typed handoffs briefly, then reload the page to prove the mission is server-persisted.
2. Build the live recourse case and require successful TCrypt round trips, a Cerebrum traveler checkpoint, and a finalized Auditor receipt.
3. Resolve that receipt to its public Weilliptic transaction and query the exact transaction through Sentinel. Compare its block, batch, wallet, subject commitment, and committed operator-case hash with the live Vyoma case.
4. Rewrite the provider-held record through Vyoma, query the same public transaction again, and require a mismatch between the unchanged receipt commitment and the altered provider record.

Run the Weilliptic branch on port `4461` with the designated wallet and the contracts above, then:

```bash
node scripts/video/record-live-proof.mjs --phase execution
vhs scripts/video/terminal-verify-match.tape
node scripts/video/record-live-proof.mjs --phase tamper
vhs scripts/video/terminal-verify-mismatch.tape
DEEPGRAM_API_KEY='set in the current shell only' node scripts/video/synthesize-deepgram-narration.mjs \
  scripts/video/vyoma-live-proof-narration.txt \
  outputs/videos/vyoma-live-proof-2026-09-02/narration-deepgram-jupiter.mp3
scripts/video/render-live-proof.sh
scripts/video/verify-rendered-video.sh \
  outputs/videos/vyoma-live-proof-2026-09-02/Vyoma-Live-Execution-and-Public-Receipt-Verification-HD.mp4
```

The verification command reads the current case from Vyoma but retrieves the receipt transaction from `https://sentinel.weilliptic.ai/rest`. It stores only public proof metadata in the ignored output directory and never prints or records wallet contents.

### Companion proof film v2: visual cold open

Version 2 preserves the v1 film and all of its sources. It removes the spoken “companion film” framing and opens directly on the working application. Four seconds of live execution precede the first narration; the viewer sees the mandate and agent activity before hearing any interpretation. The remaining proof still culminates in the same independent receipt being checked before and after the provider-owned record changes.

```sh
scripts/video/prepare-live-proof-v2-narration.sh
scripts/video/render-live-proof-v2.sh
```

The v2 artifacts are written to `outputs/videos/vyoma-live-proof-v2-2026-09-02/`; no v1 media or source file is overwritten.

### Companion proof film v3: immediate clean narration

Version 3 preserves v1 and v2. It starts the voice-over on the first frame with the complete sentence “We begin with a real travel mandate.” The renderer trims the explanatory v1 opening directly from the clean narration master during the final encode. It does not create an intermediate compressed narration track or insert an artificial silent lead-in.

```sh
scripts/video/render-live-proof-v3.sh
```

The v3 artifacts are written to `outputs/videos/vyoma-live-proof-v3-2026-09-02/`; no earlier media or source file is overwritten.
