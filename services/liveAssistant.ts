export const liveAssistantEnabled = () =>
  process.env.SCP_LIVE_ASSISTANT_ENABLED === 'true' &&
  (process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV === 'development');

export const liveAssistantTool = 'prepare_service_request';
export const liveAssistantModel = 'models/gemini-4-live';
export const liveAssistantSessionSeconds = 120;

export const liveAssistantSetup = {
  model: liveAssistantModel,
  generationConfig: {
    responseModalities: ['AUDIO'],
    maxOutputTokens: 400,
  },
  systemInstruction: {
    parts: [{
      text: 'You are the Skills Connect Pro assistant for the East Rand. Speak in short, natural turns. ' +
        'Help customers describe a job. Ask for the suburb and a useful missing detail only if needed. ' +
        'Use prepare_service_request once you know what work they need, and use its result to guide the next question. ' +
        'Keep personal contact details and exact street addresses out of tool arguments. ' +
        'Ask the customer to clarify uncertain suburb names or measurements. ' +
        'You can prepare a brief and explain next steps. Do not invent prices, provider availability, bookings, ' +
        'or any action taken on the customer’s behalf. For an immediate hazard, advise them to keep clear and seek local emergency help.',
    }],
  },
  inputAudioTranscription: {},
  outputAudioTranscription: {},
  tools: [{
    functionDeclarations: [{
      name: liveAssistantTool,
      description: 'Prepare a preliminary service category and suggested questions from the customer’s description.',
      behavior: 'BLOCKING',
      parameters: {
        type: 'OBJECT',
        properties: {
          description: { type: 'STRING', description: 'Short description of the work and any details provided by the customer.' },
        },
        required: ['description'],
      },
    }],
  }],
};
