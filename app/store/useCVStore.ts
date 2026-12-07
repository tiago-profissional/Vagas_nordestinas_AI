import { create } from 'zustand'

import type { ResumeProfile, ResumeTip } from '../lib/resume-profile'
import type { ResumeScore } from '../lib/resume-score'

// O currículo agora fica salvo no servidor (card #78): a loja só espelha o
// que a API devolve, então sobrevive a recarregar e a sair e entrar.

type CVData = {
  name: string
  email: string
  phone: string
  location: string
  totalExperience: string
  skills: string[]
  experience: {
    title: string
    company: string
    period: string
    current: boolean
    description?: string
  }[]
  aiAnalysis: ResumeTip[]
  analysis: ResumeScore | null
  score: number | null
}

export type SavedResume = {
  id: number
  version: number
  fileName: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  errorMessage: string | null
  canRetry: boolean
  confirmedAt: string | null
  createdAt: string
  optimized?: boolean
}

type CVStore = {
  hasCV: boolean
  isLoading: boolean
  error: string | null
  cvData: CVData | null
  resume: SavedResume | null
  resumes: SavedResume[]
  loadCurrent: () => Promise<void>
  openResume: (resume: SavedResume) => Promise<void>
  uploadCV: (file: File) => Promise<void>
  retry: () => Promise<void>
  clearCV: () => void
}

export async function resumeRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/resumes${path}`, { credentials: 'same-origin', cache: 'no-store', ...init })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(data?.message || data?.error || `Falha na operação (${response.status}).`)
  }
  return data as T
}

const EMPTY = { hasCV: false, cvData: null, resume: null }
const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
const isPending = (resume: SavedResume) => resume.status === 'queued' || resume.status === 'processing'

// Cada nova abertura cancela o acompanhamento anterior.
let run = 0

export const useCVStore = create<CVStore>((set, get) => ({
  ...EMPTY,
  resumes: [],
  isLoading: false,
  error: null,

  loadCurrent: async () => {
    try {
      const { resumes } = await resumeRequest<{ resumes: SavedResume[] }>('')
      set({ resumes, error: null })
      if (resumes[0]) await get().openResume(resumes[0])
      else set(EMPTY)
    } catch (error) {
      set({ ...EMPTY, resumes: [], error: message(error) })
    }
  },

  openResume: async (resume) => {
    const current = ++run
    set({ resume, hasCV: false, cvData: null, isLoading: isPending(resume) })
    try {
      let latest = resume
      for (let attempt = 0; isPending(latest) && attempt < 90; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000))
        latest = (await resumeRequest<{ resume: SavedResume }>(`/${resume.id}/status`)).resume
        if (current !== run) return
        set({ resume: latest })
      }
      if (latest.status !== 'completed') {
        set({ isLoading: false })
        return
      }
      const data = await resumeRequest<{ resume: SavedResume; profile: ResumeProfile; confirmed: ResumeProfile | null; tips: ResumeTip[]; analysis: ResumeScore | null }>(`/${resume.id}/profile`)
      if (current !== run) return
      set({
        isLoading: false,
        hasCV: true,
        resume: data.resume,
        cvData: {
          ...(data.confirmed ?? data.profile),
          // Sem dicas da IA, mostra os primeiros pontos das regras.
          aiAnalysis: data.tips.length
            ? data.tips
            : (data.analysis?.gaps ?? []).slice(0, 4).map((gap) => ({ text: `${gap.problem} ${gap.suggestion}`, status: 'warning' as const })),
          analysis: data.analysis,
          score: data.analysis?.total ?? null,
        },
      })
    } catch (error) {
      if (current === run) set({ isLoading: false, error: message(error) })
    }
  },

  uploadCV: async (file) => {
    set({ isLoading: true, error: null })
    try {
      const formData = new FormData()
      formData.append('file', file)
      const { resume } = await resumeRequest<{ resume: SavedResume }>('', { method: 'POST', body: formData })
      set((state) => ({ resumes: [resume, ...state.resumes] }))
      await get().openResume(resume)
    } catch (error) {
      set({ isLoading: false, error: message(error) })
    }
  },

  retry: async () => {
    const resume = get().resume
    if (!resume) return
    set({ isLoading: true, error: null })
    try {
      const data = await resumeRequest<{ resume: SavedResume }>(`/${resume.id}/retry`, { method: 'POST' })
      await get().openResume(data.resume)
    } catch (error) {
      set({ isLoading: false, error: message(error) })
    }
  },

  clearCV: () => {
    run += 1
    set({ ...EMPTY, resumes: [], isLoading: false, error: null })
  },
}))
