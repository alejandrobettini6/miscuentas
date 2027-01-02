export interface SpeechRecognitionAlternativeLike {
  transcript: string
}

export interface SpeechRecognitionResultLike {
  readonly length: number
  readonly isFinal: boolean
  [index: number]: SpeechRecognitionAlternativeLike
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex: number
  readonly results: ArrayLike<SpeechRecognitionResultLike>
}

export interface SpeechRecognitionErrorLike {
  readonly error: string
}

export interface BrowserSpeechRecognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null
  onend: (() => void) | null
}

type RecognitionConstructor = new () => BrowserSpeechRecognition

function recognitionConstructor(): RecognitionConstructor | null {
  const host = window as Window & {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null
}

export function isSpeechRecognitionAvailable(): boolean {
  return recognitionConstructor() != null
}

export function isSpeechSynthesisAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** Chrome entiende es-AR. En iPhone el dictado de Apple no lista ese código. */
export function preferredRecognitionLang(): string {
  const ua = navigator.userAgent
  const iOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const safari = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg/.test(ua)
  if (iOS || safari) return 'es-MX'
  return 'es-AR'
}

export function createSpeechRecognition(): BrowserSpeechRecognition | null {
  const Ctor = recognitionConstructor()
  if (!Ctor) return null
  const recognition = new Ctor()
  recognition.lang = preferredRecognitionLang()
  recognition.continuous = false
  recognition.interimResults = true
  recognition.maxAlternatives = 5
  return recognition
}

export function speakSpanish(text: string): Promise<void> {
  if (!isSpeechSynthesisAvailable()) return Promise.resolve()

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'es-AR'
    const voices = window.speechSynthesis.getVoices()
    const spanish =
      voices.find((voice) => voice.lang.toLowerCase().startsWith('es-ar')) ??
      voices.find((voice) => voice.lang.toLowerCase().startsWith('es'))
    if (spanish) utterance.voice = spanish

    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      resolve()
    }
    utterance.onend = finish
    utterance.onerror = finish
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utterance)
    window.setTimeout(finish, 4000)
  })
}

export function collectTranscripts(event: SpeechRecognitionEventLike): {
  finalTranscripts: string[]
  interim: string
} {
  let interim = ''
  const finalTranscripts: string[] = []

  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    const result = event.results[index]
    if (!result) continue
    if (result.isFinal) {
      for (let alt = 0; alt < result.length; alt += 1) {
        const transcript = result[alt]?.transcript?.trim()
        if (transcript) finalTranscripts.push(transcript)
      }
    } else {
      interim += result[0]?.transcript ?? ''
    }
  }

  return { finalTranscripts, interim }
}
