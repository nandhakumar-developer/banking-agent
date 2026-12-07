# TMB AI Banking Assistant

A virtual banking assistant with a welcome page and a dedicated video call page for general banking questions about Tamilnad Mercantile Bank. It supports anonymous use and has no customer accounts, transaction handling, database, or application-side conversation storage.

## Run locally

Install Node.js 22.13 or later and pnpm 11. Copy `.env.example` to `.env.local` and generate a unique signing secret.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Select **Get Started** to open the video call page and connect. The welcome page and video call page can open before credentials are configured. In live mode, setup errors appear when a call is requested. Use localhost for local microphone testing and HTTPS for public deployments.

Keep `.env.local` out of source control. The Bey API key and signing secret are server-only. `MAX_CALL_DURATION_SECONDS` is fixed at 150. `INACTIVITY_TIMEOUT_SECONDS=15` and `INACTIVITY_GRACE_SECONDS=10` document the intended provider settings. They do not configure timed speech from the browser.

### Simulation

Set `AVATAR_MODE=demo` and provide a signing secret. Restart the server after environment changes. The simulation exercises microphone permission, connection, the call deadline, leaving the page, and a simulated completion about 20 seconds after connection. It sends no media to a provider and creates no billable room. Use `AVATAR_MODE=live` for the managed avatar. Live failures display an error.

## Prepare the managed agent

