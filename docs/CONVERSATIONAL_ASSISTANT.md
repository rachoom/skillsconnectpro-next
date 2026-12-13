# Conversational assistant

The conversational assistant is available at `/assistant` on the conversational preview branch or in local development. The microphone in the composer uses browser speech recognition to send one turn at a time. Replies are silent by default. The checkbox below the composer enables audio output for replies during the current visit. These turns use the same transcript and tools as typed chat. Continuous live voice requires `SCP_LIVE_ASSISTANT_ENABLED=true`. It requires a signed-in account, a Gemini Developer API key with access to `gemini-4-live`, and the usual Supabase configuration with the existing request and AI budget guards applied. Use staging credentials for the preview.

The app authenticates the user and reserves a portion of the platform AI allowance before issuing a single-use Gemini token. The token expires after two minutes. Issuing a token counts as one of three sessions in a rolling 24-hour window for the account or IP. The budget records a fixed R3 allowance per issued session. This accounting amount is separate from Google's actual bill. The browser streams audio directly over Gemini Live's WebSocket and displays a transcript for the current session. The microphone stops when the user ends the conversation or the connection closes.

Typed and browser speech turns share the same conversation route. Continuous voice shares the preparation, estimate and shortlist tools. Set `SCP_CONVERSATIONAL_ASSISTANT_ENABLED=false` in the deployment environment and redeploy to switch the preview back to guided tools.

Text and photo turns in the composer use Gemini 3.8 Flash. Live model calls require both a successful request-limit check and an AI budget reservation. If the staging database is paused or unreachable, the assistant identifies guided mode and the project form can still prepare a checklist using the written brief. Confirm staging is healthy before testing saving, actual matching or model-backed chat.

Chat stays in the open page. On **Review project request**, the brief and optional suburb go into a temporary same-tab draft with a 30-minute expiry. Intake consumes the draft on entry. The customer can edit it and must confirm sharing before submitting. A submitted project uses the existing private dashboard and project retention. The temporary draft excludes the transcript, photo bytes and account details collected in the intake form.

Sending a photo sends one compressed JPEG to Google's AI within the current request. Photo analysis uses a dedicated generation call and the existing budget guard. The app keeps no photo copy from chat and logs only operational failure stages and status codes. To include a photo on a project, the customer attaches it separately during intake. Confirm external AI processing and retention settings before any broad rollout.

## Tool integration map

| User action | Existing service | Rule for the assistant |
| --- | --- | --- |
| Ask how to join as a provider | `/join#provider-camera-assistant` | Explain the photo application and review process. |
| Describe a job and identify the likely trade | `services/marketplace/intakePolicy.js` | Available in the preview. Ask the user to clarify uncertain details. |
| Ask about a project photo | `/api/assistant/conversation` | Describe visible details and ask about the intended work. |
| Ask for a preliminary estimate | `/api/estimate` and `services/projectEstimate.ts` | Available in the preview. Share the preliminary materials and tools costs and labour hours, with assumptions. |
| Find local providers | `services/marketplace/providerCandidates.ts` | Apply the existing marketplace ranking with an exact trade and local-area requirement. Show only public profile information. |
| Create a project and invite matching providers | `/get-help` → `/api/projects/intake` | A review step shows the brief and collects consent. After submission the existing marketplace handles project creation, routing and dispatch. |
| Track a project | `/my-projects` | Show recent status labels from the user's own account and link to the authenticated dashboard. |
| Ask about applications, invitations and availability | `/assistant?intent=provider` | Check the signed-in provider application or active linked provider profile. Open the workspace to send a reply or save settings. Account lookup data is returned directly to the client. |

For the preview walkthrough, try “I need a bedroom painted in Brakpan,” answer a follow-up, and send one typed message from the same session. Confirm you hear a reply and see the words appear. End the session and check that the microphone indicator turns off. Reopen the page with microphone permission denied and confirm the guided request is accessible.
