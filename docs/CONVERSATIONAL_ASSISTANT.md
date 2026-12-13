# Conversational assistant

The conversational assistant is available at `/assistant` on the conversational preview branch or in local development. The microphone in the composer uses browser speech recognition to send one turn at a time. Replies are silent by default. The checkbox below the composer enables audio output for replies during the current visit. These turns use the same transcript and tools as typed chat. Continuous live voice requires `SCP_LIVE_ASSISTANT_ENABLED=true`. It requires a signed-in account, a Gemini Developer API key with access to `gemini-4-live`, and the usual Supabase configuration with the existing request and AI budget guards applied. Use staging credentials for the preview.

The app authenticates the user and reserves a portion of the platform AI allowance before issuing a single-use Gemini token. The token expires after two minutes. Issuing a token counts as one of three sessions in a rolling 24-hour window for the account or IP. The budget records a fixed R3 allowance per issued session. This accounting amount is separate from Google's actual bill. The browser streams audio directly over Gemini Live's WebSocket and displays a transcript for the current session. The microphone stops when the user ends the conversation or the connection closes.

The same allowlist serves typed and voice turns. The conversation streams model replies and shows links from the app. Provider onboarding uses the existing application. Project intake uses the existing intake policy. On explicit price questions the assistant can use the current estimator, which retains its own limits. If the text model cannot run, a local guide can still handle common onboarding and project questions. Transcripts are kept in the open page. The photo control includes one compressed JPEG with the current turn and uses the existing AI budget guard with a separate photo limit. The app does not attach conversation photos to projects or send them to providers.

## Tool integration map

| User action | Existing service | Rule for the assistant |
| --- | --- | --- |
| Ask how to join as a provider | `/join#provider-camera-assistant` | Explain the photo application and review process. |
| Describe a job and identify the likely trade | `services/marketplace/intakePolicy.js` | Available in the preview. Ask the user to clarify uncertain details. |
| Ask about a project photo | `/api/assistant/conversation` | Send it with one conversation turn. Ask about visible details and clarify the intended work. |
| Ask for a preliminary estimate | `/api/estimate` and `services/projectEstimate.ts` | Available in the preview. Share the preliminary materials and tools costs and labour hours, with assumptions. |
| Create a project and invite matching providers | `/api/projects`, project candidates and invitations routes | Review the brief and what will be shared. Check consent and current project state before any dispatch. |
| Ask about a project | `/api/account/projects/[id]/workspace` | Verify project access on the server and answer from recorded events. |
| Ask about or respond to a provider opportunity | `/api/account/provider-opportunities/[id]` | Require an active artisan role linked to the invitation. Show lead cost or limits before a confirmed response. |

For the preview walkthrough, try “I need a bedroom painted in Brakpan,” answer a follow-up, and send one typed message from the same session. Confirm you hear a reply and see the words appear. End the session and check that the microphone indicator turns off. Reopen the page with microphone permission denied and confirm the guided request is accessible.