1. Open [Beyond Presence Studio](https://bey.studio/). Create a Managed Agent and choose an avatar and voice, or edit the existing agent intended for this demonstration. The custom LiveKit room API requires a Growth plan or higher. [Managed LiveKit room API](https://docs.bey.dev/api-reference/agent-integration/create-livekit-room)
2. Paste [the system prompt](config/agent-prompt.txt) into the agent’s instructions. Paste its exact greeting into the agent’s greeting field and use English for the transcript-based completion flow. Disable webcam vision for this audio-only experience.
3. Manage approved reference material in Beyond Presence Studio and attach it to the agent. Review dated and product-specific claims before publishing updates. [Beyond Presence knowledge base](https://docs.bey.dev/concepts/agents/knowledge-base)
4. Create an API key in Studio settings and set `BEY_API_KEY`. Copy the agent ID from the Studio agent details or the end of its `bey.chat/<agent-id>` share link. The official List Agents API also returns its ID. Set `BEY_AGENT_ID`. [Studio documentation](https://docs.bey.dev/concepts/studio) · [List Agents](https://docs.bey.dev/api-reference/agents/list-agents)
5. Set the agent’s maximum duration to **3 minutes** in Studio or update the existing agent with the documented `PATCH /v1/agents/{id}` and body `{"max_session_length_minutes":3}`. The field accepts whole minutes only. The browser enforces the 150-second deadline. [Update Agent](https://docs.bey.dev/api-reference/agents/update-agent)
6. Beyond Presence documents a managed-agent feature that checks on inactive users and can close the conversation. Ask the provider to enable it for this agent and confirm whether your account supports separate **15-second wait** and **10-second grace** settings, waiting only while the agent expects input. If available, set the reminder text to “Are you still there? Is there anything else I can help you with?” The public API does not document those controls. The app leaves that reminder to the provider and makes no claim about the precise timing until the configured agent is verified. [Beyond Presence session duration](https://docs.bey.dev/production/concurrency#session-duration)

### Verify the live avatar

Start on a fresh tab and confirm no microphone prompt or room creation occurs when the page opens. Select **Get Started** and grant microphone access. Confirm the real avatar replaces the branded screen after video begins, hears a banking question, and answers audibly. Select the TMB logo to return to the welcome page, and check that the browser releases the mic. If autoplay is blocked, use **Enable audio**.

In separate fresh visits, verify a resolved conversation, the inactivity behavior configured with Bey, and the full deadline. For the completion check, say “No, thank you” after the follow-up question. Confirm the complete farewell plays before returning to the welcome page. Say “No, I meant a current account” as a control case. Verify the conversation status and usage in Studio after disconnecting. Test a brief network interruption to confirm reconnecting resumes the same call or ends it without creating a second room.

The implementation requires a deployed agent, valid credentials and eligible plan access for live verification. Simulation checks alone do not verify provider behavior.

## Call lifecycle

- **Start.** The browser requests the microphone only after the visitor clicks **Get Started**. The same-origin start handler uses the documented Bey room endpoint with the server API key and agent ID. It returns the room connection credentials and absolute session timestamps. LiveKit loads on demand and media goes directly between the browser and the managed infrastructure.
- **Timing.** The server anchors the 150-second deadline to room issuance or an earlier `started_at` supplied by Bey. The browser uses an absolute monotonic deadline with a wall-clock check for suspend and accounts conservatively for the start request’s transit time. Setup can use some of the 150 seconds. Reconnects retain the original deadline. The browser releases the mic and disconnects at expiry whenever its JavaScript is running. If the browser is suspended or crashes, the provider ceiling also applies.
- **Resolved conversations.** The browser accepts the documented LiveKit final transcription stream and legacy final-transcript event. It requires explicit completion intent or a matching response to the follow-up, the configured farewell, and a speech-to-listening transition or the end of detected avatar audio. It only uses these signals if the managed room actually delivers them. The application does not retain transcript data after disconnection. Room or agent disconnect also ends the call. Beyond Presence documents a `call_ended` webhook with transcripts, which this demo does not subscribe to. [LiveKit transcriptions](https://docs.livekit.io/agents/multimodality/text/) · [LiveKit agent state](https://docs.livekit.io/frontends/build/agent-state/) · [Bey webhook events](https://docs.bey.dev/concepts/agents/webhook-events)
- **End.** Leaving the call page stops local media, including when permission or room creation is pending. The API end handler checks the session against a signed, HttpOnly browser cookie and acknowledges valid calls idempotently. Bey documents leaving the LiveKit room as ending a managed conversation and has no public forced-end endpoint for managed rooms. If the provider has not observed departure, the remote session may continue to its configured timeout. Billing at exactly 150 seconds is unverified. [Bey concurrency and session duration](https://docs.bey.dev/production/concurrency#session-duration)
- **Repeat calls.** Each selection of **Get Started** creates a visit ID. The browser starts at most one call per selection, and the server rejects duplicate visit IDs. Returning to the welcome page and selecting **Get Started** starts a new visit.

## Privacy and launch controls

- The site has no customer information fields and requests microphone access only. The application does not store recordings or transcripts. Beyond Presence processes the audio and may retain conversation data according to the account settings. Review recordings, transcripts, retention and subprocessors with your organization and Beyond Presence before launch. Beyond Presence documents Enterprise Zero Data Retention on request. Disable any recording options you do not need and verify the effective account policy. [Provider privacy documentation](https://docs.bey.dev/production/privacy)
- AI answers may contain errors. Prompt and knowledge-base restrictions do not guarantee security or factual accuracy. The demo accepts only general questions. For current rates, fees, policies, eligibility, and official service details, refer to the [official TMB website](https://www.tmb.in/).
- The start handler checks request origin and has a small per-instance rate limit. Before exposing live mode publicly, add a Vercel Firewall rate-limit rule for `POST /api/call/start`, keyed by source IP where supported. A starting threshold is five requests per minute per IP. Configure Bey usage and concurrency limits, and confirm whether paid overages are enabled. App-level limits do not provide a distributed quota. [Vercel WAF rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules) · [Bey usage limits](https://docs.bey.dev/production/concurrency)

## Deploy to Vercel

Import the repository as a Next.js project. Select Node.js 24 and set `ENABLE_EXPERIMENTAL_COREPACK=1` in the Vercel project to use the pnpm version pinned in `package.json`. Set the values from `.env.example` for the deployment environment and deploy. Vercel runs the App Router and route handlers on the same origin. Use the production HTTPS URL to test microphone access and the deployed call flow. The build requires no Bey API calls. [Vercel Corepack setup](https://vercel.com/docs/builds/configure-a-build#corepack)

```sh
pnpm lint
pnpm typecheck
pnpm build
```
