import { assistantInstructions, marketplaceAssistantFunctions } from './marketplaceAssistant';

export const liveAssistantEnabled = () =>
  process.env.SCP_LIVE_ASSISTANT_ENABLED === 'true' &&
  (process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV === 'development');

export const liveAssistantModel = 'models/gemini-4-live';
export const liveAssistantSessionSeconds = 120;

export const liveAssistantSetup = {
  model: liveAssistantModel,
  generationConfig: {
    responseModalities: ['AUDIO'],
    maxOutputTokens: 400,
  },
  systemInstruction: { parts: [{ text: assistantInstructions }] },
  inputAudioTranscription: {},
  outputAudioTranscription: {},
  tools: [{
    functionDeclarations: marketplaceAssistantFunctions.map(tool => ({ ...tool, behavior: 'BLOCKING' })),
  }],
};
