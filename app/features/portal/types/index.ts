export interface PortalJob {
  id: string | number;
  title: string;
  company?: string;
  city?: string;
  state?: string;
  work_mode?: string;
  employment_type?: string;
  [key: string]: unknown;
}

export interface PortalApplication {
  candidatura_id: string | number;
  title: string;
  company?: string;
  city?: string;
  state?: string;
  work_mode?: string;
  data_candidatura?: string;
  status?: string;
}

export interface PortalProfile {
  personal_data?: {
    id?: string | number;
    name?: string;
    email?: string;
    phone?: string;
    city?: string;
    state?: string;
    avatar_url?: string;
  };
  professional_preferences?: Record<string, unknown>;
  profile_completion?: number;
}
