// What the engine and its worker send each other. Each request has an id, which its answer repeats.

export type EngineLanguage = "en" | "es";

export type EngineRequest =
  | { id: number; type: "load" }
  | { id: number; type: "transcribe"; samples: Float32Array; language: EngineLanguage }
  | { id: number; type: "measure" };

export type EngineReply =
  | { id: number; type: "loaded" }
  | { id: number; type: "text"; text: string }
  | { id: number; type: "measured"; ms: number }
  | { id: number; type: "failed"; message: string };
