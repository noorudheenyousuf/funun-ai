export interface BookDetailAuthor {
  id?: string;
  name_ar?: string | null;
  name_en?: string | null;
  biography_ar?: string | null;
  biography_en?: string | null;
  madhhab?: string | null;
  death_year_hijri?: number | null;
}

export interface BookDetailVolume {
  volume_number: number;
  title_ar?: string | null;
  start_page?: number | null;
  end_page?: number | null;
  total_pages?: number | null;
}

export interface BookDetailSection {
  title_ar: string;
  start_page_number: number;
  section_level: number;
}

export interface BookDetailNote {
  id: string;
  kind: 'bookmark' | 'note';
  title: string;
  excerpt?: string | null;
  page_number?: number | null;
  volume_number?: number | null;
  created_at: string;
}

export interface BookDetailRelated {
  slug: string;
  title_ar: string;
  cover_image_url?: string | null;
}

export interface BookDetailProgress {
  page_number: number;
  volume_label?: string;
  percent: number | null;
}

export interface BookDetailData {
  id: string;
  slug: string;
  title_ar: string;
  title_en?: string | null;
  description_ar?: string | null;
  description_en?: string | null;
  cover_image_url?: string | null;
  madhhab?: string | null;
  language?: string | null;
  disciplineLabel?: string | null;
  disciplineSlug?: string | null;
  edition?: {
    name_ar?: string | null;
    publisher_ar?: string | null;
    investigator_ar?: string | null;
    year_hijri?: number | null;
  } | null;
  totalVolumes: number;
  totalPages: number | null;
  author: BookDetailAuthor | null;
  volumes: BookDetailVolume[];
  volumesSynthesized: boolean;
  sections: BookDetailSection[];
  notes: BookDetailNote[];
  bookmarkCount: number;
  noteCount: number;
  isAuthenticated: boolean;
  progress: BookDetailProgress | null;
  moreFromAuthor: BookDetailRelated[];
  moreInDiscipline: BookDetailRelated[];
}
